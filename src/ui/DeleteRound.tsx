import { useState, type ReactNode } from 'react'
import { deleteRound } from '../data/db'
import type { Round } from '../domain/types'
import { fmtDate } from './format'

/** A Delete button that asks for confirmation before removing the round. */
export function DeleteRound({ round, onDeleted, label = 'Delete round', ariaLabel, className = 'btn danger' }: {
  round: Round
  onDeleted?: () => void
  label?: ReactNode
  ariaLabel?: string
  className?: string
}) {
  const [asking, setAsking] = useState(false)
  if (!asking) {
    return (
      <button className={className} aria-label={ariaLabel} onClick={() => setAsking(true)}>
        {label}
      </button>
    )
  }
  return (
    <div className="card confirm" role="alertdialog" aria-label="Delete this round?">
      <div className="card-title">Delete this round?</div>
      <p className="small">
        {round.course.name}, {fmtDate(round.date)}. This removes the round and its report, including its cloud backup, and can't be undone.
        Export it first if you want a copy.
      </p>
      <div className="row-between">
        <button className="btn" onClick={() => setAsking(false)}>
          Cancel
        </button>
        <button
          className="btn danger-solid"
          onClick={async () => {
            await deleteRound(round.id)
            onDeleted?.()
          }}
        >
          Delete
        </button>
      </div>
    </div>
  )
}
