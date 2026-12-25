import { describe, expect, it } from 'vitest'
import { RGA_TEES } from './presets'
import { createRound, finishRound, isRoundDate, setRoundDate } from './roundOps'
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
