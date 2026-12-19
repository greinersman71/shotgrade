import { describe, expect, it } from 'vitest'
import { courseKey, defaultTee, groupCourses, teeLabel } from './courseTees'
import { RGA_BLUE, RGA_TEES } from './presets'
import type { CourseSnapshot } from './types'

const qr = (id: string, tee: string, yards: number): CourseSnapshot => ({
  ...RGA_BLUE,
  id,
  name: 'Quail Ridge Gc',
  tee,
  yards,
  source: 'golfcourseapi',
  sourceId: '123',
})

describe('course tees', () => {
  it('reads "White Tees" as White', () => {
    expect(teeLabel('White Tees')).toBe('White')
    expect(teeLabel('Blue/White Hybrid')).toBe('Blue/White Hybrid')
    expect(teeLabel('Tees')).toBe('Tees')
    expect(teeLabel('Red Tees (W)')).toBe('Red (W)')
  })
  it('shows each course once, with all its tees, longest first and women\'s last', () => {
    const white = qr('w', 'White Tees', 6188)
    const blue = qr('b', 'Blue Tees', 6600)
    const red = qr('r', 'Red Tees (W)', 6700)
    const manual: CourseSnapshot = { ...RGA_BLUE, id: 'm', name: 'Home Nine', source: 'manual' }
    const groups = groupCourses([...RGA_TEES, white, manual, red, blue])
    expect(groups.map((g) => g.key)).toEqual(['preset:Raleigh Golf Association', 'gca:123', 'id:m'])
    expect(groups[0].tees.map((t) => t.tee)).toEqual(['Blue', 'White', 'Gold', 'Red', 'Green'])
    expect(groups[1].tees.map((t) => t.id)).toEqual(['b', 'w', 'r'])
    expect(courseKey(white)).toBe(courseKey(blue))
  })
  it('defaults to the tee you picked, then the one you last played, then the longest', () => {
    const g = groupCourses([qr('w', 'White', 6188), qr('b', 'Blue', 6600)])[0]
    expect(defaultTee(g, undefined, undefined).id).toBe('b')
    expect(defaultTee(g, undefined, 'w').id).toBe('w')
    expect(defaultTee(g, 'b', 'w').id).toBe('b')
    expect(defaultTee(g, 'gone', 'gone').id).toBe('b')
  })
})
