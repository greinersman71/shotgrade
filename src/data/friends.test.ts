import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { uploadSnapshot } from './friends'

function fakeClient() {
  const upserts: Record<string, unknown>[] = []
  const client = {
    from: (table: string) => ({
      upsert: async (row: Record<string, unknown>) => {
        upserts.push({ table, ...row })
        return { error: null }
      },
    }),
  } as unknown as SupabaseClient
  return { client, upserts }
}

describe('sharing your index snapshot', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    })
  })

  it('uploads once per change, not on every app open', async () => {
    const { client, upserts } = fakeClient()
    const snap = { index: 18.2, rounds: 5, lastRoundDate: '2026-12-01', entries: [] }
    expect(await uploadSnapshot('u1', snap, client)).toBe(true)
    expect(await uploadSnapshot('u1', snap, client)).toBe(false)
    expect(await uploadSnapshot('u1', { ...snap, index: 17.9 }, client)).toBe(true)
    expect(upserts).toHaveLength(2)
    expect(upserts[1]).toMatchObject({ table: 'index_snapshots', owner_id: 'u1', sg_index: 17.9, rounds: 5, last_round_date: '2026-12-01' })
  })

  it('tries again next time when the upload fails', async () => {
    const snap = { index: 18.2, rounds: 5, lastRoundDate: '2026-12-01', entries: [] }
    const failing = { from: () => ({ upsert: async () => ({ error: { message: 'Failed to fetch' } }) }) } as unknown as SupabaseClient
    await expect(uploadSnapshot('u1', snap, failing)).rejects.toThrow('Failed to fetch')
    const { client, upserts } = fakeClient()
    expect(await uploadSnapshot('u1', snap, client)).toBe(true)
    expect(upserts).toHaveLength(1)
  })
})
