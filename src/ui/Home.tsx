import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, saveRound } from '../data/db'
import { buildRound001 } from '../domain/round001'
import { computeRoundStats } from '../domain/stats'
import { BrandBlock } from './Brand'
import { fmtDate, fmtPct, fmtToPar } from './format'
import { parseRoundJson } from '../data/export'
import { DeleteRound } from './DeleteRound'
import type { View } from '../App'

export function Home({ go }: { go: (v: View) => void }) {
  const rounds = useLiveQuery(() => db.rounds.orderBy('date').reverse().toArray(), [])
  const active = rounds?.filter((r) => r.status === 'in_progress') ?? []
  const done = rounds?.filter((r) => r.status === 'complete') ?? []
  const [err, setErr] = useState<string | null>(null)
  const hasPilot = rounds?.some((r) => r.id === 'round-001')

  const importFile = async (f: File | undefined) => {
    if (!f) return
    try {
      await saveRound(parseRoundJson(await f.text()))
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="page">
      <BrandBlock />
      <div className="pmi">PLAY. MEASURE. IMPROVE.</div>

      <button className="btn primary big" onClick={() => go({ name: 'new' })}>
        Start a round
      </button>

      {active.map((r) => (
        <div key={r.id}>
          <button className="card resume" onClick={() => go({ name: 'play', roundId: r.id })}>
            <div className="card-title">Resume: {r.course.name}</div>
            <div className="muted">
              {fmtDate(r.date)} · Hole {r.currentHole} · {computeRoundStats(r).gross} strokes so far
            </div>
          </button>
          <DeleteRound round={r} label="Delete this unfinished round" className="link danger" />
        </div>
      ))}

      <h2>Rounds</h2>
      {done.length === 0 && <p className="muted">No finished rounds yet.</p>}
      {done.map((r) => {
        const s = computeRoundStats(r)
        return (
          <button key={r.id} className="card" onClick={() => go({ name: 'report', roundId: r.id })}>
            <div className="row-between">
              <div>
                <div className="card-title">{r.course.name}</div>
                <div className="muted">
                  {fmtDate(r.date)} · {r.course.tee} · {r.holeCount} holes
                </div>
              </div>
              <div className="score-pill">
                <div className="score-big">{s.gross}</div>
                <div className="muted small">{fmtToPar(s.toPar)}</div>
              </div>
            </div>
            <div className="muted small">
              Quality {fmtPct(s.overall.qualityPct)} · Costly {s.overall.grades.D}
            </div>
          </button>
        )
      })}

      {err && <p className="error small">{err}</p>}
      <div className="footer-actions">
        <button className="btn" onClick={() => go({ name: 'trends' })}>
          Trends
        </button>
        <button className="btn" onClick={() => go({ name: 'settings' })}>
          Settings
        </button>
        {!hasPilot && rounds && (
          <button className="btn" onClick={() => saveRound(buildRound001())}>
            Add Round 001 (paper)
          </button>
        )}
        <label className="btn">
          Import round
          <input type="file" accept="application/json" hidden onChange={(e) => importFile(e.target.files?.[0])} />
        </label>
      </div>
    </div>
  )
}
