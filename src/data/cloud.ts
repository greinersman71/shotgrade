import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import type { CloudApi } from './sync'

/**
 * Supabase connection for invite-only accounts. Both values are public by design: the key only
 * identifies the project, and the database's owner-only rules decide what anyone can see.
 * They are set as GitHub Actions variables at build time; without them the app runs on-device only.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined

/** Where Supabase keeps the sign-in on this device. */
const AUTH_KEY = 'shotgrade.auth'

export const cloud: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: AUTH_KEY },
      })
    : null

export const cloudConfigured = cloud !== null

/** The signed-in session, kept current as it changes; null when signed out, undefined while loading. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(cloud ? undefined : null)
  useEffect(() => {
    if (!cloud) return
    cloud.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = cloud.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  return session
}

function hasStoredSignIn(): boolean {
  try {
    return localStorage.getItem(AUTH_KEY) !== null
  } catch {
    return false
  }
}

/**
 * Whether the app is open to this device: a golfer is signed in, or was and hasn't signed out.
 * With no signal an old session can't be renewed, so useSession() says null even though the sign-in is
 * still stored. Going by the stored sign-in means nobody is locked out in the middle of a round.
 * Builds without accounts are always open.
 */
export function useSignedIn(): boolean {
  const [on, setOn] = useState(() => !cloud || hasStoredSignIn())
  useEffect(() => {
    if (!cloud) return
    const { data } = cloud.auth.onAuthStateChange((_event, s) => setOn(!!s || hasStoredSignIn()))
    return () => data.subscription.unsubscribe()
  }, [])
  return on
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase()

/** Code must be digits only; Supabase sends 6 by default (configurable up to 10). */
export const isValidCode = (code: string) => /^\d{6,10}$/.test(code.trim())

/** Turn Supabase's error text into something a golfer can act on. */
export function friendlyAuthError(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('invite-only')) return message
  if (m.includes('expired') || m.includes('invalid')) return 'That code is wrong or has expired. Request a new one.'
  if (m.includes('rate limit') || m.includes('security purposes'))
    return 'Too many tries. Wait a minute, then request a new code.'
  if (m.includes('fetch') || m.includes('network')) return 'No connection. Try again when you have signal.'
  return message
}

/** Email a sign-in code. Only allowlisted emails get an account; the server enforces this. */
export async function sendCode(email: string): Promise<void> {
  if (!cloud) throw new Error('Accounts are not set up on this build.')
  const { error } = await cloud.auth.signInWithOtp({ email: normalizeEmail(email), options: { shouldCreateUser: true } })
  if (error) throw new Error(friendlyAuthError(error.message))
}

export async function verifyCode(email: string, code: string): Promise<void> {
  if (!cloud) throw new Error('Accounts are not set up on this build.')
  const { error } = await cloud.auth.verifyOtp({ email: normalizeEmail(email), token: code.trim(), type: 'email' })
  if (error) throw new Error(friendlyAuthError(error.message))
}

export async function signOut(): Promise<void> {
  // Rounds stay on this device; only the sign-in is removed.
  await cloud?.auth.signOut({ scope: 'local' })
}

/** The sync engine's view of the cloud, backed by the database functions in supabase/migrations. */
export function supabaseApi(client: SupabaseClient): CloudApi {
  const call = async <T>(fn: string, args: Record<string, unknown>): Promise<T> => {
    const { data, error } = await client.rpc(fn, args)
    if (error) throw new Error(error.message)
    return data as T
  }
  return {
    saveRound: (r) => call<boolean>('save_round', { r }),
    deleteRound: (id) => call<void>('delete_round', { round_id: id }),
    saveCourse: (c) => call<void>('save_course', { c }),
    roundsSince: (since) => call('rounds_since', { since }),
    coursesSince: (since) => call('courses_since', { since }),
    savePractice: (p) => call<boolean>('save_practice', { p }),
    practiceSince: (since) => call('practice_since', { since }),
    saveScore: (s) => call<boolean>('save_drill_score', { s }),
    scoresSince: (since) => call('drill_scores_since', { since }),
  }
}

