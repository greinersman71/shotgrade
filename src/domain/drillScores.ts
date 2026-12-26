/** Drill scores: how many good ones out of the balls hit, kept after the plan they were for has ended. */
import { DRILLS, type Drill } from './drills'
import { newId } from './ids'
import { buildRoutine, removeSession, sameTap, type PracticePlan } from './practice'

export interface DrillScore {
  id: string
  drillId: string
  at: string
  score: number
  /** The drill's ball count when it was scored, so an old score still reads right if the drill changes. */
  outOf: number
  /** The plan it was practiced for, or null for a drill done on its own. */
  planId: string | null
  /** The practice it was part of. */
  sessionId: string | null
  updatedAt: string
  /** Deleted scores are kept as a marker, so other devices drop them too. */
  deleted: boolean
}

export const newScore = (drill: Drill, score: number, planId: string | null, sessionId: string | null, now = new Date()): DrillScore => ({
  id: newId(),
  drillId: drill.id,
  at: now.toISOString(),
  score,
  outOf: drill.balls,
  planId,
  sessionId,
  updatedAt: now.toISOString(),
  deleted: false,
})

const edit = (s: DrillScore, change: Partial<DrillScore>, now: Date): DrillScore => ({
  ...s,
  ...change,
  // Always moves forward, so the newest copy wins when two devices sync.
  updatedAt: new Date(Math.max(now.getTime(), Date.parse(s.updatedAt) + 1)).toISOString(),
})
export const changeScore = (s: DrillScore, score: number, now = new Date()) => edit(s, { score }, now)
export const deleteScore = (s: DrillScore, now = new Date()) => edit(s, { deleted: true }, now)

/**
 * The plan without the practices that only a deleted score had logged. A practice goes when its first score is
 * what logged it and no scores are left; one logged with I Practiced This stays. Returns the same plan when
 * nothing changes.
 */
export function dropEmptyPractices(p: PracticePlan, all: DrillScore[], now = new Date()): PracticePlan {
  return p.sessions.reduce((plan, session) => {
    const mine = all.filter((s) => s.sessionId === session.id)
    const loggedByScore = mine.some((s) => sameTap(s.at, session.at))
    return loggedByScore && mine.every((s) => s.deleted) ? removeSession(plan, session.id, now) : plan
  }, p)
}

/** A drill's scores, oldest first. */
export const scoresFor = (all: DrillScore[], drillId: string) =>
  all.filter((s) => !s.deleted && s.drillId === drillId).sort((a, b) => a.at.localeCompare(b.at))

export const metGoal = (d: Drill, score: number) => (d.putts ? score <= d.target : score >= d.target)
/** How much better `b` is than `a`: positive is an improvement. */
export const gain = (d: Drill, a: number, b: number) => (d.putts ? a - b : b - a)
export const bestScore = (d: Drill, list: DrillScore[]) =>
  list.length ? list.reduce((best, s) => (gain(d, best, s.score) > 0 ? s.score : best), list[0].score) : null

/** Every number that can be tapped. Nine holes take at least nine putts. */
export const scoreChoices = (d: Drill) => (d.putts ? range(d.balls, d.balls * 4) : range(0, d.balls))
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

/** "Up 2 from last time. Your best yet." Null for a first score. */
export function versusLast(d: Drill, earlier: DrillScore[], score: number): string | null {
  const last = earlier[earlier.length - 1]
  if (!last) return null
  const by = gain(d, last.score, score)
  const n = Math.abs(by)
  const text =
    by === 0
      ? 'Same as last time.'
      : d.putts
        ? `${n} ${by > 0 ? 'fewer' : 'more'} than last time.`
        : `${by > 0 ? 'Up' : 'Down'} ${n} from last time.`
  return gain(d, bestScore(d, earlier)!, score) > 0 ? `${text} Your best yet.` : text
}

/** Every drill in a plan, including the ones only in its 60-minute routine. */
export function planDrills(p: PracticePlan): Drill[] {
  const r = buildRoutine(p, 60)
  return [...r.focus, ...r.runnerUp].map((s) => s.drill)
}

export interface DrillHistory {
  drill: Drill
  scores: DrillScore[]
}
/** All drills, split by whether they're in the plan now, have been scored before, or have never been scored. */
export function drillGroups(all: DrillScore[], plan: PracticePlan | null) {
  const planned = plan ? planDrills(plan) : []
  const now = new Set(planned.map((d) => d.id))
  const rows: DrillHistory[] = Object.values(DRILLS).map((drill) => ({ drill, scores: scoresFor(all, drill.id) }))
  const lastAt = (r: DrillHistory) => r.scores[r.scores.length - 1].at
  return {
    // In routine order, so the focus comes first.
    current: planned.map((drill) => ({ drill, scores: scoresFor(all, drill.id) })),
    before: rows.filter((r) => !now.has(r.drill.id) && r.scores.length).sort((a, b) => lastAt(b).localeCompare(lastAt(a))),
    never: rows.filter((r) => !now.has(r.drill.id) && !r.scores.length),
  }
}

/** First and last score on each drill practiced for a plan. */
export function planScores(all: DrillScore[], planId: string): DrillHistory[] {
  const mine = all.filter((s) => s.planId === planId)
  return Object.values(DRILLS)
    .map((drill) => ({ drill, scores: scoresFor(mine, drill.id) }))
    .filter((r) => r.scores.length)
}

/** Plans that ended after at least one practice, newest first. */
export const pastPlans = (plans: PracticePlan[]) =>
  plans.filter((p) => p.endedAt && p.sessions.length).sort((a, b) => b.endedAt!.localeCompare(a.endedAt!))
