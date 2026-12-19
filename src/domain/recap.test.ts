import { describe, expect, it } from 'vitest'
import { aboutFriend, buildRecap } from './recap'
import { computeRoundStats } from './stats'
import { buildRound001 } from './round001'
import { parseSequence } from './codes'
import { suggestGir } from './holeLogic'
import type { HoleRecord, Round } from './types'

/**
 * Reconstruction of the shape of Gary's Quail Ridge round (2026-12-17): 83, 13 of 14 fairways,
 * all four par-3 tee shots graded C (+5 on those holes), 38 putts with 4 three-putts, poor
 * approaches saved by the wedge, and no D shots on the back nine. Per-shot codes are illustrative.
 */
const PARS: (3 | 4 | 5)[] = [4, 5, 3, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5, 4]
const SEQ = [
  'TA ACR PB PA',
  'TB AB AB PB PB PA',
  'ACR SA PB PA',
  'TA ADL SA PA',
  'TA AB PB PA',
  'ACS SB PB PA',
  'TCL RB ACS SA PB PA',
  'TA AB ADR SA PA',
  'TA AB PB PB PA',
  'TA AB PB PA',
  'ACL SB PB PA',
  'TA AB AB PB PB PA',
  'TA ACR PB PA',
  'TB AA PB PA',
  'ACS SC PB PB PA',
  'TA ACL SA PB PA',
  'TA AB AB PB PA',
  'TB AB PB PA',
]

function quailRidge(): Round {
  const holes: HoleRecord[] = PARS.map((par, i) => {
    const events = parseSequence(SEQ[i])
    return {
      number: i + 1,
      par,
      events,
      fairway: par === 3 ? 'na' : i + 1 === 7 ? 'no' : 'yes',
      gir: suggestGir({ par, events }),
      completed: true,
    }
  })
  const r = buildRound001()
  return { ...r, id: 'quail-ridge', date: '2026-12-17', holes }
}

describe('Quail Ridge round recap', () => {
  const round = quailRidge()
  const s = computeRoundStats(round)
  const recap = buildRecap(round)
  const ids = recap.map((r) => r.id)
  const text = recap.map((r) => `${r.title}. ${r.detail}`).join('\n')

  it('fixture matches the real round totals', () => {
    expect(s.gross).toBe(83)
    expect(s.fairways).toMatchObject({ hit: 13, known: 14 })
    expect(s.putts).toBe(38)
    expect(s.threePutts).toBe(4)
    expect(s.backGrades.grades.D).toBe(0)
  })

  it('calls driving the MVP, not a drag', () => {
    expect(recap[0]).toMatchObject({ id: 'strength-T', title: 'Tee shots were your MVP' })
    expect(recap[0].detail).toContain('13 of 14 fairways')
    expect(recap.filter((r) => r.kind === 'cost').map((r) => r.id)).not.toContain('cost-T')
  })

  it('credits the short game for rescuing poor approaches', () => {
    const sg = recap.find((r) => r.id === 'strength-S')
    expect(sg?.detail).toMatch(/After poor approaches it saved par twice/)
  })

  it('flags the par 3s with all four tee shots graded C', () => {
    const p3 = recap.find((r) => r.id === 'cost-par3')
    expect(p3?.title).toBe('Par 3s cost you 5 strokes')
    expect(p3?.detail).toContain('All 4 tee shots graded C')
  })

  it('never praises putting with 38 putts and 4 three-putts', () => {
    expect(ids).not.toContain('strength-P')
    expect(recap.find((r) => r.id === 'cost-putting')?.detail).toContain('38 putts')
  })

  it('notes the clean back nine', () => {
    expect(ids).toContain('trend-clean-back')
  })

  it('reads as plain sentences', () => {
    expect(text).not.toMatch(/undefined|NaN|null/)
  })
})

describe('Round 001 recap', () => {
  const recap = buildRecap(buildRound001())
  const ids = recap.map((r) => r.id)
  it('praises putting and tee shots, flags approach play and the holes 10-13 stretch', () => {
    expect(ids).toEqual(expect.arrayContaining(['strength-T', 'strength-P', 'cost-A', 'cost-stretch-10']))
    expect(recap.find((r) => r.id === 'cost-A')?.detail).toBe('17 of 22 approach shots graded C or D, 10 of them costly (D).')
  })
})

describe('recap guards', () => {
  it('says nothing for a barely started round', () => {
    const r = buildRound001()
    expect(buildRecap({ holes: r.holes.slice(0, 2) })).toEqual([])
  })
})

describe('recap for a friend’s round', () => {
  it('names the friend instead of speaking to you', () => {
    const mine = buildRecap(buildRound001())
    const theirs = buildRecap(buildRound001(), 'Mike')
    expect(theirs.map((x) => x.id)).toEqual(mine.map((x) => x.id))
    const text = theirs.map((x) => `${x.title} ${x.detail}`).join(' ')
    expect(text).not.toMatch(/\byou(r)?\b/i)
    expect(mine.some((x) => /your MVP/.test(x.title))).toBe(true)
    expect(theirs.some((x) => /Mike's MVP/.test(x.title))).toBe(true)
  })
  it('rewrites every second-person phrase the recap uses', () => {
    expect(aboutFriend('Par 3s cost you 5 strokes', 'Mike')).toBe('Par 3s cost Mike 5 strokes')
    expect(aboutFriend('Holes 10–13 got away from you', 'Mike')).toBe('Holes 10–13 got away from Mike')
    expect(aboutFriend('You graded 30 of 35 putts A or B', 'Mike')).toBe('Mike graded 30 of 35 putts A or B')
    expect(aboutFriend('Holes 5–8 were your best stretch', 'Mike')).toBe("Holes 5–8 were Mike's best stretch")
  })
})
