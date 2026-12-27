/**
 * Practice: what to work on, from the last few rounds. Built only from the golfer's own grades and
 * miss reasons. The app does not calculate strokes lost, so areas are ranked by poor shots, with a
 * D counting double, the same way the round recap finds the biggest leak.
 */
import { DRILLS, OTHERS, ROUTINES, TEST, type Drill, type Pattern, type PracticeArea } from './drills'
import { shots } from './holeLogic'
import { newId } from './ids'
import { computeRoundStats, fullRounds, playedHoles, segment, type SegmentStats } from './stats'
import type { Miss, Round, ShotEvent } from './types'

/** Rounds looked at, and the fewest needed for an early read. */
export const WINDOW = 5
export const MIN_ROUNDS = 3
/** Rounds needed after starting a plan before saying whether it's working. */
export const VERDICT_ROUNDS = 3
/** Fewest graded shots over the window before an area can be recommended. */
const MIN_SHOTS = 8
/** A miss pattern needs this many shots, and this share of the reasons given, to pick the drills. */
const MIN_PATTERN = 4
const PATTERN_SHARE = 0.3

const AREAS: PracticeArea[] = ['T', 'A', 'S', 'P']

export interface PatternFinding {
  pattern: Pattern
  /** C/D shots with this miss, out of all C/D shots with a reason. */
  count: number
  withReason: number
  /** For direction: the side, when most go one way. */
  side?: 'left' | 'right'
}

export interface AreaFinding {
  area: PracticeArea
  stats: SegmentStats
  poor: number
  weight: number
  threePutts: number
  finding: PatternFinding
}

export interface Recommendation {
  roundIds: string[]
  /** True under 5 rounds: say it's an early read. */
  early: boolean
  areas: AreaFinding[]
  focus: AreaFinding
  runnerUp: AreaFinding | null
}

/** One time the golfer did the routine. */
export interface PracticeSession {
  id: string
  at: string
  minutes: 30 | 60
}

/** Drills the golfer swapped: the routine's own drill id, and the one to do instead. */
export type Swaps = Record<string, string>

/** A focus the golfer has started practicing. It stays put until they build a new one. */
export interface PracticePlan {
  id: string
  startedAt: string
  updatedAt: string
  endedAt: string | null
  area: PracticeArea
  pattern: Pattern
  runnerUpArea: PracticeArea | null
  runnerUpPattern: Pattern | null
  /** The rounds it was built from: the "before" in "is it working?". */
  baselineRoundIds: string[]
  sessions: PracticeSession[]
  /** Missing on plans saved before drills could be swapped. */
  swaps?: Swaps
}

const PATTERN_OF: Partial<Record<Miss, Pattern>> = {
  L: 'direction',
  R: 'direction',
  S: 'short',
  O: 'long',
  F: 'contact',
  T: 'contact',
  M: 'decision',
}

const isPoor = (s: ShotEvent) => s.grade === 'C' || s.grade === 'D'
const areaShots = (rounds: Round[], area: PracticeArea) =>
  rounds.flatMap((r) => playedHoles(r).flatMap((h) => shots(h.events))).filter((s) => s.category === area)
const countThreePutts = (rounds: Round[]) => rounds.reduce((n, r) => n + computeRoundStats(r).threePutts, 0)

/** The miss that stands out among an area's C and D shots, or 'general' when none clearly does. */
export function findPattern(list: ShotEvent[]): PatternFinding {
  // "Unknown" isn't a reason, so it doesn't count as one.
  const reasons = list.filter(isPoor).flatMap((s) => (s.miss && s.miss !== 'U' ? [s.miss] : []))
  const counts = new Map<Pattern, number>()
  for (const m of reasons) {
    const p = PATTERN_OF[m]
    if (p) counts.set(p, (counts.get(p) ?? 0) + 1)
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1])
  const [top, next] = ranked
  const none: PatternFinding = { pattern: 'general', count: 0, withReason: reasons.length }
  if (!top || top[1] < MIN_PATTERN || top[1] < reasons.length * PATTERN_SHARE || top[1] === next?.[1]) return none
  const out: PatternFinding = { pattern: top[0], count: top[1], withReason: reasons.length }
  if (top[0] === 'direction') {
    const left = reasons.filter((m) => m === 'L').length
    if (left * 3 >= top[1] * 2) out.side = 'left'
    else if (left * 3 <= top[1]) out.side = 'right'
  }
  return out
}

