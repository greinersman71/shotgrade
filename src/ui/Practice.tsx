import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { View } from '../App'
import { db, savePractice } from '../data/db'
import type { Pattern, PracticeArea } from '../domain/drills'
import {
  activePlan,
  addSession,
  bucket,
  buildRoutine,
  endPlan,
  MIN_ROUNDS,
  planFocus,
  progress,
  recommend,
  removeSession,
  startPlan,
  VERDICT_ROUNDS,
  WINDOW,
  type AreaFinding,
  type PlanFocus,
  type PracticePlan,
  type Progress,
  type Recommendation,
  type Routine,
  type RoutineStep,
} from '../domain/practice'
import { fullRounds } from '../domain/stats'
import { fmtPct } from './format'
import { TopBar } from './NewRound'

const AREA: Record<PracticeArea, string> = { T: 'Tee Shots', A: 'Approach Shots', S: 'Short Game', P: 'Putting' }
const ROW: Record<PracticeArea, string> = { T: 'Tee shots', A: 'Approach', S: 'Short game', P: 'Putting' }
const isPlural = (a: PracticeArea) => a === 'T' || a === 'A'

/** The heading of a routine: "Approach Shots, Missing Short". */
const TITLE: Record<Pattern, string> = {
  lag: 'Fewer Three-Putts',
  short: 'Missing Short',
  long: 'Missing Long',
  direction: 'Finding the Line',
  contact: 'Cleaner Contact',
  decision: 'Smarter Choices',
  general: '',
}
const routineTitle = (area: PracticeArea, pattern: Pattern) => [AREA[area], TITLE[pattern]].filter(Boolean).join(', ')

const MISS_WORDS: Record<Pattern, string> = {
  lag: '',
  short: 'short',
  long: 'long',
  direction: 'left or right',
  contact: 'fat or thin',
  decision: 'a bad decision',
  general: '',
}
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Practice: one thing to work on, the proof behind it, and whether it's working. */
export function Practice({ logged, go }: { logged?: string; go: (v: View) => void }) {
  const data = useLiveQuery(async () => ({ rounds: await db.rounds.toArray(), plans: await db.practice.toArray() }), [])
  const plan = data ? activePlan(data.plans) : null
  const rec = data ? recommend(data.rounds) : null
  const session = plan?.sessions.find((s) => s.id === logged)

  const undo = async () => {
    if (!plan || !session) return
    const next = removeSession(plan, session.id)
    // The first practice is what starts a plan, so undoing it calls the plan off.
    await savePractice(next.sessions.length ? next : endPlan(next))
    go({ name: 'practice' })
  }

  return (
    <div className="page">
      <TopBar title="Practice" onBack={() => go({ name: 'home' })} />
      {session && (
        <div className="callout row-between" role="status">
          <span>Nice work. That's practice {plan!.sessions.length} on this plan.</span>
          <button className="link" onClick={undo}>
            Undo
          </button>
        </div>
      )}
      {!data ? (
        <p className="muted">Loading…</p>
      ) : plan ? (
        <Working key={plan.id} plan={plan} p={progress(plan, data.rounds)} go={go} />
      ) : rec ? (
        <Focus rec={rec} go={go} />
      ) : (
        <NotYet rounds={fullRounds(data.rounds).length} />
      )}
    </div>
  )
}

