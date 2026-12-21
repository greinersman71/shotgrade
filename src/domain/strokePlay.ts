/**
 * Live stroke play for two to four golfers: a running net leaderboard ("You lead by 2 thru 7",
 * "T2, 1 back of Mike") and the final result. Computed on view from the hole scores every phone
 * has sent, like the match play scoreboard.
 */
import { strokesByHole } from './group'
import { matchHoles, type MatchHole, type MatchPlayer, type MatchState } from './match'

export interface BoardHole {
  gross?: number
  /** Handicap strokes on this hole (0 without hole handicaps). */
  stroke: number
}

export interface BoardRow {
  playerId: string
  /** "You" for the golfer looking. */
  name: string
  me: boolean
  /** Playing Handicap for the game (strokes received; negative gives back). */
  strokes: number
  /** Invited and hasn't answered yet. */
  waiting: boolean
  /** Declined or left; shown at the bottom, not ranked. */
  left: boolean
  holes: Map<number, BoardHole>
  /** Holes finished. */
  thru: number
  gross: number
  /** Net strokes over par for the holes finished (gross to par when the course has no hole handicaps). */
  toPar: number
  /** Net total; only meaningful once every hole is in. */
  net: number
  /** 1-based, shared on a tie. Null for golfers not in the running. */
  position: number | null
  tied: boolean
}

export interface Board {
  rows: BoardRow[]
  holes: { number: number; par: number }[]
  /** Every golfer still in has finished every hole. */
  finished: boolean
  /** No hole handicaps: the running board is on gross; final totals still take off each golfer's strokes. */
  grossOnly: boolean
  /** Short line from your side: "You lead by 2", "T2, 1 back of Mike", "Mike leads by 3". */
  text: string
  /** Final result once finished: "You win by 2", "Mike wins by 1", "Tied with Mike at 70". */
  result: string | null
}

/** "E", "+3", "−2" */
export const toParText = (n: number) => (n === 0 ? 'E' : n > 0 ? `+${n}` : `−${-n}`)

const and = (names: string[]) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)

/** The leaderboard from one golfer's side. */
export function strokeBoard(m: Pick<MatchState, 'setup' | 'players' | 'scores'>, me: string): Board {
  const holes = matchHoles(m.setup)
  const byHole = m.players.map((p) => strokesByHole(p.strokes, holes))
  const grossOnly = byHole.some((b) => b === null)

  const rows: BoardRow[] = m.players.map((p: MatchPlayer, i) => {
    const map = new Map<number, BoardHole>()
    let thru = 0
    let gross = 0
    let toPar = 0
    for (const h of holes) {
      const stroke = grossOnly ? 0 : (byHole[i]?.get(h.number) ?? 0)
      const g = m.scores.find((s) => s.playerId === p.playerId && s.hole === h.number)?.gross
      map.set(h.number, { gross: g, stroke })
      if (g !== undefined) {
        thru++
        gross += g
        toPar += g - stroke - h.par
      }
    }
    return {
      playerId: p.playerId,
      name: p.playerId === me ? 'You' : p.name,
      me: p.playerId === me,
      strokes: p.strokes,
      waiting: !p.acceptedAt && !p.leftAt,
      left: !!p.leftAt,
      holes: map,
      thru,
      gross,
      toPar,
      net: gross - p.strokes,
      position: null,
      tied: false,
    }
  })

  const live = rows.filter((r) => !r.left && !r.waiting)
  const finished = live.length >= 2 && live.every((r) => r.thru === holes.length)
  // Final standings go by net total (exact even without hole handicaps); the running board by net to par.
  const key = (r: BoardRow) => (finished ? r.net : r.toPar)
  const ranked = live.filter((r) => r.thru > 0).sort((a, b) => key(a) - key(b) || b.thru - a.thru)
  ranked.forEach((r, i) => {
    r.position = i > 0 && key(ranked[i - 1]) === key(r) ? ranked[i - 1].position : i + 1
  })
  for (const r of ranked) r.tied = ranked.filter((x) => x.position === r.position).length > 1
  const order = (r: BoardRow) => (r.left ? 3 : r.waiting ? 2 : r.position === null ? 1 : 0)
  rows.sort((a, b) => order(a) - order(b) || (a.position ?? 0) - (b.position ?? 0) || (a.me ? -1 : b.me ? 1 : 0))

  const mine = rows.find((r) => r.me)
  const leaders = ranked.filter((r) => r.position === 1)
  const behind = (r: BoardRow, of: BoardRow) => key(r) - key(of)
  let result: string | null = null
  let text: string
  if (finished) {
    const others = leaders.filter((r) => !r.me).map((r) => r.name)
    if (leaders.length > 1) {
      result = mine?.position === 1 ? `Tied with ${and(others)} at ${leaders[0].net} net` : `${and(leaders.map((r) => r.name))} tie at ${leaders[0].net} net`
    } else {
      const second = ranked.find((r) => r.position === 2)
      const by = second ? behind(second, leaders[0]) : 0
      result = `${leaders[0].name} ${leaders[0].me ? 'win' : 'wins'} by ${by} at ${leaders[0].net} net`
    }
    text = result
  } else if (!mine || mine.left) {
    text = leaders.length ? `${leaders[0].name} ${leaders.length > 1 ? 'shares the lead' : 'leads'}` : 'Not started'
  } else if (!ranked.length) {
    text = 'Not started'
  } else if (mine.position === null) {
    text = `${leaders[0].name} leads at ${toParText(leaders[0].toPar)}`
  } else if (mine.position === 1) {
    const next = ranked.find((r) => r.position !== 1)
    if (mine.tied) text = `Tied for the lead with ${and(leaders.filter((r) => !r.me).map((r) => r.name))}`
    else text = next ? `You lead by ${behind(next, mine)}` : 'You lead'
  } else {
    const gap = behind(mine, leaders[0])
    const pos = `${mine.tied ? 'T' : ''}${mine.position}${ordinal(mine.position)}`
    text = `You're ${pos}, ${gap} back of ${leaders.length > 1 ? 'the lead' : leaders[0].name}`
  }
  return { rows, holes: holes.map((h) => ({ number: h.number, par: h.par })), finished, grossOnly, text, result }
}

function ordinal(n: number) {
  return n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'
}

/**
 * Two golfers' holes side by side, as match play would score them, for the post-round card:
 * you against the winner (or, if you won, against the runner-up). `up` is + when you're ahead on
 * net total.
 */
export function strokeDuel(board: Board, otherId: string): { up: number; result: string | null; holes: MatchHole[] } | null {
  const me = board.rows.find((r) => r.me)
  const them = board.rows.find((r) => r.playerId === otherId)
  if (!me || !them) return null
  const holes: MatchHole[] = board.holes.map((h) => {
    const a = me.holes.get(h.number)!
    const b = them.holes.get(h.number)!
    const row: MatchHole = { number: h.number, par: h.par, myStroke: a.stroke, theirStroke: b.stroke, mine: a.gross, theirs: b.gross }
    if (a.gross !== undefined && b.gross !== undefined) {
      const d = a.gross - a.stroke - (b.gross - b.stroke)
      row.winner = d < 0 ? 'me' : d > 0 ? 'them' : 'halved'
    }
    return row
  })
  return { up: them.net - me.net, result: board.result, holes }
}