function readArea(rounds: Round[], area: PracticeArea): AreaFinding {
  const list = areaShots(rounds, area)
  const stats = segment(list)
  const threePutts = area === 'P' ? countThreePutts(rounds) : 0
  const graded = stats.grades.C + stats.grades.D * 2
  let finding = findPattern(list)
  // A three-putt weighs as much as a D even when each putt was graded kindly. Taking the larger of the
  // two, not the sum, avoids counting a poor lag twice.
  const fromThreePutts = threePutts * 2 > graded
  if (fromThreePutts && finding.pattern === 'general') finding = { ...finding, pattern: 'lag' }
  return {
    area,
    stats,
    poor: stats.grades.C + stats.grades.D,
    weight: Math.max(graded, threePutts * 2),
    threePutts,
    finding,
  }
}

/** What to work on now, or null with too few rounds or nothing graded C or D. */
export function recommend(rounds: Round[]): Recommendation | null {
  const full = fullRounds(rounds)
  if (full.length < MIN_ROUNDS) return null
  const recent = full.slice(-WINDOW)
  const areas = AREAS.map((a) => readArea(recent, a)).sort((a, b) => b.weight - a.weight || b.poor - a.poor)
  const [focus, runnerUp] = areas.filter((a) => a.weight > 0 && a.stats.graded >= MIN_SHOTS)
  if (!focus) return null
  return { roundIds: recent.map((r) => r.id), early: recent.length < WINDOW, areas, focus, runnerUp: runnerUp ?? null }
}

export interface RoutineStep {
  drill: Drill
  minutes: number
  /** The drill the routine picked, when the golfer swapped it for this one. */
  original?: Drill
  /** Drills to offer instead, closest match first. Empty for a test, which can't be swapped. */
  others: Drill[]
}
export interface Routine {
  focus: RoutineStep[]
  runnerUp: RoutineStep[]
  /** Balls to buy at the range. Short game and putting drills happen at the green, with your own. */
  rangeBalls: number
}

const RANGE: PracticeArea[] = ['T', 'A']

/** Ranges size buckets differently (small is usually 25-40, medium 50-80), so always show the count too. */
export const bucket = (balls: number) => (balls <= 45 ? 'small' : balls <= 85 ? 'medium' : 'large')

export type PlanFocus = Pick<PracticePlan, 'area' | 'pattern' | 'runnerUpArea' | 'runnerUpPattern' | 'swaps'>

export const planFocus = (r: Recommendation): PlanFocus => ({
  area: r.focus.area,
  pattern: r.focus.finding.pattern,
  runnerUpArea: r.runnerUp?.area ?? null,
  runnerUpPattern: r.runnerUp?.finding.pattern ?? null,
})

const routineFor = (a: PracticeArea, p: Pattern) => ROUTINES[a][p] ?? ROUTINES[a].general
const MAX_OTHERS = 3

