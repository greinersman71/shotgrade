import { useEffect, useState } from 'react'
import type { View } from '../App'
import { cloudConfigured, isEmail, useSession } from '../data/cloud'
import {
  friendRounds,
  friendSuggestions,
  refreshFriends,
  removeFriend,
  requestFriend,
  respondFriend,
  setShareLevel,
  useFriends,
  type FriendRow,
  type Suggestion,
} from '../data/friends'
import { friendName, SHARE_DETAIL, SHARE_LABEL, SHARE_LEVELS, sharesAtLeast, trustBadge, type ShareLevel } from '../domain/friends'
import { computeRoundStats } from '../domain/stats'
import type { Round } from '../domain/types'
import { fmtDate, fmtShortDate, fmtToPar, today } from './format'
import { TopBar } from './NewRound'
import { ReportBody } from './Report'
import { fmtDiff, fmtIndex } from './useIndex'

const THEY_DETAIL: Record<ShareLevel, string> = {
  index: 'Their index and how many rounds stand behind it.',
  index_rounds: 'Their index plus the scorecard of each of their last 20 rounds.',
  all_rounds: 'Their index, their last 20 scorecards, and every finished round with its shot grades.',
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** The index and its trust badge, as a friend shares it. */
export function FriendIndex({ f, big = false }: { f: FriendRow; big?: boolean }) {
  const info = f.index_info
  const badge = trustBadge(
    info ? { index: info.index ?? null, rounds: info.rounds, lastRoundDate: info.lastRoundDate ?? null } : null,
    today(),
  )
  const index = badge.level === 'none' ? null : (info?.index ?? null)
  return (
    <div className={big ? 'friend-index big' : 'friend-index'}>
      <div className={big ? 'index-big' : 'friend-index-num'}>{index === null ? '–' : fmtIndex(index)}</div>
      <div className="friend-badge-row">
        <span className={`trust-badge t-${badge.level}`}>{badge.label}</span>
        <span className="muted small">{badge.detail}</span>
      </div>
    </div>
  )
}

function NotSignedIn({ go }: { go: (v: View) => void }) {
  return (
    <div className="page">
      <TopBar title="Friends" onBack={() => go({ name: 'settings' })} />
      <p className="small">
        {cloudConfigured
          ? 'Sign in under Settings > Account to add friends and share your ShotGrade Index.'
          : "Accounts aren't switched on in this version yet."}
      </p>
    </div>
  )
}

/** Settings > Friends: requests, friends with their index, and Add a Friend. */
export function Friends({ go }: { go: (v: View) => void }) {
  const session = useSession()
  const userId = session?.user.id
  const { rows, error, reload } = useFriends(userId)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])

  useEffect(() => {
    if (!userId) return
    friendSuggestions().then(setSuggestions, () => setSuggestions([]))
  }, [userId, rows])

  if (session === undefined) return <div className="page muted">Loading…</div>
  if (!session || !userId) return <NotSignedIn go={go} />

  const run = async (f: () => Promise<string | void>) => {
    setBusy(true)
    setErr(null)
    setMsg(null)
    try {
      const m = await f()
      if (m) setMsg(m)
      await refreshFriends(userId)
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }

  const ask = (who: string, label: string) =>
    run(async () => {
      const r = await requestFriend(who)
      setEmail('')
      if (r === 'accepted') return `You and ${label} are now friends.`
      if (r === 'already') return `You and ${label} are already friends.`
      return `Request sent to ${label}. They'll see it on their Home screen.`
    })

  const incoming = rows?.filter((f) => f.incoming) ?? []
  const friends = rows?.filter((f) => f.status === 'accepted') ?? []
  const sent = rows?.filter((f) => f.status === 'pending' && !f.incoming) ?? []

  return (
    <div className="page friends">
      <TopBar title="Friends" onBack={() => go({ name: 'settings' })} />
      {error && !rows && (
        <p className="error small">
          {error}{' '}
          <button className="link" onClick={reload}>
            Try again
          </button>
        </p>
      )}
      {!rows && !error && <p className="muted">Loading…</p>}

      {incoming.length > 0 && (
        <>
          <h2>Friend Requests</h2>
          {incoming.map((f) => (
            <div key={f.friend_id} className="card confirm-ok">
              <div className="card-title">{friendName(f)}</div>
              <div className="muted small">{f.email} wants to be friends. You'll share your Index Only to start; you can change that any time.</div>
              <div className="row-between">
                <button className="btn" disabled={busy} onClick={() => run(() => respondFriend(f.friend_id, false))}>
                  Decline
                </button>
                <button
                  className="btn primary"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await respondFriend(f.friend_id, true)
                      return `You and ${friendName(f)} are now friends.`
                    })
                  }
                >
                  Accept
                </button>
              </div>
            </div>
          ))}
        </>
      )}

      {rows && (
        <>
          <h2>Your Friends</h2>
          {friends.length === 0 && <p className="muted small">No friends yet. Add one below.</p>}
          {friends.map((f) => (
            <button key={f.friend_id} className="card friend-card" onClick={() => go({ name: 'friend', friendId: f.friend_id })}>
              <div>
                <div className="card-title">{friendName(f)}</div>
                <div className="muted small">They share: {SHARE_LABEL[f.they_share ?? 'index']}</div>
              </div>
              <FriendIndex f={f} />
            </button>
          ))}

          {sent.map((f) => (
            <div key={f.friend_id} className="card friend-card">
              <div>
                <div className="card-title">{friendName(f)}</div>
                <div className="muted small">Request sent, waiting for them</div>
              </div>
              <button className="btn small-btn" disabled={busy} onClick={() => run(() => removeFriend(f.friend_id))}>
                Cancel
              </button>
            </div>
          ))}
        </>
      )}

      <h2>Add a Friend</h2>
      {suggestions.length > 0 && (
        <>
          <p className="muted small">Golfers you invited, or who invited you:</p>
          {suggestions.map((s) => (
            <div key={s.friend_id} className="card friend-card">
              <div>
                <div className="card-title">{friendName(s)}</div>
                <div className="muted small">{s.email}</div>
              </div>
              <button className="btn outline small-btn" disabled={busy} onClick={() => ask(s.email, friendName(s))}>
                Add
              </button>
            </div>
          ))}
        </>
      )}
      <form
        className="add-friend"
        onSubmit={(e) => {
          e.preventDefault()
          if (isEmail(email)) ask(email, email.trim())
        }}
      >
        <input
          type="email"
          inputMode="email"
          autoComplete="off"
          placeholder="Friend's email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <button className="btn outline" type="submit" disabled={busy || !isEmail(email)}>
          Send Request
        </button>
      </form>
      <p className="muted small">Friends must already have a ShotGrade invite. They choose what they share with you, and you choose what you share with them.</p>
      {msg && <p className="callout">{msg}</p>}
      {err && <p className="error small">{err}</p>}
    </div>
  )
}