function NotYet({ rounds }: { rounds: number }) {
  const left = MIN_ROUNDS - rounds
  if (left <= 0)
    return (
      <div className="practice-card quiet">
        <div className="eyebrow">Your Practice Plan</div>
        <div className="practice-name">No Weak Spot</div>
        <p>None of your recent rounds has enough C or D shots in one area to work on. Keep grading and check back.</p>
      </div>
    )
  return (
    <>
      <div className="practice-card quiet">
        <div className="eyebrow">Your Practice Plan</div>
        <div className="practice-name">{left === 1 ? 'One More Round' : left === 2 ? 'Two More Rounds' : 'Three Rounds to Go'}</div>
        <p>
          After {MIN_ROUNDS} finished 18-hole rounds, ShotGrade looks at what keeps costing you and builds a practice
          routine around it.
        </p>
        <div className="practice-steps" aria-hidden="true">
          {Array.from({ length: MIN_ROUNDS }, (_, i) => (
            <i key={i} className={i < rounds ? 'on' : ''} />
          ))}
        </div>
        <div className="muted small">
          {rounds} of {MIN_ROUNDS} rounds. The plan gets firmer at {WINDOW}.
        </div>
      </div>
      <div className="callout">
        Tip: tap a miss reason on your C and D shots. That tells Practice which drill to pick, not just which part of
        your game.
      </div>
    </>
  )
}

function Focus({ rec, go }: { rec: Recommendation; go: (v: View) => void }) {
  const { focus, runnerUp } = rec
  const max = Math.max(...rec.areas.map((a) => a.poor), 1)
  const putting = rec.areas.find((a) => a.area === 'P')
  return (
    <>
      <p className="muted small center practice-basis">
        {rec.early ? `An early read from ${rec.roundIds.length} rounds. It gets firmer at ${WINDOW}.` : `Based on your last ${WINDOW} rounds`}
      </p>
      <div className="practice-card">
        <div className="eyebrow">Work On This First</div>
        <div className="practice-name">{AREA[focus.area]}</div>
        <p>
          <strong>
            {focus.poor} of {focus.stats.graded}
          </strong>{' '}
          graded C or D{focus.stats.grades.D > 0 && `, and ${focus.stats.grades.D} of those ${focus.stats.grades.D === 1 ? 'was' : 'were'} costly`}.
        </p>
        <Why a={focus} />
        <button className="btn primary big" onClick={() => go({ name: 'practice-routine' })}>
          See My Routine
        </button>
      </div>
      {runnerUp && (
        <div className="card">
          <div className="eyebrow">Then This</div>
          <div className="card-title">{AREA[runnerUp.area]}</div>
          <div className="muted small">
            {runnerUp.poor} of {runnerUp.stats.graded} graded C or D
            {runnerUp.stats.grades.D > 0 && `, ${runnerUp.stats.grades.D} of them costly`}.
            {runnerUp.threePutts > 0 && ` ${count(runnerUp.threePutts, 'three-putt')}.`}
          </div>
        </div>
      )}
      <h2>Where Your C and D Shots Came From</h2>
      {rec.areas.map((a) => (
        <div key={a.area} className="practice-area">
          <span>{ROW[a.area]}</span>
          <div className="bar">
            {(['C', 'D'] as const).map(
              (g) =>
                a.stats.grades[g] > 0 && (
                  <div key={g} className={`bar-seg g-${g}`} style={{ width: `${(100 * a.stats.grades[g]) / max}%` }}>
                    {a.stats.grades[g]}
                  </div>
                ),
            )}
            {a.poor === 0 && <span className="muted small">None</span>}
          </div>
        </div>
      ))}
      <div className="legend small muted">
        <span className="dot g-C" /> C Poor <span className="dot g-D" /> D Costly, counts double
      </div>
      {putting && putting.threePutts > 0 && (
        <p className="muted small">
          You also had {count(putting.threePutts, 'three-putt')}. They count against your putting even when each putt was graded well.
        </p>
      )}
    </>
  )
}

/** The proof for the drills picked: the miss that stands out, or that none does. */
function Why({ a }: { a: AreaFinding }) {
  const f = a.finding
  if (f.pattern === 'lag')
    return (
      <p>
        You also had <strong>{count(a.threePutts, 'three-putt')}</strong>, so this starts with speed.
      </p>
    )
  if (f.pattern === 'general')
    return (
      <p>
        {f.withReason < 6
          ? 'Not enough miss reasons yet to say why, so this is an all-round routine. Tap a reason on your C and D shots to sharpen it.'
          : 'No single miss stands out, so this is an all-round routine.'}
      </p>
    )
  return (
    <p>
      When you gave a reason, the most common miss was <strong>{MISS_WORDS[f.pattern]}</strong>: {f.count} of {f.withReason}
      {f.side && `, mostly ${f.side}`}.
    </p>
  )
}

