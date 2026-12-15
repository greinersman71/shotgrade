import type { Category, Grade, HoleEvent, Miss, ShotEvent } from './types'
import { newId } from './ids'

const CAT = /^[TASRP]$/
const GRD = /^[ABCD]$/
const MIS = /^[LRSOFTXMU]$/

/** Shorthand used on the paper card: category + grade + optional miss, e.g. "ACL". "+1" is a penalty stroke. */
export function parseCode(code: string, at = new Date(0).toISOString()): HoleEvent {
  const c = code.trim().toUpperCase()
  const pen = /^\+(\d+)$/.exec(c)
  if (pen) return { kind: 'penalty', id: newId(), strokes: Number(pen[1]), at }
  if (c.length < 2 || c.length > 3 || !CAT.test(c[0]) || !GRD.test(c[1]) || (c[2] && !MIS.test(c[2]))) {
    throw new Error(`Invalid shot code: ${code}`)
  }
  return {
    kind: 'shot',
    id: newId(),
    category: c[0] as Category,
    grade: c[1] as Grade,
    miss: (c[2] as Miss | undefined) ?? null,
    at,
  }
}

export function parseSequence(seq: string): HoleEvent[] {
  return seq.split(/\s+/).filter(Boolean).map((c) => parseCode(c))
}

export function shotCode(s: ShotEvent): string {
  return `${s.category}${s.grade}${s.miss ?? ''}`
}

export function eventCode(e: HoleEvent): string {
  return e.kind === 'penalty' ? `+${e.strokes}` : shotCode(e)
}
