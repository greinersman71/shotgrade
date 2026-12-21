/**
 * Live stroke play: the strip on the hole screen, the full leaderboard, and the card after the
 * round that compares your grades with the winner's (or the runner-up's, if you won).
 */
import { useEffect, useState } from 'react'
import { cancelMatch, playerRound } from '../data/matches'
import { strokesText } from '../domain/group'
import { ago, lastUpdate, type MatchState } from '../domain/match'
import { strokeBoard, strokeDuel, toParText, type Board, type BoardRow } from '../domain/strokePlay'
import type { Round } from '../domain/types'
import { whyYouWon } from '../domain/whyWon'

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))
const pos = (r: BoardRow) => (r.position === null ? '' : `${r.tied ? 'T' : ''}${r.position}`)

function rowNote(m: MatchState, r: BoardRow, now: number): string {
  if (r.left) return 'left'
  if (r.waiting) return 'invited'
  const u = lastUpdate(m, r.playerId)
  return u ? ago(u.at, now) : 'no holes yet'
}

/** The leaderboard line on the hole screen. */
export function StrokeStrip({ match, userId, stale, open }: { match: MatchState; userId: string; stale: boolean; open: () => void }) {
  if (match.status === 'cancelled') return <div className="match-strip muted small">The live stroke play game was called off.</div>
  const b = strokeBoard(match, userId)
  const me = b.rows.find((r) => r.me)
  const others = b.rows.filter((r) => !r.me && !r.left && !r.waiting)
  const leader = b.rows.find((r) => r.position === 1)
  const lead = me?.position === 1
  return (
    <button className={`match-strip small ${lead ? 'up' : ''}`} onClick={open}>
      <span className="match-strip-text">
        <strong>{b.text}</strong>
        <span className="muted">
          {' · '}
          {!others.length
            ? 'waiting for the others to accept'
            : me && me.thru > 0
              ? `you ${toParText(me.toPar)} thru ${me.thru}${leader && !leader.me ? `, ${leader.name} ${toParText(leader.toPar)} thru ${leader.thru}` : ''}`
              : 'tap for the leaderboard'}
          {stale ? ' · offline' : ''}
        </span>
      </span>
      <span className="index-chev" aria-hidden="true">›</span>
    </button>
  )
}

