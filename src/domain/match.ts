/**
 * Live match play between two golfers: hole results on net score, the running standing
 * ("2 UP thru 9", "Dormie"), and the final result ("wins 3 & 2"). Computed on view from the
 * hole scores both phones have sent.
 */
import { strokesByHole, type PlayerTee } from './group'
import { inPlayOrder } from './holeLogic'
import type { CourseSnapshot, Round } from './types'

/** What the host's phone stores as the match setup (matches.setup). */
export interface MatchSetup {
  course: CourseSnapshot
  holeCount: 9 | 18
  startHole: 1 | 10
  allowance: number
  /** Each golfer's tee and index on the day, keyed by account id. */
  golfers: Record<string, { name: string; index: number; tee: PlayerTee; typedIndex?: boolean }>
}

export interface MatchPlayer {
  playerId: string
  name: string
  /** Strokes received, off the low golfer. */
  strokes: number
  roundId?: string
  acceptedAt?: string
  /** Declined, or left a stroke play game. */
  leftAt?: string
}

export interface MatchScore {
  playerId: string
  hole: number
  gross: number
  at: string
}

export interface MatchState {
  id: string
  status: 'invited' | 'active' | 'cancelled'
  format: 'match' | 'stroke'
  createdBy: string
  createdAt: string
  setup: MatchSetup
  /** Host first. */
  players: MatchPlayer[]
  scores: MatchScore[]
}

export type HoleWinner = 'me' | 'them' | 'halved'

export interface MatchHole {
  number: number
  par: number
  /** Strokes each golfer gets on this hole (null without hole handicaps). */
  myStroke: number
  theirStroke: number
  mine?: number
  theirs?: number
  /** Set once both golfers have a score. */
  winner?: HoleWinner
  /** My standing after this hole: + up, − down. */
  standing?: number
}

export interface MatchStanding {
  holes: MatchHole[]
  /** + you're up, − you're down. */
  up: number
  /** Holes both golfers have finished, counted in playing order until the first gap. */
  thru: number
  remaining: number
  /** The match can't be lost or won any more: one golfer is up by more than the holes left. */
  decided: boolean
  /** Up by exactly the holes left. */
  dormie: boolean
  /** Short text: "2 UP thru 9", "All square thru 3", "Dormie 2 UP", "Wins 3 & 2". From your side. */
  text: string
  /** Final result once decided or all holes are in: "You win 3 & 2", "Mike wins 1 UP", "Halved". */
  result: string | null
  /** Holes with no hole handicaps: strokes can't be placed, so holes are compared on gross. */
  grossOnly: boolean
}

/** The holes a match is played over, in playing order. */
export function matchHoles(setup: Pick<MatchSetup, 'course' | 'holeCount' | 'startHole'>) {
  const all = setup.course.holes
  return setup.holeCount === 18 ? inPlayOrder(all, setup.startHole) : all.filter((h) => h.number >= setup.startHole && h.number < setup.startHole + 9)
}

/**
 * The starting hole this round should switch to because the host moved the group, or null when it
 * already matches.
 */
export function startToFollow(round: Pick<Round, 'status' | 'holeCount' | 'startHole'>, m: Pick<MatchState, 'status' | 'setup'>): 1 | 10 | null {
  if (round.status !== 'in_progress' || round.holeCount !== 18 || m.setup.holeCount !== 18 || m.status === 'cancelled') return null
  const start = m.setup.startHole === 10 ? 10 : 1
  return start === (round.startHole ?? 1) ? null : start
}

/** Final result text from one golfer's side. */
function resultText(up: number, remaining: number, myName: string, theirName: string): string {
  if (up === 0) return 'Halved'
  const who = up > 0 ? myName : theirName
  const margin = Math.abs(up)
  return remaining > 0 ? `${who} ${who === 'You' ? 'win' : 'wins'} ${margin} & ${remaining}` : `${who} ${who === 'You' ? 'win' : 'wins'} ${margin} UP`
}

/**
 * The match from one golfer's side. `me` and `them` are account ids.
 */
export function matchStanding(m: Pick<MatchState, 'setup' | 'players' | 'scores'>, me: string, theirName?: string): MatchStanding {
  const mePl = m.players.find((p) => p.playerId === me)
  const themPl = m.players.find((p) => p.playerId !== me)
  const holes = matchHoles(m.setup)
  const myStrokes = strokesByHole(mePl?.strokes ?? 0, holes)
  const theirStrokes = strokesByHole(themPl?.strokes ?? 0, holes)
  const grossOnly = myStrokes === null || theirStrokes === null
  const score = (pid: string | undefined, hole: number) => m.scores.find((s) => s.playerId === pid && s.hole === hole)?.gross

  let up = 0
  let thru = 0
  let gap = false
  let decidedAt: { up: number; remaining: number } | null = null
  const out: MatchHole[] = holes.map((h, i) => {
    const mine = score(mePl?.playerId, h.number)
    const theirs = score(themPl?.playerId, h.number)
    const row: MatchHole = {
      number: h.number,
      par: h.par,
      myStroke: myStrokes?.get(h.number) ?? 0,
      theirStroke: theirStrokes?.get(h.number) ?? 0,
      mine,
      theirs,
    }
    if (mine === undefined || theirs === undefined || gap || decidedAt) {
      if (mine === undefined || theirs === undefined) gap = true
      return row
    }
    const myNet = mine - row.myStroke
    const theirNet = theirs - row.theirStroke
    row.winner = myNet < theirNet ? 'me' : myNet > theirNet ? 'them' : 'halved'
    up += row.winner === 'me' ? 1 : row.winner === 'them' ? -1 : 0
    row.standing = up
    thru = i + 1
    const left = holes.length - thru
    if (Math.abs(up) > left) decidedAt = { up, remaining: left }
    return row
  })

  const remaining = holes.length - thru
  const decided = decidedAt !== null || remaining === 0
  const dormie = !decided && up !== 0 && Math.abs(up) === remaining
  const them = theirName ?? themPl?.name ?? 'Them'
  const result = decided ? resultText(up, remaining, 'You', them) : null
  let text: string
  if (result) text = result
  else if (thru === 0) text = 'Not started'
  else if (up === 0) text = `All square thru ${thru}`
  else if (dormie) text = up > 0 ? `Dormie, you're ${up} UP` : `Dormie, ${them} ${-up} UP`
  else text = up > 0 ? `You're ${up} UP thru ${thru}` : `${them} ${-up} UP thru ${thru}`
  return { holes: out, up, thru, remaining, decided, dormie, text, result, grossOnly }
}

/** Last hole each golfer has sent and when, for "Mike: thru 7, 4 min ago". */
export function lastUpdate(m: Pick<MatchState, 'scores'>, playerId: string): { hole: number; at: string; count: number } | null {
  const mine = m.scores.filter((s) => s.playerId === playerId)
  if (!mine.length) return null
  const latest = mine.reduce((a, b) => (a.at > b.at ? a : b))
  return { hole: latest.hole, at: latest.at, count: mine.length }
}

/** "just now", "4 min ago", "2 hr ago" */
export function ago(iso: string, now: number = Date.now()): string {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000))
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  return `${Math.round(min / 60)} hr ago`
}
