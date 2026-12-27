import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { View } from '../App'
import { db, deleteDrillScore, savePractice, saveScore } from '../data/db'
import { areaOf, DRILLS, type Drill, type PracticeArea } from '../domain/drills'
import {
  bestScore,
  changeScore,
  drillGroups,
  gain,
  metGoal,
  newScore,
  pastPlans,
  planDrills,
  planScores,
  scoresFor,
  type DrillHistory,
  type DrillScore,
} from '../domain/drillScores'
import { activePlan, endPlan, openSession, progress, restartPlan, type PracticePlan } from '../domain/practice'
import type { Round } from '../domain/types'
import { DrillText } from './DrillText'
import { clearDraftSwaps } from './draftSwaps'
import { TopBar } from './NewRound'
import { Compare } from './Practice'
import { AREA, count, shortDay, TITLE } from './practiceNames'
import { GoalMet, ScoreSheet, scoreText } from './ScoreSheet'

const FILTERS: [PracticeArea | undefined, string][] = [
  [undefined, 'All'],
  ['T', 'Tee'],
  ['A', 'Approach'],
  ['S', 'Short'],
  ['P', 'Putting'],
]

/** Everything practiced so far: every drill with its scores, and the plans that have ended. */
export function PracticeHistory({ tab, area, go }: { tab: 'drills' | 'plans'; area?: PracticeArea; go: (v: View) => void }) {
  const data = useLiveQuery(
    async () => ({ rounds: await db.rounds.toArray(), plans: await db.practice.toArray(), scores: await db.scores.toArray() }),
    [],
  )
  return (
    <div className="page">
      <TopBar title="My Practice" onBack={() => go({ name: 'practice' })} />
      <div className="seg">
        <button className={tab === 'drills' ? 'on' : ''} aria-pressed={tab === 'drills'} onClick={() => go({ name: 'practice-history', tab: 'drills' })}>
          Drills
        </button>
        <button className={tab === 'plans' ? 'on' : ''} aria-pressed={tab === 'plans'} onClick={() => go({ name: 'practice-history', tab: 'plans' })}>
          Past Plans
        </button>
      </div>
      {!data ? (
        <p className="muted">Loading…</p>
      ) : tab === 'drills' ? (
        <DrillList scores={data.scores} plan={activePlan(data.plans)} area={area} go={go} />
      ) : (
        <PastPlans {...data} go={go} />
      )}
    </div>
  )
}

function DrillList({ scores, plan, area, go }: { scores: DrillScore[]; plan: PracticePlan | null; area?: PracticeArea; go: (v: View) => void }) {
  const groups = drillGroups(scores, plan)
  const show = (list: DrillHistory[]) => list.filter((r) => !area || areaOf(r.drill) === area)
  const never = show(groups.never)
  const section = (title: string, list: DrillHistory[]) =>
    list.length > 0 && (
      <>
        <h2>{title}</h2>
        <div className="settings-list drill-list">
          {list.map((r) => (
            <DrillRow
              key={r.drill.id}
              row={r}
              onOpen={() => go({ name: 'drill', drillId: r.drill.id, back: { name: 'practice-history', tab: 'drills', area } })}
            />
          ))}
        </div>
      </>
    )
  return (
    <>
      <div className="filter-chips">
        {FILTERS.map(([a, label]) => (
          <button key={label} className={a === area ? 'on' : ''} aria-pressed={a === area} onClick={() => go({ name: 'practice-history', tab: 'drills', area: a })}>
            {label}
          </button>
        ))}
      </div>
      {section('In Your Plan Now', show(groups.current))}
      {section('Scored Before', show(groups.before))}
      {section(`Not Scored Yet (${never.length})`, never)}
    </>
  )
}

