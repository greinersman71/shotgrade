import type { Category, Grade, HoleRecord, Miss, Round, ShotEvent } from './types'
import { CATEGORIES, GRADES, MISSES } from './types'
import { holeScore, inPlayOrder, penaltyStrokes, putts, shots } from './holeLogic'

export type GradeCounts = Record<Grade, number>

export interface SegmentStats {
  graded: number
  grades: GradeCounts
  quality: number
  /** null when nothing graded. */
  qualityPct: number | null
}

export interface CriticalStretch {
  from: number
  to: number
  overPar: number
  costly: number
}

export interface RoundStats {
  holesPlayed: number
  gross: number
  par: number
  toPar: number
  front: { score: number; par: number } | null
  back: { score: number; par: number } | null
  overall: SegmentStats
  frontGrades: SegmentStats
  backGrades: SegmentStats
  byCategory: Record<Category, SegmentStats>
  misses: Record<Miss, number>
  poorShots: number
  poorWithReason: number
  /** Share of C/D shots with a recorded reason, null when there are none. */
  missCompletenessPct: number | null
  putts: number
  threePutts: number
  penalties: number
  fairways: { hit: number; known: number; eligible: number }
  gir: { hit: number; known: number }
  scrambling: { saved: number; chances: number }
  scoreTypes: { birdieOrBetter: number; pars: number; bogeys: number; doublesOrWorse: number }
  criticalStretches: CriticalStretch[]
}

const pct = (n: number, d: number): number | null => (d === 0 ? null : (100 * n) / d)

function emptyGrades(): GradeCounts {
  return { A: 0, B: 0, C: 0, D: 0 }
}

export function segment(list: ShotEvent[]): SegmentStats {
  const grades = emptyGrades()
  for (const s of list) grades[s.grade]++
  const quality = grades.A + grades.B
  return { graded: list.length, grades, quality, qualityPct: pct(quality, list.length) }
}

/** Holes that count toward the round: any hole with at least one event. */
export function playedHoles(round: Pick<Round, 'holes'>): HoleRecord[] {
  return round.holes.filter((h) => h.events.length > 0)
}

/**
 * Critical stretch: three or more holes played in a row, each over par and each with at least one costly (D) shot.
 * Describes a cluster; it does not claim causation.
 */
export function criticalStretches(holes: HoleRecord[], minLength = 3, startHole: 1 | 10 = 1): CriticalStretch[] {
  const out: CriticalStretch[] = []
  let run: HoleRecord[] = []
  const flush = () => {
    if (run.length >= minLength) {
      out.push({
        from: run[0].number,
        to: run[run.length - 1].number,
        overPar: run.reduce((n, h) => n + holeScore(h) - h.par, 0),
        costly: run.reduce((n, h) => n + shots(h.events).filter((s) => s.grade === 'D').length, 0),
      })
    }
    run = []
  }
  const sorted = inPlayOrder([...holes].sort((a, b) => a.number - b.number), startHole)
  const follows = (a: number, b: number) => a === b - 1 || (a === 18 && b === 1)
  for (const h of sorted) {
    const prev = run[run.length - 1]
    const flagged = holeScore(h) > h.par && shots(h.events).some((s) => s.grade === 'D')
    if (flagged && (!prev || follows(prev.number, h.number))) run.push(h)
    else {
      flush()
      if (flagged) run.push(h)
    }
  }
  flush()
  return out
}

