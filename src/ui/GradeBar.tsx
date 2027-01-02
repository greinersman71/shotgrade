import type { SegmentStats } from '../domain/stats'
import type { Grade } from '../domain/types'

/** How many shots got each grade, as one colored bar. */
export function GradeBar({ s }: { s: SegmentStats }) {
  if (!s.graded) return <div className="bar empty" />
  return (
    <div className="bar">
      {(['A', 'B', 'C', 'D'] as Grade[]).map((g) =>
        s.grades[g] ? (
          <div key={g} className={`bar-seg g-${g}`} style={{ flexGrow: s.grades[g] }}>
            {s.grades[g]}
          </div>
        ) : null,
      )}
    </div>
  )
}