function DrillRow({ row: { drill, scores }, onOpen }: { row: DrillHistory; onOpen: () => void }) {
  const last = scores[scores.length - 1]
  return (
    <button className="settings-row drill-row" onClick={onOpen}>
      <span className="drill-row-name">
        <strong>{drill.name}</strong>
        <span className="muted small">
          {AREA[areaOf(drill)]}
          {last && ` · ${shortDay(last.at)}`}
        </span>
      </span>
      {scores.length > 1 && <Spark drill={drill} scores={scores} />}
      <span className="drill-row-score">
        {last ? (
          <>
            <span>
              <strong>{last.score}</strong> <span className="muted small">{drill.putts ? 'putts' : `of ${last.outOf}`}</span>
            </span>
            {metGoal(drill, last.score) && <span className="goal-met">✓ Goal</span>}
          </>
        ) : (
          <span className="muted small">No score</span>
        )}
      </span>
      <span className="muted" aria-hidden="true">
        ›
      </span>
    </button>
  )
}

/** The scale a drill is drawn on: none to all of the balls, or a band around the putts taken. */
function scale(d: Drill, list: DrillScore[]): [number, number] {
  if (!d.putts) return [0, Math.max(d.balls, ...list.map((s) => s.outOf))]
  const all = [d.target, ...list.map((s) => s.score)]
  return [Math.min(...all) - 2, Math.max(...all) + 2]
}
const MAX_POINTS = 10

function Spark({ drill, scores }: { drill: Drill; scores: DrillScore[] }) {
  const list = scores.slice(-MAX_POINTS)
  const [lo, hi] = scale(drill, list)
  const y = (n: number) => 26 - ((n - lo) / (hi - lo)) * 22
  const pts = list.map((s, i) => [4 + (i * 52) / (list.length - 1), y(s.score)])
  const [ex, ey] = pts[pts.length - 1]
  return (
    <svg className="spark" width="60" height="30" aria-hidden="true">
      <line x1="2" x2="58" y1={y(drill.target)} y2={y(drill.target)} className="chart-goal" />
      <polyline points={pts.map((p) => p.join()).join(' ')} className="chart-line" />
      <circle cx={ex} cy={ey} r="3.5" className="chart-dot" />
    </svg>
  )
}

