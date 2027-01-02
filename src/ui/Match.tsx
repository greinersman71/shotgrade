import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { View } from '../App'
import { useSession } from '../data/cloud'
import { db, deleteRound, saveRound } from '../data/db'
import {
  canAnswer,
  cancelMatch,
  type LiveMatch,
  incomingInvites,
  markScoresSent,
  opponentRound,
  refreshMatches,
  respondMatch,
  sendMatchScores,
  useLiveMatch,
  useMyMatches,
} from '../data/matches'
import { useDeviceLinkedTo } from '../data/sync'
import { strokesText, type RoundGroup } from '../domain/group'
import { ago, lastUpdate, matchHoles, matchStanding, type MatchState } from '../domain/match'
import { RGA_TEES } from '../domain/presets'
import { createRound } from '../domain/roundOps'
import type { CourseSnapshot, Round } from '../domain/types'
import { whyYouWon } from '../domain/whyWon'
import { today } from './format'
import { TopBar } from './NewRound'
import { StrokeBoardView, StrokeStrip } from './StrokeBoard'
import { fmtIndex } from './useIndex'

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))
const opponentOf = (m: MatchState, me: string | undefined) => m.players.find((p) => p.playerId !== me)
const youGet = (strokes: number) => strokesText(strokes).replace(/^(get|give|play)s/, '$1')

// ---------------------------------------------------------------------------
// Sending scores in the background
// ---------------------------------------------------------------------------

const RETRY_MS = 30_000

/**
 * While signed in on a device linked to this account, sends the hole scores of every round that's part of a live match whenever they
 * change, and keeps retrying every 30 seconds (and when signal comes back) until they get through.
 * Renders nothing.
 */
