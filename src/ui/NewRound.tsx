import { Fragment, useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, saveCourse, saveNewCourses, saveRound } from '../data/db'
import { RGA_TEES } from '../domain/presets'
import { courseKey, defaultTee, groupCourses, teeLabel, type CourseGroup } from '../domain/courseTees'
import { getCourse, teeOptions, toSnapshot } from '../data/courseApi'
import { coursePar, courseHandicap } from '../domain/sgIndex'
import { useIndexSummary } from './useIndex'
import { createRound } from '../domain/roundOps'
import type { CourseSnapshot, Round } from '../domain/types'
import { newId } from '../domain/ids'
import { fmtDate, today } from './format'
import type { View } from '../App'
import { CourseSearch } from './CourseSearch'
import { useSession } from '../data/cloud'
import { useDisplayName } from '../data/profile'
import {
  buildGroup,
  canPlayLive,
  canSetUpGroup,
  EMPTY_DRAFT,
  GameStep,
  namesText,
  othersText,
  PLAYABLE,
  StepDots,
  StrokesStep,
  teeChoices,
  WhoStep,
  withCourseTees,
  type GroupDraft,
} from './PlayingWith'
import { createGame, inviteWithAny, refreshMatches, useMyMatches } from '../data/matches'
import type { MatchState } from '../domain/match'
import { FORMAT_INFO, groupStrokes } from '../domain/group'
import type { MatchSetup } from '../domain/match'
import { byRecentlyPlayed, lastGame, lastPlayedByCourse, lastPlayedWith, recentCourses } from '../domain/newRound'

/** Where New Round is: the main screen, a course screen, or a step of Playing With. */
type Screen = 'main' | 'courses' | 'search' | 'add' | 'who' | 'game' | 'strokes'

/** Which holes: all 18, or one nine. */
type Holes = '18' | 'front' | 'back'

const shortDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

