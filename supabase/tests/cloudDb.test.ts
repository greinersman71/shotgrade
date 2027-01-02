// Tests for the Supabase schema in supabase/migrations, run against a throwaway local Postgres.
// Skipped in the normal test run; `npm run test:db` starts the database and runs them.
import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { buildRound001 } from '../../src/domain/round001'
import { addPenalty, addShot, createRound } from '../../src/domain/roundOps'
import { DRILLS } from '../../src/domain/drills'
import { changeScore, deleteScore, newScore, type DrillScore } from '../../src/domain/drillScores'
import { addSession, endPlan, startPlan, swapInPlan, type PracticePlan } from '../../src/domain/practice'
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

  it('erases a deleted round, leaving only a marker so the deletion can reach other devices', () => {
    as(GARY, `select public.delete_round('round-001');`)
    const out = roundsSince(GARY) as { id: string; deleted?: boolean }[]
    expect(out.find((x) => x.id === 'round-001')).toEqual({ id: 'round-001', deleted: true })
    expect(as(GARY, `select count(*) from public.shot_view where round_id = 'round-001';`)).toBe('0')
    const left = (t: string) => admin(`select count(*) from public.${t} where owner_id = '${GARY}' and round_id = 'round-001';`)
    expect(left('round_holes')).toBe('0')
    expect(left('hole_events')).toBe('0')
    expect(
      admin(`select string_agg(k, ',' order by k) from public.rounds r, jsonb_object_keys(jsonb_strip_nulls(to_jsonb(r))) k
             where r.owner_id = '${GARY}' and r.id = 'round-001';`),
    ).toBe('deleted_at,id,owner_id,synced_at,updated_at')
    // The buddy's round with the same id is untouched.
    expect(roundsSince(BUDDY)).toHaveLength(1)
  })

  it('brings a deleted round back whole when another device still has a newer edit to upload', () => {
    const again = { ...buildRound001(), id: 'back-again' }
    saveRound(GARY, again)
    as(GARY, `select public.delete_round('back-again');`)
    expect(saveRound(GARY, again)).toBe('t')
    expect((roundsSince(GARY) as { id: string }[]).find((x) => x.id === 'back-again')).toEqual(again)
    as(GARY, `select public.delete_round('back-again');`)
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

describe.skipIf(!enabled)('cloud database: free accounts', () => {
  type Row = { email: string; is_free: boolean; signed_up_at: string | null; invited_at: string }
  const golfer = (email: string): Row =>
    JSON.parse(as(GARY, `select coalesce(jsonb_agg(m), '[]') from public.admin_members() m;`)).find((m: Row) => m.email === email)
  const mine = (uid: string) => as(uid, `select is_free from public.profiles where id = '${uid}';`)

  it('lets an admin make an account free and undo it, which the golfer can see', () => {
    expect(golfer('buddy@example.com').is_free).toBe(false)
    as(GARY, `select public.admin_set_free(' Buddy@Example.com ', true);`)
    expect(golfer('buddy@example.com').is_free).toBe(true)
    expect(mine(BUDDY)).toBe('t')
    as(GARY, `select public.admin_set_free('buddy@example.com', false);`)
    expect(golfer('buddy@example.com').is_free).toBe(false)
    expect(mine(BUDDY)).toBe('f')
  })

  it('stops golfers from making themselves or anyone else free', () => {
    expect(fails(() => as(BUDDY, `select public.admin_set_free('buddy@example.com', true);`))).toMatch(/Only admins/)
    expect(fails(() => as(null, `select public.admin_set_free('buddy@example.com', true);`))).toMatch(/permission denied/)
    expect(fails(() => as(BUDDY, `update public.profiles set is_free = true where id = '${BUDDY}';`))).toMatch(/permission denied/)
    expect(as(BUDDY, `update public.allowlist set is_free = true returning email;`)).toBe('')
    expect(mine(BUDDY)).toBe('f')
  })

  it('carries Free from an unused invite to the account it creates', () => {
    const ID = '99999999-9999-9999-9999-999999999999'
    as(GARY, `insert into public.allowlist (email) values ('freebie@example.com');`)
    as(GARY, `select public.admin_set_free('freebie@example.com', true);`)
    expect(golfer('freebie@example.com')).toMatchObject({ is_free: true, signed_up_at: null })
    signUp(ID, 'freebie@example.com')
    expect(mine(ID)).toBe('t')
    // An account whose invite is gone is still listed, and can still be changed.
    admin(`delete from public.allowlist where email = 'freebie@example.com';`)
    expect(golfer('freebie@example.com').invited_at).toBeTruthy()
    as(GARY, `select public.admin_set_free('freebie@example.com', false);`)
    expect(mine(ID)).toBe('f')
    admin(`delete from auth.users where id = '${ID}';`)
  })

  it('says so when no golfer has that email', () => {
    expect(fails(() => as(GARY, `select public.admin_set_free('nobody@example.com', true);`))).toMatch(/No golfer with that email/)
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

describe.skipIf(!enabled)('cloud database: live matches', () => {
  const PAL = '33333333-3333-3333-3333-333333333333'
  type State = { status: string; players: { playerId: string; name: string; strokes: number; roundId?: string }[]; scores: { playerId: string; hole: number; gross: number }[] }
  const state = (uid: string, m: string): State | null => JSON.parse(as(uid, `select coalesce(public.match_state('${m}'), 'null');`))
  const setup = JSON.stringify({ course: { name: 'RGA' }, holeCount: 18, startHole: 1 })
  const post = (uid: string, m: string, scores: unknown) =>
    as(uid, `select public.post_scores('${m}', :'s'::jsonb);`, { s: JSON.stringify(scores) })
  let m = ''

  it('starts a match only with a friend', () => {
    // From the friends tests: Gary and Pal are friends; Buddy is no longer Gary's friend.
    expect(fails(() => as(GARY, `select public.create_match('${BUDDY}', :'s'::jsonb, 'r-gary', 0, 6);`, { s: setup }))).toMatch(/only start a match with a friend/)
    m = as(GARY, `select public.create_match('${PAL}', :'s'::jsonb, 'r-gary', 0, 6);`, { s: setup })
    expect(m).toMatch(/^[0-9a-f-]{36}$/)
    const s = state(PAL, m)!
    expect(s.status).toBe('invited')
    expect(s.players.map((p) => [p.playerId, p.strokes])).toEqual([[GARY, 0], [PAL, 6]])
  })

  it('shows a match to its two golfers only', () => {
    expect(state(BUDDY, m)).toBeNull()
    expect(as(BUDDY, `select count(*) from public.matches;`)).toBe('0')
    expect(as(BUDDY, `select count(*) from public.match_players;`)).toBe('0')
    expect(as(PAL, `select count(*) from public.matches;`)).toBe('1')
    expect(fails(() => as(PAL, `update public.match_players set strokes = 20;`))).toMatch(/permission denied/)
    expect(fails(() => as(PAL, `insert into public.match_scores (match_id, player_id, hole, gross) values ('${m}', '${GARY}', 1, 9);`))).toMatch(/permission denied/)
  })

  it('takes no scores until the friend accepts', () => {
    expect(fails(() => post(GARY, m, [{ hole: 1, gross: 5 }]))).toMatch(/isn't live/)
    expect(fails(() => as(GARY, `select public.respond_match('${m}', true, 'r-x');`))).toMatch(/No open invite/)
    as(PAL, `select public.respond_match('${m}', true, 'r-pal');`)
    expect(state(GARY, m)!.status).toBe('active')
    expect(JSON.parse(as(GARY, `select coalesce(jsonb_agg(x), '[]') from public.my_matches() x;`))).toHaveLength(1)
  })

  it('keeps each golfer’s own scores, and re-sending is harmless', () => {
    post(GARY, m, [{ hole: 1, gross: 5 }, { hole: 2, gross: 4 }])
    post(GARY, m, [{ hole: 1, gross: 5 }, { hole: 2, gross: 4 }])
    post(PAL, m, [{ hole: 1, gross: 6 }])
    post(GARY, m, [{ hole: 2, gross: 6 }])
    const s = state(PAL, m)!
    expect(s.scores.map((x) => [x.playerId === GARY ? 'g' : 'p', x.hole, x.gross])).toEqual([['g', 1, 5], ['p', 1, 6], ['g', 2, 6]].sort((a, b) => (a[1] as number) - (b[1] as number)))
    // A reopened hole clears its score.
    post(GARY, m, [{ hole: 2, gross: null }])
    expect(state(GARY, m)!.scores.filter((x) => x.playerId === GARY).map((x) => x.hole)).toEqual([1])
    expect(fails(() => post(BUDDY, m, [{ hole: 1, gross: 3 }]))).toMatch(/isn't live/)
  })

  it('shares the opponent’s round for Why You Won, and only with the opponent', () => {
    const r = { ...buildRound001(), id: 'r-pal', updatedAt: '2026-12-21T10:00:00.000Z' }
    expect(saveRound(PAL, r)).toBe('t')
    expect(JSON.parse(as(GARY, `select public.match_opponent_round('${m}');`))).toEqual(r)
    expect(as(BUDDY, `select coalesce(public.match_opponent_round('${m}')::text, 'none');`)).toBe('none')
    // Pal asking gets Gary's round (not synced in this test, so nothing), never their own.
    expect(as(PAL, `select coalesce(public.match_opponent_round('${m}')::text, 'none');`)).toBe('none')
  })

  it('lets either golfer call the match off', () => {
    as(PAL, `select public.cancel_match('${m}');`)
    expect(state(GARY, m)!.status).toBe('cancelled')
    expect(fails(() => post(GARY, m, [{ hole: 3, gross: 4 }]))).toMatch(/isn't live/)
    expect(fails(() => as(BUDDY, `select public.cancel_match('${m}');`))).toMatch(/Not your match/)
    expect(admin(`select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('match_scores', 'matches');`)).toBe('2')
  })
})

describe.skipIf(!enabled)('cloud database: live stroke play', () => {
  const PAL = '33333333-3333-3333-3333-333333333333'
  const ACE = '44444444-4444-4444-4444-444444444444'
  type State = { status: string; format: string; players: { playerId: string; strokes: number; acceptedAt?: string; leftAt?: string }[] }
  const state = (uid: string, m: string): State | null => JSON.parse(as(uid, `select coalesce(public.match_state('${m}'), 'null');`))
  const setup = JSON.stringify({ course: { name: 'RGA' }, holeCount: 18, startHole: 1 })
  const create = (uid: string, fmt: string, others: unknown) =>
    as(uid, `select public.create_game('${fmt}', :'s'::jsonb, 'r-host', 9, :'o'::jsonb);`, { s: setup, o: JSON.stringify(others) })
  const post = (uid: string, m: string, scores: unknown) =>
    as(uid, `select public.post_scores('${m}', :'s'::jsonb);`, { s: JSON.stringify(scores) })
  let m = ''

  it('starts stroke play with up to three friends', () => {
    admin(`insert into auth.users (id, email) values ('${ACE}', 'ace@example.com');`)
    admin(`insert into public.friendships (owner_id, friend_id, status, requested_by) values
      ('${GARY}', '${ACE}', 'accepted', '${GARY}'), ('${ACE}', '${GARY}', 'accepted', '${GARY}');`)
    expect(fails(() => create(GARY, 'stroke', [{ id: PAL, strokes: 5 }, { id: BUDDY, strokes: 3 }]))).toMatch(/only start a match with a friend/)
    expect(fails(() => create(GARY, 'match', [{ id: PAL, strokes: 5 }, { id: ACE, strokes: 3 }]))).toMatch(/Match play is one friend/)
    expect(fails(() => create(GARY, 'stroke', [{ id: PAL, strokes: 5 }, { id: PAL, strokes: 5 }]))).toMatch(/only be in the game once/)
    m = create(GARY, 'stroke', [{ id: PAL, strokes: 14 }, { id: ACE, strokes: 2 }])
    const s = state(ACE, m)!
    expect(s.format).toBe('stroke')
    expect(s.players[0].playerId).toBe(GARY)
    expect(Object.fromEntries(s.players.map((p) => [p.playerId, p.strokes]))).toEqual({ [GARY]: 9, [PAL]: 14, [ACE]: 2 })
    expect(state(BUDDY, m)).toBeNull()
  })

  it('goes live on the first accept, and a late golfer can still join', () => {
    as(PAL, `select public.respond_match('${m}', true, 'r-pal');`)
    expect(state(GARY, m)!.status).toBe('active')
    post(PAL, m, [{ hole: 1, gross: 5 }])
    expect(fails(() => post(ACE, m, [{ hole: 1, gross: 4 }]))).toMatch(/isn't live/)
    as(ACE, `select public.respond_match('${m}', true, 'r-ace');`)
    post(ACE, m, [{ hole: 1, gross: 4 }])
    expect(JSON.parse(as(GARY, `select public.match_state('${m}')`)).scores).toHaveLength(2)
  })

  it('shares each accepted golfer’s round with the others in the game', () => {
    const r = { ...buildRound001(), id: 'r-ace', updatedAt: '2026-12-21T10:00:00.000Z' }
    expect(saveRound(ACE, r)).toBe('t')
    expect(JSON.parse(as(PAL, `select public.match_player_round('${m}', '${ACE}');`))).toEqual(r)
    expect(as(BUDDY, `select coalesce(public.match_player_round('${m}', '${ACE}')::text, 'none');`)).toBe('none')
    expect(as(ACE, `select coalesce(public.match_player_round('${m}', '${ACE}')::text, 'none');`)).toBe('none')
  })

  it('lets a golfer leave while the rest play on; the host ends it for everyone', () => {
    as(ACE, `select public.cancel_match('${m}');`)
    let s = state(GARY, m)!
    expect(s.status).toBe('active')
    expect(s.players.find((p) => p.playerId === ACE)!.leftAt).toBeTruthy()
    expect(fails(() => post(ACE, m, [{ hole: 2, gross: 4 }]))).toMatch(/isn't live/)
    expect(as(ACE, `select count(*) from public.my_matches();`)).toBe('0')
    post(PAL, m, [{ hole: 2, gross: 4 }])
    as(GARY, `select public.cancel_match('${m}');`)
    s = state(PAL, m)!
    expect(s.status).toBe('cancelled')
  })

  it('calls the game off when every friend declines', () => {
    const g = create(GARY, 'stroke', [{ id: PAL, strokes: 1 }, { id: ACE, strokes: 2 }])
    as(PAL, `select public.respond_match('${g}', false, null);`)
    expect(state(GARY, g)!.status).toBe('invited')
    as(ACE, `select public.respond_match('${g}', false, null);`)
    expect(state(GARY, g)!.status).toBe('cancelled')
  })
})

describe.skipIf(!enabled)('cloud database: practice', () => {
  const ACE = '44444444-4444-4444-4444-444444444444'
  const plan = addSession(
    startPlan({ area: 'P', pattern: 'lag', runnerUpArea: null, runnerUpPattern: null }, ['r2', 'r1', 'gone'], new Date('2026-12-28T12:00:00.123Z')),
    30,
    new Date('2026-12-28T13:00:00.456Z'),
  )
  const save = (uid: string | null, p: PracticePlan) => as(uid, `select public.save_practice(:'p'::jsonb);`, { p: JSON.stringify(p) })
  const since = (uid: string) => JSON.parse(as(uid, `select coalesce(jsonb_agg(plan), '[]') from public.practice_since(null);`))

  it('returns a plan exactly as the app saved it, and the newest copy wins', () => {
    expect(save(ACE, plan)).toBe('t')
    expect(since(ACE)).toEqual([plan])
    const ended = endPlan(plan, new Date('2026-12-30T12:00:00Z'))
    expect(save(ACE, ended)).toBe('t')
    expect(save(ACE, plan)).toBe('f')
    expect(since(ACE)).toEqual([ended])
  })

  it('keeps swapped drills, even when an app from before swaps saves the plan', () => {
    const swapped = swapInPlan({ ...plan, id: 'swap-plan' }, 'p-past', 'p-read', new Date('2026-12-30T12:00:00Z'))
    save(ACE, swapped)
    const stored = () => since(ACE).find((p: PracticePlan) => p.id === 'swap-plan')
    expect(stored()).toEqual(swapped)
    const { swaps: _none, ...old } = addSession(swapped, 30, new Date('2026-12-30T13:00:00Z'))
    save(ACE, old)
    expect(stored()).toEqual({ ...old, swaps: swapped.swaps })
    const back = swapInPlan(swapped, 'p-past', 'p-past', new Date('2026-12-30T14:00:00Z'))
    save(ACE, back)
    expect(stored().swaps).toEqual({})
  })

  it('keeps practice private, even from admins and friends', () => {
    expect(since(GARY)).toEqual([])
    expect(as(GARY, `select count(*) from public.practice_sessions;`)).toBe('0')
    expect(fails(() => save(null, plan))).toMatch(/permission denied/)
  })
})

describe.skipIf(!enabled)('cloud database: drill scores', () => {
  const ACE = '44444444-4444-4444-4444-444444444444'
  const score = newScore(DRILLS['a-edges'], 10, 'plan-gone', null, new Date('2026-12-28T13:00:00.456Z'))
  const save = (uid: string | null, s: DrillScore) => as(uid, `select public.save_drill_score(:'s'::jsonb);`, { s: JSON.stringify(s) })
  const since = (uid: string) => JSON.parse(as(uid, `select coalesce(jsonb_agg(score), '[]') from public.drill_scores_since(null);`))

  it('returns a score exactly as the app saved it, and the newest copy wins, deletions included', () => {
    expect(save(ACE, score)).toBe('t')
    expect(since(ACE)).toEqual([score])
    const fixed = changeScore(score, 11, new Date('2026-12-28T13:05:00Z'))
    expect(save(ACE, fixed)).toBe('t')
    expect(save(ACE, score)).toBe('f')
    expect(since(ACE)).toEqual([fixed])
    const gone = deleteScore(fixed, new Date('2026-12-28T13:06:00Z'))
    expect(save(ACE, gone)).toBe('t')
    expect(since(ACE)).toEqual([gone])
  })

  it('keeps scores private, and turns away one that makes no sense', () => {
    expect(since(GARY)).toEqual([])
    expect(as(GARY, `select count(*) from public.drill_scores;`)).toBe('0')
    expect(fails(() => save(null, score))).toMatch(/permission denied/)
    expect(fails(() => save(ACE, { ...score, id: 'x', score: -1 }))).toMatch(/check constraint/)
  })
})

describe.skipIf(!enabled)('cloud database: feedback limits', () => {
  const ACE = '44444444-4444-4444-4444-444444444444'
  const claim = (uid: string | null) => as(uid, `select email from public.claim_feedback_send();`)

  it('says who is sending, and stops each golfer after 5 in 24 hours', () => {
    for (let i = 0; i < 5; i++) expect(claim(BUDDY)).toBe('buddy@example.com')
    expect(claim(BUDDY)).toBe('')
    expect(claim(ACE)).not.toBe('')
    admin(`update public.feedback_sends set sent_at = now() - interval '25 hours' where owner_id = '${BUDDY}';`)
    expect(claim(BUDDY)).toBe('buddy@example.com')
  })

  it('stops everyone at 40 in 24 hours, so sign-in codes still have room', () => {
    admin(`insert into public.feedback_sends (owner_id) select '${BUDDY}' from generate_series(1, 38);`)
    expect(claim(GARY)).toBe('')
    admin(`delete from public.feedback_sends where owner_id = '${BUDDY}';`)
    expect(claim(GARY)).toBe('gary@example.com')
  })

  it('needs a sign-in, and golfers cannot touch the send log', () => {
    expect(fails(() => claim(null))).toMatch(/permission denied/)
    expect(fails(() => as(BUDDY, `delete from public.feedback_sends;`))).toMatch(/permission denied/)
  })
})

describe.skipIf(!enabled)('cloud database: starting on hole 10', () => {
  const PAL = '33333333-3333-3333-3333-333333333333'
  const game = (holeCount: number) =>
    as(GARY, `select public.create_game('match', '{"holeCount": ${holeCount}, "startHole": 1, "allowance": 100}', 'r-ten', 0, '[{"id": "${PAL}", "strokes": 0}]');`)
  const move = (uid: string, m: string, to: number) => as(uid, `select public.set_match_start('${m}', ${to});`)
  const setup = (m: string) => JSON.parse(as(PAL, `select public.match_state('${m}') -> 'setup';`))

  it('keeps the starting hole with the round', () => {
    const r = { ...buildRound001(), id: 'from-ten', startHole: 10 as const, updatedAt: '2027-01-02T10:00:00.000Z' }
    expect(saveRound(GARY, r)).toBe('t')
    const back = () => (roundsSince(GARY) as Round[]).find((x) => x.id === 'from-ten')
    expect(back()).toEqual(r)
    expect(JSON.parse(admin(`select public.round_json('${GARY}', 'from-ten');`))).toEqual(r)
    const { startHole: _, ...one } = { ...r, updatedAt: '2027-01-02T11:00:00.000Z' }
    expect(saveRound(GARY, one)).toBe('t')
    expect(back()).toEqual(one)
  })

  it('lets only the host move the group, until someone finishes a hole', () => {
    const m = game(18)
    expect(fails(() => move(PAL, m, 10))).toMatch(/Only the golfer who set up/)
    expect(fails(() => move(GARY, m, 5))).toMatch(/hole 1 or 10/)
    move(GARY, m, 10)
    expect(setup(m)).toEqual({ holeCount: 18, startHole: 10, allowance: 100 })
    as(PAL, `select public.respond_match('${m}', true, 'r-pal');`)
    move(GARY, m, 1)
    move(GARY, m, 10)
    as(PAL, `select public.post_scores('${m}', '[{"hole": 10, "gross": 4}]');`)
    expect(fails(() => move(GARY, m, 1))).toMatch(/already finished a hole/)
    expect(setup(m).startHole).toBe(10)
    as(GARY, `select public.cancel_match('${m}');`)
    expect(fails(() => move(GARY, game(9), 10))).toMatch(/18-hole game/)
    expect(fails(() => admin(`set role anon; select public.set_match_start('${m}', 1);`))).toMatch(/permission denied/)
  })
})

describe.skipIf(!enabled)('cloud database: sign-in and match privacy', () => {
  const PAL = '33333333-3333-3333-3333-333333333333'
  const seen = (m: string) => as(PAL, `select coalesce(public.match_opponent_round('${m}') ->> 'id', 'none');`)
  const start = () => as(GARY, `select public.create_game('match', '{}', 'round-shared', 0, '[{"id": "${PAL}", "strokes": 0}]');`)

  it('never keeps a password, at sign-up or later', () => {
    const id = '55555555-5555-5555-5555-555555555555'
    admin(`insert into auth.users (id, email, encrypted_password) values ('${id}', 'pw@example.com', 'hash');`)
    expect(admin(`select encrypted_password = '' from auth.users where id = '${id}';`)).toBe('t')
    admin(`update auth.users set encrypted_password = 'hash' where id = '${id}';`)
    expect(admin(`select encrypted_password = '' from auth.users where id = '${id}';`)).toBe('t')
    admin(`delete from auth.users where id = '${id}';`)
  })

  it('shares the host’s round only once the golfer accepts', () => {
    expect(saveRound(GARY, { ...buildRound001(), id: 'round-shared' })).toBe('t')
    const declined = start()
    expect(seen(declined)).toBe('none')
    as(PAL, `select public.respond_match('${declined}', false, null);`)
    expect(seen(declined)).toBe('none')
    const accepted = start()
    as(PAL, `select public.respond_match('${accepted}', true, 'r-pal');`)
    expect(seen(accepted)).toBe('round-shared')
  })
})

describe.skipIf(!enabled)('cloud database: delete my account', () => {
  const PAL = '33333333-3333-3333-3333-333333333333'
  const ACE = '44444444-4444-4444-4444-444444444444'
  const owned = (id: string) =>
    admin(`select (select count(*) from public.profiles where id = '${id}')
      + (select count(*) from public.rounds where owner_id = '${id}')
      + (select count(*) from public.round_holes where owner_id = '${id}')
      + (select count(*) from public.hole_events where owner_id = '${id}')
      + (select count(*) from public.course_snapshots where owner_id = '${id}')
      + (select count(*) from public.snapshot_holes where owner_id = '${id}')
      + (select count(*) from public.practice_plans where owner_id = '${id}')
      + (select count(*) from public.practice_sessions where owner_id = '${id}')
      + (select count(*) from public.drill_scores where owner_id = '${id}')
      + (select count(*) from public.feedback_sends where owner_id = '${id}')
      + (select count(*) from public.friendships where owner_id = '${id}' or friend_id = '${id}')
      + (select count(*) from public.index_snapshots where owner_id = '${id}')
      + (select count(*) from public.match_players where player_id = '${id}')
      + (select count(*) from public.match_scores where player_id = '${id}');`)

  it('refuses admins, so the invite list always keeps one', () => {
    expect(fails(() => as(GARY, `select public.prepare_account_deletion();`))).toMatch(/Admins can't delete/)
    expect(fails(() => as(null, `select public.prepare_account_deletion();`))).toMatch(/permission denied/)
    expect(admin(`select count(*) from public.allowlist where email = 'gary@example.com';`)).toBe('1')
  })

  it('takes the golfer off the allowlist, then deleting the sign-in removes all of their data', () => {
    admin(`insert into public.allowlist (email, invited_by) values ('ace@example.com', '${GARY}');`)
    // Ace has a synced round, friends and live-game scores from the tests above.
    expect(Number(owned(ACE))).toBeGreaterThan(5)
    const garyBefore = owned(GARY)
    expect(as(ACE, `select public.prepare_account_deletion();`)).toBe(ACE)
    expect(admin(`select count(*) from public.allowlist where email = 'ace@example.com';`)).toBe('0')
    expect(JSON.parse(hook('ace@example.com')).error.http_code).toBe(403)
    // What the Edge Function's auth.admin.deleteUser does.
    admin(`delete from auth.users where id = '${ACE}';`)
    expect(owned(ACE)).toBe('0')
    // Everyone else keeps their own data; only their friendship with Ace is gone.
    expect(Number(owned(GARY))).toBe(Number(garyBefore) - 2)
    expect(Number(owned(PAL))).toBeGreaterThan(0)
  })
})

describe.skipIf(!enabled)('card link', () => {
  const join = (code: string, email: string, uid: string | null = null) =>
    as(uid, `select public.join_with_card(:'c', :'e');`, { c: code, e: email })
  const link = () => JSON.parse(as(GARY, `select row_to_json(l) from public.admin_card_link() l;`))
  const FAN = '77777777-7777-7777-7777-777777777777'

  it('is made, seen and changed only by an admin', () => {
    for (const fn of ['admin_card_link()', 'admin_new_card_link()', 'admin_set_card_link(true)']) {
      expect(fails(() => as(BUDDY, `select public.${fn};`))).toMatch(/Only admins/)
      expect(fails(() => as(null, `select public.${fn};`))).toMatch(/permission denied/)
    }
    for (const uid of [GARY, BUDDY, null])
      expect(fails(() => as(uid, `select * from public.invite_cards;`))).toMatch(/permission denied/)
    as(GARY, `select public.admin_new_card_link();`)
    expect(link()).toMatchObject({ is_on: true, joined: 0, last_day: 0, daily_limit: 25 })
    expect(link().code).toMatch(/^[a-hjkmnp-z2-9]{10}$/)
  })

  it('lets a signed-out golfer with the code sign up, and nobody without it', () => {
    expect(join('wrongcode2', 'fan@example.com')).toBe('off')
    expect(JSON.parse(hook('fan@example.com')).error.http_code).toBe(403)
    expect(join(link().code, 'not an email')).toBe('bad_email')
    expect(join(link().code, ' Fan@Example.com ')).toBe('ok')
    expect(JSON.parse(hook('fan@example.com'))).toEqual({})
    signUp(FAN, 'fan@example.com')
    // A regular account, and no inviter, so the golfer is never shown an admin's email.
    expect(admin(`select is_admin or is_free from public.profiles where id = '${FAN}';`)).toBe('f')
    expect(as(FAN, `select count(*) from public.friend_suggestions();`)).toBe('0')
    expect(link()).toMatchObject({ joined: 1, last_day: 1 })
  })

  it('changes nothing for a golfer who is already in', () => {
    const before = admin(`select row_to_json(a) from public.allowlist a where email = 'gary@example.com';`)
    expect(join(link().code, 'gary@example.com')).toBe('ok')
    expect(admin(`select row_to_json(a) from public.allowlist a where email = 'gary@example.com';`)).toBe(before)
    expect(link().last_day).toBe(1)
  })

  it('stops new golfers at the daily limit, even if invites are removed', () => {
    const { code } = link()
    admin(`select public.join_with_card('${code}', 'n' || n || '@example.com') from generate_series(1, 24) n;`)
    expect(join(code, 'late@example.com')).toBe('full')
    admin(`delete from public.allowlist where email like 'n%@example.com' and card_id is not null;`)
    expect(join(code, 'late@example.com')).toBe('full')
    expect(join(code, 'fan@example.com')).toBe('ok')
    admin(`update public.invite_card_uses set used_at = now() - interval '25 hours';`)
    expect(join(code, 'late@example.com')).toBe('ok')
  })

  it('turns off and on, and a replaced link is dead for good', () => {
    const old = link().code
    as(GARY, `select public.admin_set_card_link(false);`)
    expect(join(old, 'off@example.com')).toBe('off')
    as(GARY, `select public.admin_set_card_link(true);`)
    expect(join(old, 'off@example.com')).toBe('ok')
    as(GARY, `select public.admin_new_card_link();`)
    expect(link().code).not.toBe(old)
    as(GARY, `select public.admin_set_card_link(false); select public.admin_set_card_link(true);`)
    expect(join(old, 'older@example.com')).toBe('off')
    expect(join(link().code, 'older@example.com')).toBe('ok')
  })
})
