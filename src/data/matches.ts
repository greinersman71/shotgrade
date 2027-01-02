import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { cloud } from './cloud'
import type { MatchSetup, MatchState } from '../domain/match'
import type { Round } from '../domain/types'

function need(): SupabaseClient {
  if (!cloud) throw new Error('Accounts are not set up on this build.')
  return cloud
}

const friendly = (message: string) =>
  /fetch|network|load failed/i.test(message) ? 'No connection. A live match needs signal to start; try again when you have some.' : message

async function rpc<T>(fn: string, args?: Record<string, unknown>, client: SupabaseClient = need()): Promise<T> {
  const { data, error } = await client.rpc(fn, args)
  if (error) throw new Error(friendly(error.message))
  return data as T
}

/** Start a live game: match play with one friend, or stroke play with one to three. */
export const createGame = (
  format: MatchState['format'],
  setup: MatchSetup,
  myRoundId: string,
  myStrokes: number,
  others: { id: string; strokes: number }[],
) => rpc<string>('create_game', { fmt: format, setup, my_round: myRoundId, my_strokes: myStrokes, others })

export const respondMatch = (matchId: string, accept: boolean, roundId: string | null) =>
  rpc<void>('respond_match', { m: matchId, accept, my_round: roundId })

export const cancelMatch = (matchId: string) => rpc<void>('cancel_match', { m: matchId })

/** The host moves the whole group to start on hole 1 or 10, before anyone has finished a hole. */
export async function setMatchStart(matchId: string, startHole: 1 | 10, client: SupabaseClient = need()): Promise<void> {
  const { error } = await client.rpc('set_match_start', { m: matchId, start_hole: startHole })
  if (error)
    throw new Error(/fetch|network|load failed/i.test(error.message) ? 'No connection. Moving the group needs signal; try again when you have some.' : error.message)
}

export const fetchMatch = (matchId: string) => rpc<MatchState | null>('match_state', { m: matchId })

export const opponentRound = (matchId: string) => rpc<Round | null>('match_opponent_round', { m: matchId })

/** Another golfer's round in your game, once it has synced. */
export const playerRound = (matchId: string, playerId: string) => rpc<Round | null>('match_player_round', { m: matchId, player: playerId })

// ---------------------------------------------------------------------------
// Your matches (invites and live), shared by Home and the invite screen.
// ---------------------------------------------------------------------------

let cache: { userId: string; rows: MatchState[] } | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export async function refreshMatches(userId: string): Promise<MatchState[]> {
  const rows = await rpc<MatchState[]>('my_matches')
  cache = { userId, rows: rows ?? [] }
  emit()
  return cache.rows
}

export function useMyMatches(userId: string | undefined): { rows: MatchState[] | undefined; reload: () => void } {
  const snap = useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => cache,
  )
  const reload = useCallback(() => {
    if (cloud && userId) refreshMatches(userId).catch(() => {})
  }, [userId])
  useEffect(() => {
    reload()
    const visible = () => document.visibilityState === 'visible' && reload()
    document.addEventListener('visibilitychange', visible)
    return () => document.removeEventListener('visibilitychange', visible)
  }, [reload])
  return { rows: snap && snap.userId === userId ? snap.rows : undefined, reload }
}

export const clearMatchesCache = () => {
  cache = null
  emit()
}

/** True when this golfer has an invite to the game they can still answer (stroke play can be joined after it starts). */
export const canAnswer = (m: MatchState, userId: string | undefined) =>
  (m.status === 'invited' || (m.status === 'active' && m.format === 'stroke')) &&
  m.players.some((p) => p.playerId === userId && !p.acceptedAt && !p.leftAt)

/** Invites someone sent you that you haven't answered. */
export const incomingInvites = (rows: MatchState[] | undefined, userId: string | undefined) =>
  (rows ?? []).filter((m) => m.createdBy !== userId && canAnswer(m, userId))

/**
 * An open invite that involves any of these friends, so you can join it instead of starting a
 * second, separate game with the same golfers.
 */
export const inviteWithAny = (rows: MatchState[] | undefined, userId: string | undefined, friendIds: string[]) =>
  incomingInvites(rows, userId).find((m) => m.players.some((p) => friendIds.includes(p.playerId) && !p.leftAt))

// ---------------------------------------------------------------------------
// One live match: loaded, then kept current by Realtime, reconnects and a slow poll.
// ---------------------------------------------------------------------------

export interface LiveMatch {
  match: MatchState | null | undefined
  /** When this phone last heard from the server. */
  loadedAt: number | null
  error: string | null
  reload: () => void
}

const POLL_MS = 60_000

export function useLiveMatch(matchId: string | undefined): LiveMatch {
  const [match, setMatch] = useState<MatchState | null | undefined>(undefined)
  const [loadedAt, setLoadedAt] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(() => {
    if (!cloud || !matchId) return
    fetchMatch(matchId).then(
      (m) => {
        setMatch(m)
        setLoadedAt(Date.now())
        setError(null)
      },
      (e) => setError(e instanceof Error ? e.message : String(e)),
    )
  }, [matchId])

  useEffect(() => {
    if (!cloud || !matchId) return
    reload()
    // Realtime only says "something changed"; the full reload is what the screen shows,
    // so a dropped message is caught by the next reconnect or poll.
    const channel = cloud
      .channel(`match-${matchId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_scores', filter: `match_id=eq.${matchId}` }, reload)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'matches', filter: `id=eq.${matchId}` }, reload)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') reload()
      })
    const visible = () => document.visibilityState === 'visible' && reload()
    window.addEventListener('online', reload)
    document.addEventListener('visibilitychange', visible)
    const every = setInterval(reload, POLL_MS)
    return () => {
      void cloud?.removeChannel(channel)
      window.removeEventListener('online', reload)
      document.removeEventListener('visibilitychange', visible)
      clearInterval(every)
    }
  }, [matchId, reload])

  return { match, loadedAt, error, reload }
}

// ---------------------------------------------------------------------------
// Sending your hole scores. The round itself is the outbox: every send carries every match hole
// (finished holes with their score, others empty), so a send that fails is simply repeated.
// ---------------------------------------------------------------------------

/** The scores to send for a round's match: each match hole, with its gross once finished. */
export function scoresToSend(round: Round): { hole: number; gross: number | null }[] {
  return round.holes.map((h) => ({
    hole: h.number,
    gross: h.completed && h.events.length ? h.events.reduce((n, e) => n + (e.kind === 'penalty' ? e.strokes : 1), 0) : null,
  }))
}

const SENT_KEY = 'shotgrade.matchSent.'

/** Send this round's match scores if they changed since the last successful send. Returns true when sent. */
export async function sendMatchScores(round: Round, client: SupabaseClient | null = cloud): Promise<boolean> {
  const id = round.group?.match?.id
  if (!client || !id) return false
  const body = JSON.stringify(scoresToSend(round))
  try {
    if (localStorage.getItem(SENT_KEY + id) === body) return false
  } catch {
    /* send anyway */
  }
  await rpc<void>('post_scores', { m: id, scores: JSON.parse(body) }, client)
  try {
    localStorage.setItem(SENT_KEY + id, body)
  } catch {
    /* ignore */
  }
  return true
}

/** Stop re-sending a match's scores (the match was called off). */
export function markScoresSent(round: Round) {
  const id = round.group?.match?.id
  if (!id) return
  try {
    localStorage.setItem(SENT_KEY + id, JSON.stringify(scoresToSend(round)))
  } catch {
    /* ignore */
  }
}
