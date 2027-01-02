import { useState } from 'react'
import { useSession } from '../data/cloud'
import { useFriends } from '../data/friends'
import { friendName, trustBadge } from '../domain/friends'
import { courseHandicapExact, FORMAT_INFO, GAME_FORMATS, groupStrokes, roundWhole, strokesByHole, strokesText, type GameFormat, type GroupPlayer, type PlayerTee, type RoundGroup } from '../domain/group'
import { newId } from '../domain/ids'
import { RGA_TEES } from '../domain/presets'
import { coursePar } from '../domain/sgIndex'
import type { CourseSnapshot } from '../domain/types'
import { today } from './format'
import { fmtIndex } from './useIndex'
import { teeLabel } from '../domain/courseTees'

/** The group being set up on the New Round screen (everyone but you). */
export interface GroupDraft {
  others: GroupPlayer[]
  format: GameFormat
  allowance: number
  /** Your index typed in, when you don't have a ShotGrade Index yet. */
  myIndex: string
  /** Play it as a live match with the one friend (both phones keep score). */
  live: boolean
}

export const EMPTY_DRAFT: GroupDraft = { others: [], format: 'match', allowance: FORMAT_INFO.match.allowance, myIndex: '', live: true }
export const MAX_OTHERS = 3

const teeOf = (c: CourseSnapshot): PlayerTee | null =>
  c.rating && c.slope ? { name: c.tee, rating: c.rating, slope: c.slope, par: coursePar(c) } : null

/** Tees golfers can pick at this course: every preset tee, or the tees you have saved for it. */
export function teeChoices(course: CourseSnapshot, saved: CourseSnapshot[]): PlayerTee[] {
  const same = course.source === 'preset' ? RGA_TEES.filter((t) => t.name === course.name)
    : saved.filter((c) => c.name === course.name && (c.sourceId ?? '') === (course.sourceId ?? ''))
  const all = [course, ...same.filter((c) => c.id !== course.id)]
  const out: PlayerTee[] = []
  for (const c of all) {
    const t = teeOf(c)
    if (t && !out.some((x) => x.name === t.name)) out.push(t)
  }
  return out
}

/** Parse a typed index: "12.4", or "+1.2" for a plus handicap. Null when it isn't one. */
export function parseIndex(raw: string): number | null {
  const s = raw.trim().replace(',', '.')
  if (!/^\+?\d{1,2}(\.\d)?$/.test(s)) return null
  const n = Number(s.replace('+', ''))
  const v = s.startsWith('+') ? -n : n
  return v > 54 || v < -10 ? null : v
}

/** Games shown grayed out until they're built. */
const COMING_SOON: GameFormat[] = ['skins', 'fourball']

/** Games that can be played live: match play with one friend, stroke play with one to three. */
export const canPlayLive = (d: GroupDraft) =>
  d.others.length >= 1 &&
  d.others.every((o) => o.kind === 'friend' && !!o.friendId) &&
  ((d.format === 'match' && d.others.length === 1) || d.format === 'stroke')

/** Why a group can't be played live, when it nearly can. */
export function liveBlocker(d: GroupDraft): string | null {
  if (canPlayLive(d) || !d.others.length) return null
  if (d.format !== 'match' && d.format !== 'stroke') return null
  if (d.others.some((o) => o.kind !== 'friend' || !o.friendId))
    return 'A live scoreboard needs every golfer to be a ShotGrade friend, so guests keep strokes only.'
  if (d.format === 'match') return 'A live match is one against one. For three or four golfers, pick Stroke Play.'
  return null
}

/** "Mike", "Mike and Joe", "Mike, Joe and Ace" */
export const namesText = (names: string[]) =>
  names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

/**
 * Keeps each golfer's tee in step with the chosen course: a tee of the same name takes this
 * course's numbers, an "Other" tee stays as typed, and anything else falls back to your tee.
 */
export function withCourseTees(draft: GroupDraft, tees: PlayerTee[], myTee: PlayerTee | null): GroupDraft {
  if (!myTee) return draft
  return {
    ...draft,
    others: draft.others.map((p) => ({ ...p, tee: tees.find((t) => t.name === p.tee.name) ?? (p.tee.name === 'Other' ? p.tee : myTee) })),
  }
}