/** The full leaderboard screen. */
export function StrokeBoardView({
  match,
  userId,
  myRound,
  stale,
  reload,
}: {
  match: MatchState
  userId: string
  myRound: Round | undefined
  stale: boolean
  reload: () => void
}) {
  const [confirmOff, setConfirmOff] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  const b = strokeBoard(match, userId)
  const host = match.createdBy === userId
  const shown = b.rows.filter((r) => !r.waiting || match.status !== 'cancelled')
  const cols = b.rows.filter((r) => !r.waiting)
  const status = match.status === 'cancelled' ? 'Called off' : b.text
  const me = match.players.find((p) => p.playerId === userId)

  return (
    <>
      <section className={`match-hero ${b.rows.find((r) => r.me)?.position === 1 ? 'up' : ''}`}>
        <div className="match-status">{status}</div>
        <div className="muted small">
          Stroke play at {match.setup.allowance}% · you {me ? strokesText(me.strokes).replace(/^(get|give|play)s/, '$1') : ''}
          {b.finished ? ' · final, on net totals' : ' · net to par'}
        </div>
        {stale && <div className="error small">No update for a few minutes. Showing the last scores this phone got.</div>}
      </section>

      <table className="audit leaderboard">
        <thead>
          <tr>
            <th>Pos</th>
            <th className="lb-name">Golfer</th>
            <th>Thru</th>
            <th>{b.finished ? 'Net' : 'To Par'}</th>
            <th>Gross</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.playerId} className={`${r.me ? 'lb-me' : ''} ${r.left || r.waiting ? 'muted' : ''}`}>
              <td>{pos(r)}</td>
              <td className="lb-name">
                {r.name}
                <span className="muted small"> ({r.strokes < 0 ? `+${-r.strokes}` : r.strokes})</span>
                {!b.finished && <div className="muted small">{rowNote(match, r, now)}</div>}
              </td>
              <td>{r.thru === b.holes.length ? 'F' : r.thru || '–'}</td>
              <td>
                <strong>{r.thru ? (b.finished ? r.net : toParText(r.toPar)) : '–'}</strong>
              </td>
              <td>{r.thru ? r.gross : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        Each golfer plays off {match.setup.allowance}% of their Course Handicap, shown in brackets.{' '}
        {b.grossOnly
          ? "This course has no hole handicaps, so the running board is on gross score; the final totals take off each golfer's strokes."
          : 'Lowest net total wins.'}
      </p>

      {b.finished && match.status === 'active' && myRound && <StrokeCard matchId={match.id} board={b} mine={myRound} />}

      <h3 className="settings-sub">Scorecard</h3>
      <table className="audit match-table">
        <thead>
          <tr>
            <th>Hole</th>
            <th>Par</th>
            {cols.map((r) => (
              <th key={r.playerId}>{r.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {b.holes.map((h) => (
            <tr key={h.number}>
              <td>{h.number}</td>
              <td>{h.par}</td>
              {cols.map((r) => {
                const x = r.holes.get(h.number)!
                const net = x.gross === undefined ? undefined : x.gross - x.stroke
                return (
                  <td key={r.playerId} className={net === undefined ? '' : net < h.par ? 'lb-under' : net > h.par ? 'lb-over' : ''}>
                    {x.gross ?? '·'}
                    {x.stroke > 0 && <span className="stroke-dot">{'•'.repeat(x.stroke)}</span>}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        Dots are handicap strokes; green is under par net, red over. Each golfer's score comes from their own phone; to fix one, they
        edit that hole in their round.
      </p>

      <button className="btn wide" onClick={reload}>
        Refresh
      </button>
      {match.status !== 'cancelled' &&
        !b.finished &&
        (!confirmOff ? (
          <button className="btn danger wide" onClick={() => setConfirmOff(true)}>
            {host ? 'Call off game' : 'Leave game'}
          </button>
        ) : (
          <div className="card confirm" role="alertdialog" aria-label={host ? 'Call off the game?' : 'Leave the game?'}>
            <div className="card-title">{host ? 'Call off the game?' : 'Leave the game?'}</div>
            <p className="small">
              {host
                ? 'The leaderboard stops for everyone. Your round and grades stay as they are.'
                : 'The others play on without you. Your round and grades stay as they are.'}
            </p>
            <div className="row-between">
              <button className="btn" onClick={() => setConfirmOff(false)}>
                Cancel
              </button>
              <button
                className="btn danger-solid"
                onClick={async () => {
                  try {
                    await cancelMatch(match.id)
                    setConfirmOff(false)
                    reload()
                  } catch (e) {
                    setErr(errText(e))
                  }
                }}
              >
                {host ? 'Call off' : 'Leave'}
              </button>
            </div>
          </div>
        ))}
      {err && <p className="error small">{err}</p>}
    </>
  )
}

/** After the round: your grades against the winner's, or the runner-up's if you won. */
function StrokeCard({ matchId, board, mine }: { matchId: string; board: Board; mine: Round }) {
  const me = board.rows.find((r) => r.me)
  const ranked = board.rows.filter((r) => r.position !== null && !r.me)
  const other = me?.position === 1 ? (me.tied ? ranked.find((r) => r.position === 1) : ranked[0]) : ranked.find((r) => r.position === 1)
  const [theirs, setTheirs] = useState<Round | null | undefined>(undefined)
  useEffect(() => {
    if (!other) return
    playerRound(matchId, other.playerId).then(setTheirs, () => setTheirs(null))
  }, [matchId, other?.playerId, other])
  if (!me || !other || theirs === undefined) return null
  const duel = strokeDuel(board, other.playerId)
  const card = theirs && duel ? whyYouWon(duel, mine, theirs, other.name, { contest: 'round', swingOrder: 'margin' }) : null
  const title = duel && duel.up > 0 ? `How You Beat ${other.name}` : duel && duel.up < 0 ? `Where ${other.name} Beat You` : `You and ${other.name}`
  return (
    <section className="why-won">
      <h2>{title}</h2>
      {!card ? (
        <p className="muted small">This appears once {other.name}'s round reaches the cloud. It usually takes a minute after they finish.</p>
      ) : (
        <>
          <ul className="recap">
            {card.lines.map((l) => (
              <li key={l} className="recap-item">
                {l}
              </li>
            ))}
          </ul>
          {card.swings.length > 0 && (
            <>
              <h3 className="settings-sub">Biggest Holes</h3>
              <ul className="small swing-list">
                {card.swings.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </>
          )}
          <p className="muted small">Built only from your grades and {other.name}'s, and your hole scores in this game.</p>
        </>
      )}
    </section>
  )
}
