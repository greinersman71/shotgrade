import { describe, expect, it, vi } from 'vitest'
import { lookup, TTL, type CacheEntry, type Deps } from '../functions/course-lookup/index.ts'

const NOW = Date.parse('2026-12-19T12:00:00Z')
const course = { id: 'x73qsxcd', club_name: 'Raleigh Ga', course_name: 'Raleigh Ga' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

function setup(upstream: Deps['upstream'], saved: Record<string, CacheEntry> = {}) {
  const store = new Map(Object.entries(saved))
  const deps: Deps = {
    now: () => NOW,
    upstream,
    cache: {
      get: async (k) => store.get(k) ?? null,
      put: async (k, body) => void store.set(k, { body, fetchedAt: new Date(NOW).toISOString() }),
    },
  }
  return { deps, store }
}
const ago = (ms: number) => new Date(NOW - ms).toISOString()

describe('course lookup function', () => {
  it('searches GolfCourseAPI and saves the answer for everyone', async () => {
    const up = vi.fn().mockResolvedValue(json({ courses: [course] }))
    const { deps, store } = setup(up)
    expect(await lookup({ action: 'search', query: '  Raleigh  Ga ' }, deps)).toEqual({ status: 200, body: { courses: [course] } })
    expect(up).toHaveBeenCalledWith('/search?search_query=Raleigh%20Ga')
    expect(store.get('search:raleigh ga')?.body).toEqual({ courses: [course] })
  })

  it('answers a repeat search from the cache without spending a call', async () => {
    const up = vi.fn()
    const { deps } = setup(up, { 'search:raleigh': { body: { courses: [course] }, fetchedAt: ago(TTL.search - 1000) } })
    expect((await lookup({ action: 'search', query: 'RALEIGH' }, deps)).body).toEqual({ courses: [course] })
    expect(up).not.toHaveBeenCalled()
  })

  it('retries an empty multi-word search with its first distinctive word', async () => {
    const up = vi.fn().mockResolvedValueOnce(json({ courses: [] })).mockResolvedValueOnce(json({ courses: [course] }))
    const { deps } = setup(up)
    expect((await lookup({ action: 'search', query: 'The Raleigh Golf Association' }, deps)).body).toEqual({ courses: [course] })
    expect(up.mock.calls[1][0]).toBe('/search?search_query=Raleigh')
  })

  it('loads a course, wrapped or not, and caches it', async () => {
    const up = vi.fn().mockResolvedValueOnce(json({ course })).mockResolvedValueOnce(json(course))
    const { deps, store } = setup(up)
    expect((await lookup({ action: 'course', id: 'x73qsxcd' }, deps)).body).toEqual({ course })
    expect(store.has('course:x73qsxcd')).toBe(true)
    store.clear()
    expect((await lookup({ action: 'course', id: 'x73qsxcd' }, deps)).body).toEqual({ course })
  })

  it('falls back to an old saved answer when the daily quota is spent', async () => {
    const up = vi.fn().mockResolvedValue(json({}, 429))
    const { deps } = setup(up, { 'course:x73qsxcd': { body: course, fetchedAt: ago(TTL.course + DAY) } })
    expect(await lookup({ action: 'course', id: 'x73qsxcd' }, deps)).toEqual({ status: 200, body: { course } })
    expect(await lookup({ action: 'course', id: 'other' }, deps)).toEqual({ status: 429, body: { error: 'quota' } })
  })

  it('reports a missing or rejected server key without revealing anything', async () => {
    expect(await lookup({ action: 'search', query: 'Raleigh' }, setup(null).deps)).toEqual({
      status: 503,
      body: { error: 'not_configured' },
    })
    const rejected = setup(vi.fn().mockResolvedValue(json({}, 401))).deps
    expect(await lookup({ action: 'search', query: 'Raleigh' }, rejected)).toEqual({ status: 503, body: { error: 'key_rejected' } })
  })

  it('rejects malformed requests before calling out', async () => {
    const up = vi.fn()
    const { deps } = setup(up)
    for (const bad of [null, {}, { action: 'search', query: 'ab' }, { action: 'course', id: '../x' }, { action: 'drop' }])
      expect((await lookup(bad, deps)).status).toBe(400)
    expect(up).not.toHaveBeenCalled()
  })
})

const DAY = 86_400_000