/** One friend: their index and badge, what each of you shares, their rounds when shared. */
export function FriendView({ friendId, go }: { friendId: string; go: (v: View) => void }) {
  const session = useSession()
  const userId = session?.user.id
  const { rows, error } = useFriends(userId)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [rounds, setRounds] = useState<Round[] | null>(null)
  const [roundsErr, setRoundsErr] = useState<string | null>(null)
  const f = rows?.find((x) => x.friend_id === friendId && x.status === 'accepted')
  const theyShareAll = sharesAtLeast(f?.they_share, 'all_rounds')

  useEffect(() => {
    if (!theyShareAll) return
    friendRounds(friendId, true).then(setRounds, (e) => setRoundsErr(errText(e)))
  }, [friendId, theyShareAll])

  if (session === undefined) return <div className="page muted">Loading…</div>
  if (!session || !userId) return <NotSignedIn go={go} />
  const back = () => go({ name: 'friends' })
  if (!rows) return <div className="page muted">{error ?? 'Loading…'}</div>
  if (!f)
    return (
      <div className="page">
        <TopBar title="Friend" onBack={back} />
        <p className="small">You're no longer friends with this golfer.</p>
      </div>
    )

  const name = friendName(f)
  const entries = f.index_info?.entries ?? []

  const change = async (level: ShareLevel) => {
    if (level === f.i_share) return
    setBusy(true)
    setErr(null)
    try {
      await setShareLevel(f.friend_id, level)
      await refreshFriends(userId)
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page friend-page">
      <TopBar title={name} onBack={back} />

      <section className="index-hero">
        <FriendIndex f={f} big />
        <div className="index-label">ShotGrade Index (unofficial)</div>
        {f.index_info?.computedAt && (
          <div className="muted small">Updated {fmtDate(f.index_info.computedAt.slice(0, 10))}</div>
        )}
      </section>

      <h2>{name} Shares With You</h2>
      <p className="small">
        <strong>{SHARE_LABEL[f.they_share ?? 'index']}.</strong>{' '}
        {THEY_DETAIL[f.they_share ?? 'index']}
        {!sharesAtLeast(f.they_share, 'all_rounds') && ` ${name} can share more from their Friends screen.`}
      </p>

      {entries.length > 0 && (
        <>
          <h3 className="settings-sub">{entries.length >= 20 ? 'Their Last 20 Rounds' : `Their ${entries.length} Round${entries.length === 1 ? '' : 's'}`}</h3>
          <p className="muted small">Green rounds are the ones their index averages.</p>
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
              {[...entries].reverse().map((e, i) => (
                <tr key={`${e.date}-${i}`} className={e.counts ? 'counts' : ''}>
                  <td>{fmtShortDate(e.date)}</td>
                  <td>
                    {e.course}
                    {e.counts && <span className="counts-pill">Counts</span>}
                  </td>
                  <td>{e.gross}</td>
                  <td>{e.adjusted}</td>
                  <td>{fmtDiff(e.diff)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {theyShareAll && (
        <>
          <h3 className="settings-sub">Their Rounds</h3>
          {roundsErr && <p className="error small">{roundsErr}</p>}
          {!rounds && !roundsErr && <p className="muted small">Loading…</p>}
          {rounds?.length === 0 && <p className="muted small">No finished rounds yet.</p>}
          {rounds?.map((r) => {
            const s = computeRoundStats(r)
            return (
              <button key={r.id} className="card" onClick={() => go({ name: 'friend-round', friendId, roundId: r.id })}>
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
              </button>
            )
          })}
        </>
      )}

      <h2>You Share With {name}</h2>
      <div className="share-levels" role="radiogroup" aria-label={`What you share with ${name}`}>
        {SHARE_LEVELS.map((level) => (
          <button
            key={level}
            role="radio"
            aria-checked={f.i_share === level}
            className={`card selectable${f.i_share === level ? ' on' : ''}`}
            disabled={busy}
            onClick={() => change(level)}
          >
            <div className="card-title">{SHARE_LABEL[level]}</div>
            <div className="muted small">{SHARE_DETAIL[level]}</div>
          </button>
        ))}
      </div>
      {err && <p className="error small">{err}</p>}

      {!confirmRemove ? (
        <button className="btn danger wide" onClick={() => setConfirmRemove(true)}>
          Remove friend
        </button>
      ) : (
        <div className="card confirm" role="alertdialog" aria-label={`Remove ${name}?`}>
          <div className="card-title">Remove {name}?</div>
          <p className="small">Neither of you will see the other's index or rounds. You can add each other again later.</p>
          <div className="row-between">
            <button className="btn" onClick={() => setConfirmRemove(false)}>
              Cancel
            </button>
            <button
              className="btn danger-solid"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await removeFriend(f.friend_id)
                  await refreshFriends(userId)
                  back()
                } catch (e) {
                  setErr(errText(e))
                  setBusy(false)
                }
              }}
            >
              Remove
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/** A friend's round report, read-only. */
export function FriendRoundView({ friendId, roundId, go }: { friendId: string; roundId: string; go: (v: View) => void }) {
  const userId = useSession()?.user.id
  const { rows } = useFriends(userId)
  const [round, setRound] = useState<Round | null | undefined>(undefined)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (!userId) return
    friendRounds(friendId).then((rs) => setRound(rs.find((r) => r.id === roundId) ?? null), (e) => setErr(errText(e)))
  }, [friendId, roundId, userId])
  const f = rows?.find((x) => x.friend_id === friendId)
  const back: View = { name: 'friend', friendId }
  if (err || round === null)
    return (
      <div className="page">
        <TopBar title="Round" onBack={() => go(back)} />
        <p className="small">{err ?? "This round isn't shared with you anymore."}</p>
      </div>
    )
  if (!round || !f) return <div className="page muted">Loading…</div>
  return <ReportBody round={round} go={go} friend={{ name: friendName(f), back }} />
}

/** Home: a line for each friend request waiting for an answer. */
export function FriendRequestsLine({ go }: { go: (v: View) => void }) {
  const userId = useSession()?.user.id
  const { rows } = useFriends(userId)
  const incoming = rows?.filter((f) => f.incoming) ?? []
  if (!incoming.length) return null
  const names = incoming.map(friendName)
  const who = names.length === 1 ? names[0] : `${names.length} golfers`
  return (
    <button className="card friend-request-line" onClick={() => go({ name: 'friends' })}>
      <span>
        <strong>{who}</strong> {names.length === 1 ? 'wants' : 'want'} to be friends
      </span>
      <span className="index-chev" aria-hidden="true">›</span>
    </button>
  )
}
