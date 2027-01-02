import type { SupabaseClient } from '@supabase/supabase-js'
import { cloud, isEmail, normalizeEmail } from './cloud'

/**
 * Signing up from a ShotGrade card. Its QR code opens …/#/c/<code>; the code lets a golfer add their own
 * email to the invite list. The repo is public, so never write a real code in it: an admin makes the
 * code in the database from Settings > Golfers (migration 0022).
 */
const CARD_HASH = '#/c/'

/** The card code in the page's address, or null. Codes are lower case, but forgive a typed capital. */
export function cardCode(hash: string): string | null {
  const m = /^#\/c\/([a-z0-9]{6,20})\/?$/i.exec(hash)
  return m ? m[1].toLowerCase() : null
}

export const cardHash = (code: string) => `${CARD_HASH}${code}`

function need(client: SupabaseClient | null): SupabaseClient {
  if (!client) throw new Error('Accounts are not set up on this build.')
  return client
}

/** What to tell a golfer whose card didn't work. */
export function cardError(result: string): string {
  if (result === 'off') return "This card's link isn't working anymore. Ask the golfer who gave it to you for an invite."
  if (result === 'full') return 'A lot of golfers signed up today. Scan your card again tomorrow.'
  if (result === 'bad_email') return "That email doesn't look right. Check it and try again."
  return "That didn't work. Try again in a minute."
}

/** Use a card to put this email on the invite list. Harmless for a golfer who already has an account. */
export async function joinWithCard(code: string, email: string, client: SupabaseClient | null = cloud): Promise<void> {
  if (!isEmail(email)) throw new Error(cardError('bad_email'))
  const { data, error } = await need(client).rpc('join_with_card', { card_code: code, member_email: normalizeEmail(email) })
  if (error) throw new Error(/fetch|network/i.test(error.message) ? 'No connection. Try again when you have signal.' : cardError('error'))
  if (data !== 'ok') throw new Error(cardError(String(data)))
}

export interface CardLink {
  code: string
  is_on: boolean
  created_at: string
  /** Golfers who signed up with this link. */
  joined: number
  /** New emails added by cards in the last 24 hours, and the most allowed. */
  last_day: number
  daily_limit: number
}

/** The current card link, or null if none has been made. Admins only. */
export async function getCardLink(): Promise<CardLink | null> {
  const { data, error } = await need(cloud).rpc('admin_card_link')
  if (error) throw new Error(error.message)
  return (data as CardLink[])[0] ?? null
}

/** Make a new link; the earlier one stops working for good. Admins only. */
export async function newCardLink(): Promise<void> {
  const { error } = await need(cloud).rpc('admin_new_card_link')
  if (error) throw new Error(error.message)
}

export async function setCardLink(on: boolean): Promise<void> {
  const { error } = await need(cloud).rpc('admin_set_card_link', { turn_on: on })
  if (error) throw new Error(error.message)
}
