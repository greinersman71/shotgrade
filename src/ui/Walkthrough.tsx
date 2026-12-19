import { useEffect, useRef, useState } from 'react'
import { STEPS } from './tutorial'

const SEEN_KEY = 'shotgrade.walkthroughSeen'

export function walkthroughSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1'
  } catch {
    return true
  }
}

export function markWalkthroughSeen() {
  try {
    localStorage.setItem(SEEN_KEY, '1')
  } catch {
    /* private mode: it will show again next time, which is harmless */
  }
}

/** First-run walkthrough: swipeable cards over the app. Reopen it from Settings. */
export function Walkthrough({ onClose }: { onClose: () => void }) {
  const track = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const last = index === STEPS.length - 1

  const goTo = (i: number) => {
    const el = track.current
    if (!el) return
    const n = Math.max(0, Math.min(STEPS.length - 1, i))
    el.scrollTo({ left: n * el.clientWidth, behavior: 'smooth' })
    setIndex(n)
  }
  const close = () => {
    markWalkthroughSeen()
    onClose()
  }

  // Follow the card the golfer swiped to.
  const onScroll = () => {
    const el = track.current
    if (el && el.clientWidth) setIndex(Math.round(el.scrollLeft / el.clientWidth))
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') goTo(index + 1)
      else if (e.key === 'ArrowLeft') goTo(index - 1)
      else if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="tour-bg" role="dialog" aria-modal="true" aria-label="How ShotGrade works">
      <div className="tour">
        <div className="tour-top">
          <span className="muted small">
            {index + 1} of {STEPS.length}
          </span>
          {!last && (
            <button className="link" onClick={close}>
              Skip
            </button>
          )}
        </div>
        <div className="tour-track" ref={track} onScroll={onScroll}>
          {STEPS.map((s, i) => (
            <section key={s.id} className="tour-card" aria-hidden={i !== index}>
              <h3 className={i === 0 ? 'tut-brand' : undefined}>{s.title}</h3>
              <div className="tut-body">{s.body}</div>
              {s.art}
            </section>
          ))}
        </div>
        <div className="tour-dots">
          {STEPS.map((s, i) => (
            <button
              key={s.id}
              className={`tour-dot ${i === index ? 'on' : ''}`}
              aria-label={`Step ${i + 1}: ${s.title}`}
              onClick={() => goTo(i)}
            />
          ))}
        </div>
        <div className="tour-actions">
          <button className="btn" disabled={index === 0} onClick={() => goTo(index - 1)}>
            Back
          </button>
          {last ? (
            <button className="btn primary" onClick={close}>
              Start grading
            </button>
          ) : (
            <button className="btn primary" onClick={() => goTo(index + 1)}>
              Next
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
