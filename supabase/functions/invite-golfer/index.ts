// ShotGrade invites: a Supabase Edge Function that lets an admin email an invite from the app.
//
// "invite" adds the email to the allowlist (so the invite-only hook lets it through) and sends
// Supabase's built-in Invite email through the project's own SMTP sender. "remove" takes an
// invite back, including the not-yet-used account that sending the email creates.
//
// The invited golfer still signs in the usual way: Sign In on the welcome page, then the emailed code.
// The Invite email links to the app, not to a one-time sign-in link, because on iPhone a link
// opens Safari instead of the home-screen app.
//
// Deploy: paste this whole file into Supabase > Edge Functions > Deploy a new function > Via Editor,
// named invite-golfer (steps in docs/cloud-setup.md).
import { withSupabase } from 'npm:@supabase/server@1'

export interface AuthUser {
  id: string
  /** True once the golfer has typed a sign-in code at least once. */
  confirmed: boolean
}
export interface Deps {
  callerIsAdmin(): Promise<boolean>
  /** Adds the email to the allowlist; leaves an existing row (and its note) as it is. */
  allow(email: string, note: string | null): Promise<void>
  disallow(email: string): Promise<void>
  findUser(email: string): Promise<AuthUser | null>
  /** Sends Supabase's Invite email; returns its error, if any. */
  sendInvite(email: string): Promise<{ status?: number; code?: string; message?: string } | null>
  deleteUser(id: string): Promise<void>
}
export interface Result {
  status: number
  body: unknown
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Handle one request body: { action: 'invite', email, note? } or { action: 'remove', email }. */
export async function handle(input: unknown, deps: Deps): Promise<Result> {
  const req = (input ?? {}) as { action?: unknown; email?: unknown; note?: unknown }
  const email = typeof req.email === 'string' ? req.email.trim().toLowerCase() : ''
  if (!EMAIL.test(email) || email.length > 254) return { status: 400, body: { error: 'bad_request' } }
  if (!(await deps.callerIsAdmin())) return { status: 403, body: { error: 'not_admin' } }

  if (req.action === 'invite') {
    const note = typeof req.note === 'string' && req.note.trim() ? req.note.trim().slice(0, 200) : null
    const user = await deps.findUser(email)
    if (user?.confirmed) return { status: 409, body: { error: 'already_member' } }
    // Allowlist first: the invite-only hook checks it when the email creates the account.
    await deps.allow(email, note)
    const err = await deps.sendInvite(email)
    if (!err) return { status: 200, body: { sent: true } }
    const text = `${err.code ?? ''} ${err.message ?? ''}`.toLowerCase()
    if (err.status === 429 || text.includes('rate limit')) return { status: 429, body: { error: 'rate_limited', allowed: true } }
    if (text.includes('already been registered') || err.code === 'email_exists')
      return { status: 409, body: { error: 'already_member' } }
    return { status: 502, body: { error: 'email_failed', allowed: true } }
  }

  if (req.action === 'remove') {
    const user = await deps.findUser(email)
    if (user?.confirmed) return { status: 409, body: { error: 'already_member' } }
    // An emailed invite creates an unused account; delete it too, or the code sign-in would still work.
    if (user) await deps.deleteUser(user.id)
    await deps.disallow(email)
    return { status: 200, body: { removed: true } }
  }

  return { status: 400, body: { error: 'bad_request' } }
}

export default {
  fetch: withSupabase({ auth: 'user' }, async (req: Request, ctx) => {
    if (req.method !== 'POST') return Response.json({ error: 'bad_request' }, { status: 405 })
    // Database reads and writes go through the caller's own signed-in client, so the same rules as
    // the app apply (only admins may touch the allowlist) and no extra table rights are needed.
    // The project's secret key is used only for Supabase Auth's admin calls (invite, look up, delete).
    const db = ctx.supabase
    const must = (error: { message: string } | null) => {
      if (error) throw new Error(error.message)
    }
    const deps: Deps = {
      async callerIsAdmin() {
        const { data, error } = await db.rpc('is_admin')
        must(error)
        return data === true
      },
      async allow(email, note) {
        // invited_by defaults to the caller (auth.uid()).
        const { error } = await db.from('allowlist').upsert({ email, note }, { onConflict: 'email', ignoreDuplicates: true })
        must(error)
      },
      async disallow(email) {
        must((await db.from('allowlist').delete().eq('email', email)).error)
      },
      async findUser(email) {
        const { data, error } = await db.from('profiles').select('id').eq('email', email).maybeSingle()
        must(error)
        if (!data) return null
        const { data: u, error: authError } = await ctx.supabaseAdmin.auth.admin.getUserById(data.id)
        must(authError)
        return { id: data.id, confirmed: !!u?.user?.email_confirmed_at }
      },
      async sendInvite(email) {
        const { error } = await ctx.supabaseAdmin.auth.admin.inviteUserByEmail(email)
        if (!error) return null
        const e = error as { status?: number; code?: string; message?: string }
        return { status: e.status, code: e.code, message: e.message }
      },
      async deleteUser(id) {
        must((await ctx.supabaseAdmin.auth.admin.deleteUser(id)).error)
      },
    }
    const input = await req.json().catch(() => null)
    try {
      const { status, body } = await handle(input, deps)
      return Response.json(body, { status })
    } catch (e) {
      // Say what went wrong (never secrets: these are database or Auth error messages).
      return Response.json({ error: 'server', detail: e instanceof Error ? e.message : String(e) }, { status: 500 })
    }
  }),
}
