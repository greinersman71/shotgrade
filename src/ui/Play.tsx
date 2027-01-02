import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, saveRound, type Settings } from '../data/db'
import type { Category, Grade, HoleRecord, Miss, Round, ShotEvent } from '../domain/types'
import { CATEGORY_LABEL, GRADE_LABEL, MISSES, MISS_LABEL } from '../domain/types'
import {
  availableCategories,
  canSkipMiss,
  holeScore,
  inPlayOrder,
  missingReasons,
  unsetHoleStats,
  putts,
  shots,
  shouldPromptMiss,
  suggestCategory,
} from '../domain/holeLogic'
import * as ops from '../domain/roundOps'
import { eventCode } from '../domain/codes'
import { computeRoundStats } from '../domain/stats'
import { groupView, strokesText, type GroupView } from '../domain/group'
import { fmtDate, fmtToPar, today } from './format'
import { TopBar } from './NewRound'
import { ErrorBoundary } from './ErrorBoundary'
import { MatchStrip } from './Match'
import { useSession } from '../data/cloud'
import { setMatchStart, useLiveMatch, type LiveMatch } from '../data/matches'
import { startToFollow } from '../domain/match'
import type { View } from '../App'

type Sheet =
  | { kind: 'miss'; category: Category; grade: Grade }
  | { kind: 'penaltyConfirm' }
  | { kind: 'edit'; eventId: string }
  | { kind: 'review' }
  | { kind: 'date' }
  | null

export function Play({ roundId, settings, go }: { roundId: string; settings: Settings; go: (v: View) => void }) {
  const round = useLiveQuery(() => db.rounds.get(roundId), [roundId])
  if (round === undefined) return <div className="page muted">Loading…</div>
  return <PlayInner round={round} settings={settings} go={go} />
}

