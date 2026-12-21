import { describe, expect, it } from 'vitest'
import type { MatchState } from './match'
import { RGA_BLUE } from './presets'
import { strokeBoard, strokeDuel, toParText } from './strokePlay'

const BLUE = { name: 'Blue', rating: 67.5, slope: 119, par: 71 }
const golfer = (name: string) => ({ name, index: 10, tee: BLUE })

/** A front-nine stroke play game. Gary gets 4, Mike 0, Ace 2. */
function game(scores: Record<string, number[]>, ace: { acceptedAt?: string; leftAt?: string } = { acceptedAt: 'x' }): MatchState {
  return {
    id: 'g',
    status: 'active',
    format: 'stroke',
    createdBy: 'gary',
    createdAt: '2026-12-21T12:00:00.000Z',
    setup: { course: RGA_BLUE, holeCount: 9, startHole: 1, allowance: 95, golfers: { gary: golfer('Gary'), mike: golfer('Mike'), ace: golfer('Ace') } },
    players: [
      { playerId: 'gary', name: 'Gary', strokes: 4, acceptedAt: 'x' },
      { playerId: 'mike', name: 'Mike', strokes: 0, acceptedAt: 'x' },
      { playerId: 'ace', name: 'Ace', strokes: 2, ...ace },
    ],
    scores: Object.entries(scores).flatMap(([p, list]) => list.map((gross, i) => ({ playerId: p, hole: i + 1, gross, at: '2026-12-21T12:00:00.000Z' }))),
  }
}

// Front nine pars 4 4 3 5 4 5 3 4 4. Hardest holes on the nine: 8, 4, 6, 5.
const MIKE = [4, 4, 3, 5, 4, 5, 3, 4, 4] // 36, net 36
const GARY = [5, 5, 4, 6, 5, 6, 4, 5, 5] // 45, net 41
const ACE = [4, 5, 3, 6, 4, 5, 3, 5, 4] // 39, net 37

describe('stroke play leaderboard', () => {
  it('ranks net to par with each golfer’s strokes on the hardest holes', () => {
    const scores = { gary: GARY.slice(0, 4), mike: MIKE.slice(0, 3), ace: ACE.slice(0, 4) }
    const b = strokeBoard(game(scores), 'gary')
    // Gary +4 gross thru 4, one stroke on 4: net +3. Mike E thru 3. Ace +2, one stroke on 4: +1.
    expect(b.rows.map((r) => [r.name, r.thru, toParText(r.toPar), r.position])).toEqual([
      ['Mike', 3, 'E', 1],
      ['Ace', 4, '+1', 2],
      ['You', 4, '+3', 3],
    ])
    expect(b.text).toBe("You're 3rd, 3 back of Mike")
    expect(strokeBoard(game(scores), 'mike').text).toBe('You lead by 1')
    expect(b.result).toBeNull()
  })

  it('shows ties and a shared lead', () => {
    const b = strokeBoard(game({ gary: [4, 4, 3], mike: [4, 4, 3], ace: [5, 4, 3] }), 'gary')
    expect(b.rows.slice(0, 2).map((r) => [r.name, r.position, r.tied])).toEqual([
      ['You', 1, true],
      ['Mike', 1, true],
    ])
    expect(b.text).toBe('Tied for the lead with Mike')
    expect(strokeBoard(game({ gary: [4, 4, 3], mike: [4, 4, 3], ace: [5, 4, 3] }), 'ace').text).toBe("You're 3rd, 1 back of the lead")
  })

  it('finishes on net totals', () => {
    const b = strokeBoard(game({ gary: GARY, mike: MIKE, ace: ACE }), 'gary')
    expect(b.finished).toBe(true)
    expect(b.rows.map((r) => [r.name, r.gross, r.net])).toEqual([
      ['Mike', 36, 36],
      ['Ace', 39, 37],
      ['You', 45, 41],
    ])
    expect(b.result).toBe('Mike wins by 1 at 36 net')
    expect(strokeBoard(game({ gary: GARY, mike: MIKE, ace: ACE }), 'mike').result).toBe('You win by 1 at 36 net')
  })

  it('leaves out golfers who have not accepted or who left', () => {
    const waiting = strokeBoard(game({ gary: GARY, mike: MIKE }, {}), 'gary')
    expect(waiting.finished).toBe(true)
    expect(waiting.rows[2]).toMatchObject({ name: 'Ace', waiting: true, position: null })
    const left = strokeBoard(game({ gary: GARY, mike: MIKE, ace: ACE.slice(0, 2) }, { acceptedAt: 'x', leftAt: 'y' }), 'gary')
    expect(left.finished).toBe(true)
    expect(left.rows[2]).toMatchObject({ name: 'Ace', left: true, position: null })
  })

  it('pairs you with another golfer, hole by hole, for the post-round card', () => {
    const d = strokeDuel(strokeBoard(game({ gary: GARY, mike: MIKE, ace: ACE }), 'gary'), 'mike')!
    expect(d.up).toBe(-5)
    // Hole 4: Gary 6 with a stroke (net 5) halves Mike's 5.
    expect(d.holes[3]).toMatchObject({ mine: 6, theirs: 5, myStroke: 1, winner: 'halved' })
    expect(d.holes[0].winner).toBe('them')
  })
})
