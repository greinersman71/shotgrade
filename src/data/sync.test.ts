import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { buildRound001 } from '../domain/round001'
import { addShot, createRound } from '../domain/roundOps'
import { DRILLS } from '../domain/drills'
import { changeScore, deleteScore, newScore, type DrillScore } from '../domain/drillScores'
import { addSession, startPlan, type PracticePlan } from '../domain/practice'
import type { CourseSnapshot, Round } from '../domain/types'
import { clearEmptyPractices, db, deleteDrillScore, deleteRound, saveCourse, savePractice, saveRound, saveScore } from './db'
import { claimDevice, forgetThisDevice, needsAccountStep, resetDeviceFor, syncOnce, type CloudApi } from './sync'

const GARY = 'gary-id'

/** An in-memory cloud that behaves like the Supabase functions: newest edit wins, soft deletes. */
class FakeCloud implements CloudApi {
  rounds = new Map<string, { round: Round; synced_at: string; deleted?: boolean }>()
  courses = new Map<string, { course: CourseSnapshot; updated_at: string }>()
  plans = new Map<string, { plan: PracticePlan; synced_at: string }>()
  scores = new Map<string, { score: DrillScore; synced_at: string }>()
  clock = Date.parse('2026-12-19T12:00:00.000Z')
  calls = 0
  private tick = () => new Date((this.clock += 1000)).toISOString()

  async saveRound(r: Round) {
    this.calls++
    const cur = this.rounds.get(r.id)
    if (cur && !cur.deleted && Date.parse(cur.round.updatedAt) > Date.parse(r.updatedAt)) return false
    this.rounds.set(r.id, { round: structuredClone(r), synced_at: this.tick() })
    return true
  }
  async deleteRound(id: string) {
    const cur = this.rounds.get(id)
    if (cur) this.rounds.set(id, { ...cur, deleted: true, synced_at: this.tick() })
  }
  async saveCourse(c: CourseSnapshot) {
    this.courses.set(c.id, { course: structuredClone(c), updated_at: this.tick() })
  }
  async roundsSince(since: string | null) {
    return [...this.rounds.values()]
      .filter((x) => !since || Date.parse(x.synced_at) > Date.parse(since))
      .map((x) => ({ round: x.deleted ? { id: x.round.id, deleted: true as const } : structuredClone(x.round), synced_at: x.synced_at }))
  }
  async coursesSince(since: string | null) {
    return [...this.courses.values()].filter((x) => !since || Date.parse(x.updated_at) > Date.parse(since))
  }
  async savePractice(p: PracticePlan) {
    const cur = this.plans.get(p.id)
    if (cur && Date.parse(cur.plan.updatedAt) > Date.parse(p.updatedAt)) return false
    this.plans.set(p.id, { plan: structuredClone(p), synced_at: this.tick() })
    return true
  }
  async practiceSince(since: string | null) {
    return [...this.plans.values()].filter((x) => !since || Date.parse(x.synced_at) > Date.parse(since))
  }
  async saveScore(s: DrillScore) {
    const cur = this.scores.get(s.id)
    if (cur && Date.parse(cur.score.updatedAt) > Date.parse(s.updatedAt)) return false
    this.scores.set(s.id, { score: structuredClone(s), synced_at: this.tick() })
    return true
  }
  async scoresSince(since: string | null) {
    return [...this.scores.values()].filter((x) => !since || Date.parse(x.synced_at) > Date.parse(since))
  }
}

/** A second device: wipe the local database, as if signing in on a new phone. */
async function newDevice() {
  await Promise.all([db.rounds.clear(), db.courses.clear(), db.practice.clear(), db.scores.clear(), db.outbox.clear(), db.backups.clear(), db.meta.clear()])
}

const later = (r: Round, ms: number): Round => ({ ...r, updatedAt: new Date(Date.parse(r.updatedAt) + ms).toISOString() })

let cloud: FakeCloud
beforeEach(async () => {
  cloud = new FakeCloud()
  await newDevice()
})