function PlayInner({ round, settings, go }: { round: Round; settings: Settings; go: (v: View) => void }) {
  const hole = round.holes.find((h) => h.number === round.currentHole) ?? round.holes[0]
  const suggested = suggestCategory(hole.par, hole.events)
  const [cat, setCat] = useState<Category>(suggested)
  const [sheet, setSheet] = useState<Sheet>(null)
  const [flash, setFlash] = useState<string | null>(null)

  // Re-suggest after every change to the hole.
  useEffect(() => setCat(suggested), [hole.number, hole.events.length, suggested])

  // Header shows strokes so far and to-par through completed holes only.
  const stats = useMemo(() => computeRoundStats(round), [round])
  const gv = useMemo(() => groupView(round), [round])
  const thru = useMemo(() => computeRoundStats({ holes: round.holes.filter((h) => h.completed) }), [round])
  const live = useLiveMatch(round.group?.match?.id)
  useFollowStart(round, live)
  const commit = (r: Round) => saveRound(r)
  const toast = (t: string) => {
    setFlash(t)
    setTimeout(() => setFlash(null), 1200)
  }

  const record = async (category: Category, grade: Grade, miss: Miss | null) => {
    await commit(ops.addShot(round, hole.number, category, grade, miss))
    toast(`${category}${grade}${miss ?? ''} saved`)
    if (miss === 'X') setSheet({ kind: 'penaltyConfirm' })
  }

  const onGrade = (grade: Grade) => {
    if (shouldPromptMiss(settings.missMode, grade)) setSheet({ kind: 'miss', category: cat, grade })
    else record(cat, grade, null)
  }

  const openReview = async () => {
    await commit(ops.prefillGir(round, hole.number))
    setSheet({ kind: 'review' })
  }

  const isLast = inPlayOrder(round.holes, round.startHole)[round.holes.length - 1].number === hole.number
  // A finished round reopened from its report: edits save as you go and the report updates.
  const editing = round.status === 'complete'
  const toReport = () => go({ name: 'report', roundId: round.id })
  const shotNo = shots(hole.events).length + 1

  return (
    <div className="page play">
      <TopBar
        title={editing ? 'Edit Round' : round.course.name}
        onBack={editing ? toReport : () => go({ name: 'home' })}
        right={
          editing ? (
            <button className="link" onClick={toReport}>
              Done
            </button>
          ) : (
          <span className="muted small">
            {stats.gross ? `${stats.gross}` : ''}
            {thru.holesPlayed ? ` · ${fmtToPar(thru.toPar)} thru ${thru.holesPlayed}` : ''}
          </span>
          )
        }
      />

      {editing && (
        <div className="edit-banner">
          Editing a finished round ({stats.gross}). Pick a hole, tap a shot to change or delete it. Changes save as you go.
          <div className="row-between edit-date">
            <span>
              Played <strong>{fmtDate(round.date)}</strong>
            </span>
            <button className="link" onClick={() => setSheet({ kind: 'date' })}>
              Change Date
            </button>
          </div>
        </div>
      )}

      <ErrorBoundary>
        <MatchStrip round={round} live={live} go={go} />
      </ErrorBoundary>
      <HoleStrip round={round} myStrokes={gv?.rows[0].byHole ?? null} onPick={(n) => commit(ops.goToHole(round, n))} />

      <div className="hole-head">
        <div>
          <div className="hole-num">Hole {hole.number}</div>
          <div className="muted">
            {(() => {
              const def = round.course.holes.find((h) => h.number === hole.number)
              return [`Par ${hole.par}`, def?.yards ? `${def.yards} yd` : null, def?.strokeIndex ? `Hcp ${def.strokeIndex}` : null]
                .filter(Boolean)
                .join(' · ')
            })()}
          </div>
          {gv && <HoleStrokes gv={gv} hole={hole.number} />}
          <StartHole round={round} live={live} />
        </div>
        <div className="hole-score">
          <div className="score-big">{holeScore(hole)}</div>
          <div className="muted small">strokes</div>
        </div>
      </div>

      <div className="chips">
        {hole.events.length === 0 && <span className="muted small">No shots yet</span>}
        {hole.events.map((e) => (
          <button
            key={e.id}
            className={`chip ${e.kind === 'penalty' ? 'pen' : `g-${e.grade}`}`}
            onClick={() => setSheet({ kind: 'edit', eventId: e.id })}
          >
            {eventCode(e)}
          </button>
        ))}
      </div>

      <div className="shot-label">Shot {shotNo}</div>
      <div className="cats">
        {(['T', 'A', 'S', 'R', 'P'] as Category[]).map((c) => {
          const ok = availableCategories(hole.par).includes(c)
          return (
            <button
              key={c}
              disabled={!ok}
              className={`cat ${cat === c ? 'on' : ''}`}
              onClick={() => setCat(c)}
              aria-pressed={cat === c}
            >
              <span className="cat-code">{c}</span>
              <span className="cat-name">{CATEGORY_LABEL[c]}</span>
            </button>
          )
        })}
      </div>

      <div className="grades">
        {(['A', 'B', 'C', 'D'] as Grade[]).map((g) => (
          <button key={g} className={`grade g-${g}`} onClick={() => onGrade(g)}>
            <span className="grade-letter">{g}</span>
            <span className="grade-name">{GRADE_LABEL[g]}</span>
          </button>
        ))}
      </div>

      <div className="actions">
        <button className="btn" disabled={!hole.events.length} onClick={() => commit(ops.undoLast(round, hole.number))}>
          ↶ Undo
        </button>
        <button className="btn" onClick={() => commit(ops.addPenalty(round, hole.number, 1))}>
          +1 Penalty
        </button>
        <button className="btn primary" disabled={!hole.events.length} onClick={openReview}>
          {editing ? 'Review hole' : 'Finish hole'}
        </button>
      </div>

      {flash && <div className="toast">{flash}</div>}

      {sheet?.kind === 'miss' && (
        <MissSheet
          title={`${CATEGORY_LABEL[sheet.category]} · ${sheet.grade} (${GRADE_LABEL[sheet.grade]})`}
          canSkip={canSkipMiss(settings.missMode)}
          onPick={(m) => {
            setSheet(null)
            record(sheet.category, sheet.grade, m)
          }}
          onSkip={() => {
            setSheet(null)
            record(sheet.category, sheet.grade, null)
          }}
          onCancel={() => setSheet(null)}
        />
      )}

      {sheet?.kind === 'penaltyConfirm' && (
        <div className="sheet-bg">
          <div className="sheet">
            <h3>Add a Penalty Stroke?</h3>
            <p className="muted small">You marked a penalty miss. Penalty strokes count toward the score but aren't graded.</p>
            <div className="actions">
              <button className="btn" onClick={() => setSheet(null)}>
                No
              </button>
              <button
                className="btn primary"
                onClick={async () => {
                  setSheet(null)
                  await commit(ops.addPenalty(round, hole.number, 1))
                }}
              >
                Add +1
              </button>
            </div>
          </div>
        </div>
      )}

      {sheet?.kind === 'date' && (
        <DateSheet
          date={round.date}
          onClose={() => setSheet(null)}
          onSave={async (date) => {
            setSheet(null)
            if (date === round.date) return
            await commit(ops.setRoundDate(round, date))
            toast('Date saved')
          }}
        />
      )}

      {sheet?.kind === 'edit' && (
        <EditSheet
          hole={hole}
          eventId={sheet.eventId}
          missOnGood={settings.missOnGood || settings.missMode === 'optional'}
          onClose={() => setSheet(null)}
          onChange={(patch) => commit(ops.updateEvent(round, hole.number, sheet.eventId, patch))}
          onDelete={async () => {
            setSheet(null)
            await commit(ops.deleteEvent(round, hole.number, sheet.eventId))
          }}
        />
      )}

      {sheet?.kind === 'review' && (
        <HoleReview
          hole={hole}
          missMode={settings.missMode}
          isLast={isLast}
          onSetStat={(p) => commit(ops.setHoleStats(round, hole.number, p))}
          onSetMiss={(id, miss) => commit(ops.updateEvent(round, hole.number, id, { miss }))}
          onClose={() => setSheet(null)}
          onNext={async () => {
            setSheet(null)
            const r = ops.completeHole(round, hole.number)
            if (editing) {
              await commit(r)
              if (isLast) toReport()
            } else if (isLast) {
              await commit(ops.finishRound(r))
              go({ name: 'report', roundId: round.id })
            } else await commit(r)
          }}
        />
      )}
    </div>
  )
}

