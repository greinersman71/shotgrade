import type { View } from '../App'
import { differentialToLower, INELIGIBLE_TEXT, scoreForDifferential, tableLine, type RoundEntry } from '../domain/sgIndex'
import { fmtDate, fmtShortDate } from './format'
import { TopBar } from './NewRound'
import { IndexDisclaimer } from './IndexGuide'
import { fmtDiff, fmtIndex, useIndexSummary } from './useIndex'

export function IndexView({ go }: { go: (v: View) => void }) {
  const s = useIndexSummary()
  if (!s) return <div className="page muted">Loading…</div>
  const here: View = { name: 'index' }
  const recent = s.entries.filter((e) => e.recent).reverse()
  const older = s.entries.filter((e) => !e.recent).reverse()
  const counted = recent.length
  const lower = differentialToLower(s)
  const last = s.entries[s.entries.length - 1]
  const exceptional = recent.filter((e) => e.exceptional)

  return (
    <div className="page sg-index">
      <TopBar title="ShotGrade Index" onBack={() => go({ name: 'home' })} />

      <section className="index-hero">
        {s.index !== null ? (
          <>
            <div className="index-big">{fmtIndex(s.index)}</div>
            <div className="index-label">ShotGrade Index (unofficial)</div>
            <div className="muted small">{tableLine(s.entries.length)}</div>
          </>
        ) : (
          <>
            <div className="index-label">ShotGrade Index (unofficial)</div>
            <div className="index-progress">{tableLine(s.entries.length)}</div>
            <div className="muted small">Every finished 18-hole round counts toward it automatically.</div>
          </>
        )}
      </section>

      {exceptional.map((e) => (
        <p key={e.roundId} className="small callout">
          Includes a {Math.abs(e.exceptional).toFixed(1)} exceptional-score reduction from your {e.gross} at {e.courseName}{' '}
          on {fmtDate(e.date)}.
        </p>
      ))}

      {lower !== null && last && (
        <p className="small">
          Your next round lowers your index if its differential is <strong>{fmtDiff(lower)}</strong> or better. At{' '}
          {last.courseName} ({last.tee}) that's about <strong>{scoreForDifferential(lower, last.rating, last.slope)}</strong>{' '}
          or better.
        </p>
      )}

      {s.needsHoleHandicaps.map((c) => (
        <div key={c.courseId} className="card notice">
          <div className="small">
            <strong>
              {c.courseName} ({c.tee})
            </strong>{' '}
            has no hole handicaps, so its bad holes are capped with an estimate.
          </div>
          <button className="btn outline small-btn" onClick={() => go({ name: 'course-details', courseId: c.courseId, back: here })}>
            Add hole handicaps from your card
          </button>
        </div>
      ))}

      {counted > 0 && (
        <>
          <h2>{counted >= 20 ? 'Your Last 20 Rounds' : `Your ${counted} Round${counted === 1 ? '' : 's'}`}</h2>
          <p className="muted small">
            Green rounds are the ones your index averages. The rest still matter: a new low round replaces the highest of
            these.
          </p>
          <RoundTable rows={recent} go={go} />
          {recent.some((e) => e.usedDifferential !== e.differential) && (
            <p className="muted small">* Lowered by an exceptional-score reduction.</p>
          )}
        </>
      )}

      {(older.length > 0 || s.excluded.length > 0) && (
        <details className="index-more">
          <summary>Older and Not Counted ({older.length + s.excluded.length})</summary>
          {older.length > 0 && (
            <>
              <p className="muted small">Older than your last 20, so no longer part of your index.</p>
              <RoundTable rows={older} go={go} />
            </>
          )}
          {s.excluded.map((x) => (
            <button key={x.roundId} className="card" onClick={() => go({ name: 'report', roundId: x.roundId })}>
              <div className="small">
                <strong>{x.courseName}</strong> · {fmtDate(x.date)}
              </div>
              <div className="muted small">{INELIGIBLE_TEXT[x.reason]}</div>
            </button>
          ))}
        </details>
      )}

      <button className="btn outline wide" onClick={() => go({ name: 'index-guide', back: here })}>
        How Is This Calculated?
      </button>
      <IndexDisclaimer />
    </div>
  )
}

function RoundTable({ rows, go }: { rows: RoundEntry[]; go: (v: View) => void }) {
  return (
    <table className="audit index-table">
      <thead>
        <tr>
          <th>Date</th>
          <th>Course</th>
          <th>Score</th>
          <th>Adj.</th>
          <th>Diff.</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((e) => (
          <tr key={e.roundId} className={e.counts ? 'counts' : ''} onClick={() => go({ name: 'report', roundId: e.roundId })}>
            <td>{fmtShortDate(e.date)}</td>
            <td>
              {e.courseName}
              {e.counts && <span className="counts-pill">Counts</span>}
            </td>
            <td>{e.gross}</td>
            <td>{e.adjusted}</td>
            <td>
              {fmtDiff(e.usedDifferential)}
              {e.usedDifferential !== e.differential && <span className="muted">*</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
