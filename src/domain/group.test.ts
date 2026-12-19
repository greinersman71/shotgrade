import { describe, expect, it } from 'vitest'
import { courseHandicapExact, FORMAT_INFO, groupStrokes, groupView, strokesByHole, strokesText, type GroupPlayer, type RoundGroup } from './group'
import { RGA_BLUE } from './presets'
import { createRound } from './roundOps'

const BLUE = { name: 'Blue', rating: 67.5, slope: 119, par: 71 }
const WHITE = { name: 'White', rating: 65.7, slope: 114, par: 71 }
const p = (id: string, index: number, tee = BLUE): GroupPlayer => ({ id, name: id, kind: id === 'A' ? 'me' : 'friend', index, tee })
const plan: RoundGroup = { format: 'match', allowance: 100, players: [p('A', 8.4), p('B', 14.2), p('C', 19.6), p('D', 24.0, WHITE)] }

describe('foursome strokes (the plan’s RGA example)', () => {
  it('gives each golfer a Course Handicap from their own tee', () => {
    expect(groupStrokes(plan).map((r) => r.courseHandicap)).toEqual([5, 11, 17, 19])
    // From the Blues, D would be a 22: moving up a tee is already priced in.
    expect(Math.round(courseHandicapExact(24.0, BLUE, 18))).toBe(22)
  })
  it('plays match play off the low man', () => {
    expect(groupStrokes(plan).map((r) => r.strokes)).toEqual([0, 6, 12, 14])
  })
  it('puts strokes on the hardest holes first', () => {
    const holes = RGA_BLUE.holes
    const b = strokesByHole(6, holes)!
    const getting = [...b].filter(([, s]) => s > 0).map(([h]) => h).sort((x, y) => x - y)
    expect(getting).toEqual([4, 6, 8, 12, 15, 16])
    const d = strokesByHole(20, holes)!
    expect(d.get(16)).toBe(2) // hole handicap 1
    expect(d.get(8)).toBe(2) // hole handicap 2
    expect(d.get(3)).toBe(1)
  })
  it('keeps everyone’s own strokes in stroke play and skins, with the allowance', () => {
    expect(groupStrokes({ ...plan, format: 'stroke', allowance: 95 }).map((r) => r.strokes)).toEqual([5, 11, 16, 18])
    expect(groupStrokes({ ...plan, format: 'skins', allowance: 100 }).map((r) => r.strokes)).toEqual([5, 11, 17, 19])
    expect(groupStrokes({ ...plan, format: 'fourball', allowance: 90 }).map((r) => r.strokes)).toEqual([0, 5, 10, 12])
  })
  it('uses the WHS default allowances', () => {
    expect(FORMAT_INFO.match.allowance).toBe(100)
    expect(FORMAT_INFO.stroke.allowance).toBe(95)
    expect(FORMAT_INFO.fourball.allowance).toBe(90)
  })
})

describe('strokes per hole', () => {
  it('gives plus handicaps back on the easiest holes', () => {
    const m = strokesByHole(-2, RGA_BLUE.holes)!
    expect(m.get(9)).toBe(-1) // hole handicap 18
    expect(m.get(14)).toBe(-1) // hole handicap 17
    expect([...m.values()].reduce((a, b) => a + b, 0)).toBe(-2)
  })
  it('ranks a nine by its own hole handicaps', () => {
    const front = RGA_BLUE.holes.slice(0, 9)
    const m = strokesByHole(3, front)!
    // Front-nine hole handicaps: 14,12,16,4,8,6,10,2,18 → the three hardest are holes 8, 4, 6.
    expect([...m].filter(([, s]) => s > 0).map(([h]) => h).sort((a, b) => a - b)).toEqual([4, 6, 8])
  })
  it('needs every hole handicap', () => {
    expect(strokesByHole(4, [{ number: 1 }, { number: 2, strokeIndex: 1 }])).toBeNull()
  })
  it('describes strokes plainly', () => {
    expect([strokesText(6), strokesText(0), strokesText(-2)]).toEqual(['gets 6', 'plays off 0', 'gives 2'])
  })
})

describe('a round’s group', () => {
  it('is computed on view from the round', () => {
    const r = { ...createRound(RGA_BLUE, { holeCount: 18, date: '2026-12-20' }), group: plan }
    const v = groupView(r)!
    expect(v.hasHoleHandicaps).toBe(true)
    expect(v.rows[1].byHole!.get(16)).toBe(1)
    expect(v.rows[0].byHole!.get(16)).toBe(0)
  })
  it('halves the handicaps for a 9-hole round', () => {
    const r = { ...createRound(RGA_BLUE, { holeCount: 9, date: '2026-12-20' }), group: plan }
    const v = groupView(r)!
    // Front nine par 36: 8.4 → 4.2 × 119/113 + (33.75 − 36) = 2.17 → 2
    expect(v.rows[0].courseHandicap).toBe(2)
    expect(v.rows.map((x) => x.strokes)).toEqual([0, 3, 6, 7])
  })
  it('shows only totals when the course has no hole handicaps', () => {
    const course = { ...RGA_BLUE, holes: RGA_BLUE.holes.map(({ strokeIndex: _, ...h }) => h) }
    const r = { ...createRound(course, { holeCount: 18, date: '2026-12-20' }), group: plan }
    expect(groupView(r)!.hasHoleHandicaps).toBe(false)
  })
  it('is nothing when playing alone', () => {
    expect(groupView(createRound(RGA_BLUE, { holeCount: 18, date: '2026-12-20' }))).toBeNull()
  })
})
