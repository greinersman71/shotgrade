import { useLiveQuery } from 'dexie-react-hooks'
import type { CourseSnapshot, Round } from '../domain/types'
import type { PracticePlan } from '../domain/practice'
import type { DrillScore } from '../domain/drillScores'
import { db, loadMeta, type OutboxItem, type SyncMeta } from './db'

/** What the sync engine needs from the cloud. The real one wraps Supabase; tests use a fake. */
export interface CloudApi {
  /** Store a whole round. Resolves false when the cloud already holds a newer edit. */
  saveRound(r: Round): Promise<boolean>
  deleteRound(id: string): Promise<void>
  saveCourse(c: CourseSnapshot): Promise<void>
  roundsSince(since: string | null): Promise<{ round: Round | { id: string; deleted: true }; synced_at: string }[]>
  coursesSince(since: string | null): Promise<{ course: CourseSnapshot; updated_at: string }[]>
  /** Store one practice plan with its sessions. Resolves false when the cloud holds a newer copy. */
  savePractice(p: PracticePlan): Promise<boolean>
  practiceSince(since: string | null): Promise<{ plan: PracticePlan; synced_at: string }[]>
  /** Store one drill score (or its deletion). Resolves false when the cloud holds a newer copy. */
  saveScore(s: DrillScore): Promise<boolean>
  scoresSince(since: string | null): Promise<{ score: DrillScore; synced_at: string }[]>
}

export type SyncResult =
  | { state: 'synced'; uploaded: number; downloaded: number; backedUp: number }
  /** Signed in, but this device's rounds haven't been linked to an account yet: ask first. */
  | { state: 'needs-claim'; localRounds: number }
  /** This device's rounds belong to a different account. Nothing syncs until the golfer decides. */
  | { state: 'other-owner'; ownerEmail?: string }

/**
 * Downloads overlap the previous cursor by a minute, so a save that committed slightly out of order
 * is never missed. Re-downloading a round we already have is harmless.
 */
const OVERLAP_MS = 60_000
const t = (iso: string) => Date.parse(iso)
const back = (iso: string | undefined) => (iso ? new Date(t(iso) - OVERLAP_MS).toISOString() : null)
const later = (a: string | undefined, b: string) => (!a || t(b) > t(a) ? b : a)

export async function countLocal() {
  return { rounds: await db.rounds.count(), courses: await db.courses.count() }
}

/** Whether this device holds rounds or courses that aren't linked to this account, which Settings > Account sorts out. */
export async function needsAccountStep(userId: string): Promise<boolean> {
  const { ownerId } = await loadMeta()
  if (ownerId === userId) return false
  if (ownerId) return true
  const { rounds, courses } = await countLocal()
  return rounds + courses > 0
}

/** Whether this device's rounds belong to the signed-in account; false until they are linked. */
export function useDeviceLinkedTo(userId: string): boolean {
  return useLiveQuery(async () => (await loadMeta()).ownerId === userId, [userId], false)
}

/** Link this device's rounds to the signed-in account and queue all of them for upload. */
export async function claimDevice(userId: string, email: string | undefined) {
  await db.transaction('rw', [db.rounds, db.courses, db.practice, db.scores, db.outbox, db.meta], async () => {
    const meta = await loadMeta()
    await db.meta.put({ ...meta, ownerId: userId, ownerEmail: email, roundsCursor: undefined, coursesCursor: undefined, practiceCursor: undefined, scoresCursor: undefined })
    for (const id of await db.courses.toCollection().primaryKeys())
      await db.outbox.put({ key: `course:${id}`, kind: 'course', id })
    for (const id of await db.rounds.toCollection().primaryKeys())
      await db.outbox.put({ key: `round:${id}`, kind: 'round', id })
    for (const id of await db.practice.toCollection().primaryKeys())
      await db.outbox.put({ key: `practice:${id}`, kind: 'practice', id })
    for (const id of await db.scores.toCollection().primaryKeys())
      await db.outbox.put({ key: `score:${id}`, kind: 'score', id })
  })
}

