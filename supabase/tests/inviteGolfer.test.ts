import { describe, expect, it, vi } from 'vitest'
import { handle, type AuthUser, type Deps } from '../functions/invite-golfer/index.ts'

function setup(opts: { admin?: boolean; user?: AuthUser | null; sendError?: Awaited<ReturnType<Deps['sendInvite']>> } = {}) {
  const allowlist = new Map<string, string | null>()
  const calls: string[] = []
  const deps: Deps = {
    callerIsAdmin: async () => opts.admin ?? true,
    allow: async (email, note) => {
      calls.push('allow')
      if (!allowlist.has(email)) allowlist.set(email, note)
    },
    disallow: async (email) => void allowlist.delete(email),
    findUser: async () => opts.user ?? null,
    sendInvite: vi.fn(async () => {
      calls.push('send')
      return opts.sendError ?? null
    }),
    deleteUser: vi.fn(async () => undefined),
  }
  return { deps, allowlist, calls }
}

describe('invite-golfer function', () => {
  it('allowlists the email before sending the Invite email', async () => {
    const { deps, allowlist, calls } = setup()
    expect(await handle({ action: 'invite', email: ' Pal@Example.com ', note: ' Saturday group ' }, deps)).toEqual({
      status: 200,
      body: { sent: true },
    })
    expect(allowlist.get('pal@example.com')).toBe('Saturday group')
    expect(calls).toEqual(['allow', 'send'])
    expect(deps.sendInvite).toHaveBeenCalledWith('pal@example.com')
  })

  it('sends again to a golfer who has not signed in yet', async () => {
    const { deps } = setup({ user: { id: 'u1', confirmed: false } })
    expect((await handle({ action: 'invite', email: 'pal@example.com' }, deps)).status).toBe(200)
  })

  it('refuses non-admins and bad emails', async () => {
    const { deps, allowlist } = setup({ admin: false })
    expect(await handle({ action: 'invite', email: 'pal@example.com' }, deps)).toEqual({ status: 403, body: { error: 'not_admin' } })
    expect(allowlist.size).toBe(0)
    expect((await handle({ action: 'invite', email: 'not an email' }, setup().deps)).status).toBe(400)
    expect((await handle({ action: 'other', email: 'pal@example.com' }, setup().deps)).status).toBe(400)
  })

  it('does not invite someone who already signed up', async () => {
    const { deps } = setup({ user: { id: 'u1', confirmed: true } })
    expect(await handle({ action: 'invite', email: 'pal@example.com' }, deps)).toEqual({ status: 409, body: { error: 'already_member' } })
    expect(deps.sendInvite).not.toHaveBeenCalled()
  })

  it('keeps the allowlist entry when the email fails, so the text invite still works', async () => {
    const quota = setup({ sendError: { status: 429, code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' } })
    expect(await handle({ action: 'invite', email: 'pal@example.com' }, quota.deps)).toEqual({
      status: 429,
      body: { error: 'rate_limited', allowed: true },
    })
    expect(quota.allowlist.has('pal@example.com')).toBe(true)
    const smtp = setup({ sendError: { status: 500, message: 'Error sending invite email' } })
    expect((await handle({ action: 'invite', email: 'pal@example.com' }, smtp.deps)).body).toEqual({ error: 'email_failed', allowed: true })
  })

  it('removes an invite along with the unused account the email created', async () => {
    const { deps, allowlist } = setup({ user: { id: 'u1', confirmed: false } })
    allowlist.set('pal@example.com', null)
    expect(await handle({ action: 'remove', email: 'pal@example.com' }, deps)).toEqual({ status: 200, body: { removed: true } })
    expect(deps.deleteUser).toHaveBeenCalledWith('u1')
    expect(allowlist.size).toBe(0)
  })

  it('never removes a golfer who has signed up', async () => {
    const { deps } = setup({ user: { id: 'u1', confirmed: true } })
    expect((await handle({ action: 'remove', email: 'pal@example.com' }, deps)).status).toBe(409)
    expect(deps.deleteUser).not.toHaveBeenCalled()
  })
})
