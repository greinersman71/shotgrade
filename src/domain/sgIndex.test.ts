import { describe, expect, it } from 'vitest'
import {
  adjustedGross,
  computeIndex,
  courseHandicap,
  differentialToLower,
  differentialsToUse,
  indexFrom,
  ineligibility,
  roundTenth,
  scoreDifferential,
  scoreForDifferential,
  strokesOnHole,
  tableLine,
  validateHoleHandicaps,
} from './sgIndex'
import { buildRound001 } from './round001'
import { RGA_BLUE, RGA_STROKE_INDEX, RGA_TEES, upgradePresetSnapshot } from './presets'
import type { CourseSnapshot, HoleEvent, Round } from './types'

function shotsFor(n: number): HoleEvent[] {
  return Array.from({ length: n }, (_, i) => ({ kind: 'shot', id: `s${i}`, category: 'A', grade: 'B', miss: null, at: '' }))
}

let seq = 0
/** A finished round with these hole scores (one per hole, in order). */
function roundWith(scores: number[], course: CourseSnapshot = RGA_BLUE, date = '2026-12-01'): Round {
  seq++
  return {
    id: `r${seq}`,
    createdAt: `2026-12-01T00:00:${String(seq % 60).padStart(2, '0')}.000Z`,
    updatedAt: '2026-12-01T00:00:00.000Z',
    date,
    course,
    holeCount: 18,
    rubricVersion: 'test',
    status: 'complete',
    currentHole: 18,
    holes: course.holes.map((h, i) => ({
      number: h.number,
      par: h.par,
      events: shotsFor(scores[i]),
      fairway: 'unknown',
      gir: 'unknown',
      completed: true,
    })),
  }
}
/** Hole scores that add up to `total` on RGA (par plus spread strokes, no hole far over par). */
function scoresTotal(total: number): number[] {
  const s: number[] = RGA_BLUE.holes.map((h) => h.par)
  let extra = total - 71
  for (let i = 0; extra !== 0; i = (i + 1) % 18) {
    s[i] += Math.sign(extra)
    extra -= Math.sign(extra)
  }
  return s
}
const day = (n: number) => `2026-${String(1 + Math.floor(n / 28)).padStart(2, '0')}-${String(1 + (n % 28)).padStart(2, '0')}`

describe('RGA preset from the 2026 card', () => {
  it('matches the card totals', () => {
    const totals = Object.fromEntries(RGA_TEES.map((t) => [t.tee, t.yards]))
    expect(totals).toEqual({ Blue: 5862, White: 5420, Gold: 4837, Red: 4372, Green: 3846 })
    const out = (t: CourseSnapshot) => t.holes.slice(0, 9).reduce((n, h) => n + (h.yards ?? 0), 0)
    expect(RGA_TEES.map(out)).toEqual([2962, 2710, 2342, 2212, 1776])
    expect(RGA_BLUE.holes.reduce((n, h) => n + h.par, 0)).toBe(71)
    expect([...RGA_STROKE_INDEX].sort((a, b) => a - b)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1))
  })
  it('upgrades rounds saved on the old Blue preset', () => {
    const old: CourseSnapshot = { ...RGA_BLUE, version: 1, holes: RGA_BLUE.holes.map(({ number, par }) => ({ number, par })) }
    expect(upgradePresetSnapshot(old)).toBe(RGA_BLUE)
    expect(upgradePresetSnapshot(RGA_BLUE)).toBeNull()
  })
})

