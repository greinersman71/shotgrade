import { useState, type ReactNode } from 'react'

/** A sheet from the bottom of the screen with one button to close it. Tapping outside closes it too. */
export function InfoSheet({ title, close = 'Got It', onClose, children }: { title: string; close?: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet-bg no-print" onClick={onClose}>
      <div className="sheet info-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {children}
        <div className="info-sheet-foot">
          <button className="btn primary wide" onClick={onClose}>
            {close}
          </button>
        </div>
      </div>
    </div>
  )
}

/** The little "i" next to a heading: tap it for what the thing means. */
export function InfoButton({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="info-btn no-print" aria-label={`About ${title}`} onClick={() => setOpen(true)}>
        <span aria-hidden="true">i</span>
      </button>
      {open && (
        <InfoSheet title={title} onClose={() => setOpen(false)}>
          {children}
        </InfoSheet>
      )}
    </>
  )
}
