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
import { TopBar } from './NewRound'

/** Search GolfCourseAPI, pick a course, then a tee. The chosen tee is returned as a snapshot to save locally. */
export function CourseSearch({
  apiKey,
  onPick,
  onCancel,
  onManual,
  onSettings,
}: {
  apiKey?: string
  onPick: (c: CourseSnapshot) => void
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

  if (!apiKey)
    return (
      <div className="page">
        <TopBar title="Find a course" onBack={onCancel} />
        <p>
          Course search needs a free GolfCourseAPI key. Sign up with your email at{' '}
          <a href="https://golfcourseapi.com/" target="_blank" rel="noreferrer">
            golfcourseapi.com
          </a>
          , then paste the key in Settings.
        </p>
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
    return (
      <div className="page">
        <TopBar title="Pick tees" onBack={() => setCourse(null)} />
        <h2>{courseTitle(course)}</h2>
        <p className="muted small">{placeLine(course)}</p>
        {tees.length === 0 && (
          <p className="error">This course has no hole-by-hole scorecard in the database. Add it manually instead.</p>
        )}
        <div className="list">
          {tees.map((o) => {
            const s = toSnapshot(course, o)
            return (
              <button key={o.key} className="card selectable" onClick={() => onPick(s)}>
                <div className="card-title">{s.tee} tees</div>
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
    run(async () => setResults(await searchCourses(apiKey, q)))
  }

  return (
    <div className="page">
      <TopBar title="Find a course" onBack={onCancel} />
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
            onClick={() => run(async () => setCourse(await getCourse(apiKey, c.id)))}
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
