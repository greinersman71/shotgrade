import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, saveRound } from '../data/db'
import { buildRound001 } from '../domain/round001'
import { computeRoundStats } from '../domain/stats'
import { BrandBlock } from './Brand'
import { fmtDate, fmtPct, fmtToPar } from './format'
import { DeleteRound } from './DeleteRound'
import type { View } from '../App'
import type { Round } from '../domain/types'
import { TopBar } from './NewRound'
import { useSession } from '../data/cloud'
import { greeting, useDisplayName } from '../data/profile'
import { tableLine } from '../domain/sgIndex'
import { fmtIndex, useIndexSummary } from './useIndex'
import { FriendRequestsLine } from './Friends'
import { ErrorBoundary } from './ErrorBoundary'
import { MatchInvitesLine } from './Match'

/** Completed rounds shown on Home; the rest are one tap away. */
const HOME_ROUNDS = 5

/** One completed round: course, date, score and grade quality. */
function RoundCard({ round: r, onOpen }: { round: Round; onOpen: () => void }) {
  const s = computeRoundStats(r)
  return (
    <button className="card" onClick={onOpen}>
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
}

/** Every completed round, newest first. */
export function AllRounds({ go }: { go: (v: View) => void }) {
  const rounds = useLiveQuery(() => db.rounds.orderBy('date').reverse().filter((r) => r.status === 'complete').toArray(), [])
  return (
    <div className="page">
      <TopBar title="All Rounds" onBack={() => go({ name: 'home' })} />
      {!rounds ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <p className="muted small">
            {rounds.length} completed {rounds.length === 1 ? 'round' : 'rounds'}, newest first.
          </p>
          {rounds.map((r) => (
            <RoundCard key={r.id} round={r} onOpen={() => go({ name: 'report', roundId: r.id, back: { name: 'rounds' } })} />
          ))}
        </>
      )}
    </div>
  )
}

export function Home({ go }: { go: (v: View) => void }) {
  const rounds = useLiveQuery(() => db.rounds.orderBy('date').reverse().toArray(), [])
  const active = rounds?.filter((r) => r.status === 'in_progress') ?? []
  const done = rounds?.filter((r) => r.status === 'complete') ?? []
  const hasPilot = rounds?.some((r) => r.id === 'round-001')
  const name = useDisplayName(useSession()?.user.id)
  const [hour] = useState(() => new Date().getHours())
  const idx = useIndexSummary()

  return (
    <div className="page">
      <BrandBlock principles={false} />
      <div className="pmi">PLAY. MEASURE. IMPROVE.</div>
      {name && <p className="greeting">{greeting(name, hour)}</p>}
      {idx && (idx.entries.length > 0 || done.length > 0) && (
        <button className="index-line" onClick={() => go({ name: 'index' })}>
          {idx.index !== null ? (
            <>
              <span>ShotGrade Index</span> <strong>{fmtIndex(idx.index)}</strong>
              <span className="muted">*</span>
              {idx.change !== null && idx.change !== 0 && (
                <span className={`index-change ${idx.change < 0 ? 'down' : 'up'}`}>
                  {idx.change < 0 ? '▼' : '▲'} {Math.abs(idx.change).toFixed(1)}
                </span>
              )}
              <span className="muted small index-unofficial">*Unofficial</span>
            </>
          ) : (
            <span>{tableLine(idx.entries.length)}</span>
          )}
          <span className="index-chev" aria-hidden="true">›</span>
        </button>
      )}

      <ErrorBoundary>
        <MatchInvitesLine go={go} />
      </ErrorBoundary>
      <FriendRequestsLine go={go} />

      <button className="btn primary big" onClick={() => go({ name: 'new' })}>
        Start a Round
      </button>

      {active.map((r) => (
        <div key={r.id} className="resume-row">
          <button className="card resume" onClick={() => go({ name: 'play', roundId: r.id })}>
            <div className="card-title">Resume: {r.course.name}</div>
            <div className="muted">
              {fmtDate(r.date)} · Hole {r.currentHole} · {computeRoundStats(r).gross} strokes so far
            </div>
          </button>
          <DeleteRound
            round={r}
            label={<TrashIcon />}
            ariaLabel={`Delete unfinished round at ${r.course.name}`}
            className="trash-btn"
          />
        </div>
      ))}

      <h2>Completed Rounds</h2>
      {done.length === 0 && <p className="muted">No completed rounds yet.</p>}
      {done.slice(0, HOME_ROUNDS).map((r) => (
        <RoundCard key={r.id} round={r} onOpen={() => go({ name: 'report', roundId: r.id })} />
      ))}
      {done.length > HOME_ROUNDS && (
        <button className="btn outline wide" onClick={() => go({ name: 'rounds' })}>
          See All Rounds ({done.length})
        </button>
      )}

      <div className="home-links">
        <button className="btn outline" onClick={() => go({ name: 'trends' })}>
          Trends
        </button>
        <button className="btn outline" onClick={() => go({ name: 'practice' })}>
          Practice
        </button>
        <button className="btn outline" onClick={() => go({ name: 'settings' })}>
          Settings
        </button>
      </div>
      {!hasPilot && rounds && (
        <div className="footer-actions">
          <button className="btn" onClick={() => saveRound(buildRound001())}>
            Add Round 001 (paper)
          </button>
        </div>
      )}
    </div>
  )
}

function TrashIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h18" />
      <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  )
}
