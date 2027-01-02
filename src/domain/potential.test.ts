import { describe, expect, it } from 'vitest'
import { parseSequence } from './codes'
import { potentialScore, roundPriority } from './potential'
import { buildRecap } from './recap'
import { buildRound001 } from './round001'
import type { HoleRecord, Round } from './types'

const hole = (number: number, par: HoleRecord['par'], seq: string): HoleRecord => ({
  number,
  par,
  events: parseSequence(seq),
  fairway: 'unknown',
  gir: 'unknown',
  completed: true,
})
const round = (...hs: [HoleRecord['par'], string][]): Pick<Round, 'holes' | 'status'> => ({
  status: 'complete',
  holes: hs.map(([par, seq], i) => hole(i + 1, par, seq)),
})

describe('Potential Score', () => {
  it('turns Round 001 from 90 into 82, one stroke on each of 8 holes', () => {
    const p = potentialScore(buildRound001())!
    expect(p).toMatchObject({ gross: 90, score: 82 })
    expect(p.holes.map((h) => h.hole.number)).toEqual([4, 5, 10, 11, 12, 13, 16, 18])
    expect(p.holes[0].why).toBe('Costly approach and a penalty')
    expect(p.holes[3].why).toBe('3 costly approaches')
  })
  it('takes off one stroke a hole at most', () => {
    expect(potentialScore(round([4, 'TDX +1 TD AD SD PD PB PA']))).toMatchObject({ gross: 8, score: 7 })
  })
  it('counts a D, a penalty or a three-putt, each on its own', () => {
    const p = potentialScore(round([4, 'TD AB SA PA PA'], [4, 'TB +1 AB PA PA'], [4, 'TB AB PB PB PA'], [4, 'TB AB PB PB PB PA']))!
    expect(p.holes.map((h) => h.why)).toEqual(['Costly tee shot', 'Penalty', 'Three-putt', 'Four-putt'])
  })
  it('ignores C shots alone, and holes at par or better', () => {
    expect(potentialScore(round([3, 'AC SC PC PA'], [4, 'TD AA SA PA'], [5, 'TA AA PB PB PA']))).toMatchObject({ gross: 13, score: 13, holes: [] })
  })
  it('waits until the round is finished', () => {
    const r = { ...buildRound001(), status: 'in_progress' as const }
    expect(potentialScore(r)).toBeNull()
    expect(roundPriority(r)).toBeNull()
  })
})

describe('#1 priority', () => {
  it('is approach shots for Round 001, on 7 of the 8 holes', () => {
    expect(roundPriority(buildRound001())).toEqual({
      area: 'A',
      holes: 7,
      what: 'Costly approaches',
      detail: '17 of 22 approaches graded C or D. Most common misses: left (4) and short (4).',
    })
  })
  it('is putting when three-putts are behind the holes, however kindly graded', () => {
    expect(roundPriority(round([4, 'TA AB PB PB PA'], [4, 'TA AC PB PB PA']))).toEqual({
      area: 'P',
      holes: 2,
      what: 'Three-putts',
      detail: '6 putts, with 2 three-putts.',
    })
  })
  it('blames a penalty on the shot before it, even one graded well', () => {
    expect(roundPriority(round([4, 'TB +1 AB PA PA'], [4, 'TD AB SB PA PA']))).toMatchObject({ area: 'T', holes: 2, what: 'Tee shots that were costly or led to a penalty' })
  })
  it('breaks a tie with the poorer shots, a D counting double', () => {
    expect(roundPriority(round([4, 'TD AD SB PA PA'], [4, 'TD AD SB PA PA'], [3, 'AC SA PA']))?.area).toBe('A')
  })
  it('needs two holes, and never picks recovery', () => {
    expect(roundPriority(round([4, 'TD AB SA PA PA']))).toBeNull()
    expect(roundPriority(round([4, 'TB RD AB PA PA'], [4, 'TB RD AB PA PA']))).toBeNull()
  })
})

describe('recap next to a priority', () => {
  it('leaves the priority out rather than repeating it', () => {
    const r = buildRound001()
    const ids = buildRecap(r, undefined, roundPriority(r)?.area).map((x) => x.id)
    expect(ids).not.toContain('cost-A')
    expect(ids).toEqual(expect.arrayContaining(['strength-T', 'strength-P', 'cost-stretch-10']))
  })
  it('never praises the priority, and calls another area a leak too', () => {
    const recap = buildRecap(buildRound001(), undefined, 'P')
    expect(recap.map((x) => x.id)).not.toContain('strength-P')
    expect(recap.find((x) => x.id === 'cost-A')?.title).toBe('Approach play was a leak too')
  })
})
