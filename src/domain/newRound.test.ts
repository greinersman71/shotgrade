import { describe, expect, it } from 'vitest'
import { byRecentlyPlayed, lastGame, lastPlayedByCourse, lastPlayedWith, recentCourses } from './newRound'
import { groupCourses } from './courseTees'
import { RGA_TEES } from './presets'
import type { CourseSnapshot, Round } from './types'
import type { RoundGroup } from './group'

const course = (id: string, name: string): CourseSnapshot => ({ ...RGA_TEES[0], id, name, source: 'manual' })
const a = course('a', 'Alpha')
const b = course('b', 'Bravo')
const c = course('c', 'Charlie')
const d = course('d', 'Delta')
const groups = groupCourses([a, b, c, d])
const round = (cs: CourseSnapshot, date: string, group?: RoundGroup) =>
  ({ course: cs, date, createdAt: `${date}T10:00:00Z`, group }) as Round
const tee = { name: 'Blue', rating: 67.5, slope: 119, par: 71 }
const withFriends = (format: RoundGroup['format'], ...ids: string[]): RoundGroup => ({
  format,
  allowance: format === 'stroke' ? 95 : 100,
  players: [
    { id: 'me', name: 'Gary', kind: 'me', index: 11, tee },
    ...ids.map((id) => ({ id, name: id, kind: 'friend' as const, friendId: id, index: 10, tee })),
  ],
})

describe('New Round choices', () => {
  it('lists the three most recently played courses, newest first', () => {
    const last = lastPlayedByCourse([round(a, '2026-10-01'), round(c, '2026-12-17'), round(d, '2026-11-30'), round(c, '2026-09-01')])
    expect(last['id:c']).toEqual({ teeId: 'c', date: '2026-12-17' })
    expect(recentCourses(groups, last, null).map((g) => g.tees[0].name)).toEqual(['Charlie', 'Delta', 'Alpha'])
  })
  it('fills with courses never played, in saved order', () => {
    const last = lastPlayedByCourse([round(c, '2026-12-17')])
    expect(recentCourses(groups, last, null).map((g) => g.tees[0].name)).toEqual(['Charlie', 'Alpha', 'Bravo'])
  })
  it('puts a course picked from elsewhere on top', () => {
    const last = lastPlayedByCourse([round(a, '2026-10-01'), round(c, '2026-12-17'), round(d, '2026-11-30')])
    expect(recentCourses(groups, last, 'id:b').map((g) => g.tees[0].name)).toEqual(['Bravo', 'Charlie', 'Delta'])
    expect(recentCourses(groups, last, 'id:d').map((g) => g.tees[0].name)).toEqual(['Charlie', 'Delta', 'Alpha'])
  })
  it('sorts friends by who you played with last', () => {
    const rounds = [round(a, '2026-12-01', withFriends('match', 'tom')), round(a, '2026-12-17', withFriends('stroke', 'mike', 'joe'))]
    const last = lastPlayedWith(rounds)
    expect(last).toEqual({ tom: '2026-12-01', mike: '2026-12-17', joe: '2026-12-17' })
    const friends = ['ace', 'tom', 'joe', 'mike'].map((friend_id) => ({ friend_id }))
    expect(byRecentlyPlayed(friends, last).map((f) => f.friend_id)).toEqual(['joe', 'mike', 'tom', 'ace'])
  })
  it('starts from the last game played', () => {
    const rounds = [round(a, '2026-12-01', withFriends('match', 'tom')), round(a, '2026-12-17', withFriends('stroke', 'mike')), round(a, '2026-12-19')]
    expect(lastGame(rounds)).toEqual({ format: 'stroke', allowance: 95 })
    expect(lastGame([round(a, '2026-12-17', withFriends('skins', 'mike'))], ['match', 'stroke'])).toBeNull()
    expect(lastGame([])).toBeNull()
  })
})
