// Tests for the Supabase schema in supabase/migrations, run against a throwaway local Postgres.
// Skipped in the normal test run; `npm run test:db` starts the database and runs them.
import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { buildRound001 } from '../../src/domain/round001'
import { addPenalty, addShot, createRound } from '../../src/domain/roundOps'
import type { Round } from '../../src/domain/types'

const enabled = process.env.PG_TEST === '1'
const PSQL = process.env.PSQL ?? 'psql'

const GARY = '11111111-1111-1111-1111-111111111111'
const BUDDY = '22222222-2222-2222-2222-222222222222'

/** Run SQL as postgres (admin) and return the last statement's rows as text. */
function admin(sql: string, vars: Record<string, string> = {}): string {
  const args = ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1']
  for (const [k, v] of Object.entries(vars)) args.push('-v', `${k}=${v}`)
  return execFileSync(PSQL, args, { input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim()
}

/** Run SQL as a signed-in golfer (or signed out when uid is null), the way Supabase's API does. */
function as(uid: string | null, sql: string, vars: Record<string, string> = {}): string {
  const role = uid ? 'authenticated' : 'anon'
  return admin(
    `begin; set local role ${role}; select set_config('request.jwt.claim.sub', '${uid ?? ''}', true) \\g /dev/null\n${sql}\ncommit;`,
    vars,
  )
}

function fails(fn: () => unknown): string {
  try {
    fn()
  } catch (e) {
    return String((e as { stderr?: string }).stderr ?? e)
  }
  throw new Error('expected the statement to fail')
}

/** A golfer's first sign-in with a code: the account is created and the email confirmed. */
const signUp = (id: string, email: string) =>
  admin(`insert into auth.users (id, email, email_confirmed_at) values ('${id}', '${email}', now());`)

const hook = (email: string) =>
  admin(`select public.hook_before_user_created(jsonb_build_object('user', jsonb_build_object('email', :'e')));`, {
    e: email,
  })

const saveRound = (uid: string, r: Round) => as(uid, `select public.save_round(:'r'::jsonb);`, { r: JSON.stringify(r) })

function roundsSince(uid: string | null): unknown[] {
  const out = as(uid, `select coalesce(jsonb_agg(round order by synced_at), '[]') from public.rounds_since(null);`)
  return JSON.parse(out)
}

describe.skipIf(!enabled)('cloud database', () => {
  it('lets only allowlisted emails create an account', () => {
    admin(`insert into public.allowlist (email, is_admin) values ('gary@example.com', true), ('buddy@example.com', false);`)
    expect(JSON.parse(hook('Gary@Example.com'))).toEqual({})
    expect(JSON.parse(hook('stranger@example.com')).error.http_code).toBe(403)
  })

  it('creates a profile on sign-up and copies admin status from the allowlist', () => {
    signUp(GARY, 'gary@example.com')
    signUp(BUDDY, 'buddy@example.com')
    expect(admin(`select email || ':' || is_admin from public.profiles order by email;`)).toBe(
      'buddy@example.com:false\ngary@example.com:true',
    )
  })

  it('stores a whole round and returns it exactly as the app saved it', () => {
    const r = buildRound001()
    expect(saveRound(GARY, r)).toBe('t')
    expect(roundsSince(GARY)).toEqual([r])
    // 18 holes and one row per shot or penalty.
    const events = r.holes.reduce((n, h) => n + h.events.length, 0)
    expect(as(GARY, `select count(*) from public.round_holes;`)).toBe('18')
    expect(as(GARY, `select count(*) from public.hole_events;`)).toBe(String(events))
    expect(as(GARY, `select count(*) from public.shot_view where kind = 'shot';`)).toBe(String(events - 2))
  })

  it('round-trips a new app round with penalties, null misses and a 9-hole start', () => {
    let r = createRound(buildRound001().course, { holeCount: 9, startHole: 10, date: '2026-12-20' })
    r = addShot(r, 10, 'T', 'C', 'R')
    r = addPenalty(r, 10, 1)
    r = addShot(r, 10, 'R', 'B', null)
    expect(saveRound(GARY, r)).toBe('t')
    const back = roundsSince(GARY).find((x) => (x as Round).id === r.id)
    expect(back).toEqual(r)
  })

  it('never shows one golfer another golfer’s rounds, holes, shots or courses', () => {
    for (const t of ['rounds', 'round_holes', 'hole_events', 'course_snapshots', 'snapshot_holes', 'shot_view']) {
      expect(as(BUDDY, `select count(*) from public.${t};`), t).toBe('0')
    }
    expect(roundsSince(BUDDY)).toEqual([])
  })

  it('stops a golfer from writing into another golfer’s data', () => {
    expect(fails(() => as(BUDDY, `insert into public.course_snapshots (owner_id, id, name, tee, source) values ('${GARY}', 'x', 'x', 'x', 'manual');`))).toMatch(/row-level security/)
    expect(as(BUDDY, `update public.rounds set status = 'in_progress' where id = 'round-001' returning id;`)).toBe('')
    expect(as(BUDDY, `delete from public.hole_events returning id;`)).toBe('')
    as(BUDDY, `select public.delete_round('round-001');`)
    expect(admin(`select deleted_at is null from public.rounds where id = 'round-001';`)).toBe('t')
  })

  it('lets two golfers use the same round id without colliding', () => {
    const mine = buildRound001()
    expect(saveRound(BUDDY, mine)).toBe('t')
    expect(admin(`select count(*) from public.rounds where id = 'round-001';`)).toBe('2')
    expect(roundsSince(BUDDY)).toEqual([mine])
  })

  it('gives signed-out visitors nothing', () => {
    expect(fails(() => as(null, `select count(*) from public.rounds;`))).toMatch(/permission denied/)
    expect(fails(() => as(null, `select public.save_round('{}'::jsonb);`))).toMatch(/Sign in first|permission denied/)
  })

  it('keeps the newest edit when an older copy arrives late', () => {
    const r = buildRound001()
    const newer = { ...r, updatedAt: '2026-12-12T10:00:00.000Z', status: 'in_progress' as const }
    expect(saveRound(GARY, newer)).toBe('t')
    expect(saveRound(GARY, r)).toBe('f')
    expect(as(GARY, `select status from public.rounds where id = 'round-001';`)).toBe('in_progress')
  })

  it('rejects bad grades and ungraded shots', () => {
    const r = buildRound001()
    const bad = structuredClone({ ...r, id: 'bad', updatedAt: '2026-12-13T00:00:00.000Z' })
    ;(bad.holes[0].events[0] as { grade: string }).grade = 'E'
    expect(fails(() => saveRound(GARY, bad))).toMatch(/check constraint/)
    expect(as(GARY, `select count(*) from public.rounds where id = 'bad';`)).toBe('0')
  })

  it('soft-deletes a round so the deletion can reach other devices', () => {
    as(GARY, `select public.delete_round('round-001');`)
    const out = roundsSince(GARY) as { id: string; deleted?: boolean }[]
    expect(out.find((x) => x.id === 'round-001')).toEqual({ id: 'round-001', deleted: true })
    expect(as(GARY, `select count(*) from public.shot_view where round_id = 'round-001';`)).toBe('0')
  })

  it('lets only the admin manage the allowlist and see every profile', () => {
    expect(as(BUDDY, `select count(*) from public.allowlist;`)).toBe('0')
    expect(as(BUDDY, `select count(*) from public.profiles;`)).toBe('1')
    expect(fails(() => as(BUDDY, `insert into public.allowlist (email) values ('friend@example.com');`))).toMatch(/row-level security/)
    expect(fails(() => as(BUDDY, `update public.profiles set is_admin = true;`))).toMatch(/permission denied/)
    as(GARY, `insert into public.allowlist (email) values ('friend@example.com');`)
    expect(as(GARY, `select count(*) from public.profiles;`)).toBe('2')
  })
})

describe.skipIf(!enabled)('cloud database: courses', () => {
  it('returns only the signed-in golfer’s saved courses, exactly as saved', () => {
    const course = { ...buildRound001().course, id: 'my-course' }
    as(GARY, `select public.save_course(:'c'::jsonb);`, { c: JSON.stringify(course) })
    const mine = JSON.parse(as(GARY, `select coalesce(jsonb_agg(course), '[]') from public.courses_since(null);`))
    expect(mine).toContainEqual(course)
    const theirs = JSON.parse(as(BUDDY, `select coalesce(jsonb_agg(course), '[]') from public.courses_since(null);`))
    expect(theirs.map((c: { id: string }) => c.id)).not.toContain('my-course')
  })
})

describe.skipIf(!enabled)('cloud database: invite screen', () => {
  it('lists invites with sign-up and sync info for the admin only', () => {
    const rows = JSON.parse(as(GARY, `select coalesce(jsonb_agg(m), '[]') from public.admin_members() m;`))
    const buddy = rows.find((m: { email: string }) => m.email === 'buddy@example.com')
    expect(buddy.signed_up_at).toBeTruthy()
    expect(buddy.rounds).toBe(1)
    const friend = rows.find((m: { email: string }) => m.email === 'friend@example.com')
    expect(friend.signed_up_at).toBeNull()
    expect(Object.keys(buddy)).not.toContain('grade')
    expect(fails(() => as(BUDDY, `select * from public.admin_members();`))).toMatch(/Only admins/)
  })

  it('lets golfers set only their own display name, which the admin list shows', () => {
    as(BUDDY, `update public.profiles set display_name = 'Buddy' where id = '${BUDDY}';`)
    // Updating someone else's row matches nothing under row-level security.
    expect(as(BUDDY, `update public.profiles set display_name = 'Hacked' where id = '${GARY}' returning id;`)).toBe('')
    expect(admin(`select coalesce(display_name, '-') from public.profiles where id = '${GARY}';`)).toBe('-')
    expect(fails(() => as(BUDDY, `update public.profiles set display_name = '   ' where id = '${BUDDY}';`))).toMatch(/display_name_check/)
    expect(fails(() => as(BUDDY, `update public.profiles set display_name = repeat('x', 41) where id = '${BUDDY}';`))).toMatch(/display_name_check/)
    const rows = JSON.parse(as(GARY, `select coalesce(jsonb_agg(m), '[]') from public.admin_members() m;`))
    expect(rows.find((m: { email: string }) => m.email === 'buddy@example.com').display_name).toBe('Buddy')
  })

  it('records who sent an invite and lets the admin remove one', () => {
    as(GARY, `insert into public.allowlist (email) values ('pal@example.com');`)
    expect(admin(`select invited_by from public.allowlist where email = 'pal@example.com';`)).toBe(GARY)
    expect(as(GARY, `delete from public.allowlist where email = 'pal@example.com' returning email;`)).toBe('pal@example.com')
  })

  it('keeps an emailed invite under Waiting until the golfer first signs in', () => {
    const PAL = '33333333-3333-3333-3333-333333333333'
    admin(`insert into public.allowlist (email) values ('pal@example.com');`)
    // Sending the Invite email creates the account, unconfirmed, and the trigger makes a profile.
    admin(`insert into auth.users (id, email) values ('${PAL}', 'pal@example.com');`)
    const pal = () =>
      JSON.parse(as(GARY, `select coalesce(jsonb_agg(m), '[]') from public.admin_members() m;`)).find(
        (m: { email: string }) => m.email === 'pal@example.com',
      )
    expect(pal().signed_up_at).toBeNull()
    admin(`update auth.users set email_confirmed_at = now() where id = '${PAL}';`)
    expect(pal().signed_up_at).toBeTruthy()
  })
})

describe.skipIf(!enabled)('cloud database: friends', () => {
  const PAL = '33333333-3333-3333-3333-333333333333'
  type Friend = { friend_id: string; display_name: string | null; status: string; incoming: boolean; i_share: string; they_share: string | null; index_info: { index?: number; rounds: number; entries?: unknown[] } | null }
  const list = (uid: string): Friend[] => JSON.parse(as(uid, `select coalesce(jsonb_agg(f), '[]') from public.friend_list() f;`))
  const friendRounds = (uid: string, friend: string): { id: string }[] =>
    JSON.parse(as(uid, `select coalesce(jsonb_agg(r), '[]') from public.friend_rounds('${friend}') r;`))
  const snapshot = (uid: string, index: number) =>
    as(
      uid,
      `insert into public.index_snapshots (sg_index, rounds, last_round_date, entries) values (${index}, 5, '2026-12-01', '[{"gross": 90}]')
       on conflict (owner_id) do update set sg_index = excluded.sg_index;`,
    )

  it('keeps friendships and snapshots private to their functions', () => {
    expect(fails(() => as(GARY, `select * from public.friendships;`))).toMatch(/permission denied/)
    snapshot(GARY, 18.2)
    snapshot(BUDDY, 12.4)
    expect(as(BUDDY, `select count(*) from public.index_snapshots;`)).toBe('1')
    expect(as(BUDDY, `update public.index_snapshots set sg_index = 0 where owner_id = '${GARY}' returning 1;`)).toBe('')
    expect(fails(() => as(null, `select * from public.friend_list();`))).toMatch(/permission denied/)
  })

  it('suggests golfers you invited or who invited you', () => {
    admin(`update public.allowlist set invited_by = '${GARY}' where email = 'buddy@example.com';`)
    const sugg = (uid: string) =>
      JSON.parse(as(uid, `select coalesce(jsonb_agg(s.email), '[]') from public.friend_suggestions() s;`))
    expect(sugg(GARY)).toEqual(['buddy@example.com'])
    expect(sugg(BUDDY)).toEqual(['gary@example.com'])
    expect(sugg(PAL)).toEqual([])
  })

  it('sends a request by email, which the other golfer accepts', () => {
    expect(fails(() => as(GARY, `select public.request_friend('nobody@example.com');`))).toMatch(/Invite them first/)
    expect(fails(() => as(GARY, `select public.request_friend('gary@example.com');`))).toMatch(/your own email/)
    expect(as(GARY, `select public.request_friend(' Buddy@Example.com ');`)).toBe('sent')
    expect(as(GARY, `select public.request_friend('buddy@example.com');`)).toBe('sent')
    const g = list(GARY)[0]
    expect(g).toMatchObject({ friend_id: BUDDY, display_name: 'Buddy', status: 'pending', incoming: false, they_share: null, index_info: null })
    expect(list(BUDDY)[0]).toMatchObject({ friend_id: GARY, status: 'pending', incoming: true })
    // Only the golfer who was asked can accept.
    expect(fails(() => as(GARY, `select public.respond_friend('${BUDDY}', true);`))).toMatch(/No request/)
    as(BUDDY, `select public.respond_friend('${GARY}', true);`)
    expect(list(GARY)[0]).toMatchObject({ status: 'accepted', i_share: 'index', they_share: 'index' })
  })

  it('shows Index Only by default: the number and rounds, no scorecards or rounds', () => {
    const b = list(GARY)[0].index_info!
    expect(b.index).toBe(12.4)
    expect(b.rounds).toBe(5)
    expect(b.entries).toBeUndefined()
    expect(friendRounds(GARY, BUDDY)).toEqual([])
  })

  it('adds scorecards at Index Rounds and full rounds at All Rounds, for that friend only', () => {
    as(BUDDY, `select public.set_share_level('${GARY}', 'index_rounds');`)
    expect(list(GARY)[0].index_info!.entries).toEqual([{ gross: 90 }])
    expect(friendRounds(GARY, BUDDY)).toEqual([])
    as(BUDDY, `select public.set_share_level('${GARY}', 'all_rounds');`)
    const rounds = friendRounds(GARY, BUDDY)
    expect(rounds.length).toBe(1)
    expect(JSON.parse(as(BUDDY, `select coalesce(jsonb_agg(round), '[]') from public.rounds_since(null);`))).toContainEqual(rounds[0])
    // Buddy's sharing doesn't open Gary's rounds to Buddy.
    expect(friendRounds(BUDDY, GARY)).toEqual([])
    expect(list(BUDDY)[0].index_info!.entries).toBeUndefined()
    // Nor Buddy's rounds to anyone else.
    expect(friendRounds(PAL, BUDDY)).toEqual([])
    expect(fails(() => as(BUDDY, `select public.set_share_level('${GARY}', 'everything');`))).toMatch(/Unknown sharing level/)
    expect(fails(() => as(BUDDY, `select public.set_share_level('${PAL}', 'all_rounds');`))).toMatch(/Not your friend/)
  })

  it('never lets a pending request see anything', () => {
    expect(as(PAL, `select public.request_friend('buddy@example.com');`)).toBe('sent')
    as(BUDDY, `select public.set_share_level('${PAL}', 'all_rounds');`)
    expect(friendRounds(PAL, BUDDY)).toEqual([])
    expect(list(PAL)[0].index_info).toBeNull()
    as(BUDDY, `select public.respond_friend('${PAL}', false);`)
    expect(list(PAL)).toEqual([])
  })

  it('accepts when you ask someone who already asked you', () => {
    expect(as(PAL, `select public.request_friend('gary@example.com');`)).toBe('sent')
    expect(as(GARY, `select public.request_friend('pal@example.com');`)).toBe('accepted')
    expect(list(PAL)[0].status).toBe('accepted')
  })

  it('cuts off both sides at once when either removes the friend', () => {
    as(GARY, `select public.remove_friend('${BUDDY}');`)
    expect(friendRounds(GARY, BUDDY)).toEqual([])
    expect(list(BUDDY).map((f) => f.friend_id)).toEqual([])
    expect(list(GARY).map((f) => f.friend_id)).toEqual([PAL])
  })
})

describe.skipIf(!enabled)('cloud database: course cache', () => {
  it('lets the course-lookup function (secret key) use the cache, and golfers not at all', () => {
    const asService = (sql: string) => admin(`begin; set local role service_role;\n${sql}\ncommit;`)
    asService(`insert into public.course_cache (cache_key, body) values ('search:raleigh', '{"courses":[]}')
               on conflict (cache_key) do update set body = excluded.body, fetched_at = now();`)
    asService(`insert into public.course_cache (cache_key, body) values ('search:raleigh', '{"courses":[1]}')
               on conflict (cache_key) do update set body = excluded.body, fetched_at = now();`)
    expect(asService(`select body->>'courses' from public.course_cache where cache_key = 'search:raleigh';`)).toBe('[1]')
    expect(fails(() => as(GARY, `select * from public.course_cache;`))).toMatch(/permission denied/)
  })
})

describe.skipIf(!enabled)('cloud database: playing with a group', () => {
  it('keeps the group with the round, and returns rounds without one unchanged', () => {
    const r = {
      ...buildRound001(),
      id: 'with-group',
      updatedAt: '2026-12-20T10:00:00.000Z',
      group: {
        format: 'match' as const,
        allowance: 100,
        players: [
          { id: 'me', name: 'Gary', kind: 'me' as const, index: 18.2, tee: { name: 'Blue', rating: 67.5, slope: 119, par: 71 } },
          { id: 'g1', name: 'Mike', kind: 'friend' as const, friendId: BUDDY, index: 12.4, indexRounds: 14, tee: { name: 'White', rating: 65.7, slope: 114, par: 71 } },
          { id: 'g2', name: 'Sam', kind: 'guest' as const, index: -1.2, tee: { name: 'Other', rating: 70.1, slope: 128, par: 71 } },
        ],
      },
    }
    expect(saveRound(GARY, r)).toBe('t')
    const back = (roundsSince(GARY) as { id: string }[]).find((x) => x.id === 'with-group')
    expect(back).toEqual(r)
    const plain = (roundsSince(BUDDY) as { id: string; group?: unknown }[])[0]
    expect(plain.group).toBeUndefined()
    // Editing the round without a group clears it.
    const { group: _, ...noGroup } = { ...r, updatedAt: '2026-12-20T11:00:00.000Z' }
    expect(saveRound(GARY, noGroup)).toBe('t')
    expect((roundsSince(GARY) as { id: string; group?: unknown }[]).find((x) => x.id === 'with-group')!.group).toBeUndefined()
  })
})