/** One drill: how to do it, every score, and where they're heading. */
export function DrillView({ drillId, back, go }: { drillId: string; back: View; go: (v: View) => void }) {
  const data = useLiveQuery(async () => ({ plans: await db.practice.toArray(), scores: await db.scores.where('drillId').equals(drillId).toArray() }), [drillId])
  const [open, setOpen] = useState<DrillScore | 'new' | null>(null)
  const [how, setHow] = useState(false)
  const drill = DRILLS[drillId]
  if (!drill || !data)
    return (
      <div className="page">
        <TopBar title="Drill" onBack={() => go(back)} />
        <p className="muted">{drill ? 'Loading…' : 'This drill is no longer on the list.'}</p>
      </div>
    )

  const scores = scoresFor(data.scores, drill.id)
  const last = scores[scores.length - 1]
  const plan = activePlan(data.plans)
  // A drill from the plan counts toward it; anything else is on its own.
  const mine = plan && planDrills(plan).some((d) => d.id === drill.id) ? plan : null
  const save = (n: number) =>
    open === 'new' ? saveScore(newScore(drill, n, mine?.id ?? null, openSession(mine)?.id ?? null)) : saveScore(changeScore(open!, n))

  return (
    <div className="page">
      <TopBar title="Drill" onBack={() => go(back)} />
      <div className="eyebrow">{AREA[areaOf(drill)]}</div>
      <h1 className="practice-name drill-title">{drill.name}</h1>
      {last && (
        <div className="card drill-kpis">
          <Kpi v={last.score} of={drill.putts ? undefined : last.outOf} label="Latest" />
          <Kpi v={bestScore(drill, scores)!} label="Best" />
          <Kpi v={scores.length} label={scores.length === 1 ? 'Time scored' : 'Times scored'} />
        </div>
      )}
      {scores.length > 1 && (
        <div className="card">
          <div className="card-title">
            {drill.putts ? 'Putts Over 9 Holes' : `Your Scores, Out of ${drill.balls}`}
            {scores.length > MAX_POINTS && <span className="muted small"> · last {MAX_POINTS}</span>}
          </div>
          <Chart drill={drill} scores={scores} />
        </div>
      )}
      {last && <Story drill={drill} scores={scores} />}
      {(how || !last) && (
        <div className="card drill">
          <DrillText drill={drill} />
        </div>
      )}
      <button className="btn primary big" onClick={() => setOpen('new')}>
        Log Score
      </button>
      {last && !how && (
        <button className="btn outline wide" onClick={() => setHow(true)}>
          How to Do This Drill
        </button>
      )}
      {last && (
        <>
          <h2>Your Scores</h2>
          <div className="settings-list">
            {[...scores].reverse().map((s) => (
              <button key={s.id} className="settings-row score-line" onClick={() => setOpen(s)}>
                <span>{shortDay(s.at)}</span>
                <span>
                  <GoalMet drill={drill} score={s.score} /> <strong>{scoreText(drill, s.score, s.outOf)}</strong>{' '}
                  <span className="muted" aria-hidden="true">
                    ›
                  </span>
                </span>
              </button>
            ))}
          </div>
          <p className="muted small">Tap a score to change or delete it.</p>
        </>
      )}
      {open && (
        <ScoreSheet
          drill={drill}
          earlier={open === 'new' ? scores : scores.slice(0, scores.findIndex((s) => s.id === open.id))}
          value={open === 'new' ? undefined : open.score}
          onSave={save}
          onDelete={open === 'new' ? undefined : () => deleteDrillScore(open)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  )
}

const Kpi = ({ v, of, label }: { v: number; of?: number; label: string }) => (
  <div>
    <div className="kpi-v">
      {v}
      {of !== undefined && <span className="muted small"> of {of}</span>}
    </div>
    <div className="muted small">{label}</div>
  </div>
)

function Story({ drill, scores }: { drill: Drill; scores: DrillScore[] }) {
  const last = scores[scores.length - 1]
  const met = metGoal(drill, last.score)
  const firstMet = met && !scores.slice(0, -1).some((s) => metGoal(drill, s.score))
  const text =
    scores.length === 1
      ? met
        ? 'You met the goal on your first score.'
        : `Your first score. The goal is ${drill.goal}.`
      : `You started at ${scores[0].score} and you're now at ${last.score}.${firstMet ? ' This was your first time meeting the goal.' : ''}`
  return <div className="callout">{text}</div>
}

function Chart({ drill, scores }: { drill: Drill; scores: DrillScore[] }) {
  const list = scores.slice(-MAX_POINTS)
  const [lo, hi] = scale(drill, list)
  const W = 334
  const H = 170
  const x = (i: number) => 34 + (i * (W - 34 - 26)) / (list.length - 1)
  const y = (n: number) => 18 + ((hi - n) / (hi - lo)) * (H - 18 - 26)
  const last = list.length - 1
  // Every date fits up to 5 scores; past that, the first and last.
  const dated = (i: number) => list.length <= 5 || i === 0 || i === last
  return (
    <svg
      className="drill-chart"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Scores over time: ${list.map((s) => `${shortDay(s.at)}, ${s.score}`).join('; ')}. The goal is ${drill.goal}.`}
    >
      {[lo, hi].map((n) => (
        <g key={n}>
          <line x1="26" x2={W - 14} y1={y(n)} y2={y(n)} className="chart-grid" />
          <text x="20" y={y(n) + 4} textAnchor="end">
            {n}
          </text>
        </g>
      ))}
      <line x1="26" x2={W - 14} y1={y(drill.target)} y2={y(drill.target)} className="chart-goal" />
      <text x="20" y={y(drill.target) + 4} textAnchor="end" className="chart-strong">
        {drill.target}
      </text>
      <polyline points={list.map((s, i) => `${x(i)},${y(s.score)}`).join(' ')} className="chart-line" />
      {list.map((s, i) => (
        <g key={s.id}>
          <circle cx={x(i)} cy={y(s.score)} r="5" className="chart-dot" />
          {dated(i) && (
            <text x={x(i)} y={H - 6} textAnchor={i === last ? 'end' : i === 0 ? 'start' : 'middle'} dx={i === last ? 12 : i === 0 ? -8 : 0}>
              {new Date(s.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
            </text>
          )}
        </g>
      ))}
      <text x={x(last)} y={y(list[last].score) - 10} textAnchor="middle" className="chart-last">
        {list[last].score}
      </text>
    </svg>
  )
}

function PastPlans({ rounds, plans, scores, go }: { rounds: Round[]; plans: PracticePlan[]; scores: DrillScore[]; go: (v: View) => void }) {
  const past = pastPlans(plans)
  const active = activePlan(plans)
  if (!past.length)
    return (
      <div className="practice-card quiet">
        <div className="practice-name drill-title">No Past Plans Yet</div>
        <p>When you build a new plan, the one you finish is kept here with your drill scores and how your rounds changed.</p>
      </div>
    )
  return (
    <>
      {past.map((p) => (
        <PastPlan key={p.id} plan={p} rounds={rounds} drills={planScores(scores, p.id)} active={active} go={go} />
      ))}
    </>
  )
}

function PastPlan({
  plan,
  rounds,
  drills,
  active,
  go,
}: {
  plan: PracticePlan
  rounds: Round[]
  drills: DrillHistory[]
  active: PracticePlan | null
  go: (v: View) => void
}) {
  const [asking, setAsking] = useState(false)
  const p = progress(plan, rounds)
  const again = async () => {
    await savePractice(...(active ? [endPlan(active)] : []), restartPlan(plan, rounds))
    clearDraftSwaps()
    go({ name: 'practice' })
  }
  const name = AREA[plan.area].toLowerCase()
  const verdict = {
    'too-soon': `${count(p.since.rounds, 'round')} on this plan wasn't enough to compare.`,
    better: `Your ${name} got better while you were on this plan.`,
    same: `Your ${name} stayed about the same.`,
    worse: `Your ${name} slipped while you were on this plan.`,
  }[p.verdict]
  const same = active?.area === plan.area && active.pattern === plan.pattern
  return (
    <div className="practice-card quiet past-plan">
      <div className="eyebrow">
        {shortDay(plan.startedAt)} to {shortDay(plan.endedAt!)}
      </div>
      <div className="practice-name drill-title">{AREA[plan.area]}</div>
      {TITLE[plan.pattern] && <p className="card-title">{TITLE[plan.pattern]}</p>}
      <p>You practiced this {count(plan.sessions.length, 'time')}.</p>
      <h2>Your Drills</h2>
      {drills.length ? (
        <table className="practice-compare">
          <thead>
            <tr>
              <th></th>
              <th>First</th>
              <th>Last</th>
            </tr>
          </thead>
          <tbody>
            {drills.map(({ drill, scores }) => {
              const [first, last] = [scores[0], scores[scores.length - 1]]
              const by = gain(drill, first.score, last.score)
              return (
                <tr key={drill.id}>
                  <td>
                    <button className="link past-drill" onClick={() => go({ name: 'drill', drillId: drill.id, back: { name: 'practice-history', tab: 'plans' } })}>
                      {drill.name}
                    </button>
                    <div className="muted small">{drill.putts ? 'Total putts' : `Out of ${last.outOf}`}</div>
                  </td>
                  <td>{first.score}</td>
                  <td className={by > 0 ? 'better' : by < 0 ? 'worse' : ''}>{scores.length > 1 ? last.score : '–'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      ) : (
        <p className="muted">No drill scores were logged.</p>
      )}
      <h2>On the Course</h2>
      {p.verdict !== 'too-soon' && <Compare plan={plan} p={p} />}
      <div className="callout">{verdict}</div>
      {asking ? (
        <div className="card confirm-ok">
          <p>
            Go back to {name}? This ends your {AREA[active!.area].toLowerCase()} plan and keeps it here.
          </p>
          <div className="row-between">
            <button className="btn" onClick={() => setAsking(false)}>
              Cancel
            </button>
            <button className="btn primary" onClick={again}>
              Switch Plans
            </button>
          </div>
        </div>
      ) : (
        !same && (
          <button className="btn outline wide" onClick={() => (active ? setAsking(true) : again())}>
            Practice This Again
          </button>
        )
      )}
    </div>
  )
}
