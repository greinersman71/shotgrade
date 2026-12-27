import { describe, expect, it } from 'vitest'
import { DRILLS, OTHERS, ROUTINES, TEST, type Pattern } from './drills'
import { activePlan, addSession, bucket, buildRoutine, endPlan, findPattern, planFocus, progress, recommend, restartPlan, startPlan, swapDrill, swapInPlan } from './practice'
import { planDrills } from './drillScores'
import { buildRound001 } from './round001'
import { parseSequence } from './codes'
import type { Round, ShotEvent } from './types'

/** An 18-hole round whose holes repeat the given sequences. */
function round(day: number, seqs: string[], over: Partial<Round> = {}): Round {
  const base = buildRound001()
  const date = `2026-12-${String(day).padStart(2, '0')}`
  return {
    ...base,
    id: `r${day}`,
    date,
    createdAt: `${date}T15:00:00.000Z`,
    holes: base.holes.map((h, i) => ({ ...h, events: parseSequence(seqs[i % seqs.length]) })),
    ...over,
  }
}
const list = (codes: string) => parseSequence(codes) as ShotEvent[]

describe('recommend', () => {
  it('needs three finished 18-hole rounds, and calls it an early read until five', () => {
    const seq = ['TA ACS PA PA']
    const two = [round(1, seq), round(2, seq)]
    expect(recommend([...two, round(3, seq, { status: 'in_progress' }), round(4, seq, { holeCount: 9 })])).toBeNull()
    expect(recommend([...two, round(3, seq)])?.early).toBe(true)
    expect(recommend([1, 2, 3, 4, 5].map((d) => round(d, seq)))?.early).toBe(false)
  })

  it('looks only at the last five rounds by date', () => {
    const old = [1, 2].map((d) => round(d, ['TDL AA PA PA']))
    const recent = [3, 4, 5, 6, 7].map((d) => round(d, ['TA ACS PA PA']))
    const r = recommend([...recent, ...old])!
    expect(r.roundIds).toEqual(['r3', 'r4', 'r5', 'r6', 'r7'])
    expect(r.focus).toMatchObject({ area: 'A', poor: 90, finding: { pattern: 'short', count: 90, withReason: 90 } })
    expect(r.runnerUp).toBeNull()
  })

  it('agrees with Round 001: approach first, then short game', () => {
    const r = recommend([1, 2, 3].map((d) => ({ ...buildRound001(), id: `x${d}` })))!
    expect(r.focus.area).toBe('A')
    expect(r.focus.poor).toBe(17 * 3)
    expect(r.runnerUp?.area).toBe('S')
  })

  it('counts a D double when ranking', () => {
    const r = recommend([1, 2, 3].map((d) => round(d, ['TC AA PA PA', 'TC AD PA PA', 'TC AD PA PA'])))!
    expect(r.focus.area).toBe('A') // 12 Ds a round outweigh 18 Cs
    expect(r.runnerUp?.area).toBe('T')
  })

  it('catches three-putts even when every putt was graded well', () => {
    const r = recommend([1, 2, 3].map((d) => round(d, ['TA AC PA PA PA', 'TA AA PA PA'])))!
    expect(r.focus).toMatchObject({ area: 'P', poor: 0, threePutts: 27, finding: { pattern: 'lag' } })
  })

  it('recommends nothing when nothing was graded C or D', () => {
    expect(recommend([1, 2, 3].map((d) => round(d, ['TA AA PA PA'])))).toBeNull()
  })
})

describe('findPattern', () => {
  it('names the side when most misses go one way', () => {
    expect(findPattern(list('ACL ACL ADL ACR ACS'))).toEqual({ pattern: 'direction', count: 4, withReason: 5, side: 'left' })
    expect(findPattern(list('ACL ACL ACR ACR')).side).toBeUndefined()
  })
  it('stays general on a tie, too few reasons, or only unknowns', () => {
    expect(findPattern(list('ACS ACS ACS ACS ACO ACO ACO ACO')).pattern).toBe('general')
    expect(findPattern(list('ACS ACS ACS AC AC AC'))).toEqual({ pattern: 'general', count: 0, withReason: 3 })
    expect(findPattern(list('ACU ACU ACU ACU ACU'))).toMatchObject({ pattern: 'general', withReason: 0 })
  })
})

