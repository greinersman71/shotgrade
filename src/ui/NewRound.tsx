import { Fragment, useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, saveCourse, saveNewCourses, saveRound } from '../data/db'
import { RGA_TEES } from '../domain/presets'
import { courseKey, defaultTee, groupCourses, teeLabel } from '../domain/courseTees'
import { getCourse, teeOptions, toSnapshot } from '../data/courseApi'
import { coursePar, courseHandicap } from '../domain/sgIndex'
import { useIndexSummary } from './useIndex'
import { createRound } from '../domain/roundOps'
import type { CourseSnapshot, Round } from '../domain/types'
import { newId } from '../domain/ids'
import { today } from './format'
import type { View } from '../App'
import { CourseSearch } from './CourseSearch'
import { useSession } from '../data/cloud'
import { useDisplayName } from '../data/profile'
import { buildGroup, canPlayLive, EMPTY_DRAFT, namesText, PlayingWith, teeChoices, withCourseTees, type GroupDraft } from './PlayingWith'
import { createGame, inviteWithAny, refreshMatches, useMyMatches } from '../data/matches'
import type { MatchState } from '../domain/match'
import { groupStrokes } from '../domain/group'
import type { MatchSetup } from '../domain/match'

export function NewRound({ go }: { go: (v: View) => void }) {
  const saved = useLiveQuery(() => db.courses.toArray(), []) ?? []
  const lastPlayed = useLiveQuery(lastTeeByCourse, []) ?? {}
  const groups = groupCourses([...RGA_TEES, ...saved.filter((c) => !RGA_TEES.some((t) => t.id === c.id))])
  /** The tee picked on this screen, per course. */
  const [picked, setPicked] = useState<Record<string, string>>({})
  const shown = groups.map((g) => defaultTee(g, picked[g.key], lastPlayed[g.key]))
  const [courseKeyChoice, setCourseKey] = useState<string | null>(null)
  const idx = useIndexSummary()
  const [holeChoice, setHoleCount] = useState<9 | 18>(18)
  const [startChoice, setStartHole] = useState<1 | 10>(1)
  const [date, setDate] = useState(today())
  const [temperature, setTemperature] = useState('')
  const [wind, setWind] = useState('')
  const [editing, setEditing] = useState(false)
  const [searching, setSearching] = useState(false)
  const session = useSession()
  const signedIn = Boolean(session)
  const myName = useDisplayName(session?.user.id) ?? 'You'
  const [draft, setDraft] = useState<GroupDraft>(EMPTY_DRAFT)
  const [starting, setStarting] = useState(false)
  const [startErr, setStartErr] = useState<string | null>(null)
  /** A friend in this group already invited you to a live game. */
  const [clash, setClash] = useState<MatchState | null>(null)
  const { rows: myMatches } = useMyMatches(session?.user.id)
  const selectedIdx = Math.max(0, groups.findIndex((g) => g.key === courseKeyChoice))
  const selected = shown[selectedIdx]
  const pick = (c: CourseSnapshot) => {
    setPicked((p) => ({ ...p, [courseKey(c)]: c.id }))
    setCourseKey(courseKey(c))
  }
  useFillTees(selected, signedIn)
  const nineOnly = selected.holes.length < 18
  const holeCount = nineOnly ? 9 : holeChoice
  const startHole = nineOnly ? 1 : startChoice
  const tees = teeChoices(selected, saved)
  const myTee = tees.find((t) => t.name === selected.tee) ?? null
  const groupDraft = withCourseTees(draft, tees, myTee)

  const start = async (startOwn = false) => {
    const group = buildGroup(groupDraft, { name: myName, index: idx?.index ?? null, tee: myTee })
    const r: Round = {
      ...createRound(selected, {
        holeCount,
        startHole,
        date,
        conditions: temperature || wind ? { temperature, wind } : undefined,
      }),
      ...(group ? { group } : {}),
    }
    const userId = session?.user.id
    if (group && userId && groupDraft.live && canPlayLive(groupDraft)) {
      if (!startOwn) {
        setStarting(true)
        const rows = await refreshMatches(userId).catch(() => myMatches)
        setStarting(false)
        const open = inviteWithAny(rows, userId, groupDraft.others.map((o) => o.friendId!))
        if (open) {
          setClash(open)
          return
        }
      }
      setClash(null)
      const ninePar = holeCount === 9 ? r.holes.reduce((n, h) => n + h.par, 0) : undefined
      const [mine, ...theirs] = groupStrokes(group, holeCount, ninePar)
      const others = group.players.slice(1)
      const setup: MatchSetup = {
        course: selected,
        holeCount,
        startHole,
        allowance: group.allowance,
        golfers: {
          [userId]: { name: myName, index: group.players[0].index, tee: group.players[0].tee },
          ...Object.fromEntries(others.map((f) => [f.friendId!, { name: f.name, index: f.index, tee: f.tee, typedIndex: f.typedIndex }])),
        },
      }
      const format = group.format === 'stroke' ? 'stroke' : 'match'
      setStarting(true)
      setStartErr(null)
      try {
        const id = await createGame(
          format,
          setup,
          r.id,
          mine.strokes,
          theirs.map((t) => ({ id: t.player.friendId!, strokes: t.strokes })),
        )
        r.group = { ...group, match: { id, opponentId: others[0].friendId! } }
        void refreshMatches(userId).catch(() => {})
      } catch (e) {
        setStartErr(e instanceof Error ? e.message : String(e))
        setStarting(false)
        return
      }
    }
    await saveRound(r)
    go({ name: 'play', roundId: r.id })
  }

  if (searching)
    return (
      <CourseSearch
        signedIn={signedIn}
        onCancel={() => setSearching(false)}
        onManual={() => {
          setSearching(false)
          setEditing(true)
        }}
        onSettings={() => go({ name: 'settings', section: 'account' })}
        onPick={async (c, all) => {
          await saveCourse(c)
          await saveNewCourses(all)
          pick(c)
          setSearching(false)
        }}
      />
    )

  if (editing)
    return (
      <CourseEditor
        onCancel={() => setEditing(false)}
        onSave={async (c) => {
          await saveCourse(c)
          pick(c)
          setEditing(false)
        }}
      />
    )

  return (
    <div className="page">
      <TopBar title="New Round" onBack={() => go({ name: 'home' })} />
      <h2>Course and Tees</h2>
      <div className="list">
        {groups.map((g, i) => {
          const c = shown[i]
          const on = i === selectedIdx
          return (
            <Fragment key={g.key}>
              <button className={`card selectable ${on ? 'on' : ''}`} onClick={() => setCourseKey(g.key)}>
                <div className="card-title">{c.name}</div>
                <div className="muted small">
                  {teeLabel(c.tee)} tees · Par {c.holes.reduce((n, h) => n + h.par, 0)}
                  {c.yards ? ` · ${c.yards.toLocaleString()} yd` : ''}
                  {c.rating ? ` · ${c.rating}/${c.slope}` : ''}
                </div>
              </button>
              {on && g.tees.length > 1 && (
                <div className="seg tee-seg" role="group" aria-label={`${c.name} tees`}>
                  {g.tees.map((t) => (
                    <button key={t.id} className={t.id === c.id ? 'on' : ''} onClick={() => pick(t)}>
                      {teeLabel(t.tee)}
                    </button>
                  ))}
                </div>
              )}
            </Fragment>
          )
        })}
        <button className="btn primary" onClick={() => setSearching(true)}>
          Find a course
        </button>
        <button className="btn wide" onClick={() => setEditing(true)}>
          + Add a course manually
        </button>
      </div>

      <h2>Round</h2>
      <div className="seg">
        {(nineOnly ? ([9] as const) : ([18, 9] as const)).map((n) => (
          <button key={n} className={holeCount === n ? 'on' : ''} onClick={() => setHoleCount(n)}>
            {n} holes
          </button>
        ))}
      </div>
      {holeCount === 9 && !nineOnly && (
        <div className="seg">
          {([1, 10] as const).map((n) => (
            <button key={n} className={startHole === n ? 'on' : ''} onClick={() => setStartHole(n)}>
              {n === 1 ? 'Front nine' : 'Back nine'}
            </button>
          ))}
        </div>
      )}
      {idx?.index != null && holeCount === 18 && selected.rating && selected.slope && (
        <p className="small course-hcp">
          {(() => {
            const ch = courseHandicap(idx.index, selected.slope, selected.rating, coursePar(selected))
            return ch >= 0 ? (
              <>
                You get <strong>{ch}</strong> stroke{ch === 1 ? '' : 's'} from the {teeLabel(selected.tee)} tees today (your Course
                Handicap).
              </>
            ) : (
              <>
                You give back <strong>{-ch}</strong> stroke{ch === -1 ? '' : 's'} from the {teeLabel(selected.tee)} tees today (your
                Course Handicap is +{-ch}).
              </>
            )
          })()}
        </p>
      )}
      <PlayingWith
        course={selected}
        saved={saved}
        myName={myName}
        myIndex={idx?.index ?? null}
        holeCount={holeCount}
        startHole={startHole}
        draft={groupDraft}
        onChange={(d) => {
          setDraft(d)
          setClash(null)
        }}
      />
      <label className="field">
        Date
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <h2>Conditions (Optional)</h2>
      <label className="field">
        Temperature
        <input placeholder="e.g. Mid-40s °F" value={temperature} onChange={(e) => setTemperature(e.target.value)} />
      </label>
      <label className="field">
        Wind
        <input placeholder="e.g. Gusts to 20 mph" value={wind} onChange={(e) => setWind(e.target.value)} />
      </label>
      {startErr && <p className="error small">{startErr}</p>}
      {clash ? (
        <div className="card clash" role="alertdialog" aria-label="Join the game you were invited to?">
          <div className="card-title">{clash.players[0].name} Already Invited You</div>
          <p className="small">
            {clash.players[0].name} started {clash.format === 'stroke' ? 'live stroke play' : 'a live match'} at {clash.setup.course.name}
            {clash.players.length > 2 &&
              ` with ${namesText(clash.players.slice(1).filter((p) => p.playerId !== session?.user.id && !p.leftAt).map((p) => p.name).concat('you'))}`}
            . Join that instead, so you're all in one game?
          </p>
          <div className="row-between">
            <button className="btn" disabled={starting} onClick={() => start(true)}>
              Start My Own
            </button>
            <button className="btn primary" onClick={() => go({ name: 'match-invite', matchId: clash.id })}>
              Join {clash.players[0].name}'s Game
            </button>
          </div>
        </div>
      ) : (
        <button className="btn primary big" disabled={starting} onClick={() => start()}>
          Tee off
        </button>
      )}
    </div>
  )
}

