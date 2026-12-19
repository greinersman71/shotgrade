/**
 * ShotGrade Index: an unofficial estimate that follows the public World Handicap System (WHS) formula,
 * 2024 revision. Computed from the saved rounds every time it is shown; nothing here is stored.
 *
 * Phase 1 counts finished 18-hole rounds with a course rating and slope. Not included yet:
 * 9-hole and 10–17 hole rounds (expected score), soft and hard caps, and the Playing Conditions
 * Calculation (needs every golfer's scores at a course, so it is always 0 here).
 */
import type { CourseSnapshot, HoleRecord, Round } from './types'
import { holeScore } from './holeLogic'
import { presetById } from './presets'

export const MAX_INDEX = 54.0
/** Rounds needed before there is an index. */
export const MIN_ROUNDS = 3
const WINDOW = 20

/** Round half away from zero to one decimal, as WHS rounds differentials and the index. */
export function roundTenth(x: number): number {
  const r = Math.round(Math.abs(x) * 10 + 1e-9) / 10
  return x < 0 ? -r : r
}

/** Sliding table for fewer than 20 rounds: how many of the lowest differentials to average, and the adjustment. */
export function differentialsToUse(n: number): { count: number; adjustment: number } | null {
  if (n < MIN_ROUNDS) return null
  if (n === 3) return { count: 1, adjustment: -2 }
  if (n === 4) return { count: 1, adjustment: -1 }
  if (n === 5) return { count: 1, adjustment: 0 }
  if (n === 6) return { count: 2, adjustment: -1 }
  if (n <= 8) return { count: 2, adjustment: 0 }
  if (n <= 11) return { count: 3, adjustment: 0 }
  if (n <= 14) return { count: 4, adjustment: 0 }
  if (n <= 16) return { count: 5, adjustment: 0 }
  if (n <= 18) return { count: 6, adjustment: 0 }
  if (n === 19) return { count: 7, adjustment: 0 }
  return { count: 8, adjustment: 0 }
}

/** Plain-language form of the sliding table line, e.g. "Your best 8 of your last 20 rounds". */
export function tableLine(n: number): string {
  const t = differentialsToUse(Math.min(n, WINDOW))
  if (!t) return `${MIN_ROUNDS - n} more round${MIN_ROUNDS - n === 1 ? '' : 's'} to your ShotGrade Index`
  const of = n >= WINDOW ? `your last ${WINDOW}` : `${n}`
  const adj = t.adjustment ? `, minus ${Math.abs(t.adjustment).toFixed(1)} while you have only ${n}` : ''
  return `Your best ${t.count === 1 ? 'round' : t.count} of ${of} rounds${adj}`
}

export const coursePar = (c: Pick<CourseSnapshot, 'holes'>, holes?: number[]): number =>
  c.holes.filter((h) => !holes || holes.includes(h.number)).reduce((n, h) => n + h.par, 0)

/** WHS Course Handicap, rounded to a whole number. Negative means a plus handicap (strokes given back). */
export function courseHandicap(index: number, slope: number, rating: number, par: number): number {
  const raw = (index * slope) / 113 + (rating - par)
  return raw < 0 ? -Math.round(-raw) : Math.round(raw)
}

/** Handicap strokes received on a hole with this stroke index (1 = hardest). Plus handicaps give strokes back on the easiest holes. */
export function strokesOnHole(ch: number, strokeIndex: number): number {
  if (ch >= 0) return Math.floor(ch / 18) + (strokeIndex <= ch % 18 ? 1 : 0)
  const back = -ch
  return 0 - (Math.floor(back / 18) + (strokeIndex > 18 - (back % 18) ? 1 : 0)) || 0
}

export type Ineligible = 'unfinished' | 'nine-holes' | 'no-rating'

export const INELIGIBLE_TEXT: Record<Ineligible, string> = {
  unfinished: 'Not finished, so it doesn’t count.',
  'nine-holes': '9-hole rounds will count in a later update.',
  'no-rating': 'This course has no rating and slope, so it can’t count yet.',
}

export function ineligibility(r: Round): Ineligible | null {
  if (r.status !== 'complete') return 'unfinished'
  if (r.holeCount !== 18) return 'nine-holes'
  if (r.holes.length < 18 || r.holes.some((h) => h.events.length === 0)) return 'unfinished'
  if (!r.course.rating || !r.course.slope) return 'no-rating'
  return null
}

