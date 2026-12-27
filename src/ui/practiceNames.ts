import type { Drill, Pattern, PracticeArea } from '../domain/drills'

export const AREA: Record<PracticeArea, string> = { T: 'Tee Shots', A: 'Approach Shots', S: 'Short Game', P: 'Putting' }
export const isPlural = (a: PracticeArea) => a === 'T' || a === 'A'

/** The heading of a routine: "Approach Shots, Missing Short". */
export const TITLE: Record<Pattern, string> = {
  lag: 'Fewer Three-Putts',
  short: 'Missing Short',
  long: 'Missing Long',
  direction: 'Finding the Line',
  contact: 'Cleaner Contact',
  decision: 'Smarter Choices',
  general: '',
}
export const routineTitle = (area: PracticeArea, pattern: Pattern) => [AREA[area], TITLE[pattern]].filter(Boolean).join(', ')

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export const ballsText = (d: Drill) => (d.putts ? '9 holes' : `${d.balls} balls`)

/** "Dec 28", with the year once it isn't this year. */
export const shortDay = (iso: string) => {
  const d = new Date(iso)
  const year = d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric'
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year })
}
