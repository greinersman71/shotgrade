import type { StatSubject } from './breakdown'
import type { Category, HoleRecord, Round, ShotEvent } from './types'
import { holeScore, inPlayOrder, penaltyStrokes, shots } from './holeLogic'
import { computeRoundStats, playedHoles, segment, type RoundStats, type SegmentStats } from './stats'

/**
 * Round recap: short, plain-language insights built only from the golfer's own grades and the
 * recorded hole results. Every sentence cites the numbers behind it, and a category is never
 * praised when the traditional stats contradict it (e.g. putting with several three-putts).
 */
export type InsightKind = 'strength' | 'cost' | 'trend'

export interface Insight {
  kind: InsightKind
  /** Stable id for tests and React keys. */
  id: string
  title: string
  detail: string
  /** What to open when it's tapped. */
  about: StatSubject
}

/** Fewest graded shots before a category can be called a strength or a leak. */
const MIN_SHOTS = 4
/** A/B share needed to call a category a strength. */
const STRENGTH_PCT = 70
/** A/B share under which a category can be called a leak. */
const LEAK_PCT = 60
const MAX_STRENGTHS = 2
const MAX_COSTS = 3
const MAX_TRENDS = 2

const CAT_PLURAL: Record<Category, string> = {
  T: 'tee shots',
  A: 'approach shots',
  S: 'short-game shots',
  R: 'recovery shots',
  P: 'putts',
}
const CAT_TITLE: Record<Category, string> = {
  T: 'Tee shots',
  A: 'Approach play',
  S: 'Short game',
  R: 'Recovery play',
  P: 'Putting',
}

