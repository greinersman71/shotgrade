import type { CourseSnapshot } from './types'

/**
 * Each saved course snapshot is one tee. These helpers group the tees of one course together, so
 * New Round shows a course once with a row of tee buttons under it.
 */

/** Tees of the same course share this key: the built-in course by name, a looked-up course by its provider id. */
export function courseKey(c: CourseSnapshot): string {
  if (c.source === 'preset') return `preset:${c.name}`
  if (c.source === 'golfcourseapi' && c.sourceId) return `gca:${c.sourceId}`
  return `id:${c.id}`
}

/** "White Tees" reads as "White", so it never shows as "White Tees tees". */
export function teeLabel(tee: string): string {
  return tee.replace(/\s+tees?(?=\s*(\(W\))?$)/i, '').trim() || tee
}

const isWomens = (c: CourseSnapshot) => /\(W\)$/.test(c.tee)

/** Longest tee first, with women's tees after the men's. */
export function sortTees(tees: CourseSnapshot[]): CourseSnapshot[] {
  return [...tees].sort(
    (a, b) =>
      Number(isWomens(a)) - Number(isWomens(b)) ||
      (b.yards ?? 0) - (a.yards ?? 0) ||
      a.tee.localeCompare(b.tee),
  )
}

export interface CourseGroup {
  key: string
  tees: CourseSnapshot[]
}

/** Group tees by course, keeping the order in which each course first appears. */
export function groupCourses(courses: CourseSnapshot[]): CourseGroup[] {
  const groups: CourseGroup[] = []
  for (const c of courses) {
    const key = courseKey(c)
    const g = groups.find((x) => x.key === key)
    if (!g) groups.push({ key, tees: [c] })
    else if (!g.tees.some((t) => t.id === c.id)) g.tees.push(c)
  }
  return groups.map((g) => ({ ...g, tees: sortTees(g.tees) }))
}

/**
 * The tee a course card shows: the one you picked on this screen, else the one you last played there,
 * else the longest.
 */
export function defaultTee(group: CourseGroup, picked: string | undefined, lastPlayed: string | undefined): CourseSnapshot {
  return (
    group.tees.find((t) => t.id === picked) ??
    group.tees.find((t) => t.id === lastPlayed) ??
    group.tees[0]
  )
}
