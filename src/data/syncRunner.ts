import { useSyncExternalStore } from 'react'
import { onLocalChange } from './db'
import { syncOnce, type CloudApi, type SyncResult } from './sync'

/** What Settings shows about sync. */
export interface SyncStatus {
  running: boolean
  last?: SyncResult
  error?: string
  /** When the last sync attempt finished, successful or not. */
  at?: string
}

let status: SyncStatus = { running: false }
const listeners = new Set<() => void>()
const set = (s: Partial<SyncStatus>) => {
  status = { ...status, ...s }
  listeners.forEach((f) => f())
}
export const useSyncStatus = () =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => status,
  )

let current: { api: CloudApi; userId: string } | null = null
let again = false

/** Run a sync now (or right after the one in progress). Never throws; errors land in the status. */
export async function syncNow(): Promise<void> {
  if (!current) return
  if (status.running) {
    again = true
    return
  }
  const { api, userId } = current
  set({ running: true })
  try {
    const last = await syncOnce(api, userId)
    set({ running: false, last, error: undefined, at: new Date().toISOString() })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    const offline = (typeof navigator !== 'undefined' && navigator.onLine === false) || /fetch|network|load failed/i.test(msg)
    set({
      running: false,
      last: undefined,
      error: offline ? "Can't reach the cloud right now. Rounds will upload when you have signal." : msg,
      at: new Date().toISOString(),
    })
  }
  if (again) {
    again = false
    void syncNow()
  }
}

const DEBOUNCE_MS = 2000
const EVERY_MS = 5 * 60_000

/**
 * Keep the signed-in golfer's rounds in sync: shortly after each change, when the connection
 * comes back, when the app comes to the front, and every few minutes. Returns a stop function.
 */
export function startAutoSync(api: CloudApi, userId: string): () => void {
  current = { api, userId }
  set({ last: undefined, error: undefined })
  let timer: ReturnType<typeof setTimeout> | undefined
  const soon = () => {
    clearTimeout(timer)
    timer = setTimeout(syncNow, DEBOUNCE_MS)
  }
  const visible = () => document.visibilityState === 'visible' && void syncNow()
  const stopChanges = onLocalChange(soon)
  window.addEventListener('online', syncNow)
  document.addEventListener('visibilitychange', visible)
  const every = setInterval(syncNow, EVERY_MS)
  void syncNow()
  return () => {
    current = null
    clearTimeout(timer)
    clearInterval(every)
    stopChanges()
    window.removeEventListener('online', syncNow)
    document.removeEventListener('visibilitychange', visible)
  }
}
