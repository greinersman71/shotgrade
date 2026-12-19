import type { View } from '../App'
import type { Round } from '../domain/types'
import { differentialsToUse, ineligibility, INELIGIBLE_TEXT } from '../domain/sgIndex'
import { fmtDiff, useIndexSummary } from './useIndex'

/** The round's line in the Report: its adjusted score, differential, and whether it counts right now. */
export function ReportIndex({ round, go }: { round: Round; go: (v: View) => void }) {
  const s = useIndexSummary()
  if (!s || round.status !== 'complete') return null
  const here: View = { name: 'report', roundId: round.id }
  const why = ineligibility(round)
  const e = s.entries.find((x) => x.roundId === round.id)
  const recentCount = s.entries.filter((x) => x.recent).length
  const used = differentialsToUse(recentCount)?.count ?? 0

  return (
    <section className="report-index no-print">
      <div className="row-between">
        <h2>ShotGrade Index</h2>
        <button className="link" onClick={() => go({ name: 'index' })}>
          See all ›
        </button>
      </div>
      {why || !e ? (
        <>
          <p className="small">{INELIGIBLE_TEXT[why ?? 'unfinished']}</p>
          {why === 'no-rating' && (
            <button className="btn outline small-btn" onClick={() => go({ name: 'course-details', courseId: round.course.id, back: here })}>
              Add rating and slope
            </button>
          )}
        </>
      ) : (
        <>
          <p className="small">
            Adjusted score <strong>{e.adjusted}</strong> · Differential <strong>{fmtDiff(e.usedDifferential)}</strong>
            {e.usedDifferential !== e.differential && <span className="muted"> ({fmtDiff(e.differential)} before an exceptional-score reduction)</span>}
          </p>
          <p className="small">
            {e.counts ? (
              <span className="counts-pill">Counts</span>
            ) : null}{' '}
            {e.counts
              ? used === 1
                ? 'This is the round your index uses right now.'
                : `One of the ${used} rounds your index averages right now.`
              : e.recent
                ? used
                  ? `Not one of the ${used === 1 ? 'round' : `${used} rounds`} your index uses right now. It's still in your last 20.`
                  : `Your index starts after ${3 - recentCount} more round${3 - recentCount === 1 ? '' : 's'}.`
                : 'Older than your last 20 rounds, so it no longer counts.'}
          </p>
          {e.exceptional !== 0 && (
            <p className="small callout">Exceptional round: it took {Math.abs(e.exceptional).toFixed(1)} off your index.</p>
          )}
          {e.capped.map((c) => (
            <p key={c.hole} className="muted small">
              Hole {c.hole}: {c.score} counted as {c.counted} ({e.indexBefore === null ? 'par + 5 before an index' : 'net double bogey'}).
            </p>
          ))}
          {e.estimatedCaps && (
            <div className="small">
              <span className="muted">This course has no hole handicaps, so hole caps are estimated. </span>
              <button className="link" onClick={() => go({ name: 'course-details', courseId: round.course.id, back: here })}>
                Add them
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
