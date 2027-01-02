import { describe, expect, it } from 'vitest'
import { RGA_TEES } from './presets'
import { addShot, canChangeStart, completeHole, createRound, finishRound, isRoundDate, setRoundDate, setStartHole } from './roundOps'
import { fullRounds } from './stats'

describe('changing a round date', () => {
  it('accepts today and past days only', () => {
    expect(isRoundDate('2026-12-25', '2026-12-25')).toBe(true)
    expect(isRoundDate('2026-12-04', '2026-12-25')).toBe(true)
    expect(isRoundDate('2026-12-26', '2026-12-25')).toBe(false)
    expect(isRoundDate('', '2026-12-25')).toBe(false)
    expect(isRoundDate('0026-12-04', '2026-12-25')).toBe(false)
  })

  it('changes only the date and marks the round as edited, so it syncs', () => {
    const r = { ...finishRound(createRound(RGA_TEES[0], { holeCount: 18, date: '2026-12-19' })), updatedAt: '2026-12-19T20:00:00.000Z' }
    const fixed = setRoundDate(r, '2026-12-04')
    expect(fixed).toEqual({ ...r, date: '2026-12-04', updatedAt: fixed.updatedAt })
    expect(fixed.updatedAt > r.updatedAt).toBe(true)
  })

  it('puts the round back in the right place among your recent rounds', () => {
    const round = (id: string, date: string) => ({ ...finishRound(createRound(RGA_TEES[0], { holeCount: 18, date })), id })
    const wrong = round('wrong', '2026-12-19')
    const other = round('other', '2026-12-12')
    expect(fullRounds([wrong, other]).map((r) => r.id)).toEqual(['other', 'wrong'])
    expect(fullRounds([setRoundDate(wrong, '2026-12-04'), other]).map((r) => r.id)).toEqual(['wrong', 'other'])
  })
})

describe('starting on hole 10', () => {
  const ten = () => createRound(RGA_TEES[0], { holeCount: 18, startHole: 10, date: '2027-01-02' })

  it('plays 10 to 18, then 1 to 9, and keeps the card in order', () => {
    let r = ten()
    expect(r.holes.map((h) => h.number)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1))
    const played: number[] = []
    for (let i = 0; i < 18; i++) {
      played.push(r.currentHole)
      r = completeHole(r, r.currentHole)
    }
    expect(played).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(r.currentHole).toBe(9)
  })

  it('leaves rounds from hole 1, and nines, as they were', () => {
    expect(createRound(RGA_TEES[0], { holeCount: 18, date: '2027-01-02' })).not.toHaveProperty('startHole')
    const back = createRound(RGA_TEES[0], { holeCount: 9, startHole: 10, date: '2027-01-02' })
    expect(back).not.toHaveProperty('startHole')
    expect(back.holes[0].number).toBe(10)
  })

  it('can switch both ways until the first shot', () => {
    const one = createRound(RGA_TEES[0], { holeCount: 18, date: '2027-01-02' })
    const moved = setStartHole(one, 10)
    expect(moved).toMatchObject({ startHole: 10, currentHole: 10 })
    expect(setStartHole(moved, 1)).toEqual({ ...one, updatedAt: expect.any(String) })
    expect(canChangeStart(one)).toBe(true)
    expect(canChangeStart(addShot(one, 1, 'T', 'A'))).toBe(false)
    expect(canChangeStart(createRound(RGA_TEES[0], { holeCount: 9, date: '2027-01-02' }))).toBe(false)
  })

  it('keeps shots already graded where they are when the host moves the group', () => {
    const r = addShot(createRound(RGA_TEES[0], { holeCount: 18, date: '2027-01-02' }), 1, 'T', 'A')
    const moved = setStartHole(r, 10)
    expect(moved).toMatchObject({ startHole: 10, currentHole: 1 })
    expect(moved.holes).toEqual(r.holes)
  })
})
