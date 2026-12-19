import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, saveCourse, saveRound } from '../data/db'
import { RGA_BLUE } from '../domain/round001'
import { createRound } from '../domain/roundOps'
import type { CourseSnapshot } from '../domain/types'
import { newId } from '../domain/ids'
import { today } from './format'
import type { View } from '../App'
import { CourseSearch } from './CourseSearch'
import { useSession } from '../data/cloud'

export function NewRound({ go }: { go: (v: View) => void }) {
  const saved = useLiveQuery(() => db.courses.toArray(), []) ?? []
  const courses = [RGA_BLUE, ...saved.filter((c) => c.id !== RGA_BLUE.id)]
  const [courseId, setCourseId] = useState(courses[0].id)
  const [holeChoice, setHoleCount] = useState<9 | 18>(18)
  const [startChoice, setStartHole] = useState<1 | 10>(1)
  const [date, setDate] = useState(today())
  const [temperature, setTemperature] = useState('')
  const [wind, setWind] = useState('')
  const [editing, setEditing] = useState(false)
  const [searching, setSearching] = useState(false)
  const signedIn = Boolean(useSession())
  const selected = courses.find((c) => c.id === courseId) ?? RGA_BLUE
  const nineOnly = selected.holes.length < 18
  const holeCount = nineOnly ? 9 : holeChoice
  const startHole = nineOnly ? 1 : startChoice

  const start = async () => {
    const r = createRound(selected, {
      holeCount,
      startHole,
      date,
      conditions: temperature || wind ? { temperature, wind } : undefined,
    })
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
        onSettings={() => go({ name: 'settings' })}
        onPick={async (c) => {
          await saveCourse(c)
          setCourseId(c.id)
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
          setCourseId(c.id)
          setEditing(false)
        }}
      />
    )

  return (
    <div className="page">
      <TopBar title="New Round" onBack={() => go({ name: 'home' })} />
      <h2>Course and Tees</h2>
      <div className="list">
        {courses.map((c) => (
          <button key={c.id} className={`card selectable ${c.id === courseId ? 'on' : ''}`} onClick={() => setCourseId(c.id)}>
            <div className="card-title">{c.name}</div>
            <div className="muted small">
              {c.tee} tees · Par {c.holes.reduce((n, h) => n + h.par, 0)}
              {c.yards ? ` · ${c.yards.toLocaleString()} yd` : ''}
              {c.rating ? ` · ${c.rating}/${c.slope}` : ''}
            </div>
          </button>
        ))}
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
      <button className="btn primary big" onClick={start}>
        Tee off
      </button>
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