export function MatchScoreSync({ userId }: { userId: string }) {
  const linked = useDeviceLinkedTo(userId)
  const rounds = useLiveQuery(() => db.rounds.filter((r) => !!r.group?.match).toArray(), [])
  const key = JSON.stringify(rounds?.map((r) => [r.id, r.updatedAt]) ?? [])
  useEffect(() => {
    if (!linked || !rounds?.length) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const run = async () => {
      clearTimeout(timer)
      let pending = false
      for (const r of rounds) {
        try {
          await sendMatchScores(r)
        } catch (e) {
          if (/isn't live/.test(errText(e))) markScoresSent(r)
          else pending = true
        }
      }
      if (pending && !stopped) timer = setTimeout(run, RETRY_MS)
    }
    const first = setTimeout(run, 800)
    window.addEventListener('online', run)
    return () => {
      stopped = true
      clearTimeout(first)
      clearTimeout(timer)
      window.removeEventListener('online', run)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, linked])
  return null
}

// ---------------------------------------------------------------------------
// Invites
// ---------------------------------------------------------------------------

/** Home: a line for each live-match invite waiting for an answer. */
export function MatchInvitesLine({ go }: { go: (v: View) => void }) {
  const userId = useSession()?.user.id
  const { rows } = useMyMatches(userId)
  const invites = incomingInvites(rows, userId)
  if (!invites.length) return null
  return (
    <>
      {invites.map((m) => (
        <button key={m.id} className="card friend-request-line" onClick={() => go({ name: 'match-invite', matchId: m.id })}>
          <span>
            <strong>{m.players[0].name}</strong> invited you to {m.format === 'stroke' ? 'live stroke play' : 'a live match'} at {m.setup.course.name}
          </span>
          <span className="index-chev" aria-hidden="true">›</span>
        </button>
      ))}
    </>
  )
}

/** Your copy of the course for the tee you're playing: the preset tee, or the host's card with your tee's numbers. */
export function courseForTee(course: CourseSnapshot, tee: { name: string; rating: number; slope: number }): CourseSnapshot {
  if (course.tee === tee.name && course.rating === tee.rating && course.slope === tee.slope) return course
  const preset = RGA_TEES.find((t) => t.name === course.name && t.tee === tee.name)
  if (preset) return preset
  const slug = tee.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  return {
    ...course,
    id: `${course.id}~${slug}`,
    tee: tee.name,
    rating: tee.rating,
    slope: tee.slope,
    yards: undefined,
    holes: course.holes.map(({ yards: _y, ...h }) => h),
  }
}

/** Build the invited golfer's own round for a game: their tee, the same holes, the group seen from their side. */
export function roundForInvite(m: MatchState, me: string): Round {
  const s = m.setup
  const mine = s.golfers[me]
  const host = m.players[0]
  const course = courseForTee(s.course, mine.tee)
  const others = m.players.filter((p) => p.playerId !== me && !p.leftAt && s.golfers[p.playerId])
  const group: RoundGroup = {
    format: m.format,
    allowance: s.allowance,
    players: [
      { id: 'me', name: mine.name, kind: 'me', index: mine.index, tee: mine.tee },
      ...others.map((p) => {
        const g = s.golfers[p.playerId]
        return { id: p.playerId, name: p.name, kind: 'friend' as const, friendId: p.playerId, index: g.index, typedIndex: g.typedIndex, tee: g.tee }
      }),
    ],
    match: { id: m.id, opponentId: host.playerId },
  }
  return { ...createRound(course, { holeCount: s.holeCount, startHole: s.startHole, date: today() }), group }
}

export function MatchInvite({ matchId, go }: { matchId: string; go: (v: View) => void }) {
  const userId = useSession()?.user.id
  const { match, error } = useLiveMatch(matchId)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const home = () => go({ name: 'home' })
  if (!userId) return <div className="page muted">Loading…</div>
  if (match === undefined) return <div className="page muted">{error ?? 'Loading…'}</div>
  const me = match?.players.find((p) => p.playerId === userId)
  if (!match || !me || !canAnswer(match, userId)) {
    return (
      <div className="page">
        <TopBar title="Live Match" onBack={home} />
        <p className="small">{match?.status === 'cancelled' ? 'This match was called off.' : 'This invite is no longer open.'}</p>
      </div>
    )
  }
  const host = match.players[0]
  const s = match.setup
  const holes = matchHoles(s)
  const stroke = match.format === 'stroke'

  const accept = async () => {
    setBusy(true)
    setErr(null)
    const r = roundForInvite(match, userId)
    try {
      await saveRound(r)
      await respondMatch(match.id, true, r.id)
      await refreshMatches(userId)
      go({ name: 'play', roundId: r.id })
    } catch (e) {
      await deleteRound(r.id).catch(() => {})
      setErr(errText(e))
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <TopBar title={stroke ? 'Live Stroke Play' : 'Live Match'} onBack={home} />
      <h2>{host.name} Invited You</h2>
      <div className="card">
        <div className="card-title">{s.course.name}</div>
        <div className="muted small">
          {s.holeCount === 18 ? (s.startHole === 10 ? '18 holes, starting on Hole 10' : '18 holes') : s.startHole === 1 ? 'Front nine' : 'Back nine'} · {stroke ? 'Stroke' : 'Match'} play at {s.allowance}%
          {stroke && match.status === 'active' && ' · already under way'}
        </div>
      </div>
      <table className="audit strokes-table">
        <thead>
          <tr>
            <th>Golfer</th>
            <th>Index</th>
            <th>Tee</th>
            <th>Strokes</th>
          </tr>
        </thead>
        <tbody>
          {match.players.filter((p) => !p.leftAt).map((p) => {
            const g = s.golfers[p.playerId]
            return (
              <tr key={p.playerId}>
                <td>{p.playerId === userId ? 'You' : p.name}</td>
                <td>
                  {fmtIndex(g.index)}
                  {g.typedIndex && <span className="muted small"> typed</span>}
                </td>
                <td>{g.tee.name}</td>
                <td>{p.playerId === userId ? youGet(p.strokes) : strokesText(p.strokes)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {stroke ? (
        <p className="muted small">
          You each grade your own shots as usual. When you finish a hole, its score goes to the leaderboard on every phone; with no
          signal it waits and goes when you have some. Lowest net total wins. Accepting shares this round's grades with the others in
          the game for the card after the round.
        </p>
      ) : (
        <p className="muted small">
          You each grade your own shots as usual. When you finish a hole, its score goes to the match scoreboard on both phones; with
          no signal it waits and goes when you have some. Accepting shares this round's grades with {host.name} for the Why You Won card
          after the match. {holes.some((h) => !h.strokeIndex) && 'This course has no hole handicaps, so holes are compared on gross score.'}
        </p>
      )}
      {err && <p className="error small">{err}</p>}
      <div className="row-between">
        <button
          className="btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await respondMatch(match.id, false, null)
              await refreshMatches(userId)
              home()
            } catch (e) {
              setErr(errText(e))
              setBusy(false)
            }
          }}
        >
          Decline
        </button>
        <button className="btn primary" disabled={busy} onClick={accept}>
          Accept and Tee Off
        </button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Scoreboard
// ---------------------------------------------------------------------------

/** The small match line on the hole screen; tap for the full scoreboard. */
export function MatchStrip({ round, live, go }: { round: Round; live: LiveMatch; go: (v: View) => void }) {
  const userId = useSession()?.user.id
  const matchId = round.group?.match?.id
  const { match, loadedAt, error } = live
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])
  if (!matchId || !userId) return null
  const open = () => go({ name: 'match', matchId, roundId: round.id })
  if (!match) {
    return (
      <button className="match-strip muted small" onClick={open}>
        {error ? 'Live match: no signal. Your scores will send when you have some.' : 'Live match: loading…'}
      </button>
    )
  }
  const stale = loadedAt !== null && Date.now() - loadedAt > 3 * 60_000
  if (match.format === 'stroke') return <StrokeStrip match={match} userId={userId} stale={stale} open={open} />
  const opp = opponentOf(match, userId)
  if (match.status === 'cancelled') return <div className="match-strip muted small">The live match with {opp?.name} was called off.</div>
  if (match.status === 'invited')
    return (
      <button className="match-strip small" onClick={open}>
        Waiting for {opp?.name} to accept the match ›
      </button>
    )
  const st = matchStanding(match, userId, opp?.name)
  const theirs = opp ? lastUpdate(match, opp.playerId) : null
  return (
    <button className={`match-strip small ${st.up > 0 ? 'up' : st.up < 0 ? 'down' : ''}`} onClick={open}>
      <span className="match-strip-text">
        <strong>{st.text}</strong>
        <span className="muted">
          {' · '}
          {theirs ? `${opp?.name} finished hole ${theirs.hole} ${ago(theirs.at)}` : `${opp?.name} hasn't sent a hole yet`}
          {stale ? ' · offline' : ''}
        </span>
      </span>
      <span className="index-chev" aria-hidden="true">›</span>
    </button>
  )
}

export function MatchView({ matchId, roundId, go }: { matchId: string; roundId?: string; go: (v: View) => void }) {
  const userId = useSession()?.user.id
  const { match, loadedAt, error, reload } = useLiveMatch(matchId)
  const myRound = useLiveQuery(
    () => (roundId ? db.rounds.get(roundId) : db.rounds.filter((r) => r.group?.match?.id === matchId).first()),
    [roundId, matchId],
  )
  const [confirmOff, setConfirmOff] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const back = () => (myRound ? go({ name: myRound.status === 'complete' ? 'report' : 'play', roundId: myRound.id }) : go({ name: 'home' }))

  if (!userId || match === undefined)
    return (
      <div className="page">
        <TopBar title="Live Match" onBack={back} />
        <p className="muted small">{error ? `No signal: ${error}` : 'Loading…'}</p>
      </div>
    )
  if (!match)
    return (
      <div className="page">
        <TopBar title="Live Match" onBack={back} />
        <p className="small">This match isn't available.</p>
      </div>
    )

  if (match.format === 'stroke')
    return (
      <div className="page match-page">
        <TopBar title="Stroke Play" onBack={back} />
        <StrokeBoardView match={match} userId={userId} myRound={myRound} stale={!!loadedAt && Date.now() - loadedAt > 3 * 60_000} reload={reload} />
      </div>
    )
  const opp = opponentOf(match, userId)!
  const me = match.players.find((p) => p.playerId === userId)!
  const st = matchStanding(match, userId, opp.name)
  const mine = lastUpdate(match, userId)
  const theirs = lastUpdate(match, opp.playerId)

  return (
    <div className="page match-page">
      <TopBar title={`Match vs. ${opp.name}`} onBack={back} />
      <section className={`match-hero ${st.up > 0 ? 'up' : st.up < 0 ? 'down' : ''}`}>
        <div className="match-status">{match.status === 'cancelled' ? 'Called off' : match.status === 'invited' ? `Waiting for ${opp.name}` : st.text}</div>
        <div className="muted small">
          Match play at {match.setup.allowance}% · You {youGet(me.strokes)}, {opp.name} {strokesText(opp.strokes)}
        </div>
        <div className="muted small">
          {theirs ? `${opp.name} sent hole ${theirs.hole} ${ago(theirs.at)}` : `${opp.name} hasn't sent a hole yet`}
          {' · '}
          {mine ? `you sent hole ${mine.hole} ${ago(mine.at)}` : "you haven't sent a hole yet"}
        </div>
        {loadedAt && Date.now() - loadedAt > 3 * 60_000 && <div className="error small">No update for a few minutes. Showing the last scores this phone got.</div>}
      </section>

      {match.status === 'active' && st.result && myRound && <WhyWonCard matchId={match.id} standing={st} mine={myRound} theirName={opp.name} />}

      <table className="audit match-table">
        <thead>
          <tr>
            <th>Hole</th>
            <th>Par</th>
            <th>You</th>
            <th>{opp.name}</th>
            <th>Match</th>
          </tr>
        </thead>
        <tbody>
          {st.holes.map((h) => (
            <tr key={h.number} className={h.winner ? `w-${h.winner}` : ''}>
              <td>{h.number}</td>
              <td>{h.par}</td>
              <td>
                {h.mine ?? '·'}
                {h.myStroke > 0 && <span className="stroke-dot" title="you get a stroke">{'•'.repeat(h.myStroke)}</span>}
              </td>
              <td>
                {h.theirs ?? '·'}
                {h.theirStroke > 0 && <span className="stroke-dot" title={`${opp.name} gets a stroke`}>{'•'.repeat(h.theirStroke)}</span>}
              </td>
              <td>
                {h.standing === undefined ? '' : h.standing === 0 ? 'AS' : h.standing > 0 ? `${h.standing} UP` : `${-h.standing} DN`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        Dots are handicap strokes. {st.grossOnly && 'This course has no hole handicaps, so holes are compared on gross score. '}
        Each golfer's score comes from their own phone; to fix one, they edit that hole in their round.
      </p>

      <button className="btn wide" onClick={reload}>
        Refresh
      </button>
      {match.status !== 'cancelled' && !st.result &&
        (!confirmOff ? (
          <button className="btn danger wide" onClick={() => setConfirmOff(true)}>
            Call off match
          </button>
        ) : (
          <div className="card confirm" role="alertdialog" aria-label="Call off the match?">
            <div className="card-title">Call off the match?</div>
            <p className="small">The scoreboard stops for both of you. Your round and grades stay as they are.</p>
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
                Call off
              </button>
            </div>
          </div>
        ))}
      {err && <p className="error small">{err}</p>}
    </div>
  )
}

function WhyWonCard({ matchId, standing, mine, theirName }: { matchId: string; standing: ReturnType<typeof matchStanding>; mine: Round; theirName: string }) {
  const [theirs, setTheirs] = useState<Round | null | undefined>(undefined)
  useEffect(() => {
    opponentRound(matchId).then(setTheirs, () => setTheirs(null))
  }, [matchId, standing.thru])
  const title = standing.up > 0 ? 'Why You Won' : standing.up < 0 ? `Why ${theirName} Won` : 'How It Was Halved'
  if (theirs === undefined) return null
  const card = theirs ? whyYouWon(standing, mine, theirs, theirName) : null
  return (
    <section className="why-won">
      <h2>{title}</h2>
      {!card ? (
        <p className="muted small">This appears once {theirName}'s round reaches the cloud. It usually takes a minute after they finish.</p>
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
              <h3 className="settings-sub">Holes That Swung It</h3>
              <ul className="small swing-list">
                {card.swings.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </>
          )}
          <p className="muted small">Built only from both golfers' grades and hole scores in this match.</p>
        </>
      )}
    </section>
  )
}