/** Remove another account's rounds from this device (after the golfer confirms), then link it to this one. */
export async function resetDeviceFor(userId: string, email: string | undefined) {
  await db.transaction('rw', [db.rounds, db.courses, db.practice, db.scores, db.outbox, db.backups, db.meta], async () => {
    await Promise.all([db.rounds.clear(), db.courses.clear(), db.practice.clear(), db.scores.clear(), db.outbox.clear(), db.backups.clear(), db.meta.clear()])
    await db.meta.put({ key: 'sync', ownerId: userId, ownerEmail: email })
  })
}

/**
 * After Delete My Account: remove every round, course, practice plan, drill score and sync record from this device, plus the
 * account's cached bits in localStorage. Settings (miss reasons, walkthrough seen) stay.
 */
export async function forgetThisDevice() {
  await db.transaction('rw', [db.rounds, db.courses, db.practice, db.scores, db.outbox, db.backups, db.meta], async () => {
    await Promise.all([db.rounds.clear(), db.courses.clear(), db.practice.clear(), db.scores.clear(), db.outbox.clear(), db.backups.clear(), db.meta.clear()])
  })
  try {
    const gone = ['shotgrade.indexSnapshot', 'shotgrade.matchSent.', 'shotgrade.displayName', 'shotgrade.draftSwaps']
    for (const k of Object.keys(localStorage)) if (gone.some((g) => k.startsWith(g))) localStorage.removeItem(k)
  } catch {
    /* no localStorage (private mode): nothing cached there */
  }
}

/** One full sync: upload everything waiting, then download what changed elsewhere. */
export async function syncOnce(api: CloudApi, userId: string): Promise<SyncResult> {
  const meta = await loadMeta()
  if (meta.ownerId && meta.ownerId !== userId) return { state: 'other-owner', ownerEmail: meta.ownerEmail }
  if (!meta.ownerId) {
    const { rounds, courses } = await countLocal()
    if (rounds + courses > 0) return { state: 'needs-claim', localRounds: rounds }
    await db.meta.put({ ...meta, ownerId: userId })
  }

  const uploaded = await push(api)
  const { downloaded, backedUp, cursors } = await pull(api, await loadMeta())
  await syncPractice(api)
  await syncScores(api)
  const now = new Date().toISOString()
  await db.meta.update('sync', { ...cursors, lastSyncedAt: now })
  return { state: 'synced', uploaded, downloaded, backedUp }
}

async function push(api: CloudApi): Promise<number> {
  let n = 0
  // Courses first: a round's course must be stored before the round can point at it.
  const items = (await db.outbox.where('kind').noneOf(['practice', 'score']).toArray()).sort((a, b) => order(a.kind) - order(b.kind))
  for (const item of items) {
    if (item.kind === 'delete') {
      await api.deleteRound(item.id)
      await db.outbox.delete(item.key)
      n++
    } else if (item.kind === 'course') {
      const c = await db.courses.get(item.id)
      if (c) await api.saveCourse(c)
      await db.transaction('rw', db.courses, db.outbox, async () => {
        const cur = await db.courses.get(item.id)
        if (!c || JSON.stringify(cur) === JSON.stringify(c)) await db.outbox.delete(item.key)
      })
      if (c) n++
    } else {
      const r = await db.rounds.get(item.id)
      const stored = r ? await api.saveRound(r) : true
      // Clear the mark only if nothing changed while uploading (a shot tapped mid-sync stays queued).
      // When the cloud had a newer edit, the mark stays and the download below settles it.
      if (stored)
        await db.transaction('rw', db.rounds, db.outbox, async () => {
          const cur = await db.rounds.get(item.id)
          if (!cur || !r || cur.updatedAt === r.updatedAt) await db.outbox.delete(item.key)
        })
      if (r && stored) n++
    }
  }
  return n
}
const order = (k: OutboxItem['kind']) => (k === 'course' ? 0 : k === 'round' ? 1 : 2)

