/**
 * Why You Won: after a match, compare both golfers' shot grades over the match holes and say in
 * plain words where the match was decided. Every sentence comes from the actual grades and hole
 * scores, never from guesses.
 */
import { holeScore, shots } from './holeLogic'
import type { MatchStanding } from './match'
import { computeRoundStats, type SegmentStats } from './stats'
import type { Category, HoleRecord, Round, ShotEvent } from './types'

const CATS: Category[] = ['T', 'A', 'S', 'R', 'P']
/** Plural noun for "12 of 14 approaches". */
const NOUN: Record<Category, string> = { T: 'tee shots', A: 'approaches', S: 'short-game shots', R: 'recovery shots', P: 'putts' }
/** "Approach play decided it" */
const AREA: Record<Category, string> = { T: 'Driving', A: 'Approach play', S: 'The short game', R: 'Recovery play', P: 'Putting' }
/** "Mike lost the most around the green" */
const WHERE: Record<Category, string> = { T: 'off the tee', A: 'on approaches', S: 'around the green', R: 'on recovery shots', P: 'on the greens' }
const SHOT: Record<Category, string> = { T: 'tee shot', A: 'approach', S: 'short-game shot', R: 'recovery shot', P: 'putt' }

/** Fewer graded shots than this in a category on either side and it's left out. */
const MIN_SHOTS = 3

export interface WhyWon {
  headline: string
  lines: string[]
  /** Holes the match turned on. */
  swings: string[]
}

const pct = (s: SegmentStats) => (s.graded ? s.quality / s.graded : 0)
const cd = (s: SegmentStats) => s.grades.C + s.grades.D
const poss = (name: string) => (name === 'You' ? 'your' : `${name}'s`)
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** "a 6", "an 8", "an 11" */
const aScore = (n: number | undefined) => `${n === 8 || n === 11 || n === 18 ? 'an' : 'a'} ${n}`
const verb = (name: string, you: string, they: string) => (name === 'You' ? you : they)

/** The worst graded shot on a hole: the first D, else the first C. */
function worstShot(h: HoleRecord | undefined): ShotEvent | null {
  if (!h) return null
  const list = shots(h.events)
  return list.find((s) => s.grade === 'D') ?? list.find((s) => s.grade === 'C') ?? null
}

/**
 * Build the card from your side. `standing` is the match from your side; `mine` and `theirs`
 * are the two golfers' rounds. Only the match holes count.
 */
export interface WhyWonOptions {
  /** What was won, for "it didn't swing the match". */
  contest?: 'match' | 'round'
  /** Which won holes to show: the latest (match play), or the biggest net margins (stroke play). */
  swingOrder?: 'latest' | 'margin'
}

