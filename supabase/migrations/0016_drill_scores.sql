-- ShotGrade cloud database: drill scores (Log Score on the Practice screens).
-- Run once in the Supabase SQL editor after 0014 (and after 0015 if you have it; the order of those two doesn't matter).
--
-- Design:
--   * One row per score: 10 of 15 on a drill, on a day. The drills themselves live in the app (src/domain/drills.ts).
--   * plan_id and session_id say what it was practiced for, and are empty for a drill done on its own. They
--     aren't links, because a score outlives its plan and can arrive before it.
--   * Only the golfer sees their own. Friends never do.
--   * The newest edit wins, and synced_at is the download cursor. A deleted score stays as a marker, so
--     the golfer's other devices drop it too.
--   * Deleting an account removes all of it (cascade from profiles).

create table public.drill_scores (
  owner_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  id          text not null,
  drill_id    text not null,
  scored_at   timestamptz not null,
  score       smallint not null check (score between 0 and 200),
  out_of      smallint not null check (out_of between 1 and 200),
  plan_id     text,
  session_id  text,
  deleted     boolean not null default false,
  updated_at  timestamptz not null,               -- when the golfer last changed it (device clock)
  synced_at   timestamptz not null default now(), -- when the server last stored it (sync cursor)
  primary key (owner_id, id)
);
create index drill_scores_owner_synced on public.drill_scores (owner_id, synced_at);

alter table public.drill_scores enable row level security;
create policy owner_all on public.drill_scores for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

revoke all on public.drill_scores from anon;
grant select, insert, update, delete on public.drill_scores to authenticated;

-- Store one score (the app's DrillScore object).
-- Returns false, changing nothing, when the server already has a newer copy.
create function public.save_drill_score(s jsonb) returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;

  insert into public.drill_scores as x (owner_id, id, drill_id, scored_at, score, out_of, plan_id, session_id,
    deleted, updated_at, synced_at)
  values (me, s ->> 'id', s ->> 'drillId', (s ->> 'at')::timestamptz, (s ->> 'score')::smallint,
    (s ->> 'outOf')::smallint, s ->> 'planId', s ->> 'sessionId', (s ->> 'deleted')::boolean,
    (s ->> 'updatedAt')::timestamptz, now())
  on conflict (owner_id, id) do update set
    drill_id = excluded.drill_id, scored_at = excluded.scored_at, score = excluded.score, out_of = excluded.out_of,
    plan_id = excluded.plan_id, session_id = excluded.session_id, deleted = excluded.deleted,
    updated_at = excluded.updated_at, synced_at = now()
  where x.updated_at <= excluded.updated_at;

  return found;
end;
$$;

-- Scores the signed-in golfer stored after a given time, rebuilt as the app's DrillScore objects.
create function public.drill_scores_since(since timestamptz) returns table (score jsonb, synced_at timestamptz)
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
      'id', d.id,
      'drillId', d.drill_id,
      'at', public.iso(d.scored_at),
      'score', d.score,
      'outOf', d.out_of,
      'planId', d.plan_id,
      'sessionId', d.session_id,
      'deleted', d.deleted,
      'updatedAt', public.iso(d.updated_at)),
    d.synced_at
  from public.drill_scores d
  where d.owner_id = auth.uid() and (since is null or d.synced_at > since)
  order by d.synced_at
$$;

revoke execute on function public.save_drill_score(jsonb), public.drill_scores_since(timestamptz) from public, anon;
grant execute on function public.save_drill_score(jsonb), public.drill_scores_since(timestamptz) to authenticated;