/** Whether the signed-in golfer can manage invites. */
export function useIsAdmin(userId: string | undefined): boolean {
  const [result, setResult] = useState<{ id: string; admin: boolean } | null>(null)
  useEffect(() => {
    if (!cloud || !userId) return
    let live = true
    cloud
      .from('profiles')
      .select('is_admin')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => live && setResult({ id: userId, admin: !!data?.is_admin }))
    return () => {
      live = false
    }
  }, [userId])
  return !!userId && result?.id === userId && result.admin
}

export interface Member {
  email: string
  is_admin: boolean
  invited_at: string
  note: string | null
  signed_up_at: string | null
  rounds: number
  last_synced_at: string | null
  /** Null until they set one, and on databases that haven't run migration 0007. */
  display_name?: string | null
  /** Never has to pay. Missing on databases that haven't run migration 0019. */
  is_free?: boolean
}

function need(): SupabaseClient {
  if (!cloud) throw new Error('Accounts are not set up on this build.')
  return cloud
}

export async function listMembers(): Promise<Member[]> {
  const { data, error } = await need().rpc('admin_members')
  if (error) throw new Error(error.message)
  return data as Member[]
}

/** Make a golfer's account free, or put it back to a regular one. Works on unused invites too. Admins only. */
export async function setFree(email: string, free: boolean): Promise<void> {
  const { error } = await need().rpc('admin_set_free', { member_email: normalizeEmail(email), free })
  if (error) throw new Error(error.message)
}

/** The Golfers screen's search: every word typed must appear in the name, email or note. */
export function searchMembers(members: Member[], query: string): Member[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return members.filter((m) => {
    const text = `${m.display_name ?? ''} ${m.email} ${m.note ?? ''}`.toLowerCase()
    return words.every((w) => text.includes(w))
  })
}

/** Whether an admin has made the signed-in golfer's account free. */
export function useIsFree(userId: string | undefined): boolean {
  const [result, setResult] = useState<{ id: string; free: boolean } | null>(null)
  useEffect(() => {
    if (!cloud || !userId) return
    let live = true
    cloud
      .from('profiles')
      .select('is_free')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => live && setResult({ id: userId, free: !!data?.is_free }))
    return () => {
      live = false
    }
  }, [userId])
  return !!userId && result?.id === userId && result.free
}

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim())

export async function addInvite(email: string, note: string): Promise<void> {
  const { error } = await need()
    .from('allowlist')
    .insert({ email: normalizeEmail(email), note: note.trim() || null })
  if (error) throw new Error(error.code === '23505' ? 'That email is already invited.' : error.message)
}

/** Calls the invite-golfer Edge Function; returns its status and JSON (status 0 when unreachable). */
export type InviteInvoke = (body: Record<string, unknown>) => Promise<{ status: number; body: { error?: string; allowed?: boolean; detail?: string } }>

const invokeInvite: InviteInvoke = async (body) => {
  const { error } = await need().functions.invoke('invite-golfer', { body })
  if (!error) return { status: 200, body: {} }
  const ctx = (error as { context?: unknown }).context
  if (ctx instanceof Response) return { status: ctx.status, body: await ctx.json().catch(() => ({})) }
  return { status: 0, body: {} }
}

/** What to tell the admin when the invite email could not be sent. */
export function inviteEmailError(status: number, code?: string, detail?: string): string {
  if (code === 'already_member') return 'That golfer has already signed up.'
  if (code === 'rate_limited' || status === 429)
    return "Too many emails sent this hour, so this one didn't go. They're on the list: send the invite by text instead."
  if (code === 'email_failed')
    return "They're on the list, but the email didn't send. Send the invite by text instead."
  if (code === 'not_admin' || status === 403) return 'Only admins can send invites.'
  if (status === 404) return "Invite emails aren't set up yet. Use Add and Send It Myself."
  if (status === 0) return 'No connection. Try again when you have signal.'
  return `Invite email failed (${status}${detail ? `: ${detail}` : ''}). Use Add and Send It Myself.`
}

