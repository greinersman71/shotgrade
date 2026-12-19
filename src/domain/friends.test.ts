import { describe, expect, it } from 'vitest'
import { friendName, sharesAtLeast, snapshotFrom, trustBadge } from './friends'
import { computeIndex } from './sgIndex'
import { buildRound001 } from './round001'
import type { Round } from './types'

const snap = (index: number | null, rounds: number, lastRoundDate: string | null = '2026-12-01') => ({ index, rounds, lastRoundDate })

describe('index trust badge', () => {
  const today = '2026-12-19'
  it('shows no index before 3 rounds', () => {
    expect(trustBadge(null, today)).toMatchObject({ level: 'none', detail: 'No rounds yet' })
    expect(trustBadge(snap(null, 2), today)).toMatchObject({ level: 'none', detail: '2 rounds so far' })
  })
  it('grows from Building to Established to Full with the rounds behind it', () => {
    expect(trustBadge(snap(18.2, 3), today)).toMatchObject({ level: 'building', detail: 'Based on 3 rounds' })
    expect(trustBadge(snap(18.2, 7), today).level).toBe('building')
    expect(trustBadge(snap(18.2, 8), today)).toMatchObject({ level: 'established', detail: 'Based on 8 rounds' })
    expect(trustBadge(snap(18.2, 19), today).level).toBe('established')
    expect(trustBadge(snap(18.2, 20), today)).toMatchObject({ level: 'full', label: 'Full' })
  })
  it('marks an index Stale after 90 days with no round', () => {
    expect(trustBadge(snap(12, 20, '2026-09-20'), today).level).toBe('full') // 90 days
    const stale = trustBadge(snap(12, 20, '2026-09-19'), today)
    expect(stale.level).toBe('stale')
    expect(stale.detail).toMatch(/^Last round /)
  })
})

describe('sharing levels', () => {
  it('ranks Index Only < Index Rounds < All Rounds', () => {
    expect(sharesAtLeast('all_rounds', 'index_rounds')).toBe(true)
    expect(sharesAtLeast('index_rounds', 'index_rounds')).toBe(true)
    expect(sharesAtLeast('index', 'index_rounds')).toBe(false)
    expect(sharesAtLeast(null, 'index')).toBe(false)
  })
  it('names a friend by display name, else by email', () => {
    expect(friendName({ display_name: 'Mike', email: 'mike@example.com' })).toBe('Mike')
    expect(friendName({ display_name: null, email: 'mike.j@example.com' })).toBe('mike.j')
  })
})

describe('index snapshot', () => {
  it('carries the index, rounds behind it, and the last 20 scorecards', () => {
    const base = buildRound001()
    const rounds: Round[] = Array.from({ length: 22 }, (_, i) => ({
      ...base,
      id: `r${i}`,
      date: `2026-${String(1 + Math.floor(i / 2)).padStart(2, '0')}-${i % 2 ? '20' : '05'}`,
    }))
    const summary = computeIndex(rounds)
    const s = snapshotFrom(summary)
    expect(s.index).toBe(summary.index)
    expect(s.rounds).toBe(20)
    expect(s.entries).toHaveLength(20)
    expect(s.lastRoundDate).toBe(rounds[21].date)
    expect(s.entries.filter((e) => e.counts)).toHaveLength(8)
    expect(s.entries[0]).toEqual({ date: rounds[2].date, course: base.course.name, tee: base.course.tee, gross: 90, adjusted: expect.any(Number), diff: expect.any(Number), counts: expect.any(Boolean) })
  })
  it('is empty before any round counts', () => {
    expect(snapshotFrom(computeIndex([]))).toEqual({ index: null, rounds: 0, lastRoundDate: null, entries: [] })
  })
})
