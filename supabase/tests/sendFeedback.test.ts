import { describe, expect, it, vi } from 'vitest'
import { handle, MAX_LENGTH, type Deps } from '../functions/send-feedback/index.ts'

function setup(over: Partial<Deps> = {}) {
  const deps = {
    inbox: 'inbox@example.com',
    claim: vi.fn(async () => ({ email: 'buddy@example.com', name: 'Buddy' as string | null })),
    send: vi.fn<Deps['send']>(async () => true),
    ...over,
  }
  return deps
}

describe('send-feedback function', () => {
  it('emails the message to the inbox, with replies going to the golfer', async () => {
    const deps = setup()
    expect(await handle({ message: '  Love it  ' }, deps)).toEqual({ status: 200, body: { sent: true } })
    const email = deps.send.mock.calls[0][0]
    expect(email).toMatchObject({ to: ['inbox@example.com'], reply_to: 'buddy@example.com', subject: 'ShotGrade Feedback from Buddy' })
    expect(email.text).toMatch(/^Love it\n\n--\nBuddy, buddy@example.com\n/)
  })

  it('uses the email when the golfer has no name', async () => {
    const deps = setup({ claim: async () => ({ email: 'buddy@example.com', name: null }) })
    await handle({ message: 'Hi' }, deps)
    expect(deps.send.mock.calls[0][0].subject).toBe('ShotGrade Feedback from buddy@example.com')
  })

  it('refuses empty and overlong messages without using up a send', async () => {
    const deps = setup()
    for (const input of [null, {}, { message: '  ' }, { message: 'x'.repeat(MAX_LENGTH + 1) }])
      expect((await handle(input, deps)).status).toBe(400)
    expect(deps.claim).not.toHaveBeenCalled()
  })

  it('sends nothing once the limit is reached', async () => {
    const deps = setup({ claim: async () => null })
    expect(await handle({ message: 'Hi' }, deps)).toEqual({ status: 429, body: { error: 'limit' } })
    expect(deps.send).not.toHaveBeenCalled()
  })

  it('never uses up a send before the secrets are set', async () => {
    const deps = setup({ inbox: undefined })
    expect((await handle({ message: 'Hi' }, deps)).status).toBe(503)
    expect(deps.claim).not.toHaveBeenCalled()
  })

  it('never puts the inbox address in a reply', async () => {
    for (const send of [async () => true, async () => false])
      expect(JSON.stringify(await handle({ message: 'Hi' }, setup({ send: vi.fn(send) })))).not.toContain('inbox@')
  })
})
