import { describe, expect, it } from 'vitest'
import { whyYouWon } from './whyWon'
import { matchStanding, type MatchState } from './match'
import { buildRound001 } from './round001'
import { holeScore } from './holeLogic'
import { RGA_BLUE } from './presets'
import type { Round } from './types'

const BLUE = { name: 'Blue', rating: 67.5, slope: 119, par: 71 }

function matchFrom(gary: Round, mike: Round): MatchState {
  const scores = (r: Round, p: string) => r.holes.filter((h) => h.number <= 9).map((h, i) => ({ playerId: p, hole: h.number, gross: holeScore(h), at: `2026-12-21T12:0${i}:00.000Z` }))
  return {
    id: 'x', status: 'active', format: 'match', createdBy: 'g', createdAt: '2026-12-21T12:00:00.000Z',
    setup: { course: RGA_BLUE, holeCount: 9, startHole: 1, allowance: 100, golfers: { g: { name: 'Gary', index: 18, tee: BLUE }, m: { name: 'Mike', index: 12, tee: BLUE } } },
    players: [{ playerId: 'g', name: 'Gary', strokes: 0 }, { playerId: 'm', name: 'Mike', strokes: 0 }],
    scores: [...scores(gary, 'g'), ...scores(mike, 'm')],
  }
}

/** Mike's round: the same holes, but every approach graded C or D and a penalty on holes 4 and 6. */
function mikesRound(): Round {
  const r = structuredClone(buildRound001())
  for (const h of r.holes) {
    h.events = h.events.map((e, i) => (e.kind === 'shot' && e.category === 'A' ? { ...e, grade: i % 2 ? 'D' : 'C' } : e))
    if (h.number === 4 || h.number === 6) h.events.push({ kind: 'penalty', id: `pen${h.number}`, strokes: 1, at: '2026-12-21T12:00:00.000Z' })
  }
  return r
}

describe('Why You Won', () => {
  const gary = buildRound001()
  const mike = mikesRound()
  const m = matchFrom(gary, mike)

  it('names the result and the area that decided it, from the grades', () => {
    const s = matchStanding(m, 'g', 'Mike')
    expect(s.result).toBe('You win 2 & 1')
    const card = whyYouWon(s, gary, mike, 'Mike')!
    expect(card.headline).toBe('You win 2 & 1.')
    expect(card.lines[0]).toMatch(/^Approach play decided it: you graded \d+ of \d+ approaches A or B, to Mike's \d+ of \d+\.$/)
    expect(card.lines.join(' ')).toMatch(/Mike lost the most|graded D/)
  })

  it('lists the holes that swung the match, latest first', () => {
    const card = whyYouWon(matchStanding(m, 'g', 'Mike'), gary, mike, 'Mike')!
    expect(card.swings).toHaveLength(2)
    expect(card.swings[0]).toMatch(/^Hole 6: /)
    expect(card.swings[1]).toMatch(/^Hole 4: /)
    expect(card.swings[0]).toMatch(/you won it, \d+ to \d+\.$/)
    expect(card.swings[1]).toMatch(/led to an 8;/)
  })

  it('tells the loser the same story from their side', () => {
    const card = whyYouWon(matchStanding(m, 'm', 'Gary'), mike, gary, 'Gary')!
    expect(card.headline).toBe('Gary wins 2 & 1.')
    expect(card.lines[0]).toMatch(/^Approach play decided it: Gary graded .* to your \d+ of \d+\.$/)
    expect(card.lines.join(' ')).toMatch(/You lost the most|of your/)
    expect(card.swings[0]).toMatch(/^Hole 6: Your /)
  })

  it('waits until the match has a result', () => {
    const early = { ...m, scores: m.scores.filter((x) => x.hole <= 3) }
    expect(whyYouWon(matchStanding(early, 'g', 'Mike'), gary, mike, 'Mike')).toBeNull()
  })
})