describe('WHS building blocks', () => {
  it('rounds to a tenth, half away from zero', () => {
    expect(roundTenth(21.35)).toBe(21.4)
    expect(roundTenth(-1.25)).toBe(-1.3)
  })
  it('uses the sliding table for fewer than 20 rounds', () => {
    expect(differentialsToUse(2)).toBeNull()
    expect(differentialsToUse(3)).toEqual({ count: 1, adjustment: -2 })
    expect(differentialsToUse(6)).toEqual({ count: 2, adjustment: -1 })
    expect(differentialsToUse(10)).toEqual({ count: 3, adjustment: 0 })
    expect(differentialsToUse(19)).toEqual({ count: 7, adjustment: 0 })
    expect(differentialsToUse(20)).toEqual({ count: 8, adjustment: 0 })
    expect(tableLine(1)).toBe('2 more rounds to your ShotGrade Index')
    expect(tableLine(7)).toBe('Your best 2 of 7 rounds')
    expect(tableLine(3)).toBe('Your best round of 3 rounds, minus 2.0 while you have only 3')
    expect(tableLine(25)).toBe('Your best 8 of your last 20 rounds')
  })
  it('averages the best 8 of the last 20', () => {
    const diffs = [30, 30, 30, 30, ...Array.from({ length: 20 }, (_, i) => 10 + i)]
    // Last 20 are 10..29; best 8 are 10..17, average 13.5.
    expect(indexFrom(diffs)).toBe(13.5)
    expect(indexFrom([60, 60, 60])).toBe(54)
  })
  it('works out Course Handicap and strokes per hole', () => {
    expect(courseHandicap(18, 119, 67.5, 71)).toBe(15)
    expect(courseHandicap(0.5, 119, 67.5, 71)).toBe(-3)
    expect(strokesOnHole(15, 1)).toBe(1)
    expect(strokesOnHole(15, 16)).toBe(0)
    expect(strokesOnHole(20, 2)).toBe(2)
    expect(strokesOnHole(20, 3)).toBe(1)
    expect(strokesOnHole(-2, 17)).toBe(-1)
    expect(strokesOnHole(-2, 16)).toBe(0)
  })
  it('converts a differential back to a score', () => {
    expect(scoreDifferential(90, 67.5, 119)).toBe(21.4)
    expect(scoreForDifferential(21.4, 67.5, 119)).toBe(90)
  })
})

describe('Round 001, the 90 at RGA on 12/11/26', () => {
  it('needs no capping and has a differential of 21.4', () => {
    const r = buildRound001()
    const a = adjustedGross(r, null, null)
    expect(a.gross).toBe(90)
    expect(a.adjusted).toBe(90)
    expect(a.capped).toEqual([])
    expect(computeIndex([r]).entries[0].differential).toBe(21.4)
  })
})

describe('hole caps', () => {
  it('caps at par + 5 before there is an index', () => {
    const scores = scoresTotal(80)
    scores[0] = 11 // par 4
    const a = adjustedGross(roundWith(scores), null, null)
    expect(a.capped).toEqual([{ hole: 1, score: 11, counted: 9 }])
  })
  it('caps at net double bogey with an index', () => {
    const scores: number[] = RGA_BLUE.holes.map((h) => h.par)
    scores[15] = 9 // hole 16, par 4, stroke index 1
    scores[8] = 9 // hole 9, par 4, stroke index 18
    const si = new Map(RGA_BLUE.holes.map((h) => [h.number, h.strokeIndex!]))
    const a = adjustedGross(roundWith(scores), 18, si) // Course Handicap 15
    expect(a.courseHandicap).toBe(15)
    expect(a.capped).toEqual([
      { hole: 9, score: 9, counted: 6 },
      { hole: 16, score: 9, counted: 7 },
    ])
    expect(a.estimatedCaps).toBe(false)
  })
  it('estimates caps when the course has no stroke index', () => {
    const course: CourseSnapshot = { ...RGA_BLUE, id: 'manual-x', source: 'manual', holes: RGA_BLUE.holes.map(({ number, par }) => ({ number, par })) }
    const scores: number[] = course.holes.map((h) => h.par)
    scores[8] = 9
    const a = adjustedGross(roundWith(scores, course), 18, null)
    expect(a.capped).toEqual([{ hole: 9, score: 9, counted: 7 }]) // par 4 + 2 + ceil(15 / 18)
    expect(a.estimatedCaps).toBe(true)
  })
})