describe('routines', () => {
  it('has a known drill for every routine, and uses every drill', () => {
    const used = new Set(Object.values(TEST))
    for (const r of Object.values(ROUTINES)) for (const pair of Object.values(r)) pair.forEach((id) => used.add(id))
    expect([...used].sort()).toEqual(Object.keys(DRILLS).sort())
  })
  it('is 30 minutes on the focus, or 60 with the runner-up', () => {
    const f = { area: 'A', pattern: 'short', runnerUpArea: 'S', runnerUpPattern: 'general' } as const
    const mins = (m: 30 | 60) => {
      const r = buildRoutine(f, m)
      return [...r.focus, ...r.runnerUp].reduce((n, s) => n + s.minutes, 0)
    }
    expect(mins(30)).toBe(30)
    expect(mins(60)).toBe(60)
  })
  it('counts only the balls you hit on the range', () => {
    const balls = (area: 'T' | 'A' | 'S' | 'P', runnerUpArea: 'T' | 'A' | 'S' | 'P', m: 30 | 60) =>
      buildRoutine({ area, pattern: 'short', runnerUpArea, runnerUpPattern: 'general' }, m).rangeBalls
    expect(balls('A', 'S', 30)).toBe(36)
    expect(balls('A', 'S', 60)).toBe(36)
    expect(balls('A', 'T', 60)).toBe(57)
    expect(balls('S', 'A', 60)).toBe(24)
    expect(balls('S', 'P', 60)).toBe(0)
  })
  it('is a small bucket for any 30 minutes, and a medium for 60 all on the range', () => {
    const sizes = { 30: new Set<string>(), 60: new Set<string>() }
    const counts = { 30: [] as number[], 60: [] as number[] }
    for (const [area, other] of [['T', 'A'], ['A', 'T']] as const)
      for (const p of Object.keys(ROUTINES[area]) as Pattern[])
        for (const q of Object.keys(ROUTINES[other]) as Pattern[])
          for (const m of [30, 60] as const) {
            const n = buildRoutine({ area, pattern: p, runnerUpArea: other, runnerUpPattern: q }, m).rangeBalls
            sizes[m].add(bucket(n))
            counts[m].push(n)
          }
    expect([...sizes[30], ...sizes[60]]).toEqual(['small', 'medium'])
    expect([Math.min(...counts[30]), Math.max(...counts[30])]).toEqual([31, 39])
    expect([Math.min(...counts[60]), Math.max(...counts[60])]).toEqual([52, 60])
  })
})

describe('swapping a drill', () => {
  const f = { area: 'A', pattern: 'direction', runnerUpArea: 'S', runnerUpPattern: 'short' } as const
  const ids = (list: { id: string }[]) => list.map((d) => d.id)
  const drills = (r: ReturnType<typeof buildRoutine>) => ids([...r.focus, ...r.runnerUp].map((s) => s.drill))

  it('offers two or three others from the same area for every drill but the test', () => {
    for (const area of ['T', 'A', 'S', 'P'] as const)
      for (const pattern of Object.keys(ROUTINES[area]) as Pattern[]) {
        expect(OTHERS[area][pattern], `${area} ${pattern}`).toBeDefined()
        const [warmUp, main, test] = buildRoutine({ area, pattern, runnerUpArea: null, runnerUpPattern: null }, 30).focus
        expect(test.others).toEqual([])
        expect(warmUp.others).toHaveLength(3)
        const ids3 = ids(warmUp.others)
        expect(new Set([...ids3, warmUp.drill.id, main.drill.id, test.drill.id]).size).toBe(6)
        expect(ids3.every((id) => DRILLS[id] && id[0] === area.toLowerCase())).toBe(true)
        // With one drill already swapped, the other still has a choice.
        const swaps = { [warmUp.drill.id]: ids3[0] }
        expect(buildRoutine({ area, pattern, runnerUpArea: null, runnerUpPattern: null, swaps }, 30).focus[1].others.length).toBeGreaterThanOrEqual(2)
      }
  })
  it('puts the pick in its place, remembers the original, and switches back', () => {
    const swaps = swapDrill(undefined, 'a-start-line', 'a-three')
    const r = buildRoutine({ ...f, swaps }, 30)
    expect(drills(r)).toEqual(['a-three', 'a-edges', 'a-test'])
    expect(r.focus[0].original?.id).toBe('a-start-line')
    expect(ids(r.focus[0].others)).not.toContain('a-three')
    expect(ids(r.focus[1].others)).not.toContain('a-start-line')
    expect(r.rangeBalls).toBe(15 + 15 + 9)
    expect(swapDrill(swaps, 'a-start-line', 'a-start-line')).toEqual({})
  })
  it("offers the runner-up's warm-up first, since only its main drill is in the routine", () => {
    expect(ids(buildRoutine(f, 60).runnerUp[0].others)[0]).toBe('s-past')
  })
  it('falls back to the original when the pick has left the drill list', () => {
    expect(drills(buildRoutine({ ...f, swaps: { 'a-edges': 'a-gone' } }, 30))).toEqual(['a-start-line', 'a-edges', 'a-test'])
  })
  it('is an edit that syncs, and comes along when an old plan starts again', () => {
    const plan = startPlan(f, ['r1'], new Date('2026-12-06T12:00:00Z'))
    const next = swapInPlan(plan, 'a-edges', 'a-middle', new Date('2026-12-06T12:00:00Z'))
    expect(next.updatedAt > plan.updatedAt).toBe(true)
    expect(restartPlan(endPlan(next), []).swaps).toEqual({ 'a-edges': 'a-middle' })
    expect(planDrills(next).map((d) => d.id)).toContain('a-middle')
  })
})