async function pull(api: CloudApi, meta: SyncMeta) {
  let downloaded = 0
  let backedUp = 0
  let roundsCursor = meta.roundsCursor
  let coursesCursor = meta.coursesCursor

  for (const { course, updated_at } of await api.coursesSince(back(meta.coursesCursor))) {
    await db.transaction('rw', db.courses, db.outbox, async () => {
      // A course edited here and not yet uploaded wins; otherwise take the cloud copy.
      if (!(await db.outbox.get(`course:${course.id}`))) await db.courses.put(course)
    })
    coursesCursor = later(coursesCursor, updated_at)
  }

  for (const { round: remote, synced_at } of await api.roundsSince(back(meta.roundsCursor))) {
    roundsCursor = later(roundsCursor, synced_at)
    await db.transaction('rw', db.rounds, db.outbox, db.backups, async () => {
      const key = `round:${remote.id}`
      const local = await db.rounds.get(remote.id)
      const dirty = !!(await db.outbox.get(key))
      if ('deleted' in remote) {
        if (local) {
          if (dirty) {
            await db.backups.add({ savedAt: new Date().toISOString(), round: local })
            backedUp++
          }
          await db.rounds.delete(remote.id)
          await db.outbox.delete(key)
          downloaded++
        }
        return
      }
      if (!local) {
        if (await db.outbox.get(`delete:${remote.id}`)) return // deleted here; the upload removes it there
        await db.rounds.put(remote)
        downloaded++
      } else if (t(remote.updatedAt) > t(local.updatedAt)) {
        // Newest edit wins. If this device had unsent changes, keep them as a restorable copy.
        if (dirty) {
          await db.backups.add({ savedAt: new Date().toISOString(), round: local })
          backedUp++
        }
        await db.rounds.put(remote)
        await db.outbox.delete(key)
        downloaded++
      } else if (t(remote.updatedAt) === t(local.updatedAt)) {
        // Same edit (updatedAt changes on every tap), so the cloud already has it.
        if (dirty) await db.outbox.delete(key)
      } else if (!dirty) {
        // This device has a newer edit the cloud never got: queue it.
        await db.outbox.put({ key, kind: 'round', id: remote.id })
      }
    })
  }
  return { downloaded, backedUp, cursors: { roundsCursor, coursesCursor } }
}

/**
 * Practice plans sync after rounds, and a failure here never fails the round sync (say, a database
 * that hasn't had the practice update yet). The plans stay queued for the next try.
 */
async function syncPractice(api: CloudApi): Promise<void> {
  try {
    for (const item of await db.outbox.where('kind').equals('practice').toArray()) {
      const p = await db.practice.get(item.id)
      const stored = p ? await api.savePractice(p) : true
      if (stored)
        await db.transaction('rw', db.practice, db.outbox, async () => {
          const cur = await db.practice.get(item.id)
          if (!cur || !p || cur.updatedAt === p.updatedAt) await db.outbox.delete(item.key)
        })
    }
    let cursor = (await loadMeta()).practiceCursor
    for (const { plan, synced_at } of await api.practiceSince(back(cursor))) {
      cursor = later(cursor, synced_at)
      await db.transaction('rw', db.practice, db.outbox, async () => {
        const local = await db.practice.get(plan.id)
        if (local && t(local.updatedAt) >= t(plan.updatedAt)) return
        await db.practice.put(plan)
        await db.outbox.delete(`practice:${plan.id}`)
      })
    }
    await db.meta.update('sync', { practiceCursor: cursor })
  } catch (e) {
    console.warn('Practice plans will sync later:', e)
  }
}

/** Drill scores sync on their own, so a database without them yet holds up neither rounds nor plans. */
async function syncScores(api: CloudApi): Promise<void> {
  try {
    for (const item of await db.outbox.where('kind').equals('score').toArray()) {
      const s = await db.scores.get(item.id)
      const stored = s ? await api.saveScore(s) : true
      if (stored)
        await db.transaction('rw', db.scores, db.outbox, async () => {
          const cur = await db.scores.get(item.id)
          if (!cur || !s || cur.updatedAt === s.updatedAt) await db.outbox.delete(item.key)
        })
    }
    let cursor = (await loadMeta()).scoresCursor
    for (const { score, synced_at } of await api.scoresSince(back(cursor))) {
      cursor = later(cursor, synced_at)
      await db.transaction('rw', db.scores, db.outbox, async () => {
        const local = await db.scores.get(score.id)
        if (local && t(local.updatedAt) >= t(score.updatedAt)) return
        await db.scores.put(score)
        await db.outbox.delete(`score:${score.id}`)
      })
    }
    await db.meta.update('sync', { scoresCursor: cursor })
  } catch (e) {
    console.warn('Drill scores will sync later:', e)
  }
}
