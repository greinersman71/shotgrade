import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { cloud, normalizeEmail } from './cloud'
import type { IndexSnapshot, ShareLevel, SnapshotEntry } from '../domain/friends'
import type { Round } from '../domain/types'

/** One row of friend_list(): a friend or a request, with their index as they share it with you. */
export interface FriendRow {
  friend_id: string
  display_name: string | null
  email: string
  status: 'pending' | 'accepted'
  /** A request they sent you, waiting for your answer. */
  incoming: boolean
  /** What you share with them. */
  i_share: ShareLevel
  /** What they share with you (null until accepted). */
  they_share: ShareLevel | null
  /** Their index snapshot; `entries` only at Index Rounds and up. Null until accepted or before their first index. */
  index_info: { index?: number; rounds: number; lastRoundDate?: string; computedAt?: string; entries?: SnapshotEntry[] } | null
}

export interface Suggestion {
  friend_id: string
  display_name: string | null
  email: string
}

function need(): SupabaseClient {
  if (!cloud) throw new Error('Accounts are not set up on this build.')
  return cloud
}

const friendly = (message: string) =>
  /fetch|network/i.test(message) ? 'No connection. Try again when you have signal.' : message

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await need().rpc(fn, args)
  if (error) throw new Error(friendly(error.message))
  return data as T
}

// The friend list is shared by Home, Friends and a friend's page, and refreshed after every change.
let cache: { userId: string; rows: FriendRow[] } | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export async function refreshFriends(userId: string): Promise<FriendRow[]> {
  const rows = await rpc<FriendRow[]>('friend_list')
  cache = { userId, rows }
  emit()
  return rows
}

/** Friends and requests for the signed-in golfer; undefined until the first load. */
export function useFriends(userId: string | undefined): { rows: FriendRow[] | undefined; error: string | null; reload: () => void } {
  const snap = useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => cache,
  )
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(() => {
    if (!cloud || !userId) return
    refreshFriends(userId).then(
      () => setError(null),
      (e) => setError(e instanceof Error ? e.message : String(e)),
    )
  }, [userId])
  useEffect(reload, [reload])
  return { rows: snap && snap.userId === userId ? snap.rows : undefined, error, reload }
}

export const clearFriendsCache = () => {
  cache = null
  roundsCache.clear()
  emit()
}

export const friendSuggestions = () => rpc<Suggestion[]>('friend_suggestions')

/** Returns 'sent', 'accepted' (they had already asked you) or 'already'. */
export const requestFriend = (email: string) =>
  rpc<'sent' | 'accepted' | 'already'>('request_friend', { friend_email: normalizeEmail(email) })

export const respondFriend = (friendId: string, accept: boolean) => rpc<void>('respond_friend', { friend: friendId, accept })

export const removeFriend = async (friendId: string) => {
  await rpc<void>('remove_friend', { friend: friendId })
  roundsCache.delete(friendId)
}

export const setShareLevel = (friendId: string, level: ShareLevel) => rpc<void>('set_share_level', { friend: friendId, level })

// A friend's rounds, kept for the session so opening one of their reports needs no second download.
const roundsCache = new Map<string, Round[]>()

/** A friend's finished rounds, newest first. Empty unless they share All Rounds with you. */
export async function friendRounds(friendId: string, fresh = false): Promise<Round[]> {
  const hit = roundsCache.get(friendId)
  if (hit && !fresh) return hit
  const rows = await rpc<Round[]>('friend_rounds', { friend: friendId })
  roundsCache.set(friendId, rows)
  return rows
}

// ---------------------------------------------------------------------------
// Sharing your own index
// ---------------------------------------------------------------------------

const SNAP_KEY = 'shotgrade.indexSnapshot'

/** Save your index snapshot to the cloud when it has changed since the last save from this device. */
export async function uploadSnapshot(userId: string, snap: IndexSnapshot, client: SupabaseClient | null = cloud): Promise<boolean> {
  if (!client) return false
  const body = JSON.stringify(snap)
  const key = `${SNAP_KEY}.${userId}`
  try {
    if (localStorage.getItem(key) === body) return false
  } catch {
    /* private mode: just upload */
  }
  const { error } = await client.from('index_snapshots').upsert({
    owner_id: userId,
    sg_index: snap.index,
    rounds: snap.rounds,
    last_round_date: snap.lastRoundDate,
    entries: snap.entries,
    computed_at: new Date().toISOString(),
  })
  if (error) throw new Error(error.message)
  try {
    localStorage.setItem(key, body)
  } catch {
    /* ignore */
  }
  return true
}
