/**
 * Potential Score: an estimate of the score with one mistake cleaned up on each hole where a big one hurt.
 * One stroke comes off every over-par hole that had a costly (D) shot, a penalty or a three-putt, and never
 * more than one a hole. Counting every mistake gives scores no golfer would believe (Round 001: 90 to 72).
 * It is not strokes gained or lost, which the app doesn't calculate.
 */
import { holeScore, putts, shots } from './holeLogic'
import { computeRoundStats, playedHoles } from './stats'
import type { Category, HoleRecord, Miss, Round } from './types'
import { MISS_LABEL } from './types'

/** Parts of the game that can be the priority. Recovery is left out, as in Practice: it starts with a miss somewhere else. */
export type PriorityArea = Exclude<Category, 'R'>
const AREAS: PriorityArea[] = ['T', 'A', 'S', 'P']
/** One bad hole isn't a pattern, so a priority has to show up on at least this many. */
const MIN_PRIORITY_HOLES = 2

export interface PotentialHole {
  hole: HoleRecord
  score: number
  /** What went wrong, e.g. "Costly approach and a penalty". */
  why: string
  /** Parts of the game with a D shot on this hole. */
  costly: Set<Category>
  /** Parts of the game behind a penalty: the shot played just before it. */
  penalized: Set<Category>
  threePutt: boolean
}

export interface Potential {
  gross: number
  score: number
  holes: PotentialHole[]
}

export interface Priority {
  area: PriorityArea
  /** How many of the Potential Score holes it showed up on. */
  holes: number
  /** What showed up, e.g. "Costly approaches". */
  what: string
  /** The round's numbers for this part of the game; may be empty. */
  detail: string
}

const SHOT: Record<Category, [one: string, many: string]> = {
  T: ['tee shot', 'tee shots'],
  A: ['approach', 'approaches'],
  S: ['short-game shot', 'short-game shots'],
  R: ['recovery', 'recoveries'],
  P: ['putt', 'putts'],
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

function readHole(hole: HoleRecord): PotentialHole | null {
  const score = holeScore(hole)
  if (score <= hole.par) return null
  const dCount = new Map<Category, number>()
  const penalized = new Set<Category>()
  let penalties = 0
  let last: Category | null = null
  for (const e of hole.events) {
    if (e.kind === 'penalty') {
      penalties++
      if (last) penalized.add(last)
    } else {
      last = e.category
      if (e.grade === 'D') dCount.set(e.category, (dCount.get(e.category) ?? 0) + 1)
    }
  }
  const threePutt = putts(hole) >= 3
  const why = [
    ...[...dCount].map(([c, n]) => (n === 1 ? `costly ${SHOT[c][0]}` : `${n} costly ${SHOT[c][1]}`)),
    ...(penalties === 0 ? [] : [penalties === 1 ? 'a penalty' : `${penalties} penalties`]),
    ...(threePutt ? [`${['three', 'four', 'five'][putts(hole) - 3] ?? putts(hole)}-putt`] : []),
  ]
  if (why.length === 0) return null
  return { hole, score, why: cap(list(why).replace(/^a penalty/, 'penalty')), costly: new Set(dCount.keys()), penalized, threePutt }
}

/** Null until the round is finished. */
export function potentialScore(round: Pick<Round, 'holes' | 'status'>): Potential | null {
  if (round.status !== 'complete') return null
  const played = playedHoles(round)
  if (played.length === 0) return null
  const gross = played.reduce((n, h) => n + holeScore(h), 0)
  const holes = played.map(readHole).filter((h): h is PotentialHole => h !== null)
  return { gross, score: gross - holes.length, holes }
}

const involves = (h: PotentialHole, a: PriorityArea) => h.costly.has(a) || h.penalized.has(a) || (a === 'P' && h.threePutt)

function whatShowedUp(hs: PotentialHole[], a: PriorityArea): string {
  const many = SHOT[a][1]
  if (a === 'P') {
    const three = hs.filter((h) => h.threePutt).length
    return three === hs.length ? 'Three-putts' : three === 0 ? 'Costly putts' : 'Three-putts or costly putts'
  }
  return hs.every((h) => h.costly.has(a)) ? `Costly ${many}` : `${cap(many)} that were costly or led to a penalty`
}

/** The miss recorded most often, or the two tied for it. Empty when it's a one-off or spread wider than that. */
function topMisses(round: Pick<Round, 'holes'>, a: PriorityArea): string {
  const counts = new Map<Miss, number>()
  for (const s of round.holes.flatMap((h) => shots(h.events))) {
    if (s.category === a && (s.grade === 'C' || s.grade === 'D') && s.miss && s.miss !== 'U') counts.set(s.miss, (counts.get(s.miss) ?? 0) + 1)
  }
  const most = Math.max(0, ...counts.values())
  const top = [...counts].filter(([, n]) => n === most)
  if (most < 2 || top.length > 2) return ''
  return ` Most common ${top.length === 1 ? 'miss' : 'misses'}: ${list(top.map(([m, n]) => `${MISS_LABEL[m].toLowerCase()} (${n})`))}.`
}

/** The part of the game on the most Potential Score holes. Ties go to the one with more poor shots, a D counting double. */
export function roundPriority(round: Pick<Round, 'holes' | 'status'>): Priority | null {
  const p = potentialScore(round)
  if (!p) return null
  const st = computeRoundStats(round)
  const weight = (a: PriorityArea) => st.byCategory[a].grades.C + st.byCategory[a].grades.D * 2
  const count = (a: PriorityArea) => p.holes.filter((h) => involves(h, a)).length
  const area = [...AREAS].sort((a, b) => count(b) - count(a) || weight(b) - weight(a))[0]
  const hs = p.holes.filter((h) => involves(h, area))
  if (hs.length < MIN_PRIORITY_HOLES) return null
  const g = st.byCategory[area]
  const poor = g.grades.C + g.grades.D
  const detail =
    area === 'P' && st.threePutts > 0
      ? `${st.putts} putts, with ${st.threePutts} three-putt${st.threePutts === 1 ? '' : 's'}.`
      : poor > 0
        ? `${poor} of ${g.graded} ${SHOT[area][1]} graded C or D.${topMisses(round, area)}`
        : ''
  return { area, holes: hs.length, what: whatShowedUp(hs, area), detail }
}
