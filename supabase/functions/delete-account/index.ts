// ShotGrade Delete My Account: a Supabase Edge Function behind Settings > Account > Delete My Account.
//
// 1. prepare_account_deletion() (migration 0013) runs as the signed-in golfer: it refuses admins and
//    takes the golfer's email off the invite allowlist.
// 2. The Supabase Auth user is deleted. The golfer's profile, and with it every ShotGrade row they
//    own (courses, rounds, shots, friendships, index snapshot, live games), goes with it by cascade.
//
// Step 1 comes first because it needs the golfer's sign-in, which step 2 ends. If step 2 fails,
// trying again is safe: step 1 then changes nothing.
//
// Deploy: paste this whole file into Supabase > Edge Functions > Deploy a new function > Via Editor,
// named delete-account, with Verify JWT turned off (steps in docs/cloud-setup.md).
import { withSupabase } from 'npm:@supabase/server@1'

export interface Deps {
  /** Runs prepare_account_deletion() as the caller; returns their user id. Throws AdminError for admins. */
  prepare(): Promise<string>
  deleteUser(id: string): Promise<void>
}
export interface Result {
  status: number
  body: unknown
}

export class AdminError extends Error {}

/** Handle one request body: { confirm: 'delete' }. */
export async function handle(input: unknown, deps: Deps): Promise<Result> {
  const req = (input ?? {}) as { confirm?: unknown }
  if (req.confirm !== 'delete') return { status: 400, body: { error: 'bad_request' } }
  let id: string
  try {
    id = await deps.prepare()
  } catch (e) {
    if (e instanceof AdminError) return { status: 403, body: { error: 'admin' } }
    throw e
  }
  await deps.deleteUser(id)
  return { status: 200, body: { deleted: true } }
}

export default {
  fetch: withSupabase({ auth: 'user' }, async (req: Request, ctx) => {
    if (req.method !== 'POST') return Response.json({ error: 'bad_request' }, { status: 405 })
    // The database step runs through the caller's own signed-in client, so it can only ever reach
    // the caller's own account. The secret key is used only for Supabase Auth's admin delete.
    const deps: Deps = {
      async prepare() {
        const { data, error } = await ctx.supabase.rpc('prepare_account_deletion')
        if (error) {
          if (error.message.toLowerCase().includes('admin')) throw new AdminError(error.message)
          throw new Error(error.message)
        }
        if (typeof data !== 'string' || !data) throw new Error('No signed-in golfer')
        return data
      },
      async deleteUser(id) {
        const { error } = await ctx.supabaseAdmin.auth.admin.deleteUser(id)
        if (error) throw new Error(error.message)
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
