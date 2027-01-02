import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { cardCode, cardHash, joinWithCard } from './card'

const client = (data: unknown, error: { message: string } | null = null) => {
  const rpc = vi.fn(async () => ({ data, error }))
  return { rpc, c: { rpc } as unknown as SupabaseClient }
}

describe('card link', () => {
  it('reads the code from the address and nothing else', () => {
    expect(cardCode(cardHash('abcde23456'))).toBe('abcde23456')
    expect(cardCode('#/c/ABCDE23456')).toBe('abcde23456')
    for (const h of ['', '#/', '#/c/', '#/c/abc', '#/how-to', '#/c/abcde<2345', '#/c/abcde23456/x']) expect(cardCode(h)).toBeNull()
  })
  it('keeps the printed link short enough for a coarse QR code', () => {
    expect(`https://shotgradegolf.com/${cardHash('abcde23456')}`.length).toBeLessThanOrEqual(42)
  })
  it('sends the email the way the invite list stores it', async () => {
    const { rpc, c } = client('ok')
    await joinWithCard('abcde23456', ' Ace@Example.com ', c)
    expect(rpc).toHaveBeenCalledWith('join_with_card', { card_code: 'abcde23456', member_email: 'ace@example.com' })
  })
  it('explains a link that is off, a full day, a bad email and no signal', async () => {
    await expect(joinWithCard('abcde23456', 'a@b.co', client('off').c)).rejects.toThrow(/isn't working anymore/)
    await expect(joinWithCard('abcde23456', 'a@b.co', client('full').c)).rejects.toThrow(/tomorrow/)
    await expect(joinWithCard('abcde23456', 'a@b', client('ok').c)).rejects.toThrow(/doesn't look right/)
    await expect(joinWithCard('abcde23456', 'a@b.co', client(null, { message: 'TypeError: Failed to fetch' }).c)).rejects.toThrow(/No connection/)
  })
})
