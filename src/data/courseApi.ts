import type { CourseSnapshot, HoleDef } from '../domain/types'

import { cloud } from './cloud'

/**
 * Course search via GolfCourseAPI (https://golfcourseapi.com). The app never holds the API key: it asks the
 * course-lookup Edge Function (supabase/functions/course-lookup), which keeps the key as a server secret,
 * only answers signed-in golfers, and shares saved answers between them so the free plan's 35 calls a day
 * go far. The chosen tee is saved locally, so play never needs the network.
 */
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

/** Calls the course-lookup function and returns its JSON, or throws { status } when it answers with an error. */
export type LookupInvoke = (body: Record<string, unknown>) => Promise<unknown>

/** The real invoke: Supabase attaches the golfer's session, which the function requires. */
const invokeCloud: LookupInvoke = async (body) => {
  if (!cloud) throw new CourseApiError('Course search is not available on this build. Add the course manually.')
  const { data, error } = await cloud.functions.invoke('course-lookup', { body })
  if (!error) return data
  const ctx = (error as { context?: unknown }).context
  if (ctx instanceof Response) throw new LookupStatus(ctx.status, await ctx.json().catch(() => ({})))
  throw new LookupStatus(0, {})
}

export class LookupStatus extends Error {
  readonly status: number
  readonly body: { error?: string }
  constructor(status: number, body: { error?: string }) {
    super(`course lookup ${status}`)
    this.status = status
    this.body = body
  }
}

/** Turn the function's answer into something a golfer can act on. */
export function lookupMessage(status: number, code?: string): string {
  if (status === 0) return 'Could not reach the course service. Check your connection, or add the course manually.'
  if (status === 401) return 'Sign in (Settings > Account) to search courses.'
  if (status === 429) return "Today's course lookups are used up. Try tomorrow, or add the course manually."
  if (code === 'not_configured' || code === 'key_rejected')
    return 'Course search is not set up yet. Add the course manually for now.'
  return `Course service error (${status}). Try again, or add the course manually.`
}

async function lookup<T>(body: Record<string, unknown>, invoke: LookupInvoke): Promise<T> {
  try {
    return (await invoke(body)) as T
  } catch (e) {
    if (e instanceof CourseApiError) throw e
    if (e instanceof LookupStatus) throw new CourseApiError(lookupMessage(e.status, e.body?.error), e.status)
    throw new CourseApiError(lookupMessage(0))
  }
}

/** Search by course or club name. The server retries a too-specific name with its most distinctive word. */
export async function searchCourses(query: string, invoke: LookupInvoke = invokeCloud): Promise<ApiCourseSummary[]> {
  const r = await lookup<{ courses?: ApiCourseSummary[] }>({ action: 'search', query: query.trim() }, invoke)
  return r?.courses ?? []
}

export async function getCourse(id: string, invoke: LookupInvoke = invokeCloud): Promise<ApiCourse> {
  const r = await lookup<{ course?: ApiCourse }>({ action: 'course', id }, invoke)
  if (!r?.course) throw new CourseApiError('That course could not be loaded. Try another, or add it manually.')
  return r.course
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
