import { describe, expect, it } from 'vitest'
import { buildBreakdown } from './breakdown'
import { eventCode, parseSequence } from './codes'
import { suggestGir } from './holeLogic'
import { buildRecap } from './recap'
import { buildRound001 } from './round001'
import type { HoleRecord, Round } from './types'

type Par = HoleRecord['par']
const round = (...hs: [Par, string, HoleRecord['fairway']?][]): Pick<Round, 'holes'> => ({
  holes: hs.map(([par, seq, fairway], i) => {
    const events = parseSequence(seq)
    return { number: i + 1, par, events, fairway: par === 3 ? 'na' : (fairway ?? 'unknown'), gir: suggestGir({ par, events }), completed: true }
  }),
})
/** "hole: shots picked out" for each row. */
const lit = (l: ReturnType<typeof buildBreakdown>['lists'][number]) =>
  l.rows.map((r) => `${r.hole.number}: ${r.hole.events.filter((e) => r.lit!.has(e.id)).map(eventCode).join(' ')}`)
const labels = (b: ReturnType<typeof buildBreakdown>) => b.lists.map((l) => `${l.label} ${l.count}`)

describe('breakdown of a part of the game', () => {
  it('matches the report totals for every part of Round 001', () => {
    const r = buildRound001()
    for (const area of ['T', 'A', 'S', 'R', 'P'] as const) {
      const b = buildBreakdown(r, { area })
      const count = (label: string) => b.lists.find((l) => l.label === label)?.count ?? 0
      expect(count('C and D')).toBe(b.grades!.grades.C + b.grades!.grades.D)
      expect(count('A and B')).toBe(b.grades!.quality)
    }
  })
  it('leads with the most common miss, and picks out only those shots', () => {
    const b = buildBreakdown(round([5, 'TA ACS ADS SB PA PA'], [3, 'ACL SA PA'], [4, 'TA AB PA PA']), { area: 'A' })
    expect(b.lead).toBe('2 of your 3 misses were short.')
    expect(b.bars).toEqual([{ label: 'Short', n: 2 }, { label: 'Left', n: 1 }])
    expect(labels(b)).toEqual(['C and D 3', 'A and B 1'])
    expect(lit(b.lists[0])).toEqual(['1: ACS ADS', '2: ACL'])
    expect(b.lists[0].rows[0].why).toBe('Short (C), then short (D)')
  })
  it('does not invent a pattern', () => {
    const lead = (...seqs: string[]) => {
      const b = buildBreakdown(round(...seqs.map((s): [Par, string] => [3, s])), { area: 'A' })
      return [b.lead, b.detail].filter(Boolean).join(' ')
    }
    expect(lead('ACL PA', 'ACR PA', 'ACS PA')).toBe('No single miss stood out.')
    expect(lead('ACL PA', 'ACL PA', 'ACS PA', 'ACS PA')).toBe('Your most common misses were left and short, 2 each.')
    expect(lead('ACL PA', 'ADL PA')).toBe('Both of your misses were left.')
    expect(lead('AC PA', 'AD PA')).toBe('2 shots graded C or D. No miss reason was recorded.')
    expect(lead('ACU PA', 'ADU PA', 'AC PA')).toBe('3 shots graded C or D. 1 had no miss reason recorded.')
    expect(lead('ACL PA', 'ACL PA', 'AC PA')).toBe('2 of your 3 misses were left. 1 had no miss reason recorded.')
    expect(lead('ACL PA')).toBe('Just 1 C or D shot.')
    expect(lead('AA PA')).toBe('No C or D shots.')
  })
  it('opens putting on the three-putts, however kindly graded', () => {
    const b = buildBreakdown(round([4, 'TA AA PA PB PA'], [4, 'TA AA PCS PDS PA'], [4, 'TA AA PA']), { area: 'P' })
    expect(b).toMatchObject({ lead: '2 three-putts in 7 putts.', detail: 'On 1 of them, every putt was graded A or B.' })
    expect(labels(b)).toEqual(['Three-Putts 2', 'C and D 2', 'A and B 5'])
    expect(b.lists[0].rows.map((r) => r.why)).toEqual(['All three putts graded A or B', 'Short (C), then short (D)'])
  })
  it('drops empty lists when putting was clean', () => {
    const b = buildBreakdown(round([4, 'TA AA PA PA']), { area: 'P' })
    expect(b.lead).toBe('No three-putts in 2 putts.')
    expect(labels(b)).toEqual(['A and B 2'])
  })
  it('explains a good short game that did not save par', () => {
    const b = buildBreakdown(round([4, 'TA ACS SA PA'], [4, 'TA ACS SB PA PA'], [4, 'TA ACS SDS SA PA'], [4, 'TA ACS RB PA PA'], [4, 'TA AA PA PA']), { area: 'S' })
    expect(b.lead).toBe('You saved par on 1 of 4 missed greens.')
    expect(b.detail).toBe("On 1 of the 3 you didn't save, the short game was graded A or B and it took two or more putts.")
    expect(b.lists[0].label).toBe('Par Not Saved')
    expect(b.lists[0].rows.map((r) => r.why)).toEqual(['Good short game, then 2 putts', 'Short game: short (D)', 'No short-game shot, 2 putts'])
  })
  it('falls back to the misses when greens were not recorded', () => {
    const r = round([4, 'TA ACS SCL PA PA'], [4, 'TA ACS SCL PA PA'])
    for (const h of r.holes) h.gir = 'unknown'
    expect(buildBreakdown(r, { area: 'S' }).lead).toBe('Both of your misses were left.')
  })
  it('lists missed fairways, including from a well graded tee shot', () => {
    const b = buildBreakdown(round([4, 'TB AB PA PA', 'no'], [4, 'TCR AB PA PA', 'no'], [4, 'TA AB PA PA', 'yes']), { area: 'T' })
    expect(b.detail).toBe('You hit 1 of 3 fairways.')
    expect(labels(b)).toEqual(['C and D 1', 'A and B 2', 'Missed Fairways 2'])
    expect(b.lists[2].rows.map((r) => r.why)).toEqual(['Acceptable', 'Right (C)'])
  })
})

describe('breakdown of a recap card', () => {
  it('always has holes to show', () => {
    for (const x of buildRecap(buildRound001())) {
      const b = buildBreakdown(buildRound001(), x.about, x.detail)
      expect(b.lists.length, x.id).toBeGreaterThan(0)
      expect(b.lead + b.detail, x.id).not.toBe('')
    }
  })
  it('opens just the holes a card is about', () => {
    const x = buildRecap(buildRound001()).find((i) => i.id === 'cost-stretch-10')!
    const b = buildBreakdown(buildRound001(), x.about, x.detail)
    expect(b.title).toBe('Holes 10–13')
    expect(b.lists[0].rows.map((r) => r.hole.number)).toEqual([10, 11, 12, 13])
    expect(b.lists[0].rows[0].why).toBe('Tee shot left (D), recovery graded D, putt graded C')
    expect(b.lists[0].rows[2].why).toContain('1 penalty stroke')
  })
  it('puts the best and worst stretch side by side', () => {
    const good = [4, 'TA AA PA PA'] as [Par, string]
    const bad = [4, 'TC AC SC PA PA'] as [Par, string]
    const r = round(...Array(6).fill(good), ...Array(6).fill(good), ...Array(6).fill(bad))
    const x = buildRecap(r).find((i) => i.id.startsWith('trend-stretch'))!
    const b = buildBreakdown(r, x.about, x.detail)
    expect(labels(b)).toEqual(['Holes 1–6 6', 'Holes 13–18 6'])
  })
})
