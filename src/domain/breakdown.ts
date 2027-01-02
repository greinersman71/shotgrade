/**
 * The shots behind a round stat: what opens from a Round Recap card, a What Drove the Score bar or the
 * #1 Priority. Leads with the pattern, then lists the holes, with the shots that matter picked out.
 */
import { holeScore, penaltyStrokes, putts, shots } from './holeLogic'
import { computeRoundStats, playedHoles, type RoundStats, type SegmentStats } from './stats'
import type { Category, HoleRecord, Miss, Round, ShotEvent } from './types'
import { GRADE_LABEL, MISS_LABEL } from './types'

/** What a stat is about: a part of the game, or certain holes (shown in one or more groups). */
export type StatSubject = { area: Category } | { title: string; groups: HoleGroup[] }
export interface HoleGroup {
  label: string
  holes: number[]
}

export interface BreakdownRow {
  hole: HoleRecord
  score: number
  why: string
  /** Ids of the shots to pick out. Null when the whole hole matters. */
  lit: Set<string> | null
}
export interface BreakdownList {
  label: string
  /** Shots or holes in the list, whichever the label counts. */
  count: number
  rows: BreakdownRow[]
}
export interface Breakdown {
  title: string
  grades: SegmentStats | null
  lead: string
  detail: string
  bars: { label: string; n: number }[]
  /** Never includes an empty list. The first one is what the stat is about. */
  lists: BreakdownList[]
}

const TITLE: Record<Category, string> = { T: 'Tee Shots', A: 'Approach Shots', S: 'Short Game', R: 'Recovery', P: 'Putting' }
const SHOT: Record<Category, string> = { T: 'tee shot', A: 'approach', S: 'short game', R: 'recovery', P: 'putt' }
/** Finishes "8 of your 13 misses were …". */
const WERE: Record<Miss, string> = {
  L: 'left',
  R: 'right',
  S: 'short',
  O: 'long',
  F: 'fat',
  T: 'thin',
  X: 'penalties',
  M: 'decisions',
  U: 'unknown',
}

const isPoor = (s: ShotEvent) => s.grade === 'C' || s.grade === 'D'
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const allOf = (n: number) => (n === 2 ? 'both' : `all ${n}`)
const inArea = (h: HoleRecord, c: Category) => shots(h.events).filter((s) => s.category === c)
const missText = (s: ShotEvent) => (s.miss && s.miss !== 'U' ? `${MISS_LABEL[s.miss].toLowerCase()} (${s.grade})` : `graded ${s.grade}`)
const gradeText = (s: ShotEvent) => (isPoor(s) ? missText(s) : GRADE_LABEL[s.grade].toLowerCase())
const inOrder = (ss: ShotEvent[], text: (s: ShotEvent) => string) => ss.map(text).join(', then ')

/** One row per hole that has a matching shot, with those shots picked out. */
function shotList(label: string, holes: HoleRecord[], match: (s: ShotEvent) => boolean): BreakdownList {
  const rows = holes.flatMap((hole) => {
    const ss = shots(hole.events).filter(match)
    return ss.length ? [{ hole, score: holeScore(hole), why: cap(inOrder(ss, gradeText)), lit: new Set(ss.map((s) => s.id)) }] : []
  })
  return { label, count: rows.reduce((n, r) => n + r.lit.size, 0), rows }
}

/** Every hole given, with the shots in `areas` picked out. */
function holeList(label: string, holes: HoleRecord[], areas: Category[], why: (h: HoleRecord) => string): BreakdownList {
  const rows = holes.map((hole) => ({
    hole,
    score: holeScore(hole),
    why: why(hole),
    lit: new Set(shots(hole.events).filter((s) => areas.includes(s.category)).map((s) => s.id)),
  }))
  return { label, count: rows.length, rows }
}

type Pattern = Pick<Breakdown, 'lead' | 'detail' | 'bars'> & { first?: BreakdownList; last?: BreakdownList }

function missPattern(poor: ShotEvent[]): Pattern {
  if (poor.length === 0) return { lead: 'No C or D shots.', detail: '', bars: [] }
  const counts = new Map<Miss, number>()
  for (const s of poor) if (s.miss) counts.set(s.miss, (counts.get(s.miss) ?? 0) + 1)
  // Unknown goes last: it isn't a pattern.
  const all = [...counts].sort((a, b) => Number(a[0] === 'U') - Number(b[0] === 'U') || b[1] - a[1])
  const known = all.filter(([m]) => m !== 'U')
  const most = known[0]?.[1] ?? 0
  const top = known.filter(([, n]) => n === most).map(([m]) => WERE[m])
  const blank = poor.filter((s) => !s.miss).length
  const lead =
    poor.length === 1
      ? 'Just 1 C or D shot.'
      : known.length === 0
        ? `${poor.length} shots graded C or D.`
        : most < 2 || top.length > 2
          ? 'No single miss stood out.'
          : top.length === 2
            ? `Your most common misses were ${top[0]} and ${top[1]}, ${most} each.`
            : most === poor.length
              ? `${most === 2 ? 'Both' : `All ${most}`} of your misses were ${top[0]}.`
              : `${most} of your ${poor.length} misses were ${top[0]}.`
  const detail = blank === 0 ? '' : blank === poor.length ? 'No miss reason was recorded.' : `${blank} had no miss reason recorded.`
  return { lead, detail, bars: poor.length === 1 ? [] : all.map(([m, n]) => ({ label: MISS_LABEL[m], n })) }
}