const NUM_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const pct = (v: number | null) => (v === null ? '–' : `${Math.round(v)}%`)
const toPar = (n: number) => (n === 0 ? 'even' : n > 0 ? `+${n}` : `${n}`)
const holesLabel = (from: number, to: number) => (from === to ? `hole ${from}` : `holes ${from}–${to}`)
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`)
const threePutts = (n: number) => (n === 0 ? 'no three-putts' : plural(n, 'three-putt'))
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const holesTitle = (from: number, to: number) => cap(holesLabel(from, to))
/** A stretch can run on from 18 to 1 when the round started on 10. */
const span = (from: number, to: number) => ({
  label: holesTitle(from, to),
  holes: Array.from({ length: to - from + 1 + (to < from ? 18 : 0) }, (_, i) => ((from + i - 1) % 18) + 1),
})

const isPoor = (s: ShotEvent) => s.grade === 'C' || s.grade === 'D'
const isGood = (s: ShotEvent) => s.grade === 'A' || s.grade === 'B'

/** Putting contradicts a "strength" label when three-putts or total putts are high for the holes played. */
function puttingIsCostly(st: RoundStats): boolean {
  if (st.holesPlayed === 0) return false
  return st.threePutts >= Math.max(2, Math.round(st.holesPlayed / 6)) || st.putts / st.holesPlayed >= 2
}

/** Tee shots contradict a "strength" label when under half the known fairways were hit. */
function drivingIsWayward(st: RoundStats): boolean {
  return st.fairways.known >= 4 && st.fairways.hit / st.fairways.known < 0.5
}

/** Short-game saves: holes where a poor approach was followed by a good short-game shot and par or better. */
export function shortGameRescues(holes: HoleRecord[]) {
  let chances = 0
  let saves = 0
  for (const h of holes) {
    const s = shots(h.events)
    const rescued = s.some((shot, i) => shot.category === 'A' && isPoor(shot) && s.slice(i + 1).some((n) => n.category === 'S' && isGood(n)))
    if (!rescued) continue
    chances++
    if (holeScore(h) <= h.par) saves++
  }
  return { chances, saves }
}

function strengthDetail(c: Category, seg: SegmentStats, st: RoundStats, holes: HoleRecord[]): string {
  const base = `${seg.quality} of ${seg.graded} ${CAT_PLURAL[c]} graded A or B`
  switch (c) {
    case 'T':
      return st.fairways.known ? `${base}, and you hit ${st.fairways.hit} of ${st.fairways.known} fairways.` : `${base}.`
    case 'A':
      return st.gir.known ? `${base}, and you hit ${st.gir.hit} of ${st.gir.known} greens.` : `${base}.`
    case 'S': {
      const r = shortGameRescues(holes)
      if (r.saves >= 2) return `${base}. After poor approaches it saved par ${times(r.saves)}.`
      if (st.scrambling.chances) return `${base}, and you saved par on ${st.scrambling.saved} of ${st.scrambling.chances} missed greens.`
      return `${base}.`
    }
    case 'P':
      return `${base}: ${st.putts} putts with ${threePutts(st.threePutts)}.`
    case 'R':
      return `${base}.`
  }
}

function strengths(st: RoundStats, holes: HoleRecord[], priority?: Category): Insight[] {
  const ok = (c: Category) => {
    if (c === priority) return false
    const seg = st.byCategory[c]
    if (seg.graded < MIN_SHOTS || (seg.qualityPct ?? 0) < STRENGTH_PCT) return false
    if (c === 'P' && puttingIsCostly(st)) return false
    if (c === 'T' && drivingIsWayward(st)) return false
    return true
  }
  const picks = (['T', 'A', 'S', 'P', 'R'] as Category[])
    .filter(ok)
    .sort((a, b) => (st.byCategory[b].qualityPct ?? 0) - (st.byCategory[a].qualityPct ?? 0) || st.byCategory[b].graded - st.byCategory[a].graded)
    .slice(0, MAX_STRENGTHS)
  return picks.map((c, i) => ({
    kind: 'strength',
    id: `strength-${c}`,
    title: i === 0 ? `${CAT_TITLE[c]} ${c === 'T' ? 'were' : 'was'} your MVP` : `${CAT_TITLE[c]} ${c === 'T' ? 'were' : 'was'} a strength too`,
    detail: strengthDetail(c, st.byCategory[c], st, holes),
    about: { area: c },
  }))
}

/** The par type (3, 4 or 5) that cost the most relative to the rest of the round. */
function parTypeCost(holes: HoleRecord[], st: RoundStats): Insight | null {
  if (holes.length < 6) return null
  const avg = st.toPar / holes.length
  let best: { par: number; hs: HoleRecord[]; over: number } | null = null
  for (const par of [3, 4, 5]) {
    const hs = holes.filter((h) => h.par === par)
    if (hs.length < 2) continue
    const over = hs.reduce((n, h) => n + holeScore(h) - h.par, 0)
    if (over < 2 || over / hs.length < avg + 0.5) continue
    if (!best || over / hs.length > best.over / best.hs.length) best = { par, hs, over }
  }
  if (!best) return null
  const first = best.hs.map((h) => shots(h.events)[0]).filter(Boolean) as ShotEvent[]
  const poor = first.filter(isPoor)
  const what = best.par === 3 ? 'tee shots' : 'first shots'
  let detail = `${toPar(best.over)} across ${plural(best.hs.length, `par ${best.par}`)}.`
  if (poor.length === first.length && first.length) {
    const g = new Set(poor.map((s) => s.grade))
    detail += ` ${first.length === 2 ? 'Both' : `All ${first.length}`} ${what} graded ${g.size === 1 ? [...g][0] : 'C or D'}.`
  } else if (poor.length * 2 >= first.length) {
    detail += ` ${poor.length} of ${first.length} ${what} graded C or D.`
  } else {
    detail += ` Most ${what} were fine (${first.length - poor.length} of ${first.length} A or B), so the strokes went later on those holes.`
  }
  return {
    kind: 'cost',
    id: `cost-par${best.par}`,
    title: `Par ${best.par}s cost you ${plural(best.over, 'stroke')}`,
    detail,
    about: { title: `Par ${best.par}s`, groups: [{ label: `Par ${best.par}s`, holes: best.hs.map((h) => h.number) }] },
  }
}

function puttingCost(st: RoundStats): Insight | null {
  if (!puttingIsCostly(st)) return null
  const p = st.byCategory.P
  const perHole = (st.putts / st.holesPlayed).toFixed(1)
  let detail = `${st.putts} putts (${perHole} a hole) with ${threePutts(st.threePutts)}.`
  if (p.graded && (p.qualityPct ?? 0) >= STRENGTH_PCT) detail += ` You graded ${p.quality} of ${p.graded} putts A or B, but the totals say otherwise.`
  return { kind: 'cost', id: 'cost-putting', title: 'Putting cost you strokes', detail, about: { area: 'P' } }
}

/** The graded category with the most poor shots, weighting costly (D) shots double. */
function categoryLeak(st: RoundStats, taken: Set<Category>, priority?: Category): Insight | null {
  const cands = (['T', 'A', 'S', 'P'] as Category[]).filter(
    (c) => !taken.has(c) && st.byCategory[c].graded >= MIN_SHOTS && (st.byCategory[c].qualityPct ?? 100) < LEAK_PCT,
  )
  const weight = (c: Category) => st.byCategory[c].grades.D * 2 + st.byCategory[c].grades.C
  const c = cands.sort((a, b) => weight(b) - weight(a))[0]
  if (!c) return null
  const seg = st.byCategory[c]
  const poor = seg.grades.C + seg.grades.D
  const costly = seg.grades.D ? `, ${seg.grades.D} of them costly (D)` : ''
  return {
    kind: 'cost',
    id: `cost-${c}`,
    title: `${CAT_TITLE[c]} ${c === 'T' ? 'were' : 'was'} ${priority ? 'a leak too' : 'the biggest leak'}`,
    detail: `${poor} of ${seg.graded} ${CAT_PLURAL[c]} graded C or D${costly}.`,
    about: { area: c },
  }
}

function penaltyCost(holes: HoleRecord[], st: RoundStats): Insight | null {
  if (st.penalties < 2) return null
  return {
    kind: 'cost',
    id: 'cost-penalties',
    title: `Penalties added ${st.penalties} strokes`,
    detail: 'Those strokes are not graded, but they count on the card.',
    about: { title: 'Penalties', groups: [{ label: 'Penalties', holes: holes.filter((h) => penaltyStrokes(h.events) > 0).map((h) => h.number) }] },
  }
}

function stretchCosts(st: RoundStats): Insight[] {
  return st.criticalStretches.map((c) => ({
    kind: 'cost' as const,
    id: `cost-stretch-${c.from}`,
    title: `${cap(holesLabel(c.from, c.to))} got away from you`,
    detail: `${toPar(c.overPar)} over that stretch with ${plural(c.costly, 'costly shot')}.`,
    about: { title: holesTitle(c.from, c.to), groups: [span(c.from, c.to)] },
  }))
}

function nineTrend(holes: HoleRecord[]): Insight | null {
  const front = holes.filter((h) => h.number <= 9)
  const back = holes.filter((h) => h.number >= 10)
  if (front.length < 9 || back.length < 9) return null
  const d = (hs: HoleRecord[]) => hs.flatMap((h) => shots(h.events)).filter((s) => s.grade === 'D').length
  const fd = d(front)
  const bd = d(back)
  const nines = [
    { label: 'Front 9', holes: front.map((h) => h.number) },
    { label: 'Back 9', holes: back.map((h) => h.number) },
  ]
  if (fd === 0 && bd === 0)
    return { kind: 'trend', id: 'trend-no-d', title: 'No costly shots all round', detail: 'Not a single shot graded D.', about: { title: 'No Costly Shots', groups: nines } }
  const clean = fd === 0 ? 'front' : bd === 0 ? 'back' : null
  if (!clean) return null
  const other = clean === 'front' ? bd : fd
  if (other < 2) return null
  return {
    kind: 'trend',
    id: `trend-clean-${clean}`,
    title: `No costly shots on the ${clean} nine`,
    detail: `Zero D shots on holes ${clean === 'front' ? '1–9' : '10–18'}, against ${NUM_WORDS[other] ?? other} on the ${clean === 'front' ? 'back' : 'front'}.`,
    about: { title: 'Costly Shots by Nine', groups: clean === 'front' ? nines : nines.reverse() },
  }
}

/** Best and worst stretch of the round (thirds: 6 holes on 18, 3 on 9), when the gap is real. */
function stretchTrend(holes: HoleRecord[], startHole?: 10): Insight | null {
  if (holes.length < 9) return null
  const size = holes.length >= 18 ? 6 : 3
  const sorted = inPlayOrder([...holes].sort((a, b) => a.number - b.number), startHole)
  const parts: { from: number; to: number; seg: SegmentStats; over: number }[] = []
  for (let i = 0; i + size <= sorted.length; i += size) {
    const hs = sorted.slice(i, i + size)
    parts.push({
      from: hs[0].number,
      to: hs[hs.length - 1].number,
      seg: segment(hs.flatMap((h) => shots(h.events))),
      over: hs.reduce((n, h) => n + holeScore(h) - h.par, 0),
    })
  }
  const scored = parts.filter((p) => p.seg.qualityPct !== null)
  if (scored.length < 2) return null
  const best = scored.reduce((a, b) => ((b.seg.qualityPct ?? 0) > (a.seg.qualityPct ?? 0) ? b : a))
  const worst = scored.reduce((a, b) => ((b.seg.qualityPct ?? 0) < (a.seg.qualityPct ?? 0) ? b : a))
  if ((best.seg.qualityPct ?? 0) - (worst.seg.qualityPct ?? 0) < 20) return null
  return {
    kind: 'trend',
    id: `trend-stretch-${best.from}`,
    title: `${cap(holesLabel(best.from, best.to))} were your best stretch`,
    detail: `${pct(best.seg.qualityPct)} of shots graded A or B (${toPar(best.over)}), against ${pct(worst.seg.qualityPct)} on ${holesLabel(worst.from, worst.to)} (${toPar(worst.over)}).`,
    about: { title: 'Best and Worst Stretch', groups: [span(best.from, best.to), span(worst.from, worst.to)] },
  }
}

/**
 * Recap for a round. Pass `name` for a friend's round, so the insights speak about them
 * ("Putting was Mike's MVP") instead of to you. Pass `priority` when the report shows a #1 priority
 * above the recap: that part of the game is then neither repeated nor praised here.
 */
export function buildRecap(round: Pick<Round, 'holes' | 'startHole'>, name?: string, priority?: Category): Insight[] {
  const insights = recapInsights(round, priority)
  return name ? insights.map((x) => ({ ...x, title: aboutFriend(x.title, name), detail: aboutFriend(x.detail, name) })) : insights
}

/** Rewrites second-person recap wording ("you", "your") to name a friend instead. */
export function aboutFriend(text: string, name: string): string {
  return text.replace(/\byour\b/gi, `${name}'s`).replace(/\byou\b/gi, name)
}

function recapInsights(round: Pick<Round, 'holes' | 'startHole'>, priority?: Category): Insight[] {
  const holes = playedHoles(round)
  const st = computeRoundStats(round)
  if (st.overall.graded < 10) return []

  const good = strengths(st, holes, priority)
  const taken = new Set(good.map((g) => g.id.replace('strength-', '') as Category))
  if (priority) taken.add(priority)

  const costs: Insight[] = []
  const add = (x: Insight | null) => x && costs.push(x)
  add(parTypeCost(holes, st))
  const putt = priority === 'P' ? null : puttingCost(st)
  add(putt)
  if (putt) taken.add('P')
  add(categoryLeak(st, taken, priority))
  add(penaltyCost(holes, st))
  costs.push(...stretchCosts(st))

  const trendsOut = [nineTrend(holes), stretchTrend(holes, round.startHole)].filter((x): x is Insight => x !== null)

  return [...good, ...costs.slice(0, MAX_COSTS), ...trendsOut.slice(0, MAX_TRENDS)]
}
