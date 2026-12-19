import { describe, expect, it } from 'vitest'
import { cleanName, greeting } from './profile'

describe('display names', () => {
  it('trims, collapses spaces, caps length, and treats blank as no name', () => {
    expect(cleanName('  Gary   R ')).toBe('Gary R')
    expect(cleanName('   ')).toBeNull()
    expect(cleanName('x'.repeat(50))).toHaveLength(40)
  })
  it('greets by time of day', () => {
    expect(greeting('Gary', 7)).toBe('Good morning, Gary')
    expect(greeting('Gary', 12)).toBe('Good afternoon, Gary')
    expect(greeting('Gary', 16)).toBe('Good afternoon, Gary')
    expect(greeting('Gary', 17)).toBe('Good evening, Gary')
  })
})
