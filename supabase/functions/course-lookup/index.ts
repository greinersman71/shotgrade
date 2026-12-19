// ShotGrade course lookup: a Supabase Edge Function that searches GolfCourseAPI for signed-in golfers.
//
// The GolfCourseAPI key lives only in the Edge Function secret GOLFCOURSE_API_KEY, so no golfer,
// browser or repository ever sees it. Answers are saved in public.course_cache and shared by
// every golfer, so the free plan's 35 calls a day go a long way. Never log the key.
//
// Deploy: paste this whole file into Supabase > Edge Functions > Deploy a new function > Via Editor,
// named course-lookup (steps in docs/cloud-setup.md).
import { withSupabase } from 'npm:@supabase/server@1'

const BASE = 'https://api.golfcourseapi.com/v1'
const DAY = 86_400_000
/** How long a saved answer is used before asking GolfCourseAPI again. */
export const TTL = { search: 30 * DAY, emptySearch: 1 * DAY, course: 180 * DAY }

export interface CacheEntry {
  body: unknown
  fetchedAt: string
}
export interface Cache {
  get(key: string): Promise<CacheEntry | null>
  put(key: string, body: unknown): Promise<void>
}
export interface Deps {
  cache: Cache
  /** Calls GolfCourseAPI with the server's key; null when the key secret isn't set. */
  upstream: ((path: string) => Promise<Response>) | null
  now: () => number
}
export interface Result {
  status: number
  body: unknown
}

class UpstreamError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string) {
    super(code)
    this.status = status
    this.code = code
  }
}

const GENERIC = new Set(
  'the golf club country course courses association assn links resort national municipal park cc gc and at of'.split(' '),
)

/** Handle one request body: { action: 'search', query } or { action: 'course', id }. */
export async function lookup(input: unknown, deps: Deps): Promise<Result> {
  const req = (input ?? {}) as { action?: unknown; query?: unknown; id?: unknown }
  try {
    if (req.action === 'search' && typeof req.query === 'string') {
      const q = req.query.trim().replace(/\s+/g, ' ')
      if (q.length < 3 || q.length > 80) return { status: 400, body: { error: 'bad_request' } }
      return { status: 200, body: { courses: await searchCourses(q, deps) } }
    }
    if (req.action === 'course' && typeof req.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(req.id)) {
      return { status: 200, body: { course: await getCourse(req.id, deps) } }
    }
    return { status: 400, body: { error: 'bad_request' } }
  } catch (e) {
    if (e instanceof UpstreamError) return { status: e.status, body: { error: e.code } }
    return { status: 502, body: { error: 'upstream' } }
  }
}

/**
 * The provider matches whole phrases poorly ("Raleigh Golf Association" finds nothing, while the
 * course is listed as "Raleigh Ga"), so when a multi-word search is empty, retry once with its first distinctive word.
 */
async function searchCourses(q: string, deps: Deps): Promise<unknown[]> {
  const found = await searchOnce(q, deps)
  if (found.length) return found
  const words = q.split(' ')
  const distinctive = words.find((w) => w.length >= 3 && !GENERIC.has(w.toLowerCase()))
  if (words.length < 2 || !distinctive) return found
  return searchOnce(distinctive, deps)
}

async function searchOnce(q: string, deps: Deps): Promise<unknown[]> {
  const body = await cached(`search:${q.toLowerCase()}`, (b) => (listOf(b).length ? TTL.search : TTL.emptySearch), deps, async () => {
    const r = (await callUpstream(`/search?search_query=${encodeURIComponent(q)}`, deps)) as { courses?: unknown[] }
    return { courses: Array.isArray(r?.courses) ? r.courses : [] }
  })
  return listOf(body)
}

const listOf = (b: unknown): unknown[] => ((b as { courses?: unknown[] })?.courses ?? []) as unknown[]

async function getCourse(id: string, deps: Deps): Promise<unknown> {
  return cached(`course:${id}`, () => TTL.course, deps, async () => {
    const r = (await callUpstream(`/courses/${encodeURIComponent(id)}`, deps)) as { course?: unknown }
    return r?.course ?? r
  })
}

/** Use a fresh saved answer; otherwise ask GolfCourseAPI, falling back to a stale answer if it fails. */
async function cached(
  key: string,
  ttl: (body: unknown) => number,
  deps: Deps,
  fetchFresh: () => Promise<unknown>,
): Promise<unknown> {
  const hit = await deps.cache.get(key).catch(() => null)
  if (hit && deps.now() - Date.parse(hit.fetchedAt) < ttl(hit.body)) return hit.body
  try {
    const body = await fetchFresh()
    await deps.cache.put(key, body).catch(() => undefined)
    return body
  } catch (e) {
    if (hit) return hit.body
    throw e
  }
}

async function callUpstream(path: string, deps: Deps): Promise<unknown> {
  if (!deps.upstream) throw new UpstreamError(503, 'not_configured')
  const res = await deps.upstream(path)
  if (res.status === 401 || res.status === 403) throw new UpstreamError(503, 'key_rejected')
  if (res.status === 429) throw new UpstreamError(429, 'quota')
  if (!res.ok) throw new UpstreamError(502, 'upstream')
  return res.json()
}

export default {
  fetch: withSupabase({ auth: 'user' }, async (req: Request, ctx) => {
    if (req.method !== 'POST') return Response.json({ error: 'bad_request' }, { status: 405 })
    const key = Deno.env.get('GOLFCOURSE_API_KEY')?.trim()
    const db = ctx.supabaseAdmin
    const deps: Deps = {
      now: () => Date.now(),
      upstream: key ? (path) => fetch(BASE + path, { headers: { Authorization: `Bearer ${key}` } }) : null,
      cache: {
        async get(k) {
          const { data } = await db.from('course_cache').select('body, fetched_at').eq('cache_key', k).maybeSingle()
          return data ? { body: data.body, fetchedAt: data.fetched_at } : null
        },
        async put(k, body) {
          await db.from('course_cache').upsert({ cache_key: k, body, fetched_at: new Date().toISOString() })
        },
      },
    }
    const input = await req.json().catch(() => null)
    const { status, body } = await lookup(input, deps)
    return Response.json(body, { status })
  }),
}
