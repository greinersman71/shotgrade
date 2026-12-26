// ShotGrade Send Feedback: a Supabase Edge Function behind Settings > Send Feedback.
//
// Emails a signed-in golfer's message to the ShotGrade inbox through Resend. The inbox address is a
// Supabase secret (FEEDBACK_TO): it is never in the app, this public repo, or any reply from here.
// claim_feedback_send() (migration 0015) limits how many can be sent, before any email goes.
//
// Secrets: FEEDBACK_TO (where feedback goes) and RESEND_API_KEY.
//
// Deploy: paste this whole file into Supabase > Edge Functions > Deploy a new function > Via Editor,
// named send-feedback, with Verify JWT turned off (steps in docs/cloud-setup.md).
import { withSupabase } from 'npm:@supabase/server@1'

declare const Deno: { env: { get(name: string): string | undefined } }

const FROM = 'ShotGrade Feedback <feedback@mail.shotgradegolf.com>'
export const MAX_LENGTH = 2000

export interface Sender {
  email: string
  name: string | null
}
export interface Email {
  from: string
  to: string[]
  reply_to: string
  subject: string
  text: string
}
export interface Deps {
  /** The secret inbox address, if it has been set up. */
  inbox: string | undefined
  /** Uses up one of the golfer's sends; null when the limit is reached. */
  claim(): Promise<Sender | null>
  /** True when the email was accepted. */
  send(email: Email): Promise<boolean>
}
export interface Result {
  status: number
  body: unknown
}

/** Handle one request body: { message }. */
export async function handle(input: unknown, deps: Deps): Promise<Result> {
  const req = (input ?? {}) as { message?: unknown }
  const message = typeof req.message === 'string' ? req.message.trim() : ''
  if (!message || message.length > MAX_LENGTH) return { status: 400, body: { error: 'bad_request' } }
  if (!deps.inbox) return { status: 503, body: { error: 'not_set_up' } }
  const sender = await deps.claim()
  if (!sender) return { status: 429, body: { error: 'limit' } }
  const who = sender.name?.replace(/\s+/g, ' ').trim() || sender.email
  const ok = await deps.send({
    from: FROM,
    to: [deps.inbox],
    reply_to: sender.email,
    subject: `ShotGrade Feedback from ${who}`,
    text: `${message}\n\n--\n${sender.name ? `${who}, ` : ''}${sender.email}\nSent from ShotGrade > Settings > Send Feedback`,
  })
  return ok ? { status: 200, body: { sent: true } } : { status: 502, body: { error: 'email_failed' } }
}

export default {
  fetch: withSupabase({ auth: 'user' }, async (req: Request, ctx) => {
    if (req.method !== 'POST') return Response.json({ error: 'bad_request' }, { status: 405 })
    const key = Deno.env.get('RESEND_API_KEY')?.trim()
    const deps: Deps = {
      inbox: key ? Deno.env.get('FEEDBACK_TO')?.trim() : undefined,
      async claim() {
        // Runs as the caller, so the limit and the name and email are always their own.
        const { data, error } = await ctx.supabase.rpc('claim_feedback_send')
        if (error) throw new Error(error.message)
        const row = (data as { email: string; display_name: string | null }[] | null)?.[0]
        return row ? { email: row.email, name: row.display_name } : null
      },
      async send(email) {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(email),
        })
        // The reason goes to the function's own logs only: Resend's errors can name the inbox.
        if (!res.ok) console.error('Resend refused the email', res.status, await res.text())
        return res.ok
      },
    }
    const input = await req.json().catch(() => null)
    try {
      const { status, body } = await handle(input, deps)
      return Response.json(body, { status })
    } catch (e) {
      console.error(e)
      return Response.json({ error: 'server' }, { status: 500 })
    }
  }),
}
