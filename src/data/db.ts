import Dexie, { type Table } from 'dexie'
import type { CourseSnapshot, MissMode, Round } from '../domain/types'

export interface Settings {
  id: 'me'
  missMode: MissMode
  /** Allow optional miss reasons on A/B shots. */
  missOnGood: boolean
  /** The golfer's own GolfCourseAPI key; stays on this device. */
  courseApiKey?: string
}

export const DEFAULT_SETTINGS: Settings = { id: 'me', missMode: 'prompt', missOnGood: false }

class ShotGradeDB extends Dexie {
  rounds!: Table<Round, string>
  courses!: Table<CourseSnapshot, string>
  settings!: Table<Settings, string>
  constructor() {
    super('shotgrade')
    this.version(1).stores({
      rounds: 'id, date, status, updatedAt',
      courses: 'id, name',
      settings: 'id',
    })
  }
}

export const db = new ShotGradeDB()

/** Every change is persisted immediately (R08). put() by id is idempotent, so retries never duplicate. */
export const saveRound = (r: Round) => db.rounds.put(r)
export const saveCourse = (c: CourseSnapshot) => db.courses.put(c)
export const deleteRound = (id: string) => db.rounds.delete(id)

export async function loadSettings(): Promise<Settings> {
  return (await db.settings.get('me')) ?? DEFAULT_SETTINGS
}
export const saveSettings = (s: Settings) => db.settings.put(s)

export async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persist) await navigator.storage.persist()
  } catch {
    /* best effort */
  }
}