export function whyYouWon(
  standing: Pick<MatchStanding, 'result' | 'up' | 'holes'>,
  mine: Pick<Round, 'holes'>,
  theirs: Pick<Round, 'holes'>,
  theirName: string,
  opts: WhyWonOptions = {},
): WhyWon | null {
  const contest = opts.contest ?? 'match'
  if (!standing.result) return null
  const played = new Set(standing.holes.filter((h) => h.winner).map((h) => h.number))
  const only = (r: Pick<Round, 'holes'>) => ({ holes: r.holes.filter((h) => played.has(h.number)) })
  const me = computeRoundStats(only(mine))
  const them = computeRoundStats(only(theirs))

  const iWon = standing.up > 0
  const halved = standing.up === 0
  const W = iWon || halved ? 'You' : theirName
  const L = W === 'You' ? theirName : 'You'
  const wStats = W === 'You' ? me : them
  const lStats = W === 'You' ? them : me

  const headline = halved ? `The ${contest} was ${contest === 'match' ? 'halved' : 'tied'}.` : `${standing.result}.`
  const lines: string[] = []

  const usable = CATS.filter((c) => wStats.byCategory[c].graded >= MIN_SHOTS && lStats.byCategory[c].graded >= MIN_SHOTS)
  const gap = (c: Category) => pct(wStats.byCategory[c]) - pct(lStats.byCategory[c])
  const ranked = [...usable].sort((a, b) => gap(b) - gap(a))

  // 1. Where the winner was clearly better.
  const best = ranked[0]
  if (best && gap(best) > 0.05) {
    const w = wStats.byCategory[best]
    const l = lStats.byCategory[best]
    const lead = halved ? `${AREA[best]} was your edge` : `${AREA[best]} decided it`
    lines.push(
      `${lead}: ${W === 'You' ? 'you' : W} graded ${w.quality} of ${w.graded} ${NOUN[best]} A or B, to ${poss(L)} ${l.quality} of ${l.graded}.`,
    )
  }

  // 2. Where the other golfer lost the most.
  const leak = CATS.filter((c) => cd(lStats.byCategory[c]) >= 2).sort((a, b) => cd(lStats.byCategory[b]) - cd(lStats.byCategory[a]))[0]
  if (leak && leak !== best) {
    lines.push(`${L} lost the most ${WHERE[leak]}, with ${cd(lStats.byCategory[leak])} ${NOUN[leak]} graded C or D.`)
  } else if (leak) {
    const d = lStats.byCategory[leak].grades.D
    if (d) lines.push(`${d} of ${poss(L)} ${NOUN[leak]} ${d === 1 ? 'was' : 'were'} graded D.`.replace(/^./, (x) => x.toUpperCase()))
  }

  // 3. Putting totals, when they differ.
  if (me.putts !== them.putts && best !== 'P') {
    lines.push(`Putts: you ${me.putts}, ${theirName} ${them.putts}.`)
  } else if (me.putts === them.putts && me.putts > 0) {
    lines.push(`Putting was even at ${me.putts} each.`)
  }

  // 4. Honesty: where the other golfer was better, if clearly so.
  const theirEdge = ranked[ranked.length - 1]
  if (theirEdge && theirEdge !== best && gap(theirEdge) < -0.15) {
    const l = lStats.byCategory[theirEdge]
    const w = wStats.byCategory[theirEdge]
    lines.push(
      `${L} ${verb(L, 'were', 'was')} better ${WHERE[theirEdge]}, ${l.quality} of ${l.graded} A or B to ${w.quality} of ${w.graded}${halved ? '.' : `, but it didn't swing the ${contest}.`}`,
    )
  }

  // Swing holes: holes the winner won, with the loser's worst shot there (up to 3, latest first).
  const swings: string[] = []
  if (!halved) {
    const winnerSide = iWon ? 'me' : 'them'
    const margin = (h: (typeof standing.holes)[number]) => Math.abs((h.mine ?? 0) - h.myStroke - ((h.theirs ?? 0) - h.theirStroke))
    const wonHoles = standing.holes.filter((h) => h.winner === winnerSide).reverse()
    if (opts.swingOrder === 'margin') wonHoles.sort((a, b) => margin(b) - margin(a))
    for (const h of wonHoles) {
      const loserRound = L === 'You' ? mine : theirs
      const loserHole = loserRound.holes.find((x) => x.number === h.number)
      const bad = worstShot(loserHole)
      const wScore = iWon ? h.mine : h.theirs
      const lScore = iWon ? h.theirs : h.mine
      const ws = iWon ? h.myStroke : h.theirStroke
      const ls = iWon ? h.theirStroke : h.myStroke
      const net = (gross: number | undefined, k: number) => (k > 0 && gross !== undefined ? `${gross} (net ${gross - k})` : `${gross}`)
      const wStroke = ws > 0 ? ' with a stroke' : ''
      const what = bad ? `${cap(poss(L))} ${bad.grade} ${SHOT[bad.category]}` : `${L} ${verb(L, 'made', 'made')} ${lScore}`
      swings.push(`Hole ${h.number}: ${what}${bad ? ` led to ${aScore(lScore)}` : ''}; ${W === 'You' ? 'you' : W} won it${wStroke}, ${net(wScore, ws)} to ${net(lScore, ls)}.`)
      if (swings.length === 3) break
    }
  }

  return { headline, lines: lines.slice(0, 4), swings }
}

/** Gross score over the match holes, for the card's header. */
export const matchGross = (r: Pick<Round, 'holes'>, holes: number[]) =>
  r.holes.filter((h) => holes.includes(h.number)).reduce((n, h) => n + holeScore(h), 0)
