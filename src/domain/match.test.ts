import { describe, expect, it } from 'vitest'
import { ago, lastUpdate, matchStanding, startToFollow, type MatchState } from './match'
import { RGA_BLUE } from './presets'
import { createRound } from './roundOps'

const BLUE = { name: 'Blue', rating: 67.5, slope: 119, par: 71 }
const G = 'gary'
const M = 'mike'

function match(strokes: { g: number; m: number }, scores: [string, number, number][], holeCount: 9 | 18 = 18): MatchState {
  return {
    id: 'x',
    status: 'active',
    format: 'match',
    createdBy: G,
    createdAt: '2026-12-21T12:00:00.000Z',
    setup: { course: RGA_BLUE, holeCount, startHole: 1, allowance: 100, golfers: { [G]: { name: 'Gary', index: 18, tee: BLUE }, [M]: { name: 'Mike', index: 12, tee: BLUE } } },
    players: [
      { playerId: G, name: 'Gary', strokes: strokes.g },
      { playerId: M, name: 'Mike', strokes: strokes.m },
    ],
    scores: scores.map(([p, hole, gross], i) => ({ playerId: p, hole, gross, at: `2026-12-21T12:${String(i).padStart(2, '0')}:00.000Z` })),
  }
}

/** Both golfers' scores for holes 1..n. */
const both = (gary: number[], mike: number[]): [string, number, number][] => [
  ...gary.map((g, i): [string, number, number] => [G, i + 1, g]),
  ...mike.map((x, i): [string, number, number] => [M, i + 1, x]),
]

describe('match play standing', () => {
  it('compares net scores, using strokes on the hardest holes', () => {
    // Gary gets 6 (holes 4, 6, 8, 12, 15, 16). Hole 4: both make 6, Gary nets 5 and wins.
    const s = matchStanding(match({ g: 6, m: 0 }, both([4, 4, 3, 6], [4, 4, 3, 6])), G)
    expect(s.holes.slice(0, 4).map((h) => h.winner)).toEqual(['halved', 'halved', 'halved', 'me'])
    expect(s.holes[3].myStroke).toBe(1)
    expect(s.text).toBe("You're 1 UP thru 4")
    expect(matchStanding(match({ g: 6, m: 0 }, both([4, 4, 3, 6], [4, 4, 3, 6])), M, 'Gary').text).toBe('Gary 1 UP thru 4')
  })
  it('says all square, and stops counting at the first hole someone has not sent', () => {
    const s = matchStanding(match({ g: 0, m: 0 }, [...both([4, 5], [5, 4]), [G, 3, 3], [G, 4, 4], [M, 4, 4]]), G)
    expect(s.text).toBe('All square thru 2')
    expect(s.thru).toBe(2)
    expect(s.holes[3].winner).toBeUndefined()
  })
  it('calls dormie and the final result', () => {
    // 9-hole match: Gary wins holes 1-4 and halves 5, so he's 4 UP with 4 to play.
    const nine = (g: number[], m: number[]) => matchStanding(match({ g: 0, m: 0 }, both(g, m), 9), G)
    expect(nine([3, 3, 3], [4, 4, 4]).text).toBe("You're 3 UP thru 3")
    const d = nine([3, 3, 3, 3, 4], [4, 4, 4, 4, 4])
    expect(d.text).toBe("Dormie, you're 4 UP")
    expect(d.dormie).toBe(true)
  })
  it('ends the match once it is decided', () => {
    const s = matchStanding(match({ g: 0, m: 0 }, both([3, 3, 3, 3, 4, 4, 4], [4, 4, 4, 4, 4, 4, 4]), 9), G)
    // 4 UP after 4 with 5 left: not yet. After 6 (still 4 UP, 3 left): decided, 4 & 3. Hole 7 doesn't count.
    expect(s.result).toBe('You win 4 & 3')
    expect(s.holes[6].winner).toBeUndefined()
    expect(s.decided).toBe(true)
  })
  it('finishes 1 UP or halved on the last hole', () => {
    const g = [4, 4, 4, 4, 4, 4, 4, 4, 3]
    const m = [4, 4, 4, 4, 4, 4, 4, 4, 4]
    expect(matchStanding(match({ g: 0, m: 0 }, both(g, m), 9), M, 'Gary').result).toBe('Gary wins 1 UP')
    expect(matchStanding(match({ g: 0, m: 0 }, both(m, m), 9), G).result).toBe('Halved')
  })
  it('shows who sent what, and when', () => {
    const m = match({ g: 0, m: 0 }, both([4, 4], [4]))
    expect(lastUpdate(m, G)).toMatchObject({ hole: 2, count: 2 })
    expect(lastUpdate(m, M)).toMatchObject({ hole: 1, count: 1 })
    expect(ago('2026-12-21T12:00:00.000Z', Date.parse('2026-12-21T12:04:10.000Z'))).toBe('4 min ago')
    expect(ago('2026-12-21T12:00:00.000Z', Date.parse('2026-12-21T12:00:20.000Z'))).toBe('just now')
  })
})

describe('a match that starts on hole 10', () => {
  const ORDER = [10, 11, 12, 13, 14, 15, 16, 17, 18, 1, 2, 3, 4, 5, 6, 7, 8, 9]
  const from10 = (mike: number[]): MatchState => {
    const m = match({ g: 0, m: 0 }, mike.flatMap((x, i): [string, number, number][] => [[G, ORDER[i], 4], [M, ORDER[i], x]]))
    return { ...m, setup: { ...m.setup, startHole: 10 } }
  }

  it('counts holes left, not hole numbers', () => {
    const st = matchStanding(from10([5, 5, 5, ...Array(13).fill(4)]), G, 'Mike')
    expect(st.holes.map((h) => h.number)).toEqual(ORDER)
    expect(st).toMatchObject({ up: 3, thru: 16, remaining: 2, decided: true, result: 'You win 3 & 2' })
    expect(matchStanding(from10([5, 5, ...Array(7).fill(4)]), G, 'Mike').text).toBe("You're 2 UP thru 9")
  })

  it('tells a phone to follow when the host moves the group', () => {
    const m = from10([])
    const r = createRound(RGA_BLUE, { holeCount: 18, date: '2027-01-02' })
    expect(startToFollow(r, m)).toBe(10)
    expect(startToFollow({ ...r, startHole: 10 }, m)).toBeNull()
    expect(startToFollow({ ...r, startHole: 10 }, { ...m, setup: { ...m.setup, startHole: 1 } })).toBe(1)
    expect(startToFollow(r, { ...m, status: 'cancelled' })).toBeNull()
    expect(startToFollow({ ...r, status: 'complete' }, m)).toBeNull()
  })
})
