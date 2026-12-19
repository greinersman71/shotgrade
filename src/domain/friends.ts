/**
 * Friends: sharing levels, the index snapshot a golfer shares, and the trust badge shown next to a
 * friend's index. Pure functions only; the cloud calls live in src/data/friends.ts.
 */
import { MIN_ROUNDS, type IndexSummary } from './sgIndex'

export type ShareLevel = 'index' | 'index_rounds' | 'all_rounds'
export const SHARE_LEVELS: ShareLevel[] = ['index', 'index_rounds', 'all_rounds']

export const SHARE_LABEL: Record<ShareLevel, string> = {
  index: 'Index Only',
  index_rounds: 'Index Rounds',
  all_rounds: 'All Rounds',
}

export const SHARE_DETAIL: Record<ShareLevel, string> = {
  index: 'Your ShotGrade Index and how many rounds stand behind it.',
  index_rounds: 'Plus the scorecard of each of your last 20 rounds: date, course, score and differential.',
  all_rounds: 'Plus every finished round with its shot grades, report and recap.',
}

const RANK: Record<ShareLevel, number> = { index: 1, index_rounds: 2, all_rounds: 3 }
export const sharesAtLeast = (level: ShareLevel | null | undefined, min: ShareLevel) => !!level && RANK[level] >= RANK[min]

/** One scorecard row of a shared index (one of the last 20 rounds). */
export interface SnapshotEntry {
  date: string
  course: string
  tee: string
  gross: number
  adjusted: number
  /** The differential the index uses (after any exceptional-score reduction). */
  diff: number
  /** One of the lowest differentials the index averages. */
  counts: boolean
}

/** What a golfer's app saves to the cloud each time their index changes. */
export interface IndexSnapshot {
  index: number | null
  /** Rounds behind the index: the last 20 at most. */
  rounds: number
  lastRoundDate: string | null
  entries: SnapshotEntry[]
}

export function snapshotFrom(s: IndexSummary): IndexSnapshot {
  const recent = s.entries.filter((e) => e.recent)
  const last = s.entries[s.entries.length - 1]
  return {
    index: s.index,
    rounds: recent.length,
    lastRoundDate: last?.date ?? null,
    entries: recent.map((e) => ({
      date: e.date,
      course: e.courseName,
      tee: e.tee,
      gross: e.gross,
      adjusted: e.adjusted,
      diff: e.usedDifferential,
      counts: e.counts,
    })),
  }
}

export type TrustLevel = 'none' | 'building' | 'established' | 'full' | 'stale'

export interface TrustBadge {
  level: TrustLevel
  label: string
  detail: string
}

/** Days with no counting round before an index is marked Stale. */
export const STALE_DAYS = 90

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000)

const shortDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

const roundsText = (n: number) => `${n} round${n === 1 ? '' : 's'}`

/**
 * How much to trust an unofficial index: how many rounds stand behind it, and how recent the last one is.
 * `today` is a YYYY-MM-DD date.
 */
export function trustBadge(snap: Pick<IndexSnapshot, 'index' | 'rounds' | 'lastRoundDate'> | null, today: string): TrustBadge {
  if (!snap || snap.index === null || snap.rounds < MIN_ROUNDS) {
    const n = snap?.rounds ?? 0
    return { level: 'none', label: 'No Index Yet', detail: n ? `${roundsText(n)} so far` : 'No rounds yet' }
  }
  if (snap.lastRoundDate && daysBetween(snap.lastRoundDate, today) > STALE_DAYS) {
    return { level: 'stale', label: 'Stale', detail: `Last round ${shortDate(snap.lastRoundDate)}` }
  }
  if (snap.rounds >= 20) return { level: 'full', label: 'Full', detail: 'Based on a full 20 rounds' }
  if (snap.rounds >= 8) return { level: 'established', label: 'Established', detail: `Based on ${roundsText(snap.rounds)}` }
  return { level: 'building', label: 'Building', detail: `Based on ${roundsText(snap.rounds)}` }
}

/** A friend's name for display: their display name, else the part of their email before the @. */
export const friendName = (f: { display_name: string | null; email: string }) => f.display_name || f.email.split('@')[0]