function Working({ plan, p, go }: { plan: PracticePlan; p: Progress; go: (v: View) => void }) {
  const [asking, setAsking] = useState(false)
  const name = AREA[plan.area]
  const are = isPlural(plan.area) ? 'Are' : 'Is'
  const soon = p.verdict === 'too-soon'
  const heading = {
    'too-soon': name,
    better: `${name} ${are} Better`,
    same: `${name} ${are} About the Same`,
    worse: `${name} ${isPlural(plan.area) ? 'Have' : 'Has'} Slipped`,
  }[p.verdict]
  const waiting = p.since.rounds < VERDICT_ROUNDS
  return (
    <>
      <div className="practice-card">
        <div className="eyebrow">{soon ? "What You're Working On" : 'Is It Working?'}</div>
        <div className="practice-name">{heading}</div>
        {TITLE[plan.pattern] && soon && <p className="card-title">{TITLE[plan.pattern]}</p>}
        <p>
          {p.since.rounds === WINDOW ? `Your last ${WINDOW} rounds` : count(p.since.rounds, 'round')} since you started this plan,
          and you have practiced it {count(plan.sessions.length, 'time')}.
        </p>
        {waiting ? (
          <>
            <div className="practice-steps" aria-hidden="true">
              {Array.from({ length: VERDICT_ROUNDS }, (_, i) => (
                <i key={i} className={i < p.since.rounds ? 'on' : ''} />
              ))}
            </div>
            <div className="muted small">
              Too soon to tell. After {VERDICT_ROUNDS} finished 18-hole rounds, this shows whether it's working.
            </div>
          </>
        ) : soon ? (
          <div className="muted small">There aren't enough graded shots to compare yet.</div>
        ) : (
          <Compare plan={plan} p={p} />
        )}
      </div>
      <button className="btn primary big" onClick={() => go({ name: 'practice-routine' })}>
        {soon ? 'See My Routine' : 'Keep This Plan'}
      </button>
      {asking ? (
        <div className="card confirm-ok">
          <p>Pick a new focus from your latest rounds? This ends the plan you're on.</p>
          <div className="row-between">
            <button className="btn" onClick={() => setAsking(false)}>
              Cancel
            </button>
            <button className="btn primary" onClick={() => savePractice(endPlan(plan))}>
              New Plan
            </button>
          </div>
        </div>
      ) : (
        <button className="btn outline wide" onClick={() => setAsking(true)}>
          Build a New Plan
        </button>
      )}
      <p className="muted small">Your focus stays put until you build a new plan, so it doesn't jump around after every round.</p>
    </>
  )
}

const PER_ROUND: Partial<Record<Pattern, string>> = {
  short: 'Short per round',
  long: 'Long per round',
  direction: 'Left or right per round',
  contact: 'Fat or thin per round',
  decision: 'Bad decisions per round',
}

