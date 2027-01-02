import { useState } from 'react'
import { eventCode } from '../domain/codes'
import type { Potential, Priority } from '../domain/potential'
import { aboutFriend } from '../domain/recap'
import { fmtToPar } from './format'
import { InfoButton, InfoSheet } from './InfoButton'
import { AREA, count } from './practiceNames'

/** "You shot 90. Could have been 82." `name` is set on a friend's round, so the card speaks about them. */
export function PotentialCard({ potential, par, name }: { potential: Potential; par: number; name?: string }) {
  const [showHoles, setShowHoles] = useState(false)
  const { gross, score, holes } = potential
  const n = holes.length
  const t = (s: string) => (name ? aboutFriend(s, name) : s)
  return (
    <section className="report-card">
      <div className="eyebrow info-head">
        Potential Score
        <InfoButton title="Potential Score">
          <p>{t('An estimate of the score if you had cleaned up one mistake on each hole where a big one hurt.')}</p>
          <p>
            <strong>How it works.</strong> One stroke comes off each over-par hole that had any of these:
          </p>
          <ul>
            <li>A costly shot (graded D)</li>
            <li>A penalty</li>
            <li>A three-putt</li>
          </ul>
          <p>
            <strong>Never more than one stroke a hole</strong>, even if several things went wrong. C shots alone don't count,
            and a hole played in par or better stays as it is.
          </p>
          <p className="muted small">{t("It's built from your own grades. It is not a strokes gained calculation.")}</p>
        </InfoButton>
      </div>
      {n === 0 ? (
        <p>
          <strong>{gross} was the number.</strong> No over-par hole had a costly shot, a penalty or a three-putt, so there's nothing
          to take off.
        </p>
      ) : (
        <>
          <div className="potential-row">
            <div>
              <div className="potential-num was">{gross}</div>
              <div className="muted small">
                {t('You shot')} ({fmtToPar(gross - par)})
              </div>
            </div>
            <div className="potential-arrow" aria-hidden="true">
              →
            </div>
            <div>
              <div className="potential-num">{score}</div>
              <div className="muted small">Could have been ({fmtToPar(score - par)})</div>
            </div>
          </div>
          <p>
            One better shot on {n > 1 && 'each of '}
            <strong>{count(n, 'hole')}</strong>.
          </p>
          <button className="link no-print" onClick={() => setShowHoles(true)}>
            See the {n === 1 ? 'Hole' : `${n} Holes`} ›
          </button>
        </>
      )}
      {showHoles && (
        <InfoSheet title={n === 1 ? '1 Hole, One Better Shot' : `${n} Holes, One Better Shot Each`} close="Done" onClose={() => setShowHoles(false)}>
          <table className="audit potential-holes">
            <tbody>
              {holes.map((h) => (
                <tr key={h.hole.number}>
                  <td>
                    <strong>{h.hole.number}</strong>
                    <div className="muted small">Par {h.hole.par}</div>
                  </td>
                  <td>
                    {h.score} → <strong>{h.score - 1}</strong>
                  </td>
                  <td>
                    <div className="small">{h.why}</div>
                    <div className="codes">
                      {h.hole.events.map((e) => (
                        <span key={e.id} className={`chip sm ${e.kind === 'penalty' ? 'pen' : `g-${e.grade}`}`}>
                          {eventCode(e)}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </InfoSheet>
      )}
    </section>
  )
}

/** The part of the game behind the most Potential Score holes. `onShots` opens its breakdown. `onPractice` is left out where there's no Practice to open. */
export function PriorityCard({ priority, of, name, onShots, onPractice }: { priority: Priority; of: number; name?: string; onShots: () => void; onPractice?: () => void }) {
  const title = name ? `${name}'s #1 Priority` : 'Your #1 Priority'
  const { area, holes, what, detail } = priority
  return (
    <section className="report-card priority">
      <div className="eyebrow info-head">
        {title}
        <InfoButton title={title}>
          <p>The part of the game that showed up on the most holes behind the Potential Score.</p>
          <p>If two are tied, it's the one with more poor shots, with a D counting double.</p>
          {onPractice && (
            <p>
              <strong>This is one round.</strong> Practice looks at your last 5, so its focus can be different.
            </p>
          )}
        </InfoButton>
      </div>
      <div className="practice-name">{AREA[area]}</div>
      <p>
        {what} showed up on <strong>{holes === of ? (of === 2 ? 'both of those holes' : `all ${of} of those holes`) : `${holes} of those ${of} holes`}</strong>. {detail}
      </p>
      <div className="priority-links no-print">
        <button className="link" onClick={onShots}>
          See the Shots ›
        </button>
        {onPractice && (
          <button className="link" onClick={onPractice}>
            Go to Practice ›
          </button>
        )}
      </div>
    </section>
  )
}
