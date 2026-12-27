-- ShotGrade cloud database: swapped drills (Swap This Drill on the routine).
-- Run once in the Supabase SQL editor after 0019. It is safe to run again.
--
-- swaps is the routine's own drill id and the one done instead, e.g. {"a-start-line": "a-three"}.
-- Null on plans saved before drills could be swapped.

alter table public.practice_plans add column if not exists swaps jsonb check (jsonb_typeof(swaps) = 'object');

-- Same as 0014, plus swaps.
create or replace function public.save_practice(p jsonb) returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  me uuid := auth.uid();
  pid text := p ->> 'id';
  incoming timestamptz := (p ->> 'updatedAt')::timestamptz;
  existing timestamptz;
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;

  select x.updated_at into existing from public.practice_plans x where x.owner_id = me and x.id = pid for update;
  if existing is not null and existing > incoming then
    return false;
  end if;

  insert into public.practice_plans (owner_id, id, area, pattern, runner_up_area, runner_up_pattern,
    started_at, ended_at, updated_at, swaps, synced_at)
  values (me, pid, p ->> 'area', p ->> 'pattern', p ->> 'runnerUpArea', p ->> 'runnerUpPattern',
    (p ->> 'startedAt')::timestamptz, (p ->> 'endedAt')::timestamptz, incoming, p -> 'swaps', now())
  on conflict (owner_id, id) do update set
    area = excluded.area, pattern = excluded.pattern, runner_up_area = excluded.runner_up_area,
    runner_up_pattern = excluded.runner_up_pattern, started_at = excluded.started_at,
    ended_at = excluded.ended_at, updated_at = excluded.updated_at,
    -- An app version from before swaps leaves the key out; that mustn't clear them.
    swaps = coalesce(excluded.swaps, practice_plans.swaps), synced_at = now();

  delete from public.practice_plan_rounds where owner_id = me and plan_id = pid;
  insert into public.practice_plan_rounds (owner_id, plan_id, round_id, seq)
  select me, pid, r, ord::smallint
  from jsonb_array_elements_text(p -> 'baselineRoundIds') with ordinality as x(r, ord);

  delete from public.practice_sessions where owner_id = me and plan_id = pid;
  insert into public.practice_sessions (owner_id, plan_id, id, practiced_at, minutes)
  select me, pid, s ->> 'id', (s ->> 'at')::timestamptz, (s ->> 'minutes')::smallint
  from jsonb_array_elements(p -> 'sessions') s;

  return true;
end;
$$;

create or replace function public.practice_since(since timestamptz) returns table (plan jsonb, synced_at timestamptz)
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
      'id', p.id,
      'startedAt', public.iso(p.started_at),
      'updatedAt', public.iso(p.updated_at),
      'endedAt', public.iso(p.ended_at),
      'area', p.area,
      'pattern', p.pattern,
      'runnerUpArea', p.runner_up_area,
      'runnerUpPattern', p.runner_up_pattern,
      'baselineRoundIds', (
        select coalesce(jsonb_agg(r.round_id order by r.seq), '[]'::jsonb)
        from public.practice_plan_rounds r where r.owner_id = p.owner_id and r.plan_id = p.id),
      'sessions', (
        select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'at', public.iso(s.practiced_at), 'minutes', s.minutes)
          order by s.practiced_at), '[]'::jsonb)
        from public.practice_sessions s where s.owner_id = p.owner_id and s.plan_id = p.id))
      || case when p.swaps is null then '{}'::jsonb else jsonb_build_object('swaps', p.swaps) end,
    p.synced_at
  from public.practice_plans p
  where p.owner_id = auth.uid() and (since is null or p.synced_at > since)
  order by p.synced_at
$$;
