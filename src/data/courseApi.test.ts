import { describe, expect, it, vi } from 'vitest'
import { courseTitle, getCourse, LookupStatus, searchCourses, teeOptions, toSnapshot, type ApiCourse } from './courseApi'
import { createRound } from '../domain/roundOps'

const holes18 = [4, 4, 3, 5, 4, 5, 3, 4, 4, 3, 5, 5, 4, 3, 4, 4, 3, 4].map((par, i) => ({
  par,
  yardage: 300 + i,
  handicap: i + 1,
}))

const course: ApiCourse = {
  id: 'abc12345',
  club_name: 'Raleigh Golf Association',
  course_name: 'Raleigh Golf Association',
  location: { city: 'Raleigh', state: 'NC', country: 'United States' },
  tees: {
    male: [
      { tee_name: 'Blue', course_rating: 67.5, slope_rating: 119, total_yards: 5862, par_total: 71, holes: holes18 },
      { tee_name: 'Broken', holes: holes18.slice(0, 5) },
    ],
    female: [{ tee_name: 'Red', course_rating: 69.1, slope_rating: 115, holes: holes18.slice(0, 9) }],
  },
}

describe('course lookup mapping', () => {
  it('keeps only tees with a full 9 or 18 hole card', () => {
    expect(teeOptions(course).map((o) => o.tee.tee_name)).toEqual(['Blue', 'Red'])
  })

  it('freezes a tee into a course snapshot', () => {
    const s = toSnapshot(course, teeOptions(course)[0])
    expect(s).toMatchObject({
      id: 'gca-abc12345-male-blue',
      name: 'Raleigh Golf Association',
      tee: 'Blue',
      rating: 67.5,
      slope: 119,
      yards: 5862,
      source: 'golfcourseapi',
      sourceId: 'abc12345',
    })
    expect(s.holes.reduce((n, h) => n + h.par, 0)).toBe(71)
    expect(s.holes[0]).toEqual({ number: 1, par: 4, yards: 300, strokeIndex: 1 })
  })

  it('marks women’s tees and supports 9-hole rounds', () => {
    const s = toSnapshot(course, teeOptions(course)[1])
    expect(s.tee).toBe('Red (W)')
    expect(s.yards).toBe(holes18.slice(0, 9).reduce((n, h) => n + h.yardage, 0))
    const r = createRound(s, { holeCount: 9, date: '2026-12-15' })
    expect(r.holes).toHaveLength(9)
  })

  it('names club and course when they differ', () => {
    expect(courseTitle({ id: 'x', club_name: 'Pinehurst Resort', course_name: 'No. 2' })).toBe('Pinehurst Resort – No. 2')
  })
})

describe('course lookup requests', () => {
  it('asks the server to search by name, never sending a key', async () => {
    const invoke = vi.fn().mockResolvedValue({ courses: [course] })
    expect(await searchCourses(' Raleigh Golf ', invoke)).toHaveLength(1)
    expect(invoke).toHaveBeenCalledWith({ action: 'search', query: 'Raleigh Golf' })
  })

  it('loads one course by id', async () => {
    const invoke = vi.fn().mockResolvedValue({ course })
    expect((await getCourse('abc12345', invoke)).id).toBe('abc12345')
    expect(invoke).toHaveBeenCalledWith({ action: 'course', id: 'abc12345' })
  })

  it('explains sign-in, a spent daily quota, a missing server key and no signal', async () => {
    const failWith = (status: number, error?: string) => vi.fn().mockRejectedValue(new LookupStatus(status, { error }))
    await expect(searchCourses('Raleigh', failWith(401))).rejects.toThrow(/Sign in/)
    await expect(searchCourses('Raleigh', failWith(429, 'quota'))).rejects.toThrow(/used up/)
    await expect(searchCourses('Raleigh', failWith(503, 'not_configured'))).rejects.toThrow(/not set up/)
    await expect(searchCourses('Raleigh', failWith(0))).rejects.toThrow(/connection/)
    await expect(searchCourses('Raleigh', vi.fn().mockRejectedValue(new TypeError('x')))).rejects.toThrow(/connection/)
  })
})