function Compare({ plan, p }: { plan: PracticePlan; p: Progress }) {
  const extra = plan.area === 'P' ? 'Three-putts per round' : PER_ROUND[plan.pattern]
  const rows: [string, number | null, number | null, (v: number) => string, boolean][] = [
    ['Graded A or B', p.before.qualityPct, p.since.qualityPct, (v) => fmtPct(v, 0), true],
    ['Costly per round', p.before.costlyPerRound, p.since.costlyPerRound, (v) => v.toFixed(1), false],
  ]
  if (extra) rows.push([extra, p.before.patternPerRound, p.since.patternPerRound, (v) => v.toFixed(1), false])
  return (
    <table className="practice-compare">
      <thead>
        <tr>
          <th></th>
          <th>{count(p.before.rounds, 'round')} before</th>
          <th>{count(p.since.rounds, 'round')} since</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, b, s, fmt, higherIsBetter]) => {
          const same = b === null || s === null || fmt(b) === fmt(s)
          const good = !same && s! > b! === higherIsBetter
          return (
            <tr key={label}>
              <td>{label}</td>
              <td>{b === null ? '–' : fmt(b)}</td>
              <td className={same ? '' : good ? 'better' : 'worse'}>{s === null ? '–' : fmt(s)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/** What to buy at the range: "36 balls/small bucket", plus any part done at the green. */
function ballsLine(r: Routine, f: PlanFocus): string {
  if (r.rangeBalls === 0) return 'no range balls needed'
  const areas = r.runnerUp.length ? [f.area, f.runnerUpArea] : [f.area]
  const green = areas.includes('S') ? ' + short game' : areas.includes('P') ? ' + putting' : ''
  return `${r.rangeBalls} balls/${bucket(r.rangeBalls)} bucket${green}`
}

/** The drills to do: 30 minutes on the focus, or 60 with the runner-up added. */
export function PracticeRoutine({ go }: { go: (v: View) => void }) {
  const data = useLiveQuery(async () => ({ rounds: await db.rounds.toArray(), plans: await db.practice.toArray() }), [])
  const [minutes, setMinutes] = useState<30 | 60>(30)
  const [saving, setSaving] = useState(false)
  const back = () => go({ name: 'practice' })
  const plan = data ? activePlan(data.plans) : null
  const rec = data ? recommend(data.rounds) : null
  const focus = plan ?? (rec && planFocus(rec))

  if (!data || !focus)
    return (
      <div className="page">
        <TopBar title="My Routine" onBack={back} />
        <p className="muted">{data ? 'No routine yet. Play a few more rounds first.' : 'Loading…'}</p>
      </div>
    )

  const routine = buildRoutine(focus, minutes)
  const steps = routine.focus.length + routine.runnerUp.length
  const practiced = async () => {
    setSaving(true)
    const next = addSession(plan ?? startPlan(focus, rec!.roundIds), minutes)
    await savePractice(next)
    go({ name: 'practice', logged: next.sessions[next.sessions.length - 1].id })
  }

  return (
    <div className="page">
      <TopBar title="My Routine" onBack={back} />
      <h1 className="practice-name routine">{routineTitle(focus.area, focus.pattern)}</h1>
      {focus.runnerUpArea && (
        <div className="seg">
          {([30, 60] as const).map((m) => (
            <button key={m} className={minutes === m ? 'on' : ''} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>
              {m} Minutes
            </button>
          ))}
        </div>
      )}
      <p className="muted small center practice-basis">
        {steps} drills · {ballsLine(routine, focus)}
      </p>
      {routine.focus.map((s, i) => (
        <DrillCard key={s.drill.id} n={i + 1} step={s} />
      ))}
      {routine.runnerUp.length > 0 && <h2>Then {AREA[focus.runnerUpArea!]}</h2>}
      {routine.runnerUp.map((s, i) => (
        <DrillCard key={s.drill.id} n={routine.focus.length + i + 1} step={s} />
      ))}
      <button className="btn primary big" disabled={saving} onClick={practiced}>
        I Practiced This
      </button>
      {!plan && <p className="muted small">Your plan starts the first time you tap this. Then ShotGrade watches whether your rounds improve.</p>}
    </div>
  )
}

function DrillCard({ n, step: { drill, minutes } }: { n: number; step: RoutineStep }) {
  return (
    <div className="card drill">
      <div className="row-between">
        <strong>
          {n}. {drill.name}
        </strong>
        <span className="muted small">
          {minutes} min · {drill.balls} balls
        </span>
      </div>
      <p>{drill.how}</p>
      <div className="drill-goal">
        <strong>Goal:</strong> {drill.goal}
      </div>
    </div>
  )
}
