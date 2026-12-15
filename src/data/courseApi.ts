import type { CourseSnapshot, HoleDef } from '../domain/types'

/**
 * GolfCourseAPI (https://golfcourseapi.com) client. The key is the golfer's own, pasted in Settings and kept
 * only on the device, because this app is a public static site. Free tier: 35 calls a day; adding a course
 * costs 2-3 (search, maybe a retry, then detail), and the chosen tee is saved locally, so play never needs the network.
 */
const BASE = 'https://api.golfcourseapi.com/v1'

export interface ApiLocation {
  address?: string
  city?: string
  state?: string
  country?: string
}

export interface ApiCourseSummary {
  id: string
  club_name: string
  course_name: string
  location?: ApiLocation
}

export interface ApiHole {
  par: number
  yardage?: number
  handicap?: number
}

export interface ApiTee {
  tee_name: string
  course_rating?: number
  slope_rating?: number
  total_yards?: number
  number_of_holes?: number
  par_total?: number
  holes?: ApiHole[]
}

export interface ApiCourse extends ApiCourseSummary {
  tees?: { male?: ApiTee[]; female?: ApiTee[] }
}

export class CourseApiError extends Error {
  readonly status?: number
  constructor(message: string, status?: number) {
    super(message)
    this.status = status
  }
}

async function call<T>(key: string, path: string): Promise<T> {
  let res: Response
  try {
    res = await fetch(BASE + path, { headers: { Authorization: `Bearer ${key.trim()}` } })
  } catch {
    throw new CourseApiError('Could not reach the course service. Check your connection, or add the course manually.')
  }
  if (res.status === 401 || res.status === 403)
    throw new CourseApiError('The course data key was not accepted. Check it in Settings.', res.status)
  if (res.status === 429)
    throw new CourseApiError("Today's course lookups are used up. Try tomorrow, or add the course manually.", 429)
  if (!res.ok) throw new CourseApiError(`Course service error (${res.status}).`, res.status)
  return (await res.json()) as T
}

/**
 * Search by name. The provider matches whole phrases poorly (e.g. "Raleigh Golf Association" finds nothing, while
 * the course is listed as "Raleigh Ga"), so when a multi-word search is empty, retry once with its first distinctive word.
 */
export async function searchCourses(key: string, query: string): Promise<ApiCourseSummary[]> {
  const q = query.trim()
  const found = await searchOnce(key, q)
  if (found.length) return found
  const words = q.split(/\s+/)
  const distinctive = words.find((w) => w.length >= 3 && !GENERIC.has(w.toLowerCase()))
  if (words.length < 2 || !distinctive) return found
  return searchOnce(key, distinctive)
}

const GENERIC = new Set(
  'the golf club country course courses association assn links resort national municipal park cc gc and at of'.split(' '),
)

async function searchOnce(key: string, q: string): Promise<ApiCourseSummary[]> {
  const r = await call<{ courses?: ApiCourseSummary[] }>(key, `/search?search_query=${encodeURIComponent(q)}`)
  return r.courses ?? []
}

export async function getCourse(key: string, id: string): Promise<ApiCourse> {
  const r = await call<{ course?: ApiCourse } & Partial<ApiCourse>>(key, `/courses/${encodeURIComponent(id)}`)
  return (r.course ?? r) as ApiCourse
}

export function courseTitle(c: ApiCourseSummary): string {
  const club = c.club_name?.trim() ?? ''
  const course = c.course_name?.trim() ?? ''
  if (!course || course.toLowerCase() === club.toLowerCase()) return club || course
  if (!club) return course
  return `${club} – ${course}`
}

export function placeLine(c: ApiCourseSummary): string {
  const l = c.location
  return [l?.city, l?.state, l?.country && l.country !== 'United States' ? l.country : undefined]
    .filter(Boolean)
    .join(', ')
}

export interface TeeOption {
  key: string
  set: 'male' | 'female'
  tee: ApiTee
}

/** Tees that have a usable hole-by-hole card (9 or 18 holes with pars). */
export function teeOptions(c: ApiCourse): TeeOption[] {
  const out: TeeOption[] = []
  for (const set of ['male', 'female'] as const)
    (c.tees?.[set] ?? []).forEach((tee, i) => {
      const n = tee.holes?.length ?? 0
      if ((n === 9 || n === 18) && tee.holes!.every((h) => h.par >= 3 && h.par <= 6))
        out.push({ key: `${set}-${i}`, set, tee })
    })
  return out
}

/** Freeze one tee into the app's course snapshot, so past rounds stay stable even if the provider changes. */
export function toSnapshot(c: ApiCourse, opt: TeeOption): CourseSnapshot {
  const t = opt.tee
  const holes: HoleDef[] = t.holes!.map((h, i) => ({
    number: i + 1,
    par: h.par as HoleDef['par'],
    yards: h.yardage || undefined,
    strokeIndex: h.handicap || undefined,
  }))
  const yards = t.total_yards || holes.reduce((n, h) => n + (h.yards ?? 0), 0) || undefined
  return {
    id: `gca-${c.id}-${opt.set}-${slug(t.tee_name)}`,
    name: courseTitle(c),
    tee: opt.set === 'female' ? `${t.tee_name} (W)` : t.tee_name,
    rating: t.course_rating || undefined,
    slope: t.slope_rating || undefined,
    yards,
    source: 'golfcourseapi',
    sourceId: c.id,
    version: 1,
    holes,
  }
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
