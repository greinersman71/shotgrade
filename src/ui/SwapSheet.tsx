import { useState } from 'react'
import type { Drill } from '../domain/drills'
import type { RoutineStep } from '../domain/practice'
import { DrillText } from './DrillText'
import { ballsText } from './practiceNames'

/** Other drills for the same part of the game, closest match first. Tapping one swaps it in. */
export function SwapSheet({ step, onPick, onClose }: { step: RoutineStep; onPick: (drillId: string) => Promise<unknown>; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const pick = async (id: string) => {
    setBusy(true)
    try {
      await onPick(id)
      onClose()
    } finally {
      setBusy(false)
    }
  }
  const option = (d: Drill, tag?: string) => (
    <button key={d.id} className="card drill swap-option" disabled={busy} onClick={() => pick(d.id)}>
      {tag && <div className="eyebrow">{tag}</div>}
      <div className="row-between">
        <strong>{d.name}</strong>
        <span className="muted small">{ballsText(d)}</span>
      </div>
      <DrillText drill={d} />
    </button>
  )
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={`Swap ${step.drill.name}`} onClick={(e) => e.stopPropagation()}>
        <div className="row-between">
          <h3>Swap {step.drill.name}</h3>
          <button className="link" onClick={onClose}>
            Cancel
          </button>
        </div>
        <p className="muted small swap-note">Tap a drill to do it instead. It stays in your routine until you build a new plan or swap again.</p>
        {step.original && option(step.original, 'Switch Back')}
        {step.others.map((d, i) => option(d, i === 0 && !step.original ? 'Closest Match' : undefined))}
      </div>
    </div>
  )
}
