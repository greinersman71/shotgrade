/**
 * Choices the New Round screen makes for you, so a solo round is two taps: the courses you played
 * most recently, the friends you play with most often first, and the game you played last.
 */
import { courseKey, type CourseGroup } from './courseTees'
import { GAME_FORMATS, type GameFormat } from './group'
import type { Round } from './types'

export interface LastPlayed {
  /** The tee you played last time (a course snapshot id). */
  teeId: string
  date: string
}

/** The latest round at each course, keyed by course. */
export function lastPlayedByCourse(rounds: Pick<Round, 'course' | 'date' | 'createdAt'>[]): Record<string, LastPlayed> {
  const out: Record<string, LastPlayed> = {}
  for (const r of newestFirst(rounds)) {
    const k = courseKey(r.course)
    if (!out[k]) out[k] = { teeId: r.course.id, date: r.date }
  }
  return out
}

/**
 * The courses New Round lists: the most recently played first, at most `max`. A course picked from
 * somewhere else (Find a Course, All My Courses) goes on top so you can see what you picked.
 */
export function recentCourses(groups: CourseGroup[], last: Record<string, LastPlayed>, selectedKey: string | null, max = 3): CourseGroup[] {
  const sorted = groups
    .map((g, i) => ({ g, i }))
    .sort((a, b) => (last[b.g.key]?.date ?? '').localeCompare(last[a.g.key]?.date ?? '') || a.i - b.i)
    .map((x) => x.g)
  const top = sorted.slice(0, max)
  const picked = selectedKey ? sorted.find((g) => g.key === selectedKey) : undefined
  if (picked && !top.includes(picked)) return [picked, ...top.slice(0, max - 1)]
  return top
}

/** When you last played with each friend, keyed by their account. */
export function lastPlayedWith(rounds: Pick<Round, 'group' | 'date'>[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const r of rounds)
    for (const p of r.group?.players ?? [])
      if (p.friendId && (out[p.friendId] ?? '') < r.date) out[p.friendId] = r.date
  return out
}

/** Friends you played with most recently first; the rest keep their order. */
export function byRecentlyPlayed<T extends { friend_id: string }>(friends: T[], last: Record<string, string>): T[] {
  return friends
    .map((f, i) => ({ f, i }))
    .sort((a, b) => (last[b.f.friend_id] ?? '').localeCompare(last[a.f.friend_id] ?? '') || a.i - b.i)
    .map((x) => x.f)
}

/** The game of your latest round with a group, to start the next one from. */
export function lastGame(
  rounds: Pick<Round, 'group' | 'date' | 'createdAt'>[],
  playable: GameFormat[] = GAME_FORMATS,
): { format: GameFormat; allowance: number } | null {
  const r = newestFirst(rounds).find((x) => x.group && x.group.players.length > 1)
  if (!r?.group || !playable.includes(r.group.format)) return null
  return { format: r.group.format, allowance: r.group.allowance }
}

function newestFirst<T extends { date: string; createdAt?: string }>(rounds: T[]): T[] {
  return [...rounds].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
}
