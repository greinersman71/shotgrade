import { describe, expect, it } from 'vitest'
import { sendFeedback } from './feedback'

describe('sendFeedback', () => {
  it('sends the trimmed message', async () => {
    let sent: unknown = null
    await sendFeedback('  More drills please \n', async (body) => {
      sent = body
      return { status: 200 }
    })
    expect(sent).toEqual({ message: 'More drills please' })
  })

  it('explains why it did not go', async () => {
    const fail = (status: number) => sendFeedback('Hi', async () => ({ status }))
    await expect(fail(0)).rejects.toThrow(/No connection/)
    await expect(fail(429)).rejects.toThrow(/limit for today/)
    await expect(fail(503)).rejects.toThrow(/isn't set up yet/)
    await expect(fail(502)).rejects.toThrow(/didn't send/)
  })
})
