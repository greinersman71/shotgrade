import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../data/db'
import { computeIndex, type IndexSummary } from '../domain/sgIndex'

/** The ShotGrade Index, recomputed whenever a round or course changes. Undefined while loading. */
export function useIndexSummary(): IndexSummary | undefined {
  const rounds = useLiveQuery(() => db.rounds.toArray(), [])
  const courses = useLiveQuery(() => db.courses.toArray(), [])
  if (!rounds || !courses) return undefined
  return computeIndex(rounds, courses)
}

export const fmtIndex = (n: number) => (n < 0 ? `+${(-n).toFixed(1)}` : n.toFixed(1))
export const fmtDiff = (n: number) => n.toFixed(1)
