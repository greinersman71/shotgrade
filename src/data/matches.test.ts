import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { incomingInvites, inviteWithAny, markScoresSent, scoresToSend, sendMatchScores } from './matches'
import { buildRound001 } from '../domain/round001'
import { createRound } from '../domain/roundOps'
import { RGA_BLUE } from '../domain/presets'
import type { MatchState } from '../domain/match'
import type { Round } from '../domain/types'

function fakeClient(fail?: string) {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  const client = {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args })
      return fail ? { data: null, error: { message: fail } } : { data: null, error: null }
    },
  } as unknown as SupabaseClient
  return { client, calls }
}

const withMatch = (r: Round): Round => ({ ...r, group: { format: 'match', allowance: 100, players: [], match: { id: 'm1', opponentId: 'o' } } })

describe('sending match scores', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    })
  })

  it('sends every match hole: finished holes with their score, the rest empty', () => {
    const r = buildRound001()
    r.holes[17].completed = false
    const s = scoresToSend(r)
    expect(s).toHaveLength(18)
    expect(s[0]).toEqual({ hole: 1, gross: 5 })
    expect(s[17]).toEqual({ hole: 18, gross: null })
    expect(scoresToSend(createRound(RGA_BLUE, { holeCount: 9, startHole: 10, date: '2026-12-21' })).map((x) => x.hole)).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18])
  })

  it('sends only when something changed, and again after a failed try', async () => {
    const r = withMatch(buildRound001())
    const down = fakeClient('Failed to fetch')
    await expect(sendMatchScores(r, down.client)).rejects.toThrow(/No connection/)
    const up = fakeClient()
    expect(await sendMatchScores(r, up.client)).toBe(true)
    expect(await sendMatchScores(r, up.client)).toBe(false)
    expect(up.calls).toHaveLength(1)
    expect(up.calls[0]).toMatchObject({ fn: 'post_scores', args: { m: 'm1' } })
    const edited = structuredClone(r)
    edited.holes[0].events.pop()
    expect(await sendMatchScores(edited, up.client)).toBe(true)
  })

  it('stops for a called-off match', async () => {
    const r = withMatch(buildRound001())
    markScoresSent(r)
    const up = fakeClient()
    expect(await sendMatchScores(r, up.client)).toBe(false)
  })

  it('ignores rounds without a match', async () => {
    expect(await sendMatchScores(buildRound001(), fakeClient().client)).toBe(false)
  })
})

describe('match invites', () => {
  const m = (createdBy: string, status: MatchState['status'], accepted: boolean): MatchState =>
    ({ id: `${createdBy}${status}`, status, createdBy, players: [{ playerId: createdBy, name: 'H', strokes: 0, acceptedAt: 'x' }, { playerId: 'me', name: 'Me', strokes: 3, acceptedAt: accepted ? 'x' : undefined }] }) as unknown as MatchState
  it('lists only invites from others that are waiting for you', () => {
    const rows = [m('gary', 'invited', false), m('gary', 'active', true), m('me', 'invited', true), m('tom', 'cancelled', false)]
    expect(incomingInvites(rows, 'me').map((x) => x.id)).toEqual(['garyinvited'])
  })
  it('finds an open invite that involves a friend in your group', () => {
    const rows = [m('gary', 'invited', false), m('tom', 'invited', false)]
    expect(inviteWithAny(rows, 'me', ['tom'])?.id).toBe('tominvited')
    expect(inviteWithAny(rows, 'me', ['ace'])).toBeUndefined()
    expect(inviteWithAny([m('gary', 'invited', true)], 'me', ['gary'])).toBeUndefined()
  })
  it('keeps a stroke play invite open after the game has started, until you answer', () => {
    const late = { ...m('ace', 'active', false), format: 'stroke' } as MatchState
    const lateMatch = { ...m('bo', 'active', false), format: 'match' } as MatchState
    const left = { ...late, id: 'left', players: late.players.map((p) => (p.playerId === 'me' ? { ...p, leftAt: 'x' } : p)) }
    expect(incomingInvites([late, lateMatch, left], 'me').map((x) => x.id)).toEqual(['aceactive'])
  })
})
