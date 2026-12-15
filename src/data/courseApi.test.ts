import { afterEach, describe, expect, it, vi } from 'vitest'
import { courseTitle, getCourse, searchCourses, teeOptions, toSnapshot, type ApiCourse } from './courseApi'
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

afterEach(() => vi.unstubAllGlobals())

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
  it('searches by name with the bearer key', async () => {
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify({ courses: [course] })))
    vi.stubGlobal('fetch', f)
    const r = await searchCourses(' k1 ', 'Raleigh Golf')
    expect(r).toHaveLength(1)
    expect(f.mock.calls[0][0]).toBe('https://api.golfcourseapi.com/v1/search?search_query=Raleigh%20Golf')
    expect(f.mock.calls[0][1].headers.Authorization).toBe('Bearer k1')
  })

  it('retries an empty multi-word search with its first distinctive word', async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ courses: [] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ courses: [course] })))
    vi.stubGlobal('fetch', f)
    expect(await searchCourses('k', 'The Raleigh Golf Association')).toHaveLength(1)
    expect(f.mock.calls[1][0]).toBe('https://api.golfcourseapi.com/v1/search?search_query=Raleigh')
  })

  it('accepts the course whether or not it is wrapped', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(course))))
    expect((await getCourse('k', 'abc12345')).id).toBe('abc12345')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ course }))))
    expect((await getCourse('k', 'abc12345')).id).toBe('abc12345')
  })

  it('explains a rejected key and a spent daily quota', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 401 })))
    await expect(searchCourses('bad', 'Raleigh')).rejects.toThrow(/key was not accepted/)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 429 })))
    await expect(searchCourses('k', 'Raleigh')).rejects.toThrow(/used up/)
  })
})