describe('progress', () => {
  const bad = ['TA ADS PA PA', 'TA AA PA PA']
  const before = [1, 2, 3, 4, 5].map((d) => round(d, bad))
  const rec = recommend(before)!
  const plan = addSession(startPlan(planFocus(rec), rec.roundIds, new Date('2026-12-06T12:00:00Z')), 30)

  it('waits for three rounds after the plan starts', () => {
    const p = progress(plan, [...before, round(7, bad), round(8, bad)])
    expect(p.since.rounds).toBe(2)
    expect(p.verdict).toBe('too-soon')
  })
  it('says better, about the same or worse, against the rounds the plan was built from', () => {
    const next = (seq: string[]) => progress(plan, [...before, ...[7, 8, 9].map((d) => round(d, seq))])
    expect(next(['TA ADS PA PA', 'TA AA PA PA', 'TA AA PA PA'])).toMatchObject({
      verdict: 'better',
      before: { rounds: 5, costlyPerRound: 9, patternPerRound: 9 },
      since: { rounds: 3, costlyPerRound: 6, patternPerRound: 6 },
    })
    expect(next(bad).verdict).toBe('same')
    expect(next(['TA ADS PA PA']).verdict).toBe('worse')
  })
  it('ignores an old round imported after the plan started', () => {
    const imported = round(2, bad, { id: 'old', createdAt: '2026-12-08T12:00:00.000Z' })
    expect(progress(plan, [...before, imported]).since.rounds).toBe(0)
  })
  it('stops counting rounds when the plan ends', () => {
    const ended = endPlan(plan, new Date('2026-12-09T20:00:00Z'))
    const after = [7, 8, 9, 10, 11].map((d) => round(d, bad))
    expect(progress(ended, [...before, ...after]).since.rounds).toBe(3)
  })
  it('starts an old plan again from the latest rounds', () => {
    const again = restartPlan(endPlan(plan), [...before, round(7, bad)], new Date('2026-12-20T12:00:00Z'))
    expect(again).toMatchObject({ area: plan.area, pattern: plan.pattern, endedAt: null, sessions: [] })
    expect(again.id).not.toBe(plan.id)
    expect(again.baselineRoundIds).toEqual(['r2', 'r3', 'r4', 'r5', 'r7'])
  })
  it('works on the latest plan that has not ended', () => {
    const newer = startPlan(planFocus(rec), rec.roundIds, new Date('2026-12-09T12:00:00Z'))
    expect(activePlan([plan, newer])?.id).toBe(newer.id)
    expect(activePlan([plan, endPlan(newer)])?.id).toBe(plan.id)
    expect(activePlan([endPlan(plan)])).toBeNull()
  })
})