describe('computeIndex', () => {
  it('needs 3 rounds, then applies the table', () => {
    const r1 = roundWith(scoresTotal(90), RGA_BLUE, day(1))
    const r2 = roundWith(scoresTotal(88), RGA_BLUE, day(2))
    expect(computeIndex([r1, r2]).index).toBeNull()
    const r3 = roundWith(scoresTotal(85), RGA_BLUE, day(3))
    const s = computeIndex([r3, r1, r2])
    // Lowest differential: 113/119 × (85 − 67.5) = 16.6, minus 2.0.
    expect(s.entries.map((e) => e.differential)).toEqual([21.4, 19.5, 16.6])
    expect(s.index).toBe(14.6)
    expect(s.entries.map((e) => e.counts)).toEqual([false, false, true])
  })
  it('marks the best 8 of the last 20 and leaves older rounds out', () => {
    const rounds = Array.from({ length: 24 }, (_, i) => roundWith(scoresTotal(80 + (i % 10)), RGA_BLUE, day(i)))
    const s = computeIndex(rounds)
    expect(s.entries.filter((e) => e.recent)).toHaveLength(20)
    expect(s.entries.filter((e) => e.counts)).toHaveLength(8)
    expect(s.entries.slice(0, 4).every((e) => !e.recent && !e.counts)).toBe(true)
  })
  it('lists rounds that cannot count, with the reason', () => {
    const nine: Round = { ...roundWith(scoresTotal(80)), holeCount: 9 }
    const noRating = roundWith(scoresTotal(80), { ...RGA_BLUE, id: 'manual-y', rating: undefined, slope: undefined })
    const playing: Round = { ...roundWith(scoresTotal(80)), status: 'in_progress' }
    const short = roundWith(scoresTotal(80))
    short.holes[17] = { ...short.holes[17], events: [] }
    expect(ineligibility(nine)).toBe('nine-holes')
    expect(ineligibility(noRating)).toBe('no-rating')
    expect(ineligibility(short)).toBe('unfinished')
    const s = computeIndex([nine, noRating, playing, short])
    expect(s.excluded.map((e) => e.reason).sort()).toEqual(['nine-holes', 'no-rating', 'unfinished'])
    expect(s.entries).toHaveLength(0)
  })
  it('applies an exceptional score reduction', () => {
    const rounds = Array.from({ length: 6 }, (_, i) => roundWith(scoresTotal(95), RGA_BLUE, day(i)))
    const before = computeIndex(rounds).index! // 26.1 − 1.0 = 25.1
    expect(before).toBe(25.1)
    const great = roundWith(scoresTotal(78), RGA_BLUE, day(10)) // differential 10.0, 15.1 below
    const s = computeIndex([...rounds, great])
    const last = s.entries[s.entries.length - 1]
    expect(last.exceptional).toBe(-2)
    expect(s.entries.every((e) => e.usedDifferential === roundTenth(e.differential - 2))).toBe(true)
    // Lowest 2 of 7: (8.0 + 24.1) / 2 = 16.05 → 16.1
    expect(s.index).toBe(16.1)
  })
  it('uses hole handicaps saved after the round', () => {
    const course: CourseSnapshot = { ...RGA_BLUE, id: 'manual-z', source: 'manual', holes: RGA_BLUE.holes.map(({ number, par }) => ({ number, par })) }
    const r = roundWith(scoresTotal(85), course)
    expect(computeIndex([r]).needsHoleHandicaps).toEqual([{ courseId: 'manual-z', courseName: course.name, tee: 'Blue' }])
    const fixed = { ...course, holes: RGA_BLUE.holes }
    expect(computeIndex([r], [fixed]).needsHoleHandicaps).toEqual([])
  })
  it('says what differential lowers the index next time', () => {
    const rounds = Array.from({ length: 8 }, (_, i) => roundWith(scoresTotal(85 + i), RGA_BLUE, day(i)))
    const s = computeIndex(rounds)
    const d = differentialToLower(s)!
    expect(d).not.toBeNull()
    expect(computeIndex([...rounds]).index).toBe(s.index)
    expect(indexFrom([...s.entries.map((e) => e.usedDifferential), d])!).toBeLessThan(s.index!)
    expect(indexFrom([...s.entries.map((e) => e.usedDifferential), roundTenth(d + 0.1)])!).toBeGreaterThanOrEqual(s.index!)
  })
})

describe('hole handicap entry', () => {
  it('accepts all blank or a full set of 1 to 18', () => {
    expect(validateHoleHandicaps(Array(18).fill(''), 18)).toBeNull()
    expect(validateHoleHandicaps(RGA_STROKE_INDEX.map(String), 18)).toBeNull()
    expect(validateHoleHandicaps(['1', '', ...Array(16).fill('')], 18)).toMatch(/every hole/)
    expect(validateHoleHandicaps([...RGA_STROKE_INDEX.slice(0, 17), 14].map(String), 18)).toMatch(/only once/)
    expect(validateHoleHandicaps([...RGA_STROKE_INDEX.slice(0, 17), 19].map(String), 18)).toMatch(/1 to 18/)
  })
})
