import { useEffect, useSyncExternalStore } from 'react'
import { cloud } from './cloud'

/**
 * The golfer's display name (profiles.display_name). The cloud copy is the source of truth; a local
 * copy lets Home greet them offline and right away. Cleared on sign-out.
 */
const KEY = 'shotgrade.displayName'
const EVENT = 'shotgrade:displayName'
export const MAX_NAME = 40

/** Trim and collapse spaces; blank means no name. */
export function cleanName(raw: string): string | null {
  const s = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME)
  return s || null
}

/** "Good morning" before noon, "Good afternoon" until 5 PM, then "Good evening". */
export function greeting(name: string, hour: number): string {
  const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'
  return `Good ${part}, ${name}`
}

function read(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

function write(name: string | null) {
  try {
    if (name) localStorage.setItem(KEY, name)
    else localStorage.removeItem(KEY)
  } catch {
    /* private mode: name just isn't cached */
  }
  window.dispatchEvent(new Event(EVENT))
}

export const clearCachedName = () => write(null)

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb)
  window.addEventListener('storage', cb)
  return () => {
    window.removeEventListener(EVENT, cb)
    window.removeEventListener('storage', cb)
  }
}

/** The display name, refreshed from the cloud whenever a golfer is signed in. */
export function useDisplayName(userId: string | undefined): string | null {
  const name = useSyncExternalStore(subscribe, read, () => null)
  useEffect(() => {
    if (!cloud || !userId) return
    let live = true
    cloud
      .from('profiles')
      .select('display_name')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (live && !error) write(cleanName(data?.display_name ?? ''))
      })
    return () => {
      live = false
    }
  }, [userId])
  return name
}

export async function saveDisplayName(userId: string, raw: string): Promise<void> {
  if (!cloud) throw new Error('Accounts are not set up on this build.')
  const name = cleanName(raw)
  const { error } = await cloud.from('profiles').update({ display_name: name }).eq('id', userId)
  if (error) throw new Error(error.message)
  write(name)
}