function teePattern(holes: HoleRecord[], poor: ShotEvent[], st: RoundStats): Pattern {
  const p = missPattern(poor)
  if (!st.fairways.known) return p
  const missed = holes.filter((h) => h.fairway === 'no')
  return {
    ...p,
    detail: [p.detail, `You hit ${st.fairways.hit} of ${st.fairways.known} fairways.`].filter(Boolean).join(' '),
    last: holeList('Missed Fairways', missed, ['T'], (h) => cap(inOrder(inArea(h, 'T'), gradeText)) || 'No tee shot recorded'),
  }
}

/** Three-putts count however kindly the putts were graded, so they come before the grades. */
function puttingPattern(holes: HoleRecord[], st: RoundStats): Pattern {
  const three = holes.filter((h) => putts(h) >= 3)
  const clean = three.filter((h) => !inArea(h, 'P').some(isPoor)).length
  const more = three.some((h) => putts(h) > 3)
  const n = three.length
  const detail = clean === 0 ? '' : n === 1 ? 'Every putt on it was graded A or B.' : `On ${clean === n ? allOf(n) : clean} of them, every putt was graded A or B.`
  const on = (k: number) => holes.filter((h) => putts(h) === k).length
  return {
    lead: `${n === 0 ? 'No three-putts' : plural(n, 'three-putt')} in ${plural(st.putts, 'putt')}.`,
    detail,
    bars: [
      { label: 'No putts', n: on(0) },
      { label: 'One putt', n: on(1) },
      { label: 'Two putts', n: on(2) },
      { label: more ? 'Three or more' : 'Three putts', n },
    ].filter((b) => b.n > 0),
    first: holeList('Three-Putts', three, ['P'], (h) => {
      const poor = inArea(h, 'P').filter(isPoor)
      return poor.length ? cap(inOrder(poor, missText)) : `All ${putts(h) === 3 ? 'three' : putts(h)} putts graded A or B`
    }),
  }
}

/** Explains a well graded short game that didn't save par: the chip was good and the putts weren't few. */
function shortGamePattern(holes: HoleRecord[], poor: ShotEvent[], st: RoundStats): Pattern {
  const { saved, chances } = st.scrambling
  if (!chances) return missPattern(poor)
  const lost = holes.filter((h) => h.gir === 'no' && holeScore(h) > h.par)
  const isGood = (h: HoleRecord) => inArea(h, 'S').length > 0 && !inArea(h, 'S').some(isPoor)
  const good = lost.filter((h) => isGood(h) && putts(h) >= 2).length
  const detail =
    good === 0
      ? ''
      : lost.length === 1
        ? "On the one you didn't save, the short game was graded A or B and it took two or more putts."
        : `On ${good === lost.length ? allOf(good) : `${good} of the ${lost.length}`} you didn't save, the short game was graded A or B and it took two or more putts.`
  return {
    lead: `You saved par on ${saved} of ${plural(chances, 'missed green')}.`,
    detail,
    bars: [],
    first: holeList('Par Not Saved', lost, ['S', 'P'], (h) => {
      const bad = inArea(h, 'S').filter(isPoor)
      if (bad.length) return `Short game: ${inOrder(bad, missText)}`
      return `${isGood(h) ? 'Good short game, then' : 'No short-game shot,'} ${plural(putts(h), 'putt')}`
    }),
  }
}

function areaBreakdown(round: Pick<Round, 'holes'>, c: Category): Breakdown {
  const holes = playedHoles(round)
  const st = computeRoundStats(round)
  const poor = holes.flatMap((h) => inArea(h, c)).filter(isPoor)
  const { first, last, ...pattern } =
    c === 'P' ? puttingPattern(holes, st) : c === 'S' ? shortGamePattern(holes, poor, st) : c === 'T' ? teePattern(holes, poor, st) : missPattern(poor)
  const lists = [
    first,
    shotList('C and D', holes, (s) => s.category === c && isPoor(s)),
    shotList('A and B', holes, (s) => s.category === c && !isPoor(s)),
    last,
  ]
  return { title: TITLE[c], grades: st.byCategory[c], ...pattern, lists: lists.filter((l): l is BreakdownList => !!l && l.count > 0) }
}

/** What went wrong on a hole, from every part of the game. A par 3 starts with a tee shot, though it's graded as an approach. */
function holeWhy(h: HoleRecord): string {
  const all = shots(h.events)
  const poor = all.filter(isPoor).map((s) => `${h.par === 3 && s === all[0] ? 'tee shot' : SHOT[s.category]} ${missText(s)}`)
  const pen = penaltyStrokes(h.events)
  if (pen) poor.push(plural(pen, 'penalty stroke'))
  return poor.length ? cap(poor.join(', ')) : 'No C or D shots'
}

/** The breakdown for a stat. `detail` is the recap card's own sentence, used when the card is about certain holes. */
export function buildBreakdown(round: Pick<Round, 'holes'>, subject: StatSubject, detail = ''): Breakdown {
  if ('area' in subject) return areaBreakdown(round, subject.area)
  const holes = playedHoles(round)
  const lists = subject.groups.map(({ label, holes: numbers }) => {
    const rows = holes.filter((h) => numbers.includes(h.number)).map((hole) => ({ hole, score: holeScore(hole), why: holeWhy(hole), lit: null }))
    return { label, count: rows.length, rows }
  })
  return { title: subject.title, grades: null, lead: '', detail, bars: [], lists: lists.filter((l) => l.count > 0) }
}
