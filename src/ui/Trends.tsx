import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../data/db'
import { trends } from '../domain/stats'
import { fmtDate, fmtPct } from './format'
import { TopBar } from './NewRound'
import type { View } from '../App'

export function Trends({ go }: { go: (v: View) => void }) {
  const rounds = useLiveQuery(() => db.rounds.toArray(), []) ?? []
  const t = trends(rounds)
  const latest = t[t.length - 1]
  return (
    <div className="page">
      <TopBar title="Trends" onBack={() => go({ name: 'home' })} />
      <p className="muted small">Finished 18-hole rounds. Rolling averages appear after 5, 10 and 20 rounds.</p>
      {latest && (
        <div className="stat-grid">
          {([5, 10, 20] as const).map((w) => (
            <div key={w} className="stat">
              <div className="muted small">Last {w}</div>
              {latest.rolling[w] ? (
                <>
                  <div className="stat-v">{latest.rolling[w]!.gross.toFixed(1)}</div>
                  <div className="muted small">
                    {fmtPct(latest.rolling[w]!.qualityPct)} quality · {latest.rolling[w]!.costly.toFixed(1)} D
                  </div>
                </>
              ) : (
                <div className="muted small">{w - t.length} more round{w - t.length === 1 ? '' : 's'}</div>
              )}
            </div>
          ))}
        </div>
      )}
      <table className="audit">
        <thead>
          <tr>
            <th>Date</th>
            <th>Score</th>
            <th>Quality</th>
            <th>D</th>
            <th>5-rd avg</th>
          </tr>
        </thead>
        <tbody>
          {[...t].reverse().map((p) => (
            <tr key={p.roundId} onClick={() => go({ name: 'report', roundId: p.roundId })}>
              <td>{fmtDate(p.date)}</td>
              <td>{p.gross}</td>
              <td>{fmtPct(p.qualityPct)}</td>
              <td>{p.costly}</td>
              <td>{p.rolling[5] ? p.rolling[5].gross.toFixed(1) : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {t.length === 0 && <p className="muted">No finished 18-hole rounds yet.</p>}
    </div>
  )
}