/** The group to save with the round, or null when playing alone. */
export function buildGroup(draft: GroupDraft, me: { name: string; index: number | null; tee: PlayerTee | null }): RoundGroup | null {
  if (!draft.others.length || !me.tee) return null
  const myIndex = me.index ?? parseIndex(draft.myIndex)
  if (myIndex === null) return null
  return {
    format: draft.format,
    allowance: draft.allowance,
    players: [{ id: 'me', name: me.name, kind: 'me', index: myIndex, tee: me.tee }, ...draft.others],
  }
}

/** Games you can pick today. */
export const PLAYABLE: GameFormat[] = GAME_FORMATS.filter((f) => !COMING_SOON.includes(f))

/** "Mike and Tom", for the group summary and the steps. */
export const othersText = (d: GroupDraft) => namesText(d.others.map((o) => o.name))

/** The three dashes at the top of the Playing With steps. */
export function StepDots({ step, title }: { step: 1 | 2 | 3; title: string }) {
  return (
    <>
      <div className="step-dots" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <i key={n} className={n <= step ? 'on' : ''} />
        ))}
      </div>
      <div className="step-label">
        Step {step} of 3 · {title}
      </div>
    </>
  )
}

/** Strokes need a rating and slope for every golfer's tee. */
export const canSetUpGroup = (course: CourseSnapshot) => teeOf(course) !== null

