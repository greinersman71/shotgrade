import { useState } from 'react'
import { eventCode } from '../domain/codes'
import type { Breakdown } from '../domain/breakdown'
import { aboutFriend } from '../domain/recap'
import { fmtToPar } from './format'
import { GradeBar } from './GradeBar'
import { InfoSheet } from './InfoButton'

/** The shots behind a round stat. `name` is set on a friend's round, so the sheet speaks about them. */
export function BreakdownSheet({ breakdown, name, onClose }: { breakdown: Breakdown; name?: string; onClose: () => void }) {
  const [at, setAt] = useState(0)
  const { title, grades, lead, detail, bars, lists } = breakdown
  const t = (s: string) => (name ? aboutFriend(s, name) : s)
  const max = Math.max(1, ...bars.map((b) => b.n))
  const list = lists[at]
  return (
    <InfoSheet title={title} close="Done" onClose={onClose}>
      {grades && (
        <>
          <div className="small">
            {grades.quality} of {grades.graded} graded A or B
          </div>
          <GradeBar s={grades} />
        </>
      )}
      <p className="breakdown-lead">
        {lead && <strong>{t(lead)}</strong>} {t(detail)}
      </p>
      {bars.map((b) => (
        <div key={b.label} className="miss-bar breakdown-bar">
          <span>{b.label}</span>
          <div className="track">
            <div style={{ width: `${(100 * b.n) / max}%` }} />
          </div>
          <strong>{b.n}</strong>
        </div>
      ))}
      {(grades || lists.length > 1) && (
        <div className="filter-chips">
          {lists.map((l, i) => (
            <button key={l.label} className={i === at ? 'on' : ''} aria-pressed={i === at} onClick={() => setAt(i)}>
              {l.label}
              {grades && ` (${l.count})`}
            </button>
          ))}
        </div>
      )}
      {list && (
        <table className="audit potential-holes">
          <tbody>
            {list.rows.map(({ hole, score, why, lit }) => (
              <tr key={hole.number}>
                <td>
                  <strong>{hole.number}</strong>
                  <div className="muted small">Par {hole.par}</div>
                </td>
                <td>
                  <strong>{score}</strong> <span className="muted small">{fmtToPar(score - hole.par)}</span>
                </td>
                <td>
                  <div className="small">{why}</div>
                  <div className="codes">
                    {hole.events.map((e) => (
                      <span
                        key={e.id}
                        className={`chip sm ${e.kind === 'penalty' ? 'pen' : `g-${e.grade}`}${lit && !lit.has(e.id) ? ' faded' : ''}`}
                      >
                        {eventCode(e)}
                      </span>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </InfoSheet>
  )
}
