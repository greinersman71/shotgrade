import { describe, expect, it } from 'vitest'
import { buildRound001 } from './round001'
import { computeRoundStats, trends } from './stats'
import { parseCode, parseSequence } from './codes'
import { buildRecap } from './recap'
import { suggestCategory, availableCategories, shouldPromptMiss, canSkipMiss } from './holeLogic'

describe('Round 001 golden data', () => {
  const s = computeRoundStats(buildRound001())

  it('reproduces the score', () => {
    expect(s.gross).toBe(90)
    expect(s.par).toBe(71)
    expect(s.toPar).toBe(19)
    expect(s.front).toEqual({ score: 43, par: 36 })
    expect(s.back).toEqual({ score: 47, par: 35 })
    expect(s.scoreTypes).toEqual({ birdieOrBetter: 0, pars: 5, bogeys: 7, doublesOrWorse: 6 })
  })

  it('grades 88 shots and keeps the 2 penalties out of quality', () => {
    expect(s.penalties).toBe(2)
    expect(s.overall.graded).toBe(88)
    expect(s.overall.grades).toEqual({ A: 41, B: 15, C: 16, D: 16 })
    expect(s.overall.quality).toBe(56)
    expect(s.overall.qualityPct).toBeCloseTo(63.6, 1)
  })

  it('splits front and back nine', () => {
    expect(s.frontGrades.grades).toEqual({ A: 23, B: 8, C: 9, D: 2 })
    expect(s.backGrades.grades).toEqual({ A: 18, B: 7, C: 7, D: 14 })
    expect(s.frontGrades.qualityPct).toBeCloseTo(73.8, 1)
    expect(s.backGrades.qualityPct).toBeCloseTo(54.3, 1)
  })

  it('matches category quality', () => {
    const q = (c: 'T' | 'A' | 'S' | 'R' | 'P') => [s.byCategory[c].quality, s.byCategory[c].graded]
    expect(q('T')).toEqual([11, 13])
    expect(q('A')).toEqual([5, 22])
    expect(q('S')).toEqual([8, 15])
    expect(q('R')).toEqual([2, 3])
    expect(q('P')).toEqual([30, 35])
    expect(s.byCategory.A.grades.D).toBe(10)
  })

  it('matches misses and completeness', () => {
    expect(s.misses).toMatchObject({ L: 7, S: 5, X: 2, R: 1, O: 1, F: 1, T: 0, M: 0 })
    expect(s.poorShots).toBe(32)
    expect(s.poorWithReason).toBe(17)
  })

  it('matches traditional stats', () => {
    expect(s.putts).toBe(35)
    expect(s.threePutts).toBe(0)
    expect(s.gir.hit).toBe(4)
    expect(s.fairways.eligible).toBe(13)
    expect(s.scrambling).toEqual({ saved: 1, chances: 14 })
  })

  it('finds the holes 10-13 critical stretch only', () => {
    expect(s.criticalStretches).toEqual([{ from: 10, to: 13, overPar: 8, costly: 10 }])
  })
})

describe('shot codes', () => {
  it('parses shorthand', () => {
    expect(parseCode('acl')).toMatchObject({ kind: 'shot', category: 'A', grade: 'C', miss: 'L' })
    expect(parseCode('+1')).toMatchObject({ kind: 'penalty', strokes: 1 })
    expect(() => parseCode('WB')).toThrow()
  })
})

describe('context-aware entry', () => {
  it('defaults the first shot by par and hides T on par 3', () => {
    expect(suggestCategory(3, [])).toBe('A')
    expect(suggestCategory(4, [])).toBe('T')
    expect(availableCategories(3)).not.toContain('T')
  })
  it('defaults to putting after a putt', () => {
    expect(suggestCategory(4, [parseCode('TA'), parseCode('AB'), parseCode('PC')])).toBe('P')
  })
  it('prompts for a miss only on C/D in prompt/required modes', () => {
    expect(shouldPromptMiss('prompt', 'A')).toBe(false)
    expect(shouldPromptMiss('prompt', 'D')).toBe(true)
    expect(shouldPromptMiss('off', 'D')).toBe(false)
    expect(canSkipMiss('required')).toBe(false)
  })
})

describe('trends', () => {
  it('only reports a rolling average once enough rounds exist', () => {
    const r = buildRound001()
    const t = trends([r])
    expect(t).toHaveLength(1)
    expect(t[0].rolling[5]).toBeUndefined()
    const five = Array.from({ length: 5 }, (_, i) => ({ ...r, id: `r${i}`, date: `2026-12-1${i}` }))
    expect(trends(five)[4].rolling[5]?.gross).toBe(90)
  })
})

describe('GIR suggestion', () => {
  it('suggests yes when the first putt comes in par-2 strokes, counting penalties', async () => {
    const { suggestGir } = await import('./holeLogic')
    const { parseSequence } = await import('./codes')
    expect(suggestGir({ par: 4, events: parseSequence('TA AA PA PA') })).toBe('yes')
    expect(suggestGir({ par: 4, events: parseSequence('TA +1 AA PA') })).toBe('no')
    expect(suggestGir({ par: 4, events: parseSequence('TA AC') })).toBe('unknown')
  })
})

describe('stretches when the round starts on 10', () => {
  const bad = (numbers: number[], startHole?: 10) => {
    const r = buildRound001()
    const holes = r.holes.map((h) => ({ ...h, events: parseSequence(numbers.includes(h.number) ? 'TD AD AD AD PA PA PA' : 'TA AA PA PA') }))
    return { ...r, holes, ...(startHole ? { startHole } : {}) }
  }

  it('runs on from 18 to 1, and never joins 9 to 10', () => {
    expect(computeRoundStats(bad([17, 18, 1], 10)).criticalStretches).toMatchObject([{ from: 17, to: 1 }])
    expect(computeRoundStats(bad([8, 9, 10], 10)).criticalStretches).toEqual([])
    expect(computeRoundStats(bad([17, 18, 1])).criticalStretches).toEqual([])
    expect(computeRoundStats(bad([8, 9, 10])).criticalStretches).toMatchObject([{ from: 8, to: 10 }])
  })

  it('opens the right holes from the recap', () => {
    const x = buildRecap(bad([17, 18, 1], 10)).find((i) => i.id === 'cost-stretch-17')!
    expect(x.about).toMatchObject({ groups: [{ holes: [17, 18, 1] }] })
  })
})
