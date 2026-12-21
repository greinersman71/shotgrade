/**
 * Playing with a group: who gets strokes, how many, and on which holes. World Handicap System
 * rules: Course Handicap from each golfer's own tee, Playing Handicap = Course Handicap × the
 * format's allowance, and in match play the lowest plays off zero. Computed on view; a round
 * stores only the group (golfers, their index, tee and the format).
 */
import type { HoleRecord, Round } from './types'

export type GameFormat = 'match' | 'stroke' | 'skins' | 'fourball'
export const GAME_FORMATS: GameFormat[] = ['match', 'stroke', 'skins', 'fourball']

export interface FormatInfo {
  label: string
  /** WHS recommended handicap allowance, in percent. */
  allowance: number
  /** Strokes are given off the lowest Playing Handicap (match play). Otherwise each golfer keeps their own. */
  offLow: boolean
  detail: string
}

export const FORMAT_INFO: Record<GameFormat, FormatInfo> = {
  match: { label: 'Match Play', allowance: 100, offLow: true, detail: 'Low man plays off zero; the others get the difference.' },
  stroke: { label: 'Stroke Play', allowance: 95, offLow: false, detail: 'Everyone plays off 95% of their Course Handicap.' },
  skins: { label: 'Skins', allowance: 100, offLow: false, detail: 'Everyone plays off their full Course Handicap.' },
  fourball: { label: 'Four-Ball Match', allowance: 90, offLow: true, detail: 'Two vs. two, best ball. 90%, then off the low man.' },
}

export interface PlayerTee {
  name: string
  rating: number
  slope: number
  /** 18-hole par from this tee. */
  par: number
}

export interface GroupPlayer {
  id: string
  name: string
  kind: 'me' | 'friend' | 'guest'
  /** The friend's account, for friends. */
  friendId?: string
  /** ShotGrade Index when the round started (a guest's is typed in). */
  index: number
  /** The index was typed in (a guest, or a friend without a ShotGrade Index yet). */
  typedIndex?: boolean
  /** Rounds behind a friend's index, when the round started. */
  indexRounds?: number
  tee: PlayerTee
}

export interface RoundGroup {
  format: GameFormat
  /** Handicap allowance in percent (the format's default unless changed). */
  allowance: number
  /** The golfer recording the round is first. */
  players: GroupPlayer[]
  /** A live game (match play with one friend, or stroke play with up to three), scored on every phone. */
  match?: { id: string; opponentId: string }
}

export interface PlayerStrokes {
  player: GroupPlayer
  courseHandicap: number
  playingHandicap: number
  /** Strokes received for this game (negative: given back). */
  strokes: number
}

/** Round half away from zero to a whole number, as WHS rounds handicaps. */
export const roundWhole = (x: number) => (x < 0 ? -Math.round(-x - 1e-9) : Math.round(x + 1e-9))

/**
 * Course Handicap before rounding: Index × Slope ÷ 113 + (Course Rating − Par). For a 9-hole round
 * the index and rating are halved and the par is the nine's par.
 */
export function courseHandicapExact(index: number, tee: PlayerTee, holeCount: 9 | 18, ninePar?: number): number {
  if (holeCount === 9) return ((index / 2) * tee.slope) / 113 + (tee.rating / 2 - (ninePar ?? tee.par / 2))
  return (index * tee.slope) / 113 + (tee.rating - tee.par)
}

/** Each golfer's Course Handicap, Playing Handicap, and strokes for the game. */
export function groupStrokes(group: RoundGroup, holeCount: 9 | 18 = 18, ninePar?: number): PlayerStrokes[] {
  const rows = group.players.map((player) => {
    const exact = courseHandicapExact(player.index, player.tee, holeCount, ninePar)
    return { player, courseHandicap: roundWhole(exact), playingHandicap: roundWhole((exact * group.allowance) / 100), strokes: 0 }
  })
  const low = Math.min(...rows.map((r) => r.playingHandicap))
  for (const r of rows) r.strokes = FORMAT_INFO[group.format].offLow ? r.playingHandicap - low : r.playingHandicap
  return rows
}

/**
 * Strokes on each played hole for a golfer receiving `strokes`, hardest holes first by hole handicap.
 * A plus handicap (negative) gives strokes back on the easiest holes. Null when a played hole has no
 * hole handicap.
 */
export function strokesByHole(strokes: number, holes: { number: number; strokeIndex?: number }[]): Map<number, number> | null {
  if (holes.some((h) => !h.strokeIndex)) return null
  // Rank the played holes 1..n by hole handicap, so a nine uses its own order.
  const ranked = [...holes].sort((a, b) => a.strokeIndex! - b.strokeIndex!)
  const n = ranked.length
  const out = new Map<number, number>()
  ranked.forEach((h, i) => {
    const rank = i + 1
    if (strokes >= 0) out.set(h.number, Math.floor(strokes / n) + (rank <= strokes % n ? 1 : 0))
    else {
      const back = -strokes
      out.set(h.number, -(Math.floor(back / n) + (rank > n - (back % n) ? 1 : 0)))
    }
  })
  return out
}

/** The holes a round is played on, with the course's hole handicaps. */
export function playedHoleDefs(round: Pick<Round, 'holes' | 'course'>): { number: number; strokeIndex?: number }[] {
  return round.holes.map((h: HoleRecord) => ({
    number: h.number,
    strokeIndex: round.course.holes.find((d) => d.number === h.number)?.strokeIndex,
  }))
}

export interface GroupView {
  rows: (PlayerStrokes & { byHole: Map<number, number> | null })[]
  /** False when the course has no hole handicaps, so only total strokes are known. */
  hasHoleHandicaps: boolean
}

/** Everything the screens need about a round's group. */
export function groupView(round: Pick<Round, 'holes' | 'course' | 'holeCount'> & { group?: RoundGroup }): GroupView | null {
  if (!round.group || round.group.players.length < 2) return null
  const holes = playedHoleDefs(round)
  const ninePar = round.holes.reduce((n, h) => n + h.par, 0)
  const rows = groupStrokes(round.group, round.holeCount, round.holeCount === 9 ? ninePar : undefined).map((r) => ({
    ...r,
    byHole: strokesByHole(r.strokes, holes),
  }))
  return { rows, hasHoleHandicaps: rows.every((r) => r.byHole !== null) }
}

/** "gets 6", "gives 2", "plays off 0" */
export function strokesText(strokes: number): string {
  if (strokes > 0) return `gets ${strokes}`
  if (strokes < 0) return `gives ${-strokes}`
  return 'plays off 0'
}