/** In a live game the host's starting hole is the group's: when it changes, this phone's round follows. */
function useFollowStart(round: Round, { match }: LiveMatch) {
  const start = match ? startToFollow(round, match) : null
  useEffect(() => {
    if (!match || start === null) return
    // Read the round again inside the transaction, so a shot tapped meanwhile is never lost.
    void db.transaction('rw', db.rounds, db.outbox, async () => {
      const r = await db.rounds.get(round.id)
      if (r && startToFollow(r, match) === start) await saveRound(ops.setStartHole(r, start))
    })
  }, [match, round.id, start])
}

/**
 * For a group the starter sends off the back nine: "Starting on 10?" on hole 1, gone after the first
 * shot. In a live game only the host can change it, until someone finishes a hole.
 */
function StartHole({ round, live }: { round: Round; live: LiveMatch }) {
  const userId = useSession()?.user.id
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const onTen = round.startHole === 10
  const inGame = !!round.group?.match && live.match?.status !== 'cancelled'
  if (inGame && live.match && live.match.createdBy !== userId) {
    const host = live.match.players.find((p) => p.playerId === live.match!.createdBy)?.name
    const started = round.holes.some((h) => h.completed)
    return onTen && !started && round.status === 'in_progress' ? <div className="start-line muted small">{host} set the group to start on Hole 10</div> : null
  }
  if (!ops.canChangeStart(round) || round.currentHole !== (onTen ? 10 : 1)) return null
  if (inGame && (!live.match || live.match.scores.length > 0)) return null

  const change = async () => {
    const to = onTen ? 1 : 10
    setErr(null)
    if (!inGame) {
      await saveRound(ops.setStartHole(round, to))
      return
    }
    setBusy(true)
    try {
      await setMatchStart(live.match!.id, to)
      live.reload() // every phone, this one included, then follows the game's starting hole
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
    setBusy(false)
  }
  return (
    <div className="start-line small">
      {onTen && <span className="muted">{inGame ? 'Group starting' : 'Starting'} on Hole 10 · </span>}
      <button className="link" disabled={busy} onClick={change}>
        {onTen ? 'Change' : 'Starting on 10?'}
      </button>
      {err && <div className="error">{err}</div>}
    </div>
  )
}

/** Who gets a stroke on this hole, for a round played with a group. */
function HoleStrokes({ gv, hole }: { gv: GroupView; hole: number }) {
  if (!gv.hasHoleHandicaps) {
    const all = gv.rows.map((r) => r.player.kind === 'me' ? `You ${strokesText(r.strokes).replace(/^(get|give|play)s/, '$1')}` : `${r.player.name} ${strokesText(r.strokes)}`)
    return <div className="hole-strokes muted small">For the round: {all.join(', ')}</div>
  }
  const mine = gv.rows[0].byHole!.get(hole) ?? 0
  const others = gv.rows.slice(1).filter((r) => (r.byHole!.get(hole) ?? 0) !== 0)
  const strokeWord = (k: number) => (k === 1 ? 'a stroke' : `${k} strokes`)
  const theirs = (k: number) => (k > 0 ? `gets ${strokeWord(k)}` : `gives ${-k} back`)
  return (
    <div className="hole-strokes small">
      {mine !== 0 && (
        <span className="my-stroke">{mine > 0 ? `${'●'.repeat(mine)} You get ${strokeWord(mine)}` : `You give ${-mine} back`}</span>
      )}
      {others.length > 0 && (
        <span className="muted">
          {mine !== 0 ? ' · ' : ''}
          {others.map((r) => `${r.player.name} ${theirs(r.byHole!.get(hole)!)}`).join(', ')}
        </span>
      )}
      {mine === 0 && others.length === 0 && <span className="muted">No strokes on this hole</span>}
    </div>
  )
}

function HoleStrip({ round, myStrokes, onPick }: { round: Round; myStrokes: Map<number, number> | null; onPick: (n: number) => void }) {
  const strip = useRef<HTMLDivElement>(null)
  // Keep the hole you're on in view: hole 1 sits tenth in the row when you start on 10.
  useEffect(() => {
    const row = strip.current
    const on = row?.querySelector<HTMLElement>('.strip-h.on')
    if (row && on) row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2
  }, [round.currentHole, round.startHole])
  return (
    <div className="strip" ref={strip}>
      {inPlayOrder(round.holes, round.startHole).map((h) => {
        const sc = holeScore(h)
        const rel = sc - h.par
        return (
          <button
            key={h.number}
            className={`strip-h ${h.number === round.currentHole ? 'on' : ''} ${h.completed ? 'done' : ''}`}
            onClick={() => onPick(h.number)}
          >
            <span className="small">
              {h.number}
              {(myStrokes?.get(h.number) ?? 0) > 0 && <span className="strip-dot" aria-label="you get a stroke" />}
            </span>
            <strong className={sc && h.completed ? (rel < 0 ? 'under' : rel === 0 ? 'even' : rel === 1 ? 'bogey' : 'double') : ''}>
              {sc || '·'}
            </strong>
          </button>
        )
      })}
    </div>
  )
}

function MissSheet({
  title,
  canSkip,
  onPick,
  onSkip,
  onCancel,
}: {
  title: string
  canSkip: boolean
  onPick: (m: Miss) => void
  onSkip: () => void
  onCancel: () => void
}) {
  return (
    <div className="sheet-bg" onClick={onCancel}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="muted small">{title}</div>
        <h3>Why Did You Miss?</h3>
        <div className="miss-grid">
          {MISSES.map((m) => (
            <button key={m} className="miss" onClick={() => onPick(m)}>
              <strong>{m === 'U' ? '?' : m}</strong>
              <span>{MISS_LABEL[m]}</span>
            </button>
          ))}
        </div>
        {canSkip ? (
          <button className="btn wide" onClick={onSkip}>
            Skip and save
          </button>
        ) : (
          <p className="muted small">A reason is required. Pick Unknown if you're not sure.</p>
        )}
      </div>
    </div>
  )
}

/** Fix the day a finished round was played. Saves on the button, since date pickers report every step along the way. */
function DateSheet({ date, onSave, onClose }: { date: string; onSave: (date: string) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(date)
  // Checked here as well as with max: iPhone's date picker lets you pick past max.
  const future = draft > today()
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h3>Change Round Date</h3>
        <label className="field">
          Date Played
          <input type="date" value={draft} max={today()} onChange={(e) => setDraft(e.target.value)} />
        </label>
        {future && (
          <div className="error small" role="alert">
            A round can't be dated in the future.
          </div>
        )}
        <div className="actions">
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!ops.isRoundDate(draft, today())} onClick={() => onSave(draft)}>
            Save Date
          </button>
        </div>
      </div>
    </div>
  )
}

