import type { PlanFocus, Swaps } from '../domain/practice'

/**
 * Drills swapped before the first practice, when there's no plan to keep them on yet. They belong to one
 * focus: if new rounds change what to work on, they no longer apply.
 */
const KEY = 'shotgrade.draftSwaps'
const focusKey = (f: PlanFocus) => [f.area, f.pattern, f.runnerUpArea, f.runnerUpPattern].join()

export function loadDraftSwaps(f: PlanFocus): Swaps {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return saved?.focus === focusKey(f) ? saved.swaps : {}
  } catch {
    return {}
  }
}
export function saveDraftSwaps(f: PlanFocus, swaps: Swaps) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ focus: focusKey(f), swaps }))
  } catch {
    /* private mode: the swap can't be kept */
  }
}
export function clearDraftSwaps() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* nothing kept */
  }
}
