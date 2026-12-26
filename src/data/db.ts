import Dexie, { type Table } from 'dexie'
import type { CourseSnapshot, MissMode, Round } from '../domain/types'
import type { PracticePlan } from '../domain/practice'
import { deleteScore, dropEmptyPractices, type DrillScore } from '../domain/drillScores'
import { upgradePresetSnapshot } from '../domain/presets'

export interface Settings {
  id: 'me'
  missMode: MissMode
  /** Allow optional miss reasons on A/B shots. */
  missOnGood: boolean
  /** Old builds kept a GolfCourseAPI key here. Course search now runs on the server; see forgetOldCourseKey. */
  courseApiKey?: string
}

export const DEFAULT_SETTINGS: Settings = { id: 'me', missMode: 'prompt', missOnGood: false }

/**
 * Settings now offer one switch: ask after C/D shots ('prompt') or not ('optional').
 * Map the retired modes onto it: 'required' asks, 'off' doesn't.
 */
export function normalizeSettings(s: Settings): Settings {
  if (s.missMode === 'required') return { ...s, missMode: 'prompt' }
  if (s.missMode === 'off') return { ...s, missMode: 'optional' }
  return s
}

/** A local change the cloud hasn't stored yet. key = `${kind}:${id}`. */
export interface OutboxItem {
  key: string
  kind: 'round' | 'course' | 'delete' | 'practice' | 'score'
  id: string
}

/** A local copy of a round that a newer edit from another device replaced, kept so it can be restored. */
export interface RoundBackup {
  seq?: number
  savedAt: string
  round: Round
}

/** Sync bookkeeping: which account this device's rounds belong to, and download cursors. */
export interface SyncMeta {
  key: 'sync'
  ownerId?: string
  ownerEmail?: string
  roundsCursor?: string
  coursesCursor?: string
  practiceCursor?: string
  scoresCursor?: string
  lastSyncedAt?: string
}

class ShotGradeDB extends Dexie {
  rounds!: Table<Round, string>
  courses!: Table<CourseSnapshot, string>
  settings!: Table<Settings, string>
  outbox!: Table<OutboxItem, string>
  backups!: Table<RoundBackup, number>
  meta!: Table<SyncMeta, string>
  practice!: Table<PracticePlan, string>
  scores!: Table<DrillScore, string>
  constructor() {
    super('shotgrade')
    this.version(1).stores({
      rounds: 'id, date, status, updatedAt',
      courses: 'id, name',
      settings: 'id',
    })
    this.version(2).stores({
      outbox: 'key, kind',
      backups: '++seq, savedAt',
      meta: 'key',
    })
    this.version(3).stores({ practice: 'id, startedAt' })
    this.version(4).stores({ scores: 'id, drillId' })
  }
}

export const db = new ShotGradeDB()

type Listener = () => void
const changeListeners = new Set<Listener>()
/** Called after every local change that needs uploading (the sync engine listens). */
export function onLocalChange(f: Listener): () => void {
  changeListeners.add(f)
  return () => changeListeners.delete(f)
}
const changed = () => changeListeners.forEach((f) => f())

/**
 * Every change is persisted immediately (R08) and queued for upload in the same transaction.
 * put() by id is idempotent, so retries never duplicate.
 */
