-- ShotGrade cloud database: practice plans and the practice log (the Practice screen).
-- Run once in the Supabase SQL editor after 0013.
--
-- Design:
--   * practice_plans is one row per focus the golfer has worked on; practice_plan_rounds lists the
--     rounds it was built from; practice_sessions is one row each time they did the routine.
--   * Only the golfer sees their own. Friends never do.
--   * Same rules as rounds: the newest edit wins, and synced_at is the download cursor.
--   * Deleting an account removes all of it (cascade from profiles).

create table public.practice_plans (
  owner_id           uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  id                 text not null,
  area               text not null check (area in ('T', 'A', 'S', 'P')),
  pattern            text not null check (pattern in ('lag', 'short', 'long', 'direction', 'contact', 'decision', 'general')),
  runner_up_area     text check (runner_up_area in ('T', 'A', 'S', 'P')),
  runner_up_pattern  text check (runner_up_pattern in ('lag', 'short', 'long', 'direction', 'contact', 'decision', 'general')),
  started_at         timestamptz not null,
  ended_at           timestamptz,
  updated_at         timestamptz not null,               -- when the golfer last changed it (device clock)
  synced_at          timestamptz not null default now(), -- when the server last stored it (sync cursor)
  primary key (owner_id, id)
);
create index practice_plans_owner_synced on public.practice_plans (owner_id, synced_at);

create table public.practice_plan_rounds (
  owner_id  uuid not null default auth.uid(),
  plan_id   text not null,
  round_id  text not null,   -- no link to rounds: the round may be deleted later
  seq       smallint not null,
  primary key (owner_id, plan_id, round_id),
  foreign key (owner_id, plan_id) references public.practice_plans (owner_id, id) on delete cascade
);

create table public.practice_sessions (
  owner_id      uuid not null default auth.uid(),
  plan_id       text not null,
  id            text not null,
  practiced_at  timestamptz not null,
  minutes       smallint not null check (minutes in (30, 60)),
  primary key (owner_id, plan_id, id),
  foreign key (owner_id, plan_id) references public.practice_plans (owner_id, id) on delete cascade
);

alter table public.practice_plans       enable row level security;
alter table public.practice_plan_rounds enable row level security;
alter table public.practice_sessions    enable row level security;

create policy owner_all on public.practice_plans for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_all on public.practice_plan_rounds for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_all on public.practice_sessions for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

revoke all on public.practice_plans, public.practice_plan_rounds, public.practice_sessions from anon;
grant select, insert, update, delete on
  public.practice_plans, public.practice_plan_rounds, public.practice_sessions to authenticated;

-- Store one plan (the app's PracticePlan object) with its rounds and sessions.
-- Returns false, changing nothing, when the server already has a newer copy.
create function public.save_practice(p jsonb) returns boolean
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
    started_at, ended_at, updated_at, synced_at)
  values (me, pid, p ->> 'area', p ->> 'pattern', p ->> 'runnerUpArea', p ->> 'runnerUpPattern',
    (p ->> 'startedAt')::timestamptz, (p ->> 'endedAt')::timestamptz, incoming, now())
  on conflict (owner_id, id) do update set
    area = excluded.area, pattern = excluded.pattern, runner_up_area = excluded.runner_up_area,
    runner_up_pattern = excluded.runner_up_pattern, started_at = excluded.started_at,
    ended_at = excluded.ended_at, updated_at = excluded.updated_at, synced_at = now();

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

-- Plans the signed-in golfer stored after a given time, rebuilt as the app's PracticePlan objects.
create function public.practice_since(since timestamptz) returns table (plan jsonb, synced_at timestamptz)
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
        from public.practice_sessions s where s.owner_id = p.owner_id and s.plan_id = p.id)),
    p.synced_at
  from public.practice_plans p
  where p.owner_id = auth.uid() and (since is null or p.synced_at > since)
  order by p.synced_at
$$;

revoke execute on function public.save_practice(jsonb), public.practice_since(timestamptz) from public, anon;
grant execute on function public.save_practice(jsonb), public.practice_since(timestamptz) to authenticated;
