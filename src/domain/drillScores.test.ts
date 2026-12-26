import { describe, expect, it } from 'vitest'
import { DRILLS } from './drills'
import { bestScore, changeScore, deleteScore, drillGroups, metGoal, newScore, pastPlans, planScores, scoreChoices, scoresFor, versusLast } from './drillScores'
import { addSession, endPlan, logPractice, openSession, startPlan } from './practice'

const edges = DRILLS['a-edges']
const putts = DRILLS['p-test']
const at = (day: number, hour = 12) => new Date(Date.UTC(2026, 11, day, hour))
const plan = startPlan({ area: 'A', pattern: 'direction', runnerUpArea: 'P', runnerUpPattern: 'lag' }, ['r1'], at(1))

describe('drill goals', () => {
  it('have a number and a question that match the words', () => {
    for (const d of Object.values(DRILLS)) {
      expect(d.goal.startsWith(d.putts ? `${d.target} putts` : `${d.target} of ${d.balls} `), d.id).toBe(true)
      if (!d.putts) expect(d.ask).toContain(`Out of ${d.balls} `)
      expect(scoreChoices(d)).toContain(d.target)
    }
  })
  it('are met by more good balls, or by fewer putts', () => {
    expect([8, 9, 10].map((n) => metGoal(edges, n))).toEqual([false, true, true])
    expect([17, 18, 19].map((n) => metGoal(putts, n))).toEqual([true, true, false])
  })
})

describe('scores', () => {
  const a = newScore(edges, 8, null, null, at(2))
  const b = newScore(edges, 6, null, null, at(3))

  it('compare with last time and the best', () => {
    expect(versusLast(edges, [], 5)).toBeNull()
    expect(versusLast(edges, [a, b], 8)).toBe('Up 2 from last time.')
    expect(versusLast(edges, [a, b], 10)).toBe('Up 4 from last time. Your best yet.')
    expect(versusLast(edges, [a, b], 6)).toBe('Same as last time.')
    expect(versusLast(edges, [a, b], 5)).toBe('Down 1 from last time.')
    const p = newScore(putts, 21, null, null, at(2))
    expect(versusLast(putts, [p], 19)).toBe('2 fewer than last time. Your best yet.')
    expect(versusLast(putts, [p], 22)).toBe('1 more than last time.')
    expect(bestScore(putts, [p, newScore(putts, 19, null, null)])).toBe(19)
  })
  it('sort by day, leave out deleted ones, and move updatedAt forward on every edit', () => {
    const fixed = changeScore(a, 9, at(1))
    expect(fixed).toMatchObject({ id: a.id, at: a.at, score: 9 })
    expect(fixed.updatedAt > a.updatedAt).toBe(true)
    expect(scoresFor([b, a], 'a-edges')).toEqual([a, b])
    expect(scoresFor([b, deleteScore(a)], 'a-edges')).toEqual([b])
  })
})

describe('one practice', () => {
  it('covers every drill scored in the next few hours, then a new one starts', () => {
    const first = logPractice(plan, 30, at(2, 12))
    const second = logPractice(first.plan, 30, at(2, 13))
    expect(second.plan).toBe(first.plan)
    expect(second.session.id).toBe(first.session.id)
    expect(openSession(first.plan, at(2, 16))).toBeNull()
    expect(logPractice(first.plan, 30, at(2, 18)).plan.sessions).toHaveLength(2)
  })
  it('becomes a 60-minute one when the runner-up is added, and never shrinks back', () => {
    const { plan: p } = logPractice(plan, 30, at(2, 12))
    const longer = logPractice(p, 60, at(2, 13))
    expect(longer.plan.sessions).toMatchObject([{ minutes: 60 }])
    expect(longer.plan.updatedAt > p.updatedAt).toBe(true)
    expect(logPractice(longer.plan, 30, at(2, 13)).plan).toBe(longer.plan)
  })
})

describe('history', () => {
  const inPlan = newScore(edges, 5, plan.id, 's1', at(2))
  const later = newScore(edges, 10, plan.id, 's2', at(8))
  const alone = newScore(DRILLS['t-fairway'], 7, null, null, at(5))

  it('lists all 27 drills once: in the plan, scored before, never scored', () => {
    const g = drillGroups([alone, inPlan], plan)
    expect(g.current.map((r) => r.drill.id)).toEqual(['a-start-line', 'a-edges', 'a-test', 'p-ladder', 'p-test'])
    expect(g.before.map((r) => r.drill.id)).toEqual(['t-fairway'])
    expect(g.current.length + g.before.length + g.never.length).toBe(27)
    expect(drillGroups([alone, inPlan], null).before.map((r) => r.drill.id)).toEqual(['t-fairway', 'a-edges'])
  })
  it("keeps a plan's scores after it ends, without drills done on their own", () => {
    expect(planScores([later, alone, inPlan], plan.id)).toEqual([{ drill: edges, scores: [inPlan, later] }])
  })
  it('shows ended plans that were practiced, newest first', () => {
    const one = endPlan(addSession(plan, 30, at(2)), at(9))
    const two = { ...endPlan(addSession(plan, 30, at(10)), at(12)), id: 'two' }
    const calledOff = { ...endPlan(plan, at(3)), id: 'off' }
    expect(pastPlans([one, plan, calledOff, two]).map((p) => p.id)).toEqual(['two', one.id])
  })
})
