import { describe, expect, it } from 'vitest'
import { courseForTee, roundForInvite } from './Match'
import { RGA_BLUE, RGA_TEES } from '../domain/presets'
import { groupView } from '../domain/group'
import { createRound } from '../domain/roundOps'
import type { MatchState } from '../domain/match'

const BLUE = { name: 'Blue', rating: 67.5, slope: 119, par: 71 }
const WHITE = { name: 'White', rating: 65.7, slope: 114, par: 71 }

describe('accepting a match invite', () => {
  it('uses the preset tee when there is one, else the host card with your tee’s numbers', () => {
    expect(courseForTee(RGA_BLUE, BLUE)).toBe(RGA_BLUE)
    expect(courseForTee(RGA_BLUE, WHITE)).toBe(RGA_TEES[1])
    const api = { ...RGA_BLUE, id: 'gca-1-male-blue', name: 'Lochmere', source: 'golfcourseapi' as const }
    const mine = courseForTee(api, { name: 'Gold', rating: 64.2, slope: 110 })
    expect(mine).toMatchObject({ id: 'gca-1-male-blue~gold', tee: 'Gold', rating: 64.2, slope: 110, yards: undefined })
    expect(mine.holes[0].yards).toBeUndefined()
    expect(mine.holes[0].strokeIndex).toBe(14)
  })

  it('builds your own round with the same holes and the group from your side', () => {
    const m = {
      id: 'm1',
      status: 'invited',
      format: 'match',
      createdBy: 'gary',
      createdAt: '',
      setup: {
        course: RGA_BLUE,
        holeCount: 9,
        startHole: 10,
        allowance: 100,
        golfers: { gary: { name: 'Gary', index: 18.2, tee: BLUE }, mike: { name: 'Mike', index: 12.4, tee: WHITE } },
      },
      players: [
        { playerId: 'gary', name: 'Gary', strokes: 3 },
        { playerId: 'mike', name: 'Mike', strokes: 0 },
      ],
      scores: [],
    } as MatchState
    const r = roundForInvite(m, 'mike')
    expect(r.course.tee).toBe('White')
    expect(r.holes.map((h) => h.number)).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18])
    expect(r.group!.match).toEqual({ id: 'm1', opponentId: 'gary' })
    expect(r.group!.players.map((p) => p.name)).toEqual(['Mike', 'Gary'])
    // Both phones agree on strokes: the host's round, with the same group from Gary's side.
    const host = { ...createRound(RGA_BLUE, { holeCount: 9, startHole: 10, date: '2026-12-21' }), group: { ...r.group!, players: [...r.group!.players].reverse() } }
    const fromHost = groupView(host)!.rows.map((x) => x.strokes)
    expect(groupView(r)!.rows.map((x) => x.strokes)).toEqual([...fromHost].reverse())
    expect(fromHost[1]).toBe(0)
    expect(fromHost[0]).toBeGreaterThan(0)
  })

  it('builds a stroke play round with every other golfer still in the game', () => {
    const m = {
      id: 'g1',
      status: 'active',
      format: 'stroke',
      createdBy: 'gary',
      createdAt: '',
      setup: {
        course: RGA_BLUE,
        holeCount: 18,
        startHole: 1,
        allowance: 95,
        golfers: {
          gary: { name: 'Gary', index: 18.2, tee: BLUE },
          mike: { name: 'Mike', index: 12.4, tee: WHITE },
          ace: { name: 'Ace', index: 4, tee: BLUE },
          joe: { name: 'Joe', index: 20, tee: BLUE },
        },
      },
      players: [
        { playerId: 'gary', name: 'Gary', strokes: 15, acceptedAt: 'x' },
        { playerId: 'mike', name: 'Mike', strokes: 7 },
        { playerId: 'ace', name: 'Ace', strokes: 1, acceptedAt: 'x' },
        { playerId: 'joe', name: 'Joe', strokes: 18, leftAt: 'x' },
      ],
      scores: [],
    } as MatchState
    const r = roundForInvite(m, 'mike')
    expect(r.group!.format).toBe('stroke')
    expect(r.group!.allowance).toBe(95)
    expect(r.group!.players.map((p) => p.name)).toEqual(['Mike', 'Gary', 'Ace'])
    // Same Playing Handicaps the host's phone sent.
    expect(groupView(r)!.rows.map((x) => x.strokes)).toEqual([7, 15, 1])
  })
})