function EditSheet({
  hole,
  eventId,
  missOnGood,
  onChange,
  onDelete,
  onClose,
}: {
  hole: HoleRecord
  eventId: string
  missOnGood: boolean
  onChange: (p: Partial<ShotEvent>) => void
  onDelete: () => void
  onClose: () => void
}) {
  const e = hole.events.find((x) => x.id === eventId)
  if (!e) return null
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" onClick={(ev) => ev.stopPropagation()}>
        {e.kind === 'penalty' ? (
          <>
            <h3>Penalty Stroke</h3>
            <p className="muted small">Counts toward the score; never graded.</p>
          </>
        ) : (
          <>
            <h3>Edit Shot {shots(hole.events).findIndex((s) => s.id === e.id) + 1}</h3>
            <div className="seg">
              {availableCategories(hole.par).map((c) => (
                <button key={c} className={e.category === c ? 'on' : ''} onClick={() => onChange({ category: c })}>
                  {c}
                </button>
              ))}
            </div>
            <div className="seg">
              {(['A', 'B', 'C', 'D'] as Grade[]).map((g) => (
                <button key={g} className={`${e.grade === g ? 'on' : ''} g-${g}`} onClick={() => onChange({ grade: g })}>
                  {g}
                </button>
              ))}
            </div>
            {(e.grade === 'C' || e.grade === 'D' || missOnGood) && (
              <div className="miss-grid">
                {MISSES.map((m) => (
                  <button
                    key={m}
                    className={`miss ${e.miss === m ? 'on' : ''}`}
                    onClick={() => onChange({ miss: e.miss === m ? null : m })}
                  >
                    <strong>{m === 'U' ? '?' : m}</strong>
                    <span>{MISS_LABEL[m]}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        <div className="actions">
          <button className="btn danger" onClick={onDelete}>
            Delete
          </button>
          <button className="btn primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  )
}

/** Hit / Missed. Tapping the selected answer again clears it back to not set. */
function YesNoRow({
  label,
  value,
  flagged,
  onChange,
}: {
  label: string
  value: string
  flagged?: boolean
  onChange: (v: 'yes' | 'no' | 'unknown') => void
}) {
  return (
    <div className={`yn${flagged ? ' flagged' : ''}`}>
      <span>{label}</span>
      <div className="seg">
        {(['yes', 'no'] as const).map((v) => (
          <button key={v} className={value === v ? 'on' : ''} onClick={() => onChange(value === v ? 'unknown' : v)}>
            {v === 'yes' ? 'Hit' : 'Missed'}
          </button>
        ))}
      </div>
    </div>
  )
}

function HoleReview({
  hole,
  missMode,
  isLast,
  onSetStat,
  onSetMiss,
  onNext,
  onClose,
}: {
  hole: HoleRecord
  missMode: Settings['missMode']
  isLast: boolean
  onSetStat: (p: { fairway?: 'yes' | 'no' | 'unknown'; gir?: 'yes' | 'no' | 'unknown' }) => void
  onSetMiss: (id: string, m: Miss) => void
  onNext: () => void
  onClose: () => void
}) {
  const missing = missMode === 'off' ? [] : missingReasons(hole)
  const sc = holeScore(hole)
  const unset = unsetHoleStats(hole)
  // First tap on Next with something unanswered asks once; it never blocks.
  const [asked, setAsked] = useState(false)
  const warn = asked && unset.length > 0
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h3>
          Hole {hole.number}: {sc} ({fmtToPar(sc - hole.par)})
        </h3>
        <div className="muted small">
          {putts(hole)} putt{putts(hole) === 1 ? '' : 's'} · {hole.events.map(eventCode).join(' ')}
        </div>
        {hole.par !== 3 && (
          <YesNoRow
            label="Fairway"
            value={hole.fairway}
            flagged={warn && unset.includes('Fairway')}
            onChange={(v) => onSetStat({ fairway: v })}
          />
        )}
        <YesNoRow
          label="Green in reg."
          value={hole.gir}
          flagged={warn && unset.includes('GIR')}
          onChange={(v) => onSetStat({ gir: v })}
        />
        {missing.length > 0 && (
          <div className="review-missing">
            <div className="small">
              <strong>Missing reasons</strong> <span className="muted">(optional, while it's fresh)</span>
            </div>
            {missing.map((s) => (
              <div key={s.id} className="missing-row">
                <span className={`chip g-${s.grade}`}>{s.category + s.grade}</span>
                <div className="mini-miss">
                  {MISSES.map((m) => (
                    <button key={m} onClick={() => onSetMiss(s.id, m)} title={MISS_LABEL[m]}>
                      {m === 'U' ? '?' : m}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        {warn ? (
          <div className="unset-warn" role="alert">
            <div className="small">
              <strong>{unset.join(' and ')} not set.</strong> Go on anyway?{' '}
              {unset.length > 1
                ? "They're left out of your fairway and GIR %."
                : `It's left out of your ${unset[0] === 'GIR' ? 'GIR' : 'fairway'} %.`}
            </div>
            <div className="row-between">
              <button className="btn" onClick={() => setAsked(false)}>
                Set it
              </button>
              <button className="btn primary" onClick={onNext}>
                Go on
              </button>
            </div>
          </div>
        ) : (
          <button className="btn primary big" onClick={() => (unset.length && !asked ? setAsked(true) : onNext())}>
            {isLast ? 'Finish round' : `Next hole ›`}
          </button>
        )}
      </div>
    </div>
  )
}