/** Step 1: who you're playing with. Friends you played with last come first. */
export function WhoStep({
  course,
  myIndex,
  draft,
  onChange,
  order,
  inviteFrom,
  onJoin,
}: {
  course: CourseSnapshot
  myIndex: number | null
  draft: GroupDraft
  onChange: (d: GroupDraft) => void
  /** Puts friends in the order to show them. */
  order: <T extends { friend_id: string }>(friends: T[]) => T[]
  /** An open invite from a game that includes this friend. */
  inviteFrom: (friendId: string) => { id: string; host: string; what: string } | null
  onJoin: (matchId: string) => void
}) {
  const userId = useSession()?.user.id
  const { rows } = useFriends(userId)
  const [addingGuest, setAddingGuest] = useState(false)
  const [guestName, setGuestName] = useState('')
  const [guestIndex, setGuestIndex] = useState('')
  /** A friend without a ShotGrade Index, whose index is being typed in. */
  const [typingFor, setTypingFor] = useState<{ friendId: string; name: string } | null>(null)
  const myTee = teeOf(course)
  const set = (p: Partial<GroupDraft>) => onChange({ ...draft, ...p })

  if (!myTee) {
    return <p className="muted small">Strokes need the course rating and slope. Add them to this course to set up a group.</p>
  }

  const friends = order((rows ?? []).filter((f) => f.status === 'accepted'))
  const full = draft.others.length >= MAX_OTHERS
  const guests = draft.others.filter((o) => o.kind === 'guest')
  const remove = (id: string) => set({ others: draft.others.filter((x) => x.id !== id) })

  const addTyped = () => {
    const index = parseIndex(guestIndex)
    if (index === null) return
    const name = (typingFor?.name ?? guestName).trim().slice(0, 40)
    if (!name) return
    const player: GroupPlayer = typingFor
      ? { id: newId(), name, kind: 'friend', friendId: typingFor.friendId, index, typedIndex: true, tee: myTee }
      : { id: newId(), name, kind: 'guest', index, typedIndex: true, tee: myTee }
    set({ others: [...draft.others, player] })
    setTypingFor(null)
    setAddingGuest(false)
    setGuestName('')
    setGuestIndex('')
  }

  const typedForm = (
    <div className="card">
      <div className="card-title">{typingFor ? `Add ${typingFor.name}` : 'Add a Guest'}</div>
      <p className="muted small">
        {typingFor
          ? `${typingFor.name} doesn't have a ShotGrade Index yet. Type the index you're playing them off; it's marked "Typed in".`
          : 'For someone without ShotGrade. Their index is marked "Typed in".'}
      </p>
      <div className="other-tee">
        {!typingFor && <input placeholder="Name" value={guestName} maxLength={40} onChange={(e) => setGuestName(e.target.value)} />}
        <input inputMode="decimal" placeholder="Index, e.g. 18.5" value={guestIndex} onChange={(e) => setGuestIndex(e.target.value)} />
      </div>
      <div className="row-between">
        <button
          className="btn small-btn"
          onClick={() => {
            setTypingFor(null)
            setAddingGuest(false)
          }}
        >
          Cancel
        </button>
        <button className="btn outline small-btn" disabled={!(typingFor || guestName.trim()) || parseIndex(guestIndex) === null} onClick={addTyped}>
          Add
        </button>
      </div>
    </div>
  )

  return (
    <>
      {myIndex === null && (
        <label className="field">
          Your index (you don't have a ShotGrade Index yet)
          <input inputMode="decimal" placeholder="e.g. 14.2" value={draft.myIndex} onChange={(e) => set({ myIndex: e.target.value })} />
        </label>
      )}

      <h2>Friends</h2>
      {!userId && <p className="muted small">Sign in under Settings › Account to add friends.</p>}
      {userId && rows && friends.length === 0 && <p className="muted small">No friends yet. Add them in Settings › Friends.</p>}
      {friends.map((f) => {
        const added = draft.others.find((x) => x.friendId === f.friend_id)
        const info = f.index_info
        const badge = trustBadge(info ? { index: info.index ?? null, rounds: info.rounds, lastRoundDate: info.lastRoundDate ?? null } : null, today())
        const index = badge.level === 'none' ? null : (info?.index ?? null)
        const invite = added ? inviteFrom(f.friend_id) : null
        return (
          <div key={f.friend_id}>
            <button
              className={`card friend-card pick${added ? ' on' : ''}`}
              aria-pressed={Boolean(added)}
              disabled={!added && full}
              onClick={() => {
                if (added) return remove(added.id)
                if (index === null) {
                  setTypingFor({ friendId: f.friend_id, name: friendName(f) })
                  setGuestIndex('')
                  return
                }
                set({ others: [...draft.others, { id: newId(), name: friendName(f), kind: 'friend', friendId: f.friend_id, index, indexRounds: info?.rounds, tee: myTee }] })
              }}
            >
              <div>
                <div className="card-title">{friendName(f)}</div>
                <div className="muted small">
                  {added?.typedIndex
                    ? `Index ${fmtIndex(added.index)} · Typed in`
                    : index === null
                      ? 'No index yet: tap to type one in'
                      : `Index ${fmtIndex(index)} · ${badge.detail}`}
                </div>
              </div>
              <span className={`pick-check${added ? ' on' : ''}`}>{added ? '✓' : ''}</span>
            </button>
            {typingFor?.friendId === f.friend_id && typedForm}
            {invite && (
              <div className="card invite-note small">
                <strong>{invite.host} already invited you</strong> to {invite.what}. Join that instead, so you're all in one game?{' '}
                <button className="link small" onClick={() => onJoin(invite.id)}>
                  Join {invite.host}'s Game ›
                </button>
              </div>
            )}
          </div>
        )
      })}

      <h2>Guests</h2>
      {guests.map((g) => (
        <div key={g.id} className="card friend-card">
          <div>
            <div className="card-title">{g.name}</div>
            <div className="muted small">Index {fmtIndex(g.index)} · Typed in</div>
          </div>
          <button className="link" aria-label={`Remove ${g.name}`} onClick={() => remove(g.id)}>
            Remove
          </button>
        </div>
      ))}
      {addingGuest && !typingFor ? (
        typedForm
      ) : (
        <button className="btn outline wide" disabled={full} onClick={() => setAddingGuest(true)}>
          + Add a Guest
        </button>
      )}
      {full && <p className="muted small">That's a foursome: up to three golfers besides you.</p>}
    </>
  )
}

/** Step 2: the game, live or strokes only, and the allowance. */
export function GameStep({ draft, onChange }: { draft: GroupDraft; onChange: (d: GroupDraft) => void }) {
  const userId = useSession()?.user.id
  const [changing, setChanging] = useState(false)
  const set = (p: Partial<GroupDraft>) => onChange({ ...draft, ...p })
  const names = othersText(draft)
  const blurb = (f: GameFormat) =>
    f === 'match'
      ? draft.others.length === 1
        ? `You against ${names}, hole by hole. Low man plays off zero; the other gets the difference.`
        : 'Hole by hole. Low man plays off zero; the others get the difference.'
      : f === 'stroke'
        ? 'Lowest net total wins. Everyone plays off 95% of their Course Handicap.'
        : FORMAT_INFO[f].detail
  const live = canPlayLive(draft) && Boolean(userId)
  return (
    <>
      {PLAYABLE.map((f) => (
        <button
          key={f}
          className={`card pick${draft.format === f ? ' on' : ''}`}
          aria-pressed={draft.format === f}
          onClick={() => set({ format: f, allowance: FORMAT_INFO[f].allowance })}
        >
          <div className="card-title">
            {FORMAT_INFO[f].label}
            {userId && canPlayLive({ ...draft, format: f }) && <span className="live-tag">Live</span>}
          </div>
          <div className="muted small">{blurb(f)}</div>
        </button>
      ))}
      <p className="muted small">{namesText(COMING_SOON.map((f) => FORMAT_INFO[f].label))} are coming soon.</p>

      {live && (
        <label className="card switch-row">
          <span>
            <span className="card-title">{draft.format === 'stroke' ? 'Live Leaderboard' : 'Live Scoreboard'}</span>
            <br />
            <span className="muted small">
              {draft.live
                ? `${names} ${draft.others.length === 1 ? 'gets an invite' : 'each get an invite'} on their phone`
                : 'Off: strokes only, nobody else sees a scoreboard'}
            </span>
          </span>
          <input type="checkbox" role="switch" className="switch" checked={draft.live} onChange={(e) => set({ live: e.target.checked })} />
        </label>
      )}
      {userId && liveBlocker(draft) && <p className="muted small">{liveBlocker(draft)}</p>}

      <div className="row-between small allowance-row">
        {changing ? (
          <label className="allowance">
            Handicap allowance{' '}
            <input
              type="number"
              inputMode="numeric"
              min={50}
              max={100}
              autoFocus
              value={draft.allowance}
              onChange={(e) => set({ allowance: Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))) })}
            />
            %
          </label>
        ) : (
          <span className="muted">Handicap allowance: {draft.allowance}%</span>
        )}
        <button className="link small" onClick={() => setChanging(!changing)}>
          {changing ? 'Done' : 'Change'}
        </button>
      </div>
    </>
  )
}

