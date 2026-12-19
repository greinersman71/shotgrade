import { describe, expect, it } from 'vitest'
import { unsetHoleStats } from './holeLogic'

describe('unsetHoleStats', () => {
  it('lists unanswered Fairway and GIR', () => {
    expect(unsetHoleStats({ par: 4, fairway: 'unknown', gir: 'unknown' })).toEqual(['Fairway', 'GIR'])
    expect(unsetHoleStats({ par: 4, fairway: 'unknown', gir: 'yes' })).toEqual(['Fairway'])
    expect(unsetHoleStats({ par: 5, fairway: 'no', gir: 'no' })).toEqual([])
  })
  it('never asks for a fairway on a par 3', () => {
    expect(unsetHoleStats({ par: 3, fairway: 'na', gir: 'yes' })).toEqual([])
    expect(unsetHoleStats({ par: 3, fairway: 'na', gir: 'unknown' })).toEqual(['GIR'])
  })
})