export function computeRoundStats(round: Pick<Round, 'holes' | 'startHole'>): RoundStats {
  const holes = playedHoles(round)
  const all = holes.flatMap((h) => shots(h.events))
  const nine = (lo: number, hi: number) => holes.filter((h) => h.number >= lo && h.number <= hi)
  const frontH = nine(1, 9)
  const backH = nine(10, 18)
  const sumScore = (hs: HoleRecord[]) => hs.reduce((n, h) => n + holeScore(h), 0)
  const sumPar = (hs: HoleRecord[]) => hs.reduce((n, h) => n + h.par, 0)

  const byCategory = Object.fromEntries(
    CATEGORIES.map((c) => [c, segment(all.filter((s) => s.category === c))]),
  ) as Record<Category, SegmentStats>

  const misses = Object.fromEntries(MISSES.map((m) => [m, 0])) as Record<Miss, number>
  for (const s of all) if (s.miss) misses[s.miss]++
  const poor = all.filter((s) => s.grade === 'C' || s.grade === 'D')
  const poorWithReason = poor.filter((s) => s.miss !== null).length

  const eligibleFw = holes.filter((h) => h.par !== 3)
  const fwKnown = eligibleFw.filter((h) => h.fairway === 'yes' || h.fairway === 'no')
  const girKnown = holes.filter((h) => h.gir !== 'unknown')
  const missedGir = holes.filter((h) => h.gir === 'no')

  const st = { birdieOrBetter: 0, pars: 0, bogeys: 0, doublesOrWorse: 0 }
  for (const h of holes) {
    const d = holeScore(h) - h.par
    if (d < 0) st.birdieOrBetter++
    else if (d === 0) st.pars++
    else if (d === 1) st.bogeys++
    else st.doublesOrWorse++
  }

  const gross = sumScore(holes)
  const par = sumPar(holes)
  return {
    holesPlayed: holes.length,
    gross,
    par,
    toPar: gross - par,
    front: frontH.length ? { score: sumScore(frontH), par: sumPar(frontH) } : null,
    back: backH.length ? { score: sumScore(backH), par: sumPar(backH) } : null,
    overall: segment(all),
    frontGrades: segment(frontH.flatMap((h) => shots(h.events))),
    backGrades: segment(backH.flatMap((h) => shots(h.events))),
    byCategory,
    misses,
    poorShots: poor.length,
    poorWithReason,
    missCompletenessPct: pct(poorWithReason, poor.length),
    putts: holes.reduce((n, h) => n + putts(h), 0),
    threePutts: holes.filter((h) => putts(h) >= 3).length,
    penalties: holes.reduce((n, h) => n + penaltyStrokes(h.events), 0),
    fairways: {
      hit: fwKnown.filter((h) => h.fairway === 'yes').length,
      known: fwKnown.length,
      eligible: eligibleFw.length,
    },
    gir: { hit: girKnown.filter((h) => h.gir === 'yes').length, known: girKnown.length },
    scrambling: {
      saved: missedGir.filter((h) => holeScore(h) <= h.par).length,
      chances: missedGir.length,
    },
    scoreTypes: st,
    criticalStretches: criticalStretches(holes, 3, round.startHole),
  }
}

export interface TrendPoint {
  roundId: string
  date: string
  gross: number
  qualityPct: number | null
  costly: number
  rolling: Partial<Record<5 | 10 | 20, { gross: number; qualityPct: number | null; costly: number }>>
}

/** Finished 18-hole rounds, oldest first: the rounds Trends and Practice look at. */
export function fullRounds(rounds: Round[]): Round[] {
  return rounds
    .filter((r) => r.status === 'complete' && r.holeCount === 18)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
}

/** Rolling 5/10/20-round averages, only once enough complete 18-hole rounds exist. */
export function trends(rounds: Round[]): TrendPoint[] {
  const full = fullRounds(rounds)
  const pts = full.map((r) => {
    const s = computeRoundStats(r)
    return { roundId: r.id, date: r.date, gross: s.gross, qualityPct: s.overall.qualityPct, costly: s.overall.grades.D }
  })
  return pts.map((p, i) => {
    const rolling: TrendPoint['rolling'] = {}
    for (const w of [5, 10, 20] as const) {
      if (i + 1 < w) continue
      const win = pts.slice(i + 1 - w, i + 1)
      const q = win.filter((x) => x.qualityPct !== null)
      rolling[w] = {
        gross: win.reduce((n, x) => n + x.gross, 0) / w,
        qualityPct: q.length ? q.reduce((n, x) => n + (x.qualityPct ?? 0), 0) / q.length : null,
        costly: win.reduce((n, x) => n + x.costly, 0) / w,
      }
    }
    return { ...p, rolling }
  })
}

export { GRADES }