/** 30 minutes on the focus: warm-up, main drill, test. 60 adds the runner-up's main drill and test. */
export function buildRoutine(p: PlanFocus, minutes: 30 | 60): Routine {
  const [warmUp, main] = routineFor(p.area, p.pattern)
  const runnerUpMain = minutes === 60 && p.runnerUpArea ? routineFor(p.runnerUpArea, p.runnerUpPattern ?? 'general')[1] : null
  // A swap to a drill that has since left the list falls back to the routine's own.
  const swapped = (id: string) => DRILLS[p.swaps?.[id] ?? id] ?? DRILLS[id]
  // Not on offer: drills in the routine now, and ones the golfer swapped out of it.
  const taken = new Set([warmUp, main, runnerUpMain].flatMap((id) => (id ? [id, swapped(id).id] : [])))
  const test = (area: PracticeArea, m: number): RoutineStep => ({ drill: DRILLS[TEST[area]], minutes: m, others: [] })
  const step = (id: string, m: number, area: PracticeArea, pattern: Pattern): RoutineStep => {
    const drill = swapped(id)
    const others = [...routineFor(area, pattern), ...(OTHERS[area][pattern] ?? OTHERS[area].general)]
      .filter((x) => !taken.has(x))
      .slice(0, MAX_OTHERS)
      .map((x) => DRILLS[x])
    return { drill, minutes: m, others, ...(drill.id !== id && { original: DRILLS[id] }) }
  }
  const focus = [step(warmUp, 8, p.area, p.pattern), step(main, 12, p.area, p.pattern), test(p.area, 10)]
  const runnerUp =
    runnerUpMain && p.runnerUpArea
      ? [step(runnerUpMain, 15, p.runnerUpArea, p.runnerUpPattern ?? 'general'), test(p.runnerUpArea, 15)]
      : []
  const count = (area: PracticeArea | null, steps: RoutineStep[]) =>
    area && RANGE.includes(area) ? steps.reduce((n, s) => n + s.drill.balls, 0) : 0
  return { focus, runnerUp, rangeBalls: count(p.area, focus) + count(p.runnerUpArea, runnerUp) }
}

/** Do `to` instead of the routine's own drill `from`. Swapping back to `from` clears the swap. */
export function swapDrill(swaps: Swaps | undefined, from: string, to: string): Swaps {
  const { [from]: _old, ...rest } = swaps ?? {}
  return to === from ? rest : { ...rest, [from]: to }
}

export function startPlan(focus: PlanFocus, baselineRoundIds: string[], now = new Date()): PracticePlan {
  const at = now.toISOString()
  return { id: newId(), startedAt: at, updatedAt: at, endedAt: null, ...focus, baselineRoundIds, sessions: [] }
}

/** Work on an old plan's focus again, measured against the golfer's latest rounds. */
export const restartPlan = (old: PracticePlan, rounds: Round[], now = new Date()): PracticePlan => {
  const { area, pattern, runnerUpArea, runnerUpPattern, swaps } = old
  return startPlan({ area, pattern, runnerUpArea, runnerUpPattern, ...(swaps && { swaps }) }, fullRounds(rounds).slice(-WINDOW).map((r) => r.id), now)
}

/** updatedAt always moves forward, so the newest copy wins when two devices sync. */
const touch = (p: PracticePlan, now: Date) => new Date(Math.max(now.getTime(), Date.parse(p.updatedAt) + 1)).toISOString()

export const addSession = (p: PracticePlan, minutes: 30 | 60, now = new Date()): PracticePlan => ({
  ...p,
  updatedAt: touch(p, now),
  sessions: [...p.sessions, { id: newId(), at: now.toISOString(), minutes }],
})
/** Saved by the same tap, a moment apart. */
export const sameTap = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) < 5000

/**
 * Take back a practice. When it was the plan's only one and the same tap started the plan, the plan is called
 * off too; a plan the golfer chose to start (Practice This Again) stays.
 */
export function removeSession(p: PracticePlan, id: string, now = new Date()): PracticePlan {
  const gone = p.sessions.find((s) => s.id === id)
  if (!gone) return p
  const next = { ...p, updatedAt: touch(p, now), sessions: p.sessions.filter((s) => s.id !== id) }
  return next.sessions.length === 0 && !p.endedAt && sameTap(p.startedAt, gone.at) ? endPlan(next, now) : next
}
/** How long after a practice is logged its routine still counts as the same practice. */
const OPEN_MS = 3 * 60 * 60_000

/** The practice going on now, if one was logged in the last few hours. */
export function openSession(p: PracticePlan | null, now = new Date()): PracticeSession | null {
  const last = p?.sessions.reduce<PracticeSession | null>((a, s) => (!a || s.at > a.at ? s : a), null)
  return last && now.getTime() - Date.parse(last.at) < OPEN_MS ? last : null
}