export function NewRound({ go }: { go: (v: View) => void }) {
  const saved = useLiveQuery(() => db.courses.toArray(), []) ?? []
  const rounds = useLiveQuery(() => db.rounds.toArray(), [])
  const lastPlayed = lastPlayedByCourse(rounds ?? [])
  const groups = groupCourses([...RGA_TEES, ...saved.filter((c) => !RGA_TEES.some((t) => t.id === c.id))])
  /** The tee picked on this screen, per course. */
  const [picked, setPicked] = useState<Record<string, string>>({})
  const teeFor = (g: CourseGroup) => defaultTee(g, picked[g.key], lastPlayed[g.key]?.teeId)
  /** A course picked from Find a Course or All My Courses; otherwise the one you played last. */
  const [courseKeyChoice, setCourseKey] = useState<string | null>(null)
  const [pickedElsewhere, setPickedElsewhere] = useState<string | null>(null)
  const recent = recentCourses(groups, lastPlayed, pickedElsewhere)
  const selectedGroup = groups.find((g) => g.key === courseKeyChoice) ?? recent[0] ?? groups[0]
  const selected = teeFor(selectedGroup)
  const idx = useIndexSummary()
  const [holes, setHoles] = useState<Holes>('18')
  /** Sent off the back nine: play 10-18, then 1-9. Only asked for, never required. */
  const [offTen, setOffTen] = useState(false)
  const [date, setDate] = useState(today())
  const [temperature, setTemperature] = useState('')
  const [wind, setWind] = useState('')
  const [showMore, setShowMore] = useState(false)
  const [screen, setScreen] = useState<Screen>('main')
  const session = useSession()
  const signedIn = Boolean(session)
  const userId = session?.user.id
  const myName = useDisplayName(userId) ?? 'You'
  const [draft, setDraft] = useState<GroupDraft | null>(null)
  const [starting, setStarting] = useState(false)
  const [startErr, setStartErr] = useState<string | null>(null)
  /** A friend in this group already invited you to a live game. */
  const [clash, setClash] = useState<MatchState | null>(null)
  const { rows: myMatches } = useMyMatches(userId)
  const pick = (c: CourseSnapshot, elsewhere = false) => {
    setPicked((p) => ({ ...p, [courseKey(c)]: c.id }))
    setCourseKey(courseKey(c))
    if (elsewhere) setPickedElsewhere(courseKey(c))
  }
  useFillTees(selected, signedIn)
  const nineOnly = selected.holes.length < 18
  const holeCount = nineOnly || holes !== '18' ? 9 : 18
  const startHole = !nineOnly && (holes === 'back' || (holes === '18' && offTen)) ? 10 : 1
  const tees = teeChoices(selected, saved)
  const myTee = tees.find((t) => t.name === selected.tee) ?? null
  const groupDraft = draft ? withCourseTees(draft, tees, myTee) : EMPTY_DRAFT
  const hasGroup = groupDraft.others.length > 0
  const liveGame = hasGroup && signedIn && groupDraft.live && canPlayLive(groupDraft)
  const myIndex = idx?.index ?? null

  const changeDraft = (d: GroupDraft) => {
    setDraft(d)
    setClash(null)
  }
  const openGroup = () => {
    // Start from the game you played last, so a regular game is a tap through.
    if (!draft) {
      const last = rounds ? lastGame(rounds, PLAYABLE) : null
      setDraft(last ? { ...EMPTY_DRAFT, ...last } : EMPTY_DRAFT)
    }
    setScreen('who')
  }
  const inviteFrom = (friendId: string) => {
    const m = inviteWithAny(myMatches, userId, [friendId])
    if (!m) return null
    return { id: m.id, host: m.players[0].name, what: `${m.format === 'stroke' ? 'live stroke play' : 'a live match'} at ${m.setup.course.name}` }
  }

  const start = async (startOwn = false) => {
    const group = buildGroup(groupDraft, { name: myName, index: myIndex, tee: myTee })
    const r: Round = {
      ...createRound(selected, {
        holeCount,
        startHole,
        date,
        conditions: temperature || wind ? { temperature, wind } : undefined,
      }),
      ...(group ? { group } : {}),
    }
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

  /** Tee Off, or the "already invited you" choice in its place. */
  const teeOff = (label: string) => (
    <>
      {startErr && <p className="error small">{startErr}</p>}
      {clash ? (
        <div className="card clash" role="alertdialog" aria-label="Join the game you were invited to?">
          <div className="card-title">{clash.players[0].name} Already Invited You</div>
          <p className="small">
            {clash.players[0].name} started {clash.format === 'stroke' ? 'live stroke play' : 'a live match'} at {clash.setup.course.name}
            {clash.players.length > 2 &&
              ` with ${namesText(clash.players.slice(1).filter((p) => p.playerId !== userId && !p.leftAt).map((p) => p.name).concat('you'))}`}
            . Join that instead, so you're all in one game?
          </p>
          <div className="row-between">
            <button className="btn outline" disabled={starting} onClick={() => start(true)}>
              Start My Own
            </button>
            <button className="btn primary" onClick={() => go({ name: 'match-invite', matchId: clash.id })}>
              Join {clash.players[0].name}'s Game
            </button>
          </div>
        </div>
      ) : (
        <button className="btn primary big" disabled={starting} onClick={() => start()}>
          {label}
        </button>
      )}
    </>
  )
  const teeOffLabel = liveGame ? (groupDraft.others.length === 1 ? 'Send Invite and Tee Off' : 'Send Invites and Tee Off') : 'Tee Off'

  if (screen === 'search')
    return (
      <CourseSearch
        signedIn={signedIn}
        onCancel={() => setScreen('main')}
        onManual={() => setScreen('add')}
        onSettings={() => go({ name: 'settings', section: 'account' })}
        onPick={async (c, all) => {
          await saveCourse(c)
          await saveNewCourses(all)
          pick(c, true)
          setScreen('main')
        }}
      />
    )

  if (screen === 'add')
    return (
      <CourseEditor
        onCancel={() => setScreen('main')}
        onSave={async (c) => {
          await saveCourse(c)
          pick(c, true)
          setScreen('main')
        }}
      />
    )

  if (screen === 'courses') {
    const all = [...groups].sort(
      (a, b) =>
        (lastPlayed[b.key]?.date ?? '').localeCompare(lastPlayed[a.key]?.date ?? '') ||
        teeFor(a).name.localeCompare(teeFor(b).name),
    )
    return (
      <div className="page">
        <TopBar title="All My Courses" onBack={() => setScreen('main')} />
        <p className="muted small">Most recently played first.</p>
        {all.map((g) => {
          const c = teeFor(g)
          const last = lastPlayed[g.key]
          return (
            <button
              key={g.key}
              className={`card selectable ${g.key === selectedGroup.key ? 'on' : ''}`}
              onClick={() => {
                pick(c, true)
                setScreen('main')
              }}
            >
              <div className="card-title">{c.name}</div>
              <div className="muted small">
                Par {c.holes.reduce((n, h) => n + h.par, 0)}
                {last ? ` · Last played ${shortDate(last.date)}` : ' · Not played yet'}
              </div>
            </button>
          )
        })}
        <button className="btn outline wide" onClick={() => setScreen('search')}>
          Find a Course
        </button>
        <div className="center">
          <button className="link" onClick={() => setScreen('add')}>
            + Add a Course Manually
          </button>
        </div>
      </div>
    )
  }

  if (screen === 'who' || screen === 'game' || screen === 'strokes') {
    const step = screen === 'who' ? 1 : screen === 'game' ? 2 : 3
    const back = () => setScreen(screen === 'who' ? 'main' : screen === 'game' ? 'who' : 'game')
    const indexKnown = myIndex !== null || buildGroup(groupDraft, { name: myName, index: null, tee: myTee }) !== null
    return (
      <div className="page wizard">
        <TopBar title="Playing With" onBack={back} />
        <StepDots step={step} title={step === 1 ? 'Who' : step === 2 ? 'Game' : 'Tees and Strokes'} />
        {screen === 'who' && (
          <WhoStep
            course={selected}
            myIndex={myIndex}
            draft={groupDraft}
            onChange={changeDraft}
            order={(f) => byRecentlyPlayed(f, lastPlayedWith(rounds ?? []))}
            inviteFrom={inviteFrom}
            onJoin={(matchId) => go({ name: 'match-invite', matchId })}
          />
        )}
        {screen === 'game' && <GameStep draft={groupDraft} onChange={changeDraft} />}
        {screen === 'strokes' && (
          <StrokesStep
            course={selected}
            courseTees={selectedGroup.tees}
            onMyTee={(c) => pick(c)}
            saved={saved}
            myName={myName}
            myIndex={myIndex}
            holeCount={holeCount}
            startHole={startHole}
            draft={groupDraft}
            onChange={changeDraft}
          />
        )}
        <div className="wizard-bottom">
          {screen === 'who' && (
            <button className="btn primary big" disabled={!hasGroup || !indexKnown} onClick={() => setScreen('game')}>
              Next: Game
            </button>
          )}
          {screen === 'game' && (
            <button className="btn primary big" onClick={() => setScreen('strokes')}>
              Next: Tees and Strokes
            </button>
          )}
          {screen === 'strokes' && (
            <>
              {liveGame && !clash && (
                <p className="muted small center">
                  {othersText(groupDraft)} {groupDraft.others.length === 1 ? 'gets an invite' : 'each get an invite'} now. Starting needs
                  signal; after that it copes without.
                </p>
              )}
              {teeOff(teeOffLabel)}
              <div className="center">
                <button className="link small" onClick={() => setScreen('main')}>
                  Back to New Round
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    )
  }

  const ch =
    myIndex != null && holeCount === 18 && selected.rating && selected.slope
      ? courseHandicap(myIndex, selected.slope, selected.rating, coursePar(selected))
      : null
  const conditions = [temperature, wind].filter(Boolean).join(', ')

  return (
    <div className="page">
      <TopBar title="New Round" onBack={() => go({ name: 'home' })} />
      <h2>Course</h2>
      <div className="list">
        {recent.map((g) => {
          const c = teeFor(g)
          const on = g.key === selectedGroup.key
          const last = lastPlayed[g.key]
          return (
            <Fragment key={g.key}>
              <button className={`card selectable ${on ? 'on' : ''}`} onClick={() => setCourseKey(g.key)}>
                <div className="card-title">{c.name}</div>
                <div className="muted small">
                  Par {c.holes.reduce((n, h) => n + h.par, 0)}
                  {last ? ` · Last played ${shortDate(last.date)}` : ''}
                </div>
              </button>
              {on && (
                <>
                  {g.tees.length > 1 && (
                    <div className="seg tee-seg" role="group" aria-label={`${c.name} tees`}>
                      {g.tees.map((t) => (
                        <button key={t.id} className={t.id === c.id ? 'on' : ''} onClick={() => pick(t)}>
                          {teeLabel(t.tee)}
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="muted small course-hcp">
                    {g.tees.length === 1 && `${teeLabel(c.tee)} tees · `}
                    {c.yards ? `${c.yards.toLocaleString()} yd · ` : ''}
                    {c.rating ? `${c.rating}/${c.slope}` : 'No rating or slope'}
                    {ch !== null &&
                      (ch >= 0 ? (
                        <>
                          {' '}
                          · You get <strong className="ink">{ch}</strong> stroke{ch === 1 ? '' : 's'} today
                        </>
                      ) : (
                        <>
                          {' '}
                          · You give back <strong className="ink">{-ch}</strong> today
                        </>
                      ))}
                  </p>
                </>
              )}
            </Fragment>
          )
        })}
        <div className="row-between course-links">
          <button className="link" onClick={() => setScreen('search')}>
            Find a Course ›
          </button>
          {groups.length > recent.length ? (
            <button className="link" onClick={() => setScreen('courses')}>
              All My Courses ({groups.length}) ›
            </button>
          ) : (
            <button className="link" onClick={() => setScreen('add')}>
              + Add Manually
            </button>
          )}
        </div>
      </div>

      <h2>Holes</h2>
      <div className="seg">
        {nineOnly ? (
          <button className="on">9 Holes</button>
        ) : (
          (
            [
              ['18', '18 Holes'],
              ['front', 'Front 9'],
              ['back', 'Back 9'],
            ] as const
          ).map(([h, label]) => (
            <button key={h} className={holes === h ? 'on' : ''} onClick={() => setHoles(h)}>
              {label}
            </button>
          ))
        )}
      </div>
      {holeCount === 18 && (
        <p className="muted small start-line">
          Starting on <strong className={offTen ? 'ink' : ''}>Hole {startHole}</strong> ·{' '}
          <button className="link" onClick={() => setOffTen(!offTen)}>
            Change
          </button>
        </p>
      )}

      {teeOff(teeOffLabel)}

      {hasGroup ? (
        <button className="card group-summary-card" onClick={() => setScreen('who')}>
          <div className="row-between">
            <div>
              <div className="card-title">Playing With {othersText(groupDraft)}</div>
              <div className="muted small">
                {FORMAT_INFO[groupDraft.format].label}
                {liveGame ? ' · Live' : ' · Strokes only'}
              </div>
            </div>
            <span className="link">Edit ›</span>
          </div>
        </button>
      ) : (
        <button className="btn outline wide" disabled={!canSetUpGroup(selected)} onClick={openGroup}>
          Playing With Others? Set Up Group ›
        </button>
      )}
      {!hasGroup && !canSetUpGroup(selected) && (
        <p className="muted small">Strokes for a group need this course's rating and slope.</p>
      )}

      <button className="card more-row" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}>
        <div className="row-between">
          <div>
            <div className="card-title">Date and Conditions</div>
            <div className="muted small">
              {date === today() ? 'Today' : fmtDate(date)} · {conditions || 'No conditions'}
            </div>
          </div>
          <span className="muted">{showMore ? '⌄' : '›'}</span>
        </div>
      </button>
      {showMore && (
        <div className="more-fields">
          <label className="field">
            Date
            <input type="date" value={date} max={today()} onChange={(e) => e.target.value && e.target.value <= today() && setDate(e.target.value)} />
          </label>
          <label className="field">
            Temperature (Optional)
            <input placeholder="e.g. Mid-40s °F" value={temperature} onChange={(e) => setTemperature(e.target.value)} />
          </label>
          <label className="field">
            Wind (Optional)
            <input placeholder="e.g. Gusts to 20 mph" value={wind} onChange={(e) => setWind(e.target.value)} />
          </label>
        </div>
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
