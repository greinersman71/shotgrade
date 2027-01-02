import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { View } from '../App'
import { db, updateCourseDetails } from '../data/db'
import { presetById } from '../domain/presets'
import { teeLabel } from '../domain/courseTees'
import { validateHoleHandicaps } from '../domain/sgIndex'
import type { CourseSnapshot } from '../domain/types'
import { TopBar } from './NewRound'

/** Rating, slope and hole handicaps for a course, so its rounds can count toward the ShotGrade Index. */
export function CourseDetails({ courseId, back, go }: { courseId: string; back: View; go: (v: View) => void }) {
  const course = useLiveQuery(async () => {
    const saved = await db.courses.get(courseId)
    if (saved) return saved
    const preset = presetById(courseId)
    if (preset) return preset
    const r = await db.rounds.filter((x) => x.course.id === courseId).first()
    return r?.course ?? null
  }, [courseId])
  if (course === undefined) return <div className="page muted">Loading…</div>
  if (course === null)
    return (
      <div className="page">
        <TopBar title="Course Details" onBack={() => go(back)} />
        <p className="muted">That course isn't on this phone anymore.</p>
      </div>
    )
  return <Editor key={`${course.id}:${course.version}`} course={course} onDone={() => go(back)} />
}


function Editor({ course, onDone }: { course: CourseSnapshot; onDone: () => void }) {
  const [rating, setRating] = useState(course.rating ? String(course.rating) : '')
  const [slope, setSlope] = useState(course.slope ? String(course.slope) : '')
  const [si, setSi] = useState<string[]>(course.holes.map((h) => (h.strokeIndex ? String(h.strokeIndex) : '')))
  const [saving, setSaving] = useState(false)
  const siError = validateHoleHandicaps(si, course.holes.length)
  const r = Number(rating)
  const sl = Number(slope)
  const ratingError =
    (rating && !(r > 20 && r < 90)) || (slope && !(sl >= 55 && sl <= 155 && Number.isInteger(sl)))
      ? 'Rating is usually 55 to 80 and slope a whole number from 55 to 155.'
      : (rating === '') !== (slope === '')
        ? 'Enter both the rating and the slope.'
        : null
  const error = siError ?? ratingError

  const save = async () => {
    setSaving(true)
    const filled = si.every((v) => v.trim() !== '')
    await updateCourseDetails({
      ...course,
      rating: rating ? r : undefined,
      slope: slope ? sl : undefined,
      holes: course.holes.map((h, i) => ({ ...h, strokeIndex: filled ? Number(si[i]) : undefined })),
    })
    onDone()
  }

  return (
    <div className="page">
      <TopBar title="Course Details" onBack={onDone} />
      <div className="card-title">{course.name}</div>
      <div className="muted small">{teeLabel(course.tee)} tees</div>
      <p className="small">
        Your ShotGrade Index needs the rating and slope for these tees, and the hole handicaps (the <strong>Hdcp</strong>{' '}
        row on the scorecard) to cap bad holes exactly. Every round you've played here updates when you save.
      </p>
      <div className="two">
        <label className="field">
          Rating
          <input inputMode="decimal" value={rating} onChange={(e) => setRating(e.target.value)} placeholder="e.g. 67.5" />
        </label>
        <label className="field">
          Slope
          <input inputMode="numeric" value={slope} onChange={(e) => setSlope(e.target.value)} placeholder="e.g. 119" />
        </label>
      </div>
      <h2>Hole Handicaps</h2>
      <div className="par-grid">
        {course.holes.map((h, i) => (
          <label key={h.number} className="par-cell hdcp-cell">
            <span className="muted small">{h.number}</span>
            <input
              inputMode="numeric"
              aria-label={`Hole ${h.number} handicap`}
              value={si[i]}
              onChange={(e) => setSi(si.map((v, j) => (j === i ? e.target.value.replace(/\D/g, '').slice(0, 2) : v)))}
            />
          </label>
        ))}
      </div>
      {error && <p className="error small">{error}</p>}
      <button className="btn primary big" disabled={Boolean(error) || saving} onClick={save}>
        Save
      </button>
    </div>
  )
}