/** A full set of stroke indexes 1..18, one per hole number, or null. */
function fullStrokeIndex(c: Pick<CourseSnapshot, 'holes'> | undefined): Map<number, number> | null {
  if (!c) return null
  const m = new Map<number, number>()
  for (const h of c.holes) if (h.strokeIndex) m.set(h.number, h.strokeIndex)
  if (m.size < 18) return null
  const seen = new Set(m.values())
  if (seen.size !== 18 || [...seen].some((v) => v < 1 || v > 18)) return null
  return m
}

/**
 * Stroke index for a round: its own snapshot first, then the preset or saved course with the same id
 * (for hole handicaps added after the round was played).
 */
export function strokeIndexFor(r: Round, saved: Map<string, CourseSnapshot>): Map<number, number> | null {
  return fullStrokeIndex(r.course) ?? fullStrokeIndex(presetById(r.course.id)) ?? fullStrokeIndex(saved.get(r.course.id))
}

export interface HoleCap {
  hole: number
  score: number
  counted: number
}

export interface Adjusted {
  gross: number
  adjusted: number
  capped: HoleCap[]
  /** No stroke index for this course: every hole got the same, slightly generous allowance. */
  estimatedCaps: boolean
  /** Course Handicap used for the caps; null before there is an index (caps are then par + 5). */
  courseHandicap: number | null
}

/**
 * Adjusted gross score: each hole capped at net double bogey (par + 2 + strokes received),
 * or at par + 5 before the golfer has an index.
 */
export function adjustedGross(r: Round, index: number | null, si: Map<number, number> | null): Adjusted {
  const holes: HoleRecord[] = [...r.holes].sort((a, b) => a.number - b.number)
  const ch =
    index === null ? null : courseHandicap(index, r.course.slope ?? 113, r.course.rating ?? coursePar(r.course), coursePar(r.course))
  const capped: HoleCap[] = []
  let gross = 0
  let adjusted = 0
  for (const h of holes) {
    const score = holeScore(h)
    let max: number
    if (ch === null) max = h.par + 5
    else if (si) max = h.par + 2 + strokesOnHole(ch, si.get(h.number) ?? 18)
    else max = h.par + 2 + (ch > 0 ? Math.ceil(ch / 18) : 0)
    const counted = Math.min(score, max)
    if (counted < score) capped.push({ hole: h.number, score, counted })
    gross += score
    adjusted += counted
  }
  return { gross, adjusted, capped, estimatedCaps: ch !== null && !si, courseHandicap: ch }
}

/** Score Differential = 113 / Slope × (Adjusted Gross − Course Rating − PCC), PCC always 0 here. */
export function scoreDifferential(adjusted: number, rating: number, slope: number): number {
  return roundTenth((113 / slope) * (adjusted - rating))
}

/** Index from a list of differentials (oldest first); uses the most recent 20. */
export function indexFrom(diffs: number[]): number | null {
  const recent = diffs.slice(-WINDOW)
  const t = differentialsToUse(recent.length)
  if (!t) return null
  const low = [...recent].sort((a, b) => a - b).slice(0, t.count)
  const avg = low.reduce((n, d) => n + d, 0) / t.count
  return Math.min(MAX_INDEX, roundTenth(avg + t.adjustment))
}

export interface RoundEntry {
  roundId: string
  date: string
  courseName: string
  tee: string
  rating: number
  slope: number
  gross: number
  adjusted: number
  capped: HoleCap[]
  estimatedCaps: boolean
  differential: number
  /** Differential after any exceptional-score reductions; this is the value the index uses. */
  usedDifferential: number
  /** Index before this round, which set the hole caps. */
  indexBefore: number | null
  /** Reduction triggered by this round (−1 or −2), when exceptional. */
  exceptional: number
  /** Among the most recent 20. */
  recent: boolean
  /** One of the lowest differentials the current index averages. */
  counts: boolean
  indexAfter: number | null
}

export interface ExcludedRound {
  roundId: string
  date: string
  courseName: string
  reason: Ineligible
}

export interface IndexSummary {
  index: number | null
  /** Change since the index before the latest round, when both exist. */
  change: number | null
  /** Rounds that went into the calculation, oldest first. */
  entries: RoundEntry[]
  excluded: ExcludedRound[]
  /** Rounds that still need hole handicaps for exact caps. */
  needsHoleHandicaps: { courseId: string; courseName: string; tee: string }[]
}

const chrono = (a: Round, b: Round) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)

