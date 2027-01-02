import type { Category, HoleEvent, HoleRecord, Miss, MissMode, ShotEvent, Grade, YesNo } from './types'

export const shots = (events: HoleEvent[]): ShotEvent[] =>
  events.filter((e): e is ShotEvent => e.kind === 'shot')

export const penaltyStrokes = (events: HoleEvent[]): number =>
  events.reduce((n, e) => n + (e.kind === 'penalty' ? e.strokes : 0), 0)

export const holeScore = (h: Pick<HoleRecord, 'events'>): number =>
  shots(h.events).length + penaltyStrokes(h.events)

export const putts = (h: Pick<HoleRecord, 'events'>): number =>
  shots(h.events).filter((s) => s.category === 'P').length

/** Categories offered for the next shot. Tee shots are not available on par 3s. */
export function availableCategories(par: number): Category[] {
  return par === 3 ? ['A', 'S', 'R', 'P'] : ['T', 'A', 'S', 'R', 'P']
}

/** R03: context-aware default for the next shot. Always overridable. */
export function suggestCategory(par: number, events: HoleEvent[]): Category {
  const s = shots(events)
  if (s.length === 0) return par === 3 ? 'A' : 'T'
  const last = s[s.length - 1]
  switch (last.category) {
    case 'T':
    case 'R':
      return 'A'
    case 'A':
      return last.grade === 'A' || last.grade === 'B' ? 'P' : 'S'
    case 'S':
    case 'P':
      return 'P'
  }
}

/** R05: whether the miss-reason prompt should open after choosing this grade. */
export function shouldPromptMiss(mode: MissMode, grade: Grade): boolean {
  return (mode === 'prompt' || mode === 'required') && (grade === 'C' || grade === 'D')
}

export function canSkipMiss(mode: MissMode): boolean {
  return mode !== 'required'
}

/** Suggested GIR: on the green (first putt) in par-2 strokes or fewer, counting penalties. */
export function suggestGir(h: Pick<HoleRecord, 'events' | 'par'>): YesNo {
  let strokes = 0
  for (const e of h.events) {
    if (e.kind === 'penalty') {
      strokes += e.strokes
      continue
    }
    if (e.category === 'P') return strokes <= h.par - 2 ? 'yes' : 'no'
    strokes += 1
  }
  return 'unknown'
}

/** Hole stats the golfer hasn't answered yet: Fairway (par 4/5 only) and GIR. */
export function unsetHoleStats(h: Pick<HoleRecord, 'par' | 'fairway' | 'gir'>): ('Fairway' | 'GIR')[] {
  const out: ('Fairway' | 'GIR')[] = []
  if (h.par !== 3 && h.fairway === 'unknown') out.push('Fairway')
  if (h.gir === 'unknown') out.push('GIR')
  return out
}

export function missingReasons(h: Pick<HoleRecord, 'events'>): ShotEvent[] {
  return shots(h.events).filter((s) => (s.grade === 'C' || s.grade === 'D') && s.miss === null)
}

export function missNeedsPenaltyConfirm(miss: Miss | null): boolean {
  return miss === 'X'
}

/** Holes in the order they're played: as on the card, or 10-18 then 1-9 when starting on 10. */
export function inPlayOrder<T extends { number: number }>(holes: T[], startHole: 1 | 10 = 1): T[] {
  if (startHole === 1) return holes
  return [...holes.filter((h) => h.number >= startHole), ...holes.filter((h) => h.number < startHole)]
}
