import { useState } from 'react'
import { useSession } from '../data/cloud'
import { useFriends } from '../data/friends'
import { friendName, trustBadge } from '../domain/friends'
import { FORMAT_INFO, GAME_FORMATS, groupStrokes, strokesByHole, strokesText, type GameFormat, type GroupPlayer, type PlayerTee, type RoundGroup } from '../domain/group'
import { newId } from '../domain/ids'
import { RGA_TEES } from '../domain/presets'
import { coursePar } from '../domain/sgIndex'
import type { CourseSnapshot } from '../domain/types'
import { today } from './format'
import { fmtIndex } from './useIndex'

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

export function PlayingWith({
  course,
  saved,
  myName,
  myIndex,
  holeCount,
  startHole,
  draft,
  onChange,
}: {
  course: CourseSnapshot
  saved: CourseSnapshot[]
  myName: string
  myIndex: number | null
  holeCount: 9 | 18
  startHole: 1 | 10
  draft: GroupDraft
  onChange: (d: GroupDraft) => void
}) {
  const userId = useSession()?.user.id
  const { rows } = useFriends(userId)
  const [adding, setAdding] = useState<'friend' | 'guest' | null>(null)
  const [guestName, setGuestName] = useState('')
  const [guestIndex, setGuestIndex] = useState('')
  /** A friend without a ShotGrade Index, whose index is being typed in. */
  const [typingFor, setTypingFor] = useState<{ friendId: string; name: string } | null>(null)
  const [otherTee, setOtherTee] = useState<{ playerId: string; rating: string; slope: string } | null>(null)
  const tees = teeChoices(course, saved)
  const myTee = teeOf(course)
  const set = (p: Partial<GroupDraft>) => onChange({ ...draft, ...p })
  const setPlayer = (id: string, p: Partial<GroupPlayer>) => set({ others: draft.others.map((x) => (x.id === id ? { ...x, ...p } : x)) })

  if (!myTee) {
    return (
      <>
        <h2>Playing With (Optional)</h2>
        <p className="muted small">Strokes need the course rating and slope. Add them to this course to set up a group.</p>
      </>
    )
  }

  const friends = (rows ?? []).filter((f) => f.status === 'accepted')
  const full = draft.others.length >= MAX_OTHERS
  const group = buildGroup(draft, { name: myName, index: myIndex, tee: myTee })
  const ninePar = holeCount === 9 ? course.holes.filter((h) => h.number >= startHole && h.number < startHole + 9).reduce((n, h) => n + h.par, 0) : undefined
  const strokes = group ? groupStrokes(group, holeCount, ninePar) : []
  const hasHcps = strokesByHole(0, course.holes) !== null

  const addGuest = () => {
    const index = parseIndex(guestIndex)
    if (index === null || !guestName.trim()) return
    const player: GroupPlayer = typingFor
      ? { id: newId(), name: typingFor.name, kind: 'friend', friendId: typingFor.friendId, index, typedIndex: true, tee: myTee }
      : { id: newId(), name: guestName.trim().slice(0, 40), kind: 'guest', index, typedIndex: true, tee: myTee }
    set({ others: [...draft.others, player] })
    setTypingFor(null)
    setGuestName('')
    setGuestIndex('')
    setAdding(null)
  }

  return (
    <>
      <h2>Playing With (Optional)</h2>
      <p className="muted small">Add the friends or guests in your group to see who gets strokes, and on which holes.</p>

      {draft.others.length > 0 && myIndex === null && (
        <label className="field">
          Your index (you don't have a ShotGrade Index yet)
          <input inputMode="decimal" placeholder="e.g. 14.2" value={draft.myIndex} onChange={(e) => set({ myIndex: e.target.value })} />
        </label>
      )}

      {draft.others.map((pl) => (
        <div key={pl.id} className="card group-player">
          <div className="row-between">
            <div>
              <div className="card-title">{pl.name}</div>
              <div className="muted small">
                Index {fmtIndex(pl.index)} ·{' '}
                {pl.kind === 'guest' || pl.typedIndex ? 'Typed in' : trustBadge({ index: pl.index, rounds: pl.indexRounds ?? 0, lastRoundDate: null }, today()).detail}
              </div>
            </div>
            <button className="link" aria-label={`Remove ${pl.name}`} onClick={() => set({ others: draft.others.filter((x) => x.id !== pl.id) })}>
              Remove
            </button>
          </div>
          <div className="seg tee-seg" role="group" aria-label={`${pl.name}'s tee`}>
            {tees.map((t) => (
              <button key={t.name} className={pl.tee.name === t.name ? 'on' : ''} onClick={() => setPlayer(pl.id, { tee: t })}>
                {t.name}
              </button>
            ))}
            <button
              className={tees.some((t) => t.name === pl.tee.name) ? '' : 'on'}
              onClick={() => setOtherTee({ playerId: pl.id, rating: '', slope: '' })}
            >
              Other
            </button>
          </div>
          {otherTee?.playerId === pl.id && (
            <div className="other-tee">
              <input inputMode="decimal" placeholder="Rating, e.g. 69.1" value={otherTee.rating} onChange={(e) => setOtherTee({ ...otherTee, rating: e.target.value })} />
              <input inputMode="numeric" placeholder="Slope, e.g. 125" value={otherTee.slope} onChange={(e) => setOtherTee({ ...otherTee, slope: e.target.value })} />
              <button
                className="btn small-btn"
                disabled={!(Number(otherTee.rating) > 50 && Number(otherTee.slope) >= 55 && Number(otherTee.slope) <= 155)}
                onClick={() => {
                  setPlayer(pl.id, { tee: { name: 'Other', rating: Number(otherTee.rating), slope: Math.round(Number(otherTee.slope)), par: myTee.par } })
                  setOtherTee(null)
                }}
              >
                Set
              </button>
            </div>
          )}
          {!tees.some((t) => t.name === pl.tee.name) && otherTee?.playerId !== pl.id && (
            <div className="muted small">Other tee: {pl.tee.rating}/{pl.tee.slope}</div>
          )}
        </div>
      ))}

      {adding === 'friend' && (
        <div className="card">
          <div className="card-title">Add a Friend</div>
          {!userId && <p className="muted small">Sign in under Settings &gt; Account to add friends.</p>}
          {userId && friends.length === 0 && <p className="muted small">No friends yet. Add them in Settings &gt; Friends.</p>}
          {friends.map((f) => {
            const added = draft.others.some((x) => x.friendId === f.friend_id)
            const info = f.index_info
            const badge = trustBadge(info ? { index: info.index ?? null, rounds: info.rounds, lastRoundDate: info.lastRoundDate ?? null } : null, today())
            const index = badge.level === 'none' ? null : (info?.index ?? null)
            return (
              <button
                key={f.friend_id}
                className="card friend-card"
                disabled={added}
                onClick={() => {
                  if (index === null) {
                    setTypingFor({ friendId: f.friend_id, name: friendName(f) })
                    setGuestName(friendName(f))
                    setGuestIndex('')
                    setAdding('guest')
                    return
                  }
                  set({ others: [...draft.others, { id: newId(), name: friendName(f), kind: 'friend', friendId: f.friend_id, index, indexRounds: info?.rounds, tee: myTee }] })
                  setAdding(null)
                }}
              >
                <div>
                  <div className="card-title">{friendName(f)}</div>
                  <div className="muted small">{added ? 'Already added' : index === null ? 'No index yet: tap to type one in' : `${badge.label} · ${badge.detail}`}</div>
                </div>
                <div className="friend-index-num">{index === null ? '–' : fmtIndex(index)}</div>
              </button>
            )
          })}
          <button className="btn small-btn" onClick={() => setAdding(null)}>
            Cancel
          </button>
        </div>
      )}

      {adding === 'guest' && (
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
                setAdding(null)
                setTypingFor(null)
              }}
            >
              Cancel
            </button>
            <button className="btn outline small-btn" disabled={!guestName.trim() || parseIndex(guestIndex) === null} onClick={addGuest}>
              {typingFor ? 'Add' : 'Add Guest'}
            </button>
          </div>
        </div>
      )}

      {!adding && !full && (
        <div className="row-between group-add">
          <button className="btn outline" onClick={() => setAdding('friend')}>
            + Add a Friend
          </button>
          <button className="btn outline" onClick={() => setAdding('guest')}>
            + Add a Guest
          </button>
        </div>
      )}

      {draft.others.length > 0 && (
        <>
          <h3 className="settings-sub">Game</h3>
          <div className="seg format-seg">
            {GAME_FORMATS.map((f) =>
              COMING_SOON.includes(f) ? (
                <button key={f} className="soon" disabled aria-label={`${FORMAT_INFO[f].label}, coming soon`}>
                  {FORMAT_INFO[f].label}
                  <span className="soon-tag">Soon</span>
                </button>
              ) : (
                <button key={f} className={draft.format === f ? 'on' : ''} onClick={() => set({ format: f, allowance: FORMAT_INFO[f].allowance })}>
                  {FORMAT_INFO[f].label}
                </button>
              ),
            )}
          </div>
          <p className="muted small">
            {FORMAT_INFO[draft.format].detail}{' '}
            <label className="allowance">
              Allowance{' '}
              <input
                type="number"
                inputMode="numeric"
                min={50}
                max={100}
                value={draft.allowance}
                onChange={(e) => set({ allowance: Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))) })}
              />
              %
            </label>
          </p>

          {canPlayLive(draft) && userId && (
            <>
              <label className="toggle">
                <input type="checkbox" checked={draft.live} onChange={(e) => set({ live: e.target.checked })} />
                {draft.format === 'stroke' ? 'Live leaderboard' : 'Live scoreboard'} with {namesText(draft.others.map((o) => o.name))}
              </label>
              <p className="muted small">
                {draft.live
                  ? draft.format === 'stroke'
                    ? `Each friend gets an invite on their phone. You each grade your own shots, and every phone shows the net leaderboard as you finish holes. Starting needs signal; after that it copes without.`
                    : `${draft.others[0].name} gets an invite on their phone. You each grade your own shots, and both phones show the match as you finish holes. Starting needs signal; after that it copes without.`
                  : `Strokes only: nobody else sees a scoreboard.`}
              </p>
            </>
          )}
          {userId && liveBlocker(draft) && <p className="muted small">{liveBlocker(draft)}</p>}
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
                {strokes.map((r) => (
                  <tr key={r.player.id}>
                    <td>{r.player.kind === 'me' ? 'You' : r.player.name}</td>
                    <td>{r.player.tee.name}</td>
                    <td>{r.courseHandicap < 0 ? `+${-r.courseHandicap}` : r.courseHandicap}</td>
                    <td>
                      <strong>{strokesText(r.strokes)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="small error">Type your index above to see strokes.</p>
          )}
          {group && !hasHcps && (
            <p className="muted small">
              This course has no hole handicaps yet, so ShotGrade shows total strokes only. Add them from the scorecard on the course's
              details to see which holes.
            </p>
          )}
        </>
      )}
    </>
  )
}