export function computeIndex(rounds: Round[], savedCourses: CourseSnapshot[] = []): IndexSummary {
  const saved = new Map(savedCourses.map((c) => [c.id, c]))
  const excluded: ExcludedRound[] = []
  const eligible: Round[] = []
  for (const r of [...rounds].sort(chrono)) {
    const why = ineligibility(r)
    if (why === 'unfinished' && r.status !== 'complete') continue // in-progress rounds aren't listed
    if (why) excluded.push({ roundId: r.id, date: r.date, courseName: r.course.name, reason: why })
    else eligible.push(r)
  }

  const entries: RoundEntry[] = []
  const used: number[] = []
  let index: number | null = null
  const needs = new Map<string, { courseId: string; courseName: string; tee: string }>()
  for (const r of eligible) {
    const si = strokeIndexFor(r, saved)
    const adj = adjustedGross(r, index, si)
    if (!si) needs.set(r.course.id, { courseId: r.course.id, courseName: r.course.name, tee: r.course.tee })
    const differential = scoreDifferential(adj.adjusted, r.course.rating!, r.course.slope!)
    // Exceptional score: 7.0–9.9 below the index takes 1.0 off; 10.0 or more takes 2.0.
    // The reduction applies to this differential and the 19 before it.
    let exceptional = 0
    if (index !== null) {
      const below = roundTenth(index - differential)
      if (below >= 10) exceptional = -2
      else if (below >= 7) exceptional = -1
    }
    used.push(differential)
    if (exceptional) {
      for (let i = Math.max(0, used.length - WINDOW); i < used.length; i++) used[i] = roundTenth(used[i] + exceptional)
      for (let i = Math.max(0, entries.length - (WINDOW - 1)); i < entries.length; i++)
        entries[i].usedDifferential = used[i]
    }
    const before = index
    index = indexFrom(used)
    entries.push({
      roundId: r.id,
      date: r.date,
      courseName: r.course.name,
      tee: r.course.tee,
      rating: r.course.rating!,
      slope: r.course.slope!,
      gross: adj.gross,
      adjusted: adj.adjusted,
      capped: adj.capped,
      estimatedCaps: adj.estimatedCaps,
      differential,
      usedDifferential: used[used.length - 1],
      indexBefore: before,
      exceptional,
      recent: false,
      counts: false,
      indexAfter: index,
    })
  }

  // Mark the most recent 20 and the lowest ones among them that the index averages.
  const recent = entries.slice(-WINDOW)
  for (const e of recent) e.recent = true
  const t = differentialsToUse(recent.length)
  if (t) {
    const ranked = recent
      .map((e, i) => ({ e, i }))
      .sort((a, b) => a.e.usedDifferential - b.e.usedDifferential || b.i - a.i)
    for (const { e } of ranked.slice(0, t.count)) e.counts = true
  }

  const last = entries[entries.length - 1]
  const change =
    last && last.indexAfter !== null && last.indexBefore !== null ? roundTenth(last.indexAfter - last.indexBefore) : null
  return { index, change, entries, excluded, needsHoleHandicaps: [...needs.values()] }
}

/**
 * Highest differential the next round could have and still lower the index (ignoring any
 * exceptional-score reduction), or null when there is no index yet.
 */
export function differentialToLower(summary: IndexSummary): number | null {
  if (summary.index === null) return null
  const diffs = summary.entries.map((e) => e.usedDifferential)
  let best: number | null = null
  for (let d = -10; d <= 60; d = roundTenth(d + 0.1)) {
    const next = indexFrom([...diffs, d])
    if (next !== null && next < summary.index) best = d
    else break
  }
  return best
}

/** Gross score that gives this differential on a course (before hole caps), rounded down to a whole stroke. */
export function scoreForDifferential(d: number, rating: number, slope: number): number {
  return Math.floor((d * slope) / 113 + rating + 1e-9)
}

/** Checks hole handicaps typed from a scorecard: all blank, or each of 1..holes exactly once. */
export function validateHoleHandicaps(values: string[], holes: number): string | null {
  const filled = values.filter((v) => v.trim() !== '')
  if (filled.length === 0) return null
  if (filled.length < values.length) return 'Fill in every hole, or leave them all blank.'
  const nums = filled.map(Number)
  if (nums.some((n) => !Number.isInteger(n) || n < 1 || n > holes)) return `Each hole handicap is a number from 1 to ${holes}.`
  if (new Set(nums).size !== nums.length) return 'Each number can be used only once.'
  return null
}
