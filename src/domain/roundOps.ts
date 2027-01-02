import type { Category, Conditions, CourseSnapshot, Grade, HoleEvent, HoleRecord, Miss, Round, YesNo } from './types'
import { RUBRIC_VERSION } from './types'
import { newId } from './ids'
import { inPlayOrder, suggestGir } from './holeLogic'

const now = () => new Date().toISOString()

export function createRound(
  course: CourseSnapshot,
  opts: { holeCount: 9 | 18; startHole?: 1 | 10; date: string; conditions?: Conditions },
): Round {
  const start = opts.startHole ?? 1
  const defs = course.holes.filter((h) =>
    opts.holeCount === 18 ? true : h.number >= start && h.number < start + 9,
  )
  const t = now()
  return {
    id: newId(),
    createdAt: t,
    updatedAt: t,
    date: opts.date,
    course,
    holeCount: opts.holeCount,
    ...(opts.holeCount === 18 && start === 10 ? { startHole: start } : {}),
    conditions: opts.conditions,
    rubricVersion: RUBRIC_VERSION,
    status: 'in_progress',
    currentHole: inPlayOrder(defs, start)[0].number,
    holes: defs.map((h) => ({
      number: h.number,
      par: h.par,
      events: [],
      fairway: h.par === 3 ? 'na' : 'unknown',
      gir: 'unknown',
      completed: false,
    })),
  }
}

function mapHole(r: Round, n: number, f: (h: HoleRecord) => HoleRecord): Round {
  return { ...r, updatedAt: now(), holes: r.holes.map((h) => (h.number === n ? f(h) : h)) }
}

export function addShot(r: Round, n: number, category: Category, grade: Grade, miss: Miss | null = null): Round {
  const e: HoleEvent = { kind: 'shot', id: newId(), category, grade, miss, at: now() }
  return mapHole(r, n, (h) => ({ ...h, events: [...h.events, e] }))
}

export function addPenalty(r: Round, n: number, strokes = 1): Round {
  const e: HoleEvent = { kind: 'penalty', id: newId(), strokes, at: now() }
  return mapHole(r, n, (h) => ({ ...h, events: [...h.events, e] }))
}

export function undoLast(r: Round, n: number): Round {
  return mapHole(r, n, (h) => ({ ...h, events: h.events.slice(0, -1) }))
}

export function updateEvent(r: Round, n: number, id: string, patch: Partial<HoleEvent>): Round {
  return mapHole(r, n, (h) => ({
    ...h,
    events: h.events.map((e) => (e.id === id ? ({ ...e, ...patch } as HoleEvent) : e)),
  }))
}

export function deleteEvent(r: Round, n: number, id: string): Round {
  return mapHole(r, n, (h) => ({ ...h, events: h.events.filter((e) => e.id !== id) }))
}

export function setHoleStats(r: Round, n: number, patch: { fairway?: YesNo | 'na'; gir?: YesNo }): Round {
  return mapHole(r, n, (h) => ({ ...h, ...patch }))
}

/** Opening the hole-end review pre-fills GIR from the shot sequence when it is still unknown. */
export function prefillGir(r: Round, n: number): Round {
  return mapHole(r, n, (h) => (h.gir === 'unknown' ? { ...h, gir: suggestGir(h) } : h))
}

export function completeHole(r: Round, n: number): Round {
  const done = mapHole(r, n, (h) => ({ ...h, completed: true }))
  const order = inPlayOrder(done.holes, done.startHole)
  const next = order[order.findIndex((h) => h.number === n) + 1]
  return next ? { ...done, currentHole: next.number } : done
}

/** The starting hole can change only before the first shot, and only when playing all 18. */
export const canChangeStart = (r: Round): boolean =>
  r.status === 'in_progress' && r.holeCount === 18 && r.holes.every((h) => !h.events.length && !h.completed)

/**
 * Play from hole 1 or hole 10. Before the first shot this also moves you there; once a shot is
 * recorded (a friend's phone, when the host moves the group) nothing already graded moves.
 */
export function setStartHole(r: Round, startHole: 1 | 10): Round {
  const { startHole: _, ...rest } = r
  return {
    ...rest,
    ...(startHole === 10 ? { startHole } : {}),
    currentHole: canChangeStart(r) ? startHole : r.currentHole,
    updatedAt: now(),
  }
}

export function goToHole(r: Round, n: number): Round {
  return { ...r, currentHole: n, updatedAt: now() }
}

/** A real day, not in the future. The year check catches a half-typed year such as 0026. */
export const isRoundDate = (date: string, today: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= '2000-01-01' && date <= today

/** Correct the day a round was played. Trends, Practice and the index order rounds by this date. */
export function setRoundDate(r: Round, date: string): Round {
  return { ...r, date, updatedAt: now() }
}

export function finishRound(r: Round): Round {
  return { ...r, status: 'complete', updatedAt: now() }
}