export function TopBar({
  title,
  onBack,
  right,
  large = false,
}: {
  title: string
  onBack?: () => void
  right?: React.ReactNode
  large?: boolean
}) {
  return (
    <div className="topbar">
      {onBack ? (
        <button className="link" onClick={onBack}>
          ‹ Back
        </button>
      ) : (
        <span />
      )}
      <div className={`topbar-title${large ? ' large' : ''}`}>{title}</div>
      <div>{right}</div>
    </div>
  )
}

function CourseEditor({ onSave, onCancel }: { onSave: (c: CourseSnapshot) => void; onCancel: () => void }) {
  const [name, setName] = useState('')
  const [tee, setTee] = useState('')
  const [rating, setRating] = useState('')
  const [slope, setSlope] = useState('')
  const [pars, setPars] = useState<number[]>(Array(18).fill(4))
  const valid = name.trim() && tee.trim()
  return (
    <div className="page">
      <TopBar title="Add Course" onBack={onCancel} />
      <p className="muted small">
        Enter the pars from the scorecard. Tip: Find a course can fill this in for you.
      </p>
      <label className="field">
        Course name
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        Tees
        <input value={tee} onChange={(e) => setTee(e.target.value)} placeholder="e.g. Blue" />
      </label>
      <div className="two">
        <label className="field">
          Rating
          <input inputMode="decimal" value={rating} onChange={(e) => setRating(e.target.value)} />
        </label>
        <label className="field">
          Slope
          <input inputMode="numeric" value={slope} onChange={(e) => setSlope(e.target.value)} />
        </label>
      </div>
      <h2>Pars (Tap to Change) · Total {pars.reduce((a, b) => a + b, 0)}</h2>
      <div className="par-grid">
        {pars.map((p, i) => (
          <button
            key={i}
            className="par-cell"
            onClick={() => setPars(pars.map((x, j) => (j === i ? (x === 5 ? 3 : x + 1) : x)))}
          >
            <span className="muted small">{i + 1}</span>
            <strong>{p}</strong>
          </button>
        ))}
      </div>
      <button
        className="btn primary big"
        disabled={!valid}
        onClick={() =>
          onSave({
            id: newId(),
            name: name.trim(),
            tee: tee.trim(),
            rating: rating ? Number(rating) : undefined,
            slope: slope ? Number(slope) : undefined,
            source: 'manual',
            version: 1,
            holes: pars.map((par, i) => ({ number: i + 1, par: par as 3 | 4 | 5 })),
          })
        }
      >
        Save course
      </button>
    </div>
  )
}

/** The tee you last played at each course, keyed by course. */
async function lastTeeByCourse(): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const r of await db.rounds.orderBy('date').reverse().toArray()) {
    const k = courseKey(r.course)
    if (!out[k]) out[k] = r.course.id
  }
  return out
}

/** Looked-up courses already asked about this session, so each is fetched at most once. */
const filled = new Set<string>()

/**
 * A course saved before ShotGrade kept every tee has only the tee you picked. When it's selected,
 * fetch the course again (the server usually has it cached) and save its other tees.
 */
function useFillTees(course: CourseSnapshot, signedIn: boolean) {
  const sourceId = course.source === 'golfcourseapi' ? course.sourceId : undefined
  useEffect(() => {
    if (!sourceId || !signedIn || filled.has(sourceId)) return
    filled.add(sourceId)
    getCourse(sourceId)
      .then((c) => saveNewCourses(teeOptions(c).map((o) => toSnapshot(c, o))))
      .catch(() => filled.delete(sourceId))
  }, [sourceId, signedIn])
}
