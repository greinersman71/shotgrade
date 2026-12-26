import { useState } from 'react'
import type { Drill } from '../domain/drills'
import { bestScore, metGoal, scoreChoices, type DrillScore } from '../domain/drillScores'

/** A drill's score in words: "10 of 15", or "18 putts". */
export const scoreText = (d: Drill, score: number, outOf = d.balls) => (d.putts ? `${score} putts` : `${score} of ${outOf}`)

export const GoalMet = ({ drill, score }: { drill: Drill; score: number }) =>
  metGoal(drill, score) ? <span className="goal-met">✓ Goal met</span> : null

/** Tap how many were good, then save. `value` is set when fixing a score already saved. */
export function ScoreSheet({
  drill,
  earlier,
  value,
  onSave,
  onDelete,
  onClose,
}: {
  drill: Drill
  /** Scores before this one, oldest first. */
  earlier: DrillScore[]
  value?: number
  onSave: (score: number) => Promise<unknown>
  onDelete?: () => Promise<unknown>
  onClose: () => void
}) {
  const [picked, setPicked] = useState<number | null>(value ?? null)
  const [busy, setBusy] = useState(false)
  const last = earlier[earlier.length - 1]
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await f()
      onClose()
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={`Score ${drill.name}`} onClick={(e) => e.stopPropagation()}>
        <h3>{drill.name}</h3>
        <p className="score-ask">{drill.ask}</p>
        <div className={`score-pad ${scoreChoices(drill).length > 16 ? 'many' : ''}`}>
          {scoreChoices(drill).map((n) => (
            <button
              key={n}
              className={`${n === drill.target ? 'goal' : ''} ${n === picked ? 'on' : ''}`}
              aria-pressed={n === picked}
              onClick={() => setPicked(n)}
            >
              {n}
              {n === drill.target && <small>Goal</small>}
            </button>
          ))}
        </div>
        <div className="row-between">
          <span className="muted small">
            {last ? `Last time ${last.score} · Best ${bestScore(drill, earlier)}` : 'Your first score on this drill'}
          </span>
          <button className="link" onClick={onClose}>
            Cancel
          </button>
        </div>
        <button className="btn primary big" disabled={busy || picked === null} onClick={() => run(() => onSave(picked!))}>
          {picked === null ? 'Tap a Number' : `Save ${scoreText(drill, picked)}`}
        </button>
        {onDelete && (
          <button className="link danger" disabled={busy} onClick={() => run(onDelete)}>
            Delete This Score
          </button>
        )}
      </div>
    </div>
  )
}
