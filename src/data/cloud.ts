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

export const cloud: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'shotgrade.auth' },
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
  }
}
