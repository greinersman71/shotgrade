import { useState } from 'react'
import {
  courseTitle,
  getCourse,
  placeLine,
  searchCourses,
  teeOptions,
  toSnapshot,
  type ApiCourse,
  type ApiCourseSummary,
} from '../data/courseApi'
import type { CourseSnapshot } from '../domain/types'
import { teeLabel } from '../domain/courseTees'
import { TopBar } from './NewRound'

/**
 * Search courses, pick one, then a tee. The chosen tee comes back as a snapshot, with every other tee
 * of the course, so all of them can be saved and picked later without searching again.
 */
export function CourseSearch({
  signedIn,
  onPick,
  onCancel,
  onManual,
  onSettings,
}: {
  /** Course search runs on the ShotGrade server, which only answers signed-in golfers. */
  signedIn: boolean
  onPick: (chosen: CourseSnapshot, allTees: CourseSnapshot[]) => void
  onCancel: () => void
  onManual: () => void
  onSettings: () => void
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<ApiCourseSummary[] | null>(null)
  const [course, setCourse] = useState<ApiCourse | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await f()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  if (!signedIn)
    return (
      <div className="page">
        <TopBar title="Find a Course" onBack={onCancel} />
        <p>Course search is for signed-in golfers. Sign in under Settings &gt; Account, then come back here.</p>
        <button className="btn primary big" onClick={onSettings}>
          Open Settings
        </button>
        <button className="btn wide" onClick={onManual}>
          Add a course manually instead
        </button>
      </div>
    )

  if (course) {
    const tees = teeOptions(course)
    const all = tees.map((o) => toSnapshot(course, o))
    return (
      <div className="page">
        <TopBar title="Pick Tees" onBack={() => setCourse(null)} />
        <h2>{courseTitle(course)}</h2>
        <p className="muted small">{placeLine(course)}</p>
        {tees.length === 0 && (
          <p className="error">This course has no hole-by-hole scorecard in the database. Add it manually instead.</p>
        )}
        <div className="list">
          {tees.map((o, i) => {
            const s = all[i]
            return (
              <button key={o.key} className="card selectable" onClick={() => onPick(s, all)}>
                <div className="card-title">{teeLabel(s.tee)} tees</div>
                <div className="muted small">
                  {s.holes.length} holes · Par {s.holes.reduce((n, h) => n + h.par, 0)}
                  {s.yards ? ` · ${s.yards.toLocaleString()} yd` : ''}
                  {s.rating ? ` · ${s.rating}/${s.slope ?? '–'}` : ''}
                </div>
              </button>
            )
          })}
        </div>
        <button className="btn wide" onClick={onManual}>
          Add a course manually instead
        </button>
      </div>
    )
  }

  const search = () => {
    const q = query.trim()
    if (q.length < 3) return setError('Type at least 3 letters of the course or club name.')
    run(async () => setResults(await searchCourses(q)))
  }

  return (
    <div className="page">
      <TopBar title="Find a Course" onBack={onCancel} />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          search()
        }}
      >
        <label className="field">
          Course or club name
          <input
            autoFocus
            enterKeyHint="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. Raleigh Golf Association"
          />
        </label>
        <button className="btn primary big" type="submit" disabled={busy}>
          {busy ? 'Searching…' : 'Search'}
        </button>
      </form>
      {error && <p className="error small">{error}</p>}
      {results && results.length === 0 && <p className="muted">No courses found. Try fewer words, or add it manually.</p>}
      <div className="list">
        {results?.map((c) => (
          <button
            key={c.id}
            className="card selectable"
            disabled={busy}
            onClick={() => run(async () => setCourse(await getCourse(c.id)))}
          >
            <div className="card-title">{courseTitle(c)}</div>
            <div className="muted small">{placeLine(c)}</div>
          </button>
        ))}
      </div>
      <button className="btn wide" onClick={onManual}>
        Add a course manually instead
      </button>
      <p className="muted small">Course data by GolfCourseAPI. Each course you pick is saved on this device for offline play.</p>
    </div>
  )
}