/** Step 3: each golfer's tee, and the strokes that come out of it. */
export function StrokesStep({
  course,
  courseTees,
  onMyTee,
  saved,
  myName,
  myIndex,
  holeCount,
  startHole,
  draft,
  onChange,
}: {
  course: CourseSnapshot
  /** Your tee choices: this course's saved tees. */
  courseTees: CourseSnapshot[]
  onMyTee: (c: CourseSnapshot) => void
  saved: CourseSnapshot[]
  myName: string
  myIndex: number | null
  holeCount: 9 | 18
  startHole: 1 | 10
  draft: GroupDraft
  onChange: (d: GroupDraft) => void
}) {
  const [otherTee, setOtherTee] = useState<{ playerId: string; name: string; rating: string; slope: string } | null>(null)
  const tees = teeChoices(course, saved)
  const myTee = teeOf(course)
  if (!myTee) return null
  const setPlayer = (id: string, p: Partial<GroupPlayer>) => onChange({ ...draft, others: draft.others.map((x) => (x.id === id ? { ...x, ...p } : x)) })
  const group = buildGroup(draft, { name: myName, index: myIndex, tee: myTee })
  const played = course.holes.filter((h) => holeCount === 18 || (h.number >= startHole && h.number < startHole + 9))
  const ninePar = holeCount === 9 ? played.reduce((n, h) => n + h.par, 0) : undefined
  const strokes = group ? groupStrokes(group, holeCount, ninePar) : []
  const hasHcps = strokesByHole(0, played) !== null
  const holesText = (n: number) => {
    const by = strokesByHole(n, played)
    if (!by) return null
    const holes = [...by].sort((a, b) => a[0] - b[0]).filter(([, s]) => s > 0).map(([h, s]) => (s > 1 ? `${h} (${s})` : `${h}`))
    return holes.length ? `hole${holes.length > 1 ? 's' : ''} ${namesText(holes)}` : null
  }
  const myTeeRows = courseTees.filter((t) => t.rating && t.slope)

  return (
    <>
      <p className="small group-summary">
        <strong>{FORMAT_INFO[draft.format].label}</strong> with {othersText(draft)} at {course.name}, {holeCount === 18 ? (startHole === 10 ? '18 holes, starting on Hole 10' : '18 holes') : startHole === 1 ? 'front nine' : 'back nine'}
      </p>
      {group ? (
        <table className="audit strokes-table">
          <thead>
            <tr>
              <th>Golfer</th>
              <th>Tee</th>
              <th>Course Hcp</th>
              <th>Strokes</th>
            </tr>
          </thead>
          <tbody>
            {strokes.map((r) => {
              const me = r.player.kind === 'me'
              const isOther = !me && !tees.some((t) => t.name === r.player.tee.name)
              return (
                <tr key={r.player.id}>
                  <td>{me ? 'You' : r.player.name}</td>
                  <td>
                    {me ? (
                      <select
                        className="tee-select"
                        aria-label="Your tee"
                        value={course.id}
                        onChange={(e) => {
                          const t = myTeeRows.find((x) => x.id === e.target.value)
                          if (t) onMyTee(t)
                        }}
                      >
                        {(myTeeRows.length ? myTeeRows : [course]).map((t) => (
                          <option key={t.id} value={t.id}>
                            {teeLabel(t.tee)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <select
                        className="tee-select"
                        aria-label={`${r.player.name}'s tee`}
                        value={isOther ? '__other' : r.player.tee.name}
                        onChange={(e) => {
                          if (e.target.value === '__other') return setOtherTee({ playerId: r.player.id, name: r.player.name, rating: '', slope: '' })
                          const t = tees.find((x) => x.name === e.target.value)
                          if (t) setPlayer(r.player.id, { tee: t })
                        }}
                      >
                        {tees.map((t) => (
                          <option key={t.name} value={t.name}>
                            {teeLabel(t.name)}
                          </option>
                        ))}
                        <option value="__other">{isOther ? "Other" : "Other…"}</option>
                      </select>
                    )}
                  </td>
                  <td>{r.courseHandicap < 0 ? `+${-r.courseHandicap}` : r.courseHandicap}</td>
                  <td>
                    <strong>{strokesText(r.strokes)}</strong>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      ) : (
        <p className="small error">Go back a step and type your index to see strokes.</p>
      )}

      {otherTee && (
        <div className="card">
          <div className="card-title">{otherTee.name}'s Tee</div>
          <p className="muted small">Playing a tee this course doesn't list? Type its rating and slope from the scorecard.</p>
          <div className="other-tee">
            <input inputMode="decimal" placeholder="Rating, e.g. 69.1" value={otherTee.rating} onChange={(e) => setOtherTee({ ...otherTee, rating: e.target.value })} />
            <input inputMode="numeric" placeholder="Slope, e.g. 125" value={otherTee.slope} onChange={(e) => setOtherTee({ ...otherTee, slope: e.target.value })} />
          </div>
          <div className="row-between">
            <button className="btn small-btn" onClick={() => setOtherTee(null)}>
              Cancel
            </button>
            <button
              className="btn outline small-btn"
              disabled={!(Number(otherTee.rating) > 50 && Number(otherTee.slope) >= 55 && Number(otherTee.slope) <= 155)}
              onClick={() => {
                setPlayer(otherTee.playerId, { tee: { name: 'Other', rating: Number(otherTee.rating), slope: Math.round(Number(otherTee.slope)), par: myTee.par } })
                setOtherTee(null)
              }}
            >
              Set
            </button>
          </div>
        </div>
      )}

      {group && group.allowance !== 100 && (
        <p className="muted small">
          {group.allowance}% is taken from each golfer's exact Course Handicap, before rounding, as the USGA recommends
          {(() => {
            const ex = strokes
              .map((r) => ({ r, exact: courseHandicapExact(r.player.index, r.player.tee, holeCount, ninePar) }))
              .find(({ r }) => r.playingHandicap !== roundWhole((r.courseHandicap * group.allowance) / 100))
            if (!ex) return '.'
            const fmt = (n: number) => (n < 0 ? `+${(-n).toFixed(1)}` : n.toFixed(1))
            const who = ex.r.player.kind === 'me' ? 'yours' : `${ex.r.player.name}'s`
            return `: ${who} is ${fmt(ex.exact)}, and ${fmt(ex.exact)} × ${group.allowance}% = ${fmt((ex.exact * group.allowance) / 100)}, so ${Math.abs(ex.r.playingHandicap)}.`
          })()}
        </p>
      )}

      {group && hasHcps && (
        <ul className="small stroke-holes">
          {strokes.map((r) => {
            const who = r.player.kind === 'me' ? 'You' : r.player.name
            const holes = holesText(r.strokes)
            if (r.strokes < 0) return <li key={r.player.id}>{who} {r.player.kind === 'me' ? 'give' : 'gives'} back {-r.strokes}.</li>
            return holes ? (
              <li key={r.player.id}>
                {who} {r.player.kind === 'me' ? 'get' : 'gets'} strokes on {holes}.
              </li>
            ) : null
          })}
        </ul>
      )}
      {group && !hasHcps && (
        <p className="muted small">
          This course has no hole handicaps yet, so ShotGrade shows total strokes only. Add them from the scorecard on the course's details to see
          which holes.
        </p>
      )}
    </>
  )
}