describe('sync', () => {
  it('asks before uploading rounds that were on the device before sign-in', async () => {
    const r = buildRound001()
    await saveRound(r)
    expect(await syncOnce(cloud, GARY)).toEqual({ state: 'needs-claim', localRounds: 1 })
    expect(cloud.rounds.size).toBe(0)
    await claimDevice(GARY, 'gary@example.com')
    expect(await syncOnce(cloud, GARY)).toMatchObject({ state: 'synced', uploaded: 1 })
    expect(cloud.rounds.get('round-001')?.round).toEqual(r)
    expect(await db.outbox.count()).toBe(0)
  })

  it('links an empty device without asking', async () => {
    expect(await syncOnce(cloud, GARY)).toMatchObject({ state: 'synced' })
    expect((await db.meta.get('sync'))?.ownerId).toBe(GARY)
  })

  it('downloads rounds and courses onto a new device', async () => {
    await claimDevice(GARY, undefined)
    const r = buildRound001()
    await saveRound(r)
    await saveCourse({ ...r.course, id: 'saved' })
    await syncOnce(cloud, GARY)
    await newDevice()
    expect(await syncOnce(cloud, GARY)).toMatchObject({ state: 'synced', downloaded: 1 })
    expect(await db.rounds.get('round-001')).toEqual(r)
    expect(await db.courses.get('saved')).toBeTruthy()
  })

  it('keeps uploading only what changed', async () => {
    await claimDevice(GARY, undefined)
    await saveRound(buildRound001())
    await syncOnce(cloud, GARY)
    const before = cloud.calls
    await syncOnce(cloud, GARY)
    expect(cloud.calls).toBe(before)
    await saveRound(later(buildRound001(), 1000))
    await syncOnce(cloud, GARY)
    expect(cloud.calls).toBe(before + 1)
  })

  it('keeps a shot tapped while an upload is in flight queued for the next sync', async () => {
    await claimDevice(GARY, undefined)
    const r = createRound(buildRound001().course, { holeCount: 18, date: '2026-12-19' })
    await saveRound(r)
    const tapped = later(addShot(r, 1, 'T', 'A'), 5)
    const slow = new FakeCloud()
    slow.saveRound = async (x) => {
      await saveRound(tapped) // the golfer taps during the upload
      return FakeCloud.prototype.saveRound.call(slow, x)
    }
    await syncOnce(slow, GARY)
    expect(await db.outbox.get(`round:${r.id}`)).toBeTruthy()
    expect((await db.rounds.get(r.id))?.holes[0].events).toHaveLength(1)
  })

  it('takes the newer edit from another device and keeps this device’s unsent copy as a backup', async () => {
    await claimDevice(GARY, undefined)
    const r = buildRound001()
    await saveRound(r)
    await syncOnce(cloud, GARY)
    // iPad edits and syncs; the phone edited earlier but stayed offline.
    await cloud.saveRound(later({ ...r, status: 'in_progress' }, 60_000))
    await saveRound(later(r, 1000))
    expect(await syncOnce(cloud, GARY)).toMatchObject({ state: 'synced', backedUp: 1 })
    expect((await db.rounds.get(r.id))?.status).toBe('in_progress')
    const [b] = await db.backups.toArray()
    expect(b.round.status).toBe('complete')
    expect(await db.outbox.count()).toBe(0)
  })

  it('keeps this device’s newer edit over an older cloud copy', async () => {
    await claimDevice(GARY, undefined)
    const r = buildRound001()
    await saveRound(r)
    await syncOnce(cloud, GARY)
    await saveRound(later({ ...r, currentHole: 7 }, 5000))
    await syncOnce(cloud, GARY)
    expect(cloud.rounds.get(r.id)?.round.currentHole).toBe(7)
    expect(await db.backups.count()).toBe(0)
  })

  it('sends deletions to the cloud and to other devices', async () => {
    await claimDevice(GARY, undefined)
    await saveRound(buildRound001())
    await syncOnce(cloud, GARY)
    await deleteRound('round-001')
    await syncOnce(cloud, GARY)
    expect(cloud.rounds.get('round-001')?.deleted).toBe(true)
    // Another device that still has it removes it on its next sync.
    await db.rounds.put(buildRound001())
    await db.meta.update('sync', { roundsCursor: undefined })
    await syncOnce(cloud, GARY)
    expect(await db.rounds.get('round-001')).toBeUndefined()
  })

  it('never mixes another account’s rounds into this one', async () => {
    await claimDevice('someone-else', 'pal@example.com')
    await saveRound(buildRound001())
    expect(await syncOnce(cloud, GARY)).toEqual({ state: 'other-owner', ownerEmail: 'pal@example.com' })
    expect(cloud.rounds.size).toBe(0)
    await resetDeviceFor(GARY, 'gary@example.com')
    expect(await db.rounds.count()).toBe(0)
    expect(await syncOnce(cloud, GARY)).toMatchObject({ state: 'synced' })
  })

  it('sends a golfer to Account after sign-in only when rounds on this device need a decision', async () => {
    expect(await needsAccountStep(GARY)).toBe(false)
    await saveRound(buildRound001())
    expect(await needsAccountStep(GARY)).toBe(true)
    await claimDevice(GARY, 'gary@example.com')
    expect(await needsAccountStep(GARY)).toBe(false)
    expect(await needsAccountStep('someone-else')).toBe(true)
  })

  it('forgets everything on this device after the account is deleted', async () => {
    await claimDevice(GARY, 'gary@example.com')
    await saveRound(buildRound001())
    await forgetThisDevice()
    expect(await db.rounds.count()).toBe(0)
    expect(await db.courses.count()).toBe(0)
    expect(await db.outbox.count()).toBe(0)
    expect(await db.meta.count()).toBe(0)
  })

  const plan = () =>
    startPlan({ area: 'A', pattern: 'short', runnerUpArea: 'S', runnerUpPattern: 'general' }, ['round-001'], new Date('2026-12-28T12:00:00Z'))

  it('carries a practice plan and its log to another device, newest copy winning', async () => {
    await claimDevice(GARY, undefined)
    const p = plan()
    await savePractice(p)
    await syncOnce(cloud, GARY)
    expect(await db.outbox.count()).toBe(0)
    const newer = addSession(p, 60, new Date('2026-12-29T12:00:00Z'))
    await cloud.savePractice(newer)
    await syncOnce(cloud, GARY)
    expect(await db.practice.get(p.id)).toEqual(newer)
    await newDevice()
    await syncOnce(cloud, GARY)
    expect(await db.practice.get(p.id)).toEqual(newer)
  })

  it('still syncs rounds when the cloud has no practice tables yet, and keeps the plan queued', async () => {
    await claimDevice(GARY, undefined)
    const old = new FakeCloud()
    old.savePractice = async () => {
      throw new Error('Could not find the function public.save_practice')
    }
    await saveRound(buildRound001())
    const p = plan()
    await savePractice(p)
    expect(await syncOnce(old, GARY)).toMatchObject({ state: 'synced', uploaded: 1 })
    expect((await db.outbox.toArray()).map((x) => x.key)).toEqual([`practice:${p.id}`])
  })

  it('carries drill scores, changes and deletions to another device', async () => {
    await claimDevice(GARY, undefined)
    const p = plan()
    const s = newScore(DRILLS['a-edges'], 8, p.id, 's1', new Date('2026-12-28T12:00:00Z'))
    await saveScore(s, p)
    await syncOnce(cloud, GARY)
    expect(await db.outbox.count()).toBe(0)
    expect(cloud.plans.get(p.id)?.plan).toEqual(p)
    await newDevice()
    await syncOnce(cloud, GARY)
    expect(await db.scores.toArray()).toEqual([s])
    const fixed = changeScore(s, 9)
    await cloud.saveScore(fixed)
    await syncOnce(cloud, GARY)
    expect(await db.scores.get(s.id)).toEqual(fixed)
    await cloud.saveScore(deleteScore(fixed))
    await syncOnce(cloud, GARY)
    expect((await db.scores.get(s.id))?.deleted).toBe(true)
  })

  it('still syncs rounds and plans when the cloud has no drill scores yet, and keeps the score queued', async () => {
    await claimDevice(GARY, undefined)
    cloud.saveScore = async () => {
      throw new Error('Could not find the function public.save_drill_score')
    }
    const p = plan()
    const s = newScore(DRILLS['a-edges'], 8, p.id, 's1')
    await saveRound(buildRound001())
    await saveScore(s, p)
    expect(await syncOnce(cloud, GARY)).toMatchObject({ state: 'synced', uploaded: 1 })
    expect(cloud.plans.has(p.id)).toBe(true)
    expect((await db.outbox.toArray()).map((x) => x.key)).toEqual([`score:${s.id}`])
  })

  it('deletes a score with the practice it logged, and clears one an older version left behind', async () => {
    const now = new Date()
    const p = addSession(startPlan({ area: 'P', pattern: 'lag', runnerUpArea: null, runnerUpPattern: null }, ['r1'], now), 30, now)
    const s = newScore(DRILLS['p-ladder'], 8, p.id, p.sessions[0].id, now)
    const cleared = async () => {
      expect(await db.practice.get(p.id)).toMatchObject({ sessions: [], endedAt: expect.any(String) })
      expect((await db.outbox.toArray()).map((x) => x.key).sort()).toEqual([`practice:${p.id}`, `score:${s.id}`])
    }
    await saveScore(s, p)
    await deleteDrillScore(s)
    await cleared()
    await saveScore(deleteScore(s), p)
    await clearEmptyPractices()
    await cleared()
  })
})