/** Allowlist the email and send the Invite email from the ShotGrade sender. */
export async function emailInvite(email: string, note: string, invoke: InviteInvoke = invokeInvite): Promise<void> {
  const r = await invoke({ action: 'invite', email: normalizeEmail(email), note: note.trim() })
  if (r.status !== 200) throw new InviteEmailError(inviteEmailError(r.status, r.body?.error, r.body?.detail), !!r.body?.allowed)
}

/** The invite email failed; `allowed` is true when the golfer was still added to the list. */
export class InviteEmailError extends Error {
  readonly allowed: boolean
  constructor(message: string, allowed: boolean) {
    super(message)
    this.allowed = allowed
  }
}

/**
 * Take an invite back. Goes through the function so the unused account an Invite email creates is
 * deleted too; falls back to the allowlist alone if the function isn't deployed yet.
 */
export async function removeInvite(email: string, invoke: InviteInvoke = invokeInvite): Promise<void> {
  const r = await invoke({ action: 'remove', email })
  if (r.status === 200) return
  if (r.status !== 404) throw new Error(r.body?.error === 'already_member' ? 'That golfer has already signed up.' : `Remove failed (${r.status}).`)
  const { error } = await need().from('allowlist').delete().eq('email', email)
  if (error) throw new Error(error.message)
}

/** Calls the delete-account Edge Function (status 0 when unreachable). */
export type DeleteInvoke = (body: Record<string, unknown>) => Promise<{ status: number; body: { error?: string; detail?: string } }>

const invokeDelete: DeleteInvoke = async (body) => {
  const { error } = await need().functions.invoke('delete-account', { body })
  if (!error) return { status: 200, body: {} }
  const ctx = (error as { context?: unknown }).context
  if (ctx instanceof Response) return { status: ctx.status, body: await ctx.json().catch(() => ({})) }
  return { status: 0, body: {} }
}

/** What to tell the golfer when their account could not be deleted. */
export function deleteAccountError(status: number, code?: string, detail?: string): string {
  if (code === 'admin') return "Admins can't delete their own account in the app. Remove your admin role in Supabase first."
  if (status === 0) return 'No connection. Try again when you have signal.'
  if (status === 404) return "Account deletion isn't set up yet. Try again later."
  if (status === 401) return 'Your sign-in has expired. Sign out, sign in again, then try again.'
  return `Couldn't delete your account (${status}${detail ? `: ${detail}` : ''}). Try again.`
}

/** Delete the signed-in golfer's account and every bit of their cloud data, for good. */
export async function deleteAccount(invoke: DeleteInvoke = invokeDelete): Promise<void> {
  const r = await invoke({ confirm: 'delete' })
  if (r.status !== 200) throw new Error(deleteAccountError(r.status, r.body?.error, r.body?.detail))
}

/** The text to send a new golfer. */
export function inviteMessage(email: string, appUrl: string): string {
  return [
    `You're invited to ShotGrade, the app where you grade every shot to see why you score what you score.`,
    ``,
    `1. Open ${appUrl} on your phone and add it to your home screen. iPhone: in Safari, tap Share, then Add to Home Screen. Android: in Chrome, tap the ⋮ menu, then Add to Home screen (or Install app).`,
    `2. Open ShotGrade from your home screen, tap Sign In, and use ${normalizeEmail(email)}.`,
    `3. Type the sign-in code we email you from codes@mail.shotgradegolf.com. If it doesn't arrive, check Spam.`,
    ``,
    `New to ShotGrade? Read the How-To Guide: ${appUrl}#/how-to`,
  ].join('\n')
}