export async function saveRound(r: Round) {
  await db.transaction('rw', db.rounds, db.outbox, async () => {
    await db.rounds.put(r)
    await db.outbox.delete(`delete:${r.id}`)
    await db.outbox.put({ key: `round:${r.id}`, kind: 'round', id: r.id })
  })
  changed()
}
export async function saveCourse(c: CourseSnapshot) {
  await db.transaction('rw', db.courses, db.outbox, async () => {
    await db.courses.put(c)
    await db.outbox.put({ key: `course:${c.id}`, kind: 'course', id: c.id })
  })
  changed()
}
/** Save several tees at once (e.g. every tee of a looked-up course). Tees already saved are left as they are. */
export async function saveNewCourses(cs: CourseSnapshot[]) {
  let added = 0
  await db.transaction('rw', db.courses, db.outbox, async () => {
    for (const c of cs) {
      if (await db.courses.get(c.id)) continue
      await db.courses.put(c)
      await db.outbox.put({ key: `course:${c.id}`, kind: 'course', id: c.id })
      added++
    }
  })
  if (added) changed()
}
export async function deleteRound(id: string) {
  await db.transaction('rw', db.rounds, db.outbox, async () => {
    await db.rounds.delete(id)
    await db.outbox.delete(`round:${id}`)
    await db.outbox.put({ key: `delete:${id}`, kind: 'delete', id })
  })
  changed()
}
/** Save practice plans (one, or the old and new one together) and queue them for upload. */
export async function savePractice(...plans: PracticePlan[]) {
  await db.transaction('rw', db.practice, db.outbox, async () => {
    for (const p of plans) {
      await db.practice.put(p)
      await db.outbox.put({ key: `practice:${p.id}`, kind: 'practice', id: p.id })
    }
  })
  changed()
}
/** Save a drill score, together with the plan it logged a practice on, and queue both for upload. */
export async function saveScore(s: DrillScore, plan?: PracticePlan) {
  await db.transaction('rw', db.scores, db.practice, db.outbox, async () => {
    if (plan) {
      await db.practice.put(plan)
      await db.outbox.put({ key: `practice:${plan.id}`, kind: 'practice', id: plan.id })
    }
    await db.scores.put(s)
    await db.outbox.put({ key: `score:${s.id}`, kind: 'score', id: s.id })
  })
  changed()
}
/** Delete a drill score, and the practice it logged if that leaves the practice with nothing in it. */
export async function deleteDrillScore(s: DrillScore) {
  await db.transaction('rw', db.scores, db.practice, db.outbox, async () => {
    await saveScore(deleteScore(s))
    await clearEmptyPractices()
  })
}
/** Also run when the app opens: the first version of drill scores left the practice behind. */
export async function clearEmptyPractices() {
  await db.transaction('rw', db.scores, db.practice, db.outbox, async () => {
    const scores = await db.scores.toArray()
    for (const p of await db.practice.toArray()) {
      const next = dropEmptyPractices(p, scores)
      if (next !== p) await savePractice(next)
    }
  })
}
/**
 * Save a course's rating, slope or hole handicaps, and give every round played on it the new snapshot.
 * Rounds carry their own copy of the course, and an upload of an old copy would otherwise undo the change.
 */
export async function updateCourseDetails(course: CourseSnapshot) {
  const next: CourseSnapshot = { ...course, version: course.version + 1 }
  const at = new Date().toISOString()
  const rounds = await db.rounds.filter((r) => r.course.id === course.id).toArray()
  await saveCourse(next)
  for (const r of rounds) await saveRound({ ...r, course: next, updatedAt: at })
}

/** Rounds played on an older built-in course (e.g. RGA Blue before it had yardages and hole handicaps) get the current one. */
export async function upgradePresetRounds() {
  const rounds = await db.rounds.filter((r) => upgradePresetSnapshot(r.course) !== null).toArray()
  const at = new Date().toISOString()
  for (const r of rounds) await saveRound({ ...r, course: upgradePresetSnapshot(r.course)!, updatedAt: at })
}

export async function loadMeta(): Promise<SyncMeta> {
  return (await db.meta.get('sync')) ?? { key: 'sync' }
}

export async function loadSettings(): Promise<Settings> {
  return (await db.settings.get('me')) ?? DEFAULT_SETTINGS
}
export const saveSettings = (s: Settings) => db.settings.put(s)

/** Remove a GolfCourseAPI key that an older build saved on this device; the key now lives only on the server. */
export async function forgetOldCourseKey(): Promise<void> {
  const s = await db.settings.get('me')
  if (s?.courseApiKey === undefined) return
  const { courseApiKey: _drop, ...rest } = s
  await db.settings.put(rest)
}

export async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persist) await navigator.storage.persist()
  } catch {
    /* best effort */
  }
}