/**
 * Log this practice, or keep the one already going (so scoring three drills is one practice, not three).
 * Moving up to the 60-minute routine partway through makes it a 60-minute practice.
 */
export function logPractice(p: PracticePlan, minutes: 30 | 60, now = new Date()): { plan: PracticePlan; session: PracticeSession } {
  const open = openSession(p, now)
  if (!open) {
    const plan = addSession(p, minutes, now)
    return { plan, session: plan.sessions[plan.sessions.length - 1] }
  }
  if (minutes <= open.minutes) return { plan: p, session: open }
  const session = { ...open, minutes }
  return { plan: { ...p, updatedAt: touch(p, now), sessions: p.sessions.map((s) => (s.id === open.id ? session : s)) }, session }
}
export const swapInPlan = (p: PracticePlan, from: string, to: string, now = new Date()): PracticePlan => ({
  ...p,
  updatedAt: touch(p, now),
  swaps: swapDrill(p.swaps, from, to),
})
export const endPlan = (p: PracticePlan, now = new Date()): PracticePlan => ({ ...p, updatedAt: touch(p, now), endedAt: now.toISOString() })

/** The plan being worked on: the latest one not ended. */
export const activePlan = (plans: PracticePlan[]): PracticePlan | null =>
  plans.filter((p) => !p.endedAt).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0] ?? null

export interface PeriodRead {
  rounds: number
  graded: number
  qualityPct: number | null
  costlyPerRound: number
  /** The plan's miss per round, or three-putts per round for putting; null when the plan has no pattern. */
  patternPerRound: number | null
}
export interface Progress {
  before: PeriodRead
  since: PeriodRead
  verdict: 'too-soon' | 'better' | 'same' | 'worse'
}

function readPeriod(rounds: Round[], p: PracticePlan): PeriodRead {
  const list = areaShots(rounds, p.area)
  const st = segment(list)
  const n = rounds.length
  const per = (x: number) => (n ? x / n : 0)
  const withPattern = list.filter((s) => isPoor(s) && s.miss && PATTERN_OF[s.miss] === p.pattern).length
  return {
    rounds: n,
    graded: st.graded,
    qualityPct: st.qualityPct,
    costlyPerRound: per(st.grades.D),
    patternPerRound: p.area === 'P' ? per(countThreePutts(rounds)) : p.pattern === 'general' ? null : per(withPattern),
  }
}

/** Compares the rounds the plan was built from with the rounds played since it started, up to when it ended. */
export function progress(plan: PracticePlan, rounds: Round[]): Progress {
  const full = fullRounds(rounds)
  const base = new Set(plan.baselineRoundIds)
  // createdAt is when the round was started in the app; its date guards against old rounds imported later.
  const startDay = localDay(plan.startedAt)
  const after = full.filter((r) => !base.has(r.id) && r.createdAt > plan.startedAt && r.date >= startDay && (!plan.endedAt || r.createdAt <= plan.endedAt))
  const before = readPeriod(full.filter((r) => base.has(r.id)), plan)
  const since = readPeriod(after.slice(-WINDOW), plan)
  return { before, since, verdict: judge(plan, before, since) }
}

function localDay(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function judge(plan: PracticePlan, b: PeriodRead, s: PeriodRead): Progress['verdict'] {
  if (s.rounds < VERDICT_ROUNDS || b.qualityPct === null || s.qualityPct === null) return 'too-soon'
  // Putts are often graded kindly, so a real change in three-putts decides it first.
  if (plan.area === 'P') {
    const d = (s.patternPerRound ?? 0) - (b.patternPerRound ?? 0)
    if (d <= -1) return 'better'
    if (d >= 1) return 'worse'
  }
  // The change has to be bigger than the usual round-to-round wobble (one standard error, at least 5 points).
  const p1 = b.qualityPct / 100
  const p2 = s.qualityPct / 100
  const wobble = Math.sqrt((p1 * (1 - p1)) / b.graded + (p2 * (1 - p2)) / s.graded)
  const bar = Math.max(0.05, wobble)
  return p2 - p1 >= bar ? 'better' : p1 - p2 >= bar ? 'worse' : 'same'
}
