import { useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../data/db'
import { computeRoundStats, type SegmentStats } from '../domain/stats'
import { buildBreakdown, type Breakdown } from '../domain/breakdown'
import { buildRecap } from '../domain/recap'
import { potentialScore, roundPriority } from '../domain/potential'
import type { Category, Miss, Round } from '../domain/types'
import { CATEGORY_LABEL, MISS_LABEL } from '../domain/types'
import { eventCode } from '../domain/codes'
import { teeLabel } from '../domain/courseTees'
import { holeScore } from '../domain/holeLogic'
import { download, roundCsv, roundJson } from '../data/export'
import { DeleteRound } from './DeleteRound'
import { BrandBlock } from './Brand'
import { BreakdownSheet } from './BreakdownSheet'
import { fmtDate, fmtPct, fmtToPar } from './format'
import { GradeBar } from './GradeBar'
import { TopBar } from './NewRound'
import { PotentialCard, PriorityCard } from './PotentialCards'
import { ReportIndex } from './ReportIndex'
import { FORMAT_INFO, groupView, strokesText } from '../domain/group'
import { fmtIndex } from './useIndex'
import type { View } from '../App'

const CAT_NAMES: Record<Category, string> = { ...CATEGORY_LABEL, T: 'Tee shots', P: 'Putting' }

export function Report({ roundId, back, go }: { roundId: string; back?: View; go: (v: View) => void }) {
  const round = useLiveQuery(() => db.rounds.get(roundId), [roundId])
  if (!round) return <div className="page muted">Loading…</div>
  return <ReportBody round={round} go={go} back={back} />
}

/** A friend's round, shown read-only: no editing, index line, exports or delete. */
export interface FriendContext {
  name: string
  back: View
}

/** The public sample report: `intro` goes under the top bar, and the page stops after Why You Missed. */
export interface SampleContext {
  onBack: () => void
  intro: ReactNode
}

export function ReportBody({ round, go, friend, sample, back }: { round: Round; go: (v: View) => void; friend?: FriendContext; sample?: SampleContext; back?: View }) {
  const [breakdown, setBreakdown] = useState<Breakdown | null>(null)
  const roundId = round.id
  const s = computeRoundStats(round)
  const cats = (['T', 'A', 'S', 'R', 'P'] as Category[]).filter((c) => s.byCategory[c].graded > 0)
  const potential = potentialScore(round)
  const priority = roundPriority(round)
  const recap = buildRecap(round, friend?.name, priority?.area)
  const misses = (Object.entries(s.misses) as [Miss, number][]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])
  const maxMiss = Math.max(1, ...misses.map(([, n]) => n))
  const base = `ShotGrade_${round.date}_${round.course.name.replace(/\W+/g, '_')}`

  return (
    <div className="page report">
      <div className="no-print">
        <TopBar
          title={sample ? 'Sample Round' : friend ? `${friend.name}'s Round` : 'Round Report'}
          onBack={sample ? sample.onBack : () => go(friend ? friend.back : (back ?? { name: 'home' }))}
          right={
            friend || sample ? null : round.status === 'in_progress' ? (
              <button className="link" onClick={() => go({ name: 'play', roundId })}>
                Resume
              </button>
            ) : (
              <button className="link" onClick={() => go({ name: 'play', roundId })}>
                Edit
              </button>
            )
          }
        />
      </div>
      {sample?.intro}
      <BrandBlock compact />

      <section className="hero">
        <div>
          <div className="card-title">{round.course.name}</div>
          <div className="muted small">
            {fmtDate(round.date)} · {teeLabel(round.course.tee)} tees
            {round.course.rating ? ` · ${round.course.rating}/${round.course.slope}` : ''}
            {round.conditions?.temperature || round.conditions?.wind
              ? ` · ${[round.conditions.temperature, round.conditions.wind].filter(Boolean).join(', ')}`
              : ''}
          </div>
        </div>
        <div className="kpis">
          <Kpi label="Score" value={`${s.gross}`} sub={fmtToPar(s.toPar)} />
          <Kpi label="Quality (A/B)" value={fmtPct(s.overall.qualityPct)} sub={`${s.overall.quality} of ${s.overall.graded}`} />
          <Kpi label="Costly (D)" value={`${s.overall.grades.D}`} sub={`${s.penalties} penalty stroke${s.penalties === 1 ? '' : 's'}`} />
        </div>
        {s.front && s.back && (
          <div className="muted small">
            Front {s.front.score} ({fmtToPar(s.front.score - s.front.par)}) · Back {s.back.score} (
            {fmtToPar(s.back.score - s.back.par)})
          </div>
        )}
      </section>

      {potential && <PotentialCard potential={potential} par={s.par} name={friend?.name} />}
      {potential && priority && (
        <PriorityCard
          priority={priority}
          of={potential.holes.length}
          name={friend?.name}
          onShots={() => setBreakdown(buildBreakdown(round, { area: priority.area }))}
          onPractice={friend || sample ? undefined : () => go({ name: 'practice' })}
        />
      )}

      {breakdown && <BreakdownSheet breakdown={breakdown} name={friend?.name} onClose={() => setBreakdown(null)} />}

      <GroupSummary round={round} gross={s.gross} go={friend ? undefined : go} />

      {!friend && !sample && <ReportIndex round={round} go={go} />}

      {recap.length > 0 && (
        <section>
          <h2>Round Recap{round.status === 'in_progress' ? ' (So Far)' : ''}</h2>
          <ul className="recap">
            {recap.map((r) => (
              <li key={r.id}>
                <button className={`recap-item opens ${r.kind}`} onClick={() => setBreakdown(buildBreakdown(round, r.about, r.detail))}>
                  <span>
                    <strong>{r.title}.</strong> {r.detail}
                  </span>
                  <span className="index-chev no-print" aria-hidden="true">
                    ›
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="muted small">Built only from {sample ? "the golfer's" : friend ? `${friend.name}'s` : 'your'} grades and hole results.</p>
        </section>
      )}

      <section>
        <h2>What Drove the Score?</h2>
        {cats.map((c) => (
          <button key={c} className="cat-row" onClick={() => setBreakdown(buildBreakdown(round, { area: c }))}>
            <div className="row-between small">
              <strong>{CAT_NAMES[c]}</strong>
              <span>
                {s.byCategory[c].quality}/{s.byCategory[c].graded} quality ({fmtPct(s.byCategory[c].qualityPct)})
                <span className="index-chev no-print" aria-hidden="true">
                  ›
                </span>
              </span>
            </div>
            <GradeBar s={s.byCategory[c]} />
          </button>
        ))}
        <div className="legend small muted">
          <span className="dot g-A" />A excellent <span className="dot g-B" />B acceptable <span className="dot g-C" />C poor{' '}
          <span className="dot g-D" />D costly
        </div>
      </section>

      {s.front && s.back && (
        <section>
          <h2>Front Nine vs. Back Nine</h2>
          {[
            ['Front 9', s.frontGrades],
            ['Back 9', s.backGrades],
          ].map(([label, seg]) => (
            <div key={label as string} className="cat-row">
              <div className="row-between small">
                <strong>
                  {label as string}: {fmtPct((seg as SegmentStats).qualityPct)} quality
                </strong>
                <span className="d-text">{(seg as SegmentStats).grades.D} D shots</span>
              </div>
              <GradeBar s={seg as SegmentStats} />
            </div>
          ))}
        </section>
      )}

      <section>
        <h2>Why You Missed</h2>
        {misses.length === 0 && <p className="muted small">No miss reasons recorded.</p>}
        {misses.map(([m, n]) => (
          <div key={m} className="miss-bar">
            <span>{MISS_LABEL[m]}</span>
            <div className="track">
              <div style={{ width: `${(100 * n) / maxMiss}%` }} />
            </div>
            <strong>{n}</strong>
          </div>
        ))}
        <p className="muted small">
          {s.poorWithReason} of {s.poorShots} C/D shots have a recorded reason ({fmtPct(s.missCompletenessPct)}). Missing
          reasons are unknown, not evidence of no miss.
        </p>
      </section>

      {!sample && (
      <>
      <section>
        <h2>Traditional Stats</h2>
        <div className="stat-grid">
          <Stat label="Fairways" v={`${s.fairways.hit}/${s.fairways.known}`} note={s.fairways.known < s.fairways.eligible ? `${s.fairways.eligible - s.fairways.known} not recorded` : undefined} />
          <Stat label="Greens in reg." v={`${s.gir.hit}/${s.gir.known}`} />
          <Stat label="Putts" v={`${s.putts}`} note={s.holesPlayed ? `${(s.putts / s.holesPlayed).toFixed(2)} per hole` : undefined} />
          <Stat label="Three-putts" v={`${s.threePutts}`} />
          <Stat label="Scrambling" v={`${s.scrambling.saved}/${s.scrambling.chances}`} />
          <Stat label="Penalty strokes" v={`${s.penalties}`} />
          <Stat
            label="Birdie / par / bogey / double+"
            v={`${s.scoreTypes.birdieOrBetter}/${s.scoreTypes.pars}/${s.scoreTypes.bogeys}/${s.scoreTypes.doublesOrWorse}`}
          />
        </div>
      </section>

      {s.criticalStretches.length > 0 && (
        <section>
          <h2>Critical Stretches</h2>
          {s.criticalStretches.map((c) => (
            <p key={c.from} className="callout">
              Holes {c.from}–{c.to}: {fmtToPar(c.overPar)} with {c.costly} costly shots.
            </p>
          ))}
          <p className="muted small">Clusters of over-par holes with costly shots. They show where, not why.</p>
        </section>
      )}

      <section>
        <h2>Shot-Level Audit</h2>
        <table className="audit">
          <tbody>
            {round.holes
              .filter((h) => h.events.length)
              .map((h) => {
                const sc = holeScore(h)
                return (
                  <tr key={h.number}>
                    <td>{h.number}</td>
                    <td className="muted">P{h.par}</td>
                    <td>
                      <strong>{sc}</strong> <span className="muted small">{fmtToPar(sc - h.par)}</span>
                    </td>
                    <td className="codes">
                      {h.events.map((e) => (
                        <span key={e.id} className={`chip sm ${e.kind === 'penalty' ? 'pen' : `g-${e.grade}`}`}>
                          {eventCode(e)}
                        </span>
                      ))}
                    </td>
                  </tr>
                )
              })}
          </tbody>
        </table>
        <p className="muted small">
          Rubric {round.rubricVersion}. Grades are the golfer's own assessment of execution, not measured strokes gained.
        </p>
      </section>

      {friend ? (
        <p className="muted small">Shared by {friend.name}. Only they can change it.</p>
      ) : (
      <>
      <div className="footer-actions no-print">
        {round.status === 'complete' && (
          <button className="btn" onClick={() => go({ name: 'play', roundId })}>
            Edit round
          </button>
        )}
        <button className="btn" onClick={() => window.print()}>
          Print / PDF
        </button>
        <button className="btn" onClick={() => download(`${base}.json`, roundJson(round))}>
          Export JSON
        </button>
        <button className="btn" onClick={() => download(`${base}.csv`, roundCsv(round), 'text/csv')}>
          Export CSV
        </button>
      </div>
      <div className="no-print">
        <DeleteRound round={round} onDeleted={() => go({ name: 'home' })} />
      </div>
      </>
      )}
      </>
      )}
    </div>
  )
}

function GroupSummary({ round, gross, go }: { round: Round; gross: number; go?: (v: View) => void }) {
  const gv = groupView(round)
  if (!gv || !round.group) return null
  const me = gv.rows[0]
  return (
    <section>
      <h2>Playing With</h2>
      {round.group.match && go && (
        <button className="card friend-request-line" onClick={() => go({ name: 'match', matchId: round.group!.match!.id, roundId: round.id })}>
          <span>
            {round.group.format === 'stroke' ? (
              <>
                <strong>Live stroke play</strong> leaderboard
              </>
            ) : (
              <>
                <strong>Live match</strong> scoreboard{round.status === 'complete' ? ' and Why You Won' : ''}
              </>
            )}
          </span>
          <span className="index-chev" aria-hidden="true">›</span>
        </button>
      )}
      <p className="muted small">
        {FORMAT_INFO[round.group.format].label} at {round.group.allowance}%. Indexes as of the day of the round.
      </p>
      <table className="audit strokes-table">
        <thead>
          <tr>
            <th>Golfer</th>
            <th>Index</th>
            <th>Tee</th>
            <th>Strokes</th>
          </tr>
        </thead>
        <tbody>
          {gv.rows.map((r) => (
            <tr key={r.player.id}>
              <td>{r.player.name}</td>
              <td>
                {fmtIndex(r.player.index)}
                {(r.player.kind === 'guest' || r.player.typedIndex) && <span className="muted small"> typed</span>}
              </td>
              <td>{r.player.tee.name}</td>
              <td>{strokesText(r.strokes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {round.status === 'complete' && me.playingHandicap !== 0 && (
        <p className="small">
          Net score <strong>{gross - me.playingHandicap}</strong> ({gross} less a Playing Handicap of {me.playingHandicap}).
        </p>
      )}
    </section>
  )
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="kpi">
      <div className="muted small">{label}</div>
      <div className="kpi-v">{value}</div>
      {sub && <div className="muted small">{sub}</div>}
    </div>
  )
}

function Stat({ label, v, note }: { label: string; v: string; note?: string }) {
  return (
    <div className="stat">
      <div className="muted small">{label}</div>
      <div className="stat-v">{v}</div>
      {note && <div className="muted small">{note}</div>}
    </div>
  )
}
