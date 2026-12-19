-- ShotGrade cloud database, phase 1: invite-only accounts and owner-only round storage.
-- Run once in the Supabase SQL editor (or with `supabase db push`).
--
-- Design: normalized tables (rounds -> round_holes -> hole_events, course_snapshots -> snapshot_holes).
-- Every table carries owner_id and every primary key starts with it, so:
--   * row-level security is a simple indexed match on owner_id = auth.uid(), with no joins;
--   * app ids such as 'round-001' or 'preset-rga-blue' can repeat across golfers without colliding.
-- The app writes a whole round at a time through save_round(), which runs as the signed-in user
-- (security invoker), so the same owner-only rules apply to it.

-- ---------------------------------------------------------------------------
-- Profiles and the invite allowlist
-- ---------------------------------------------------------------------------

create table public.allowlist (
  email       text primary key check (email = lower(email)),
  is_admin    boolean not null default false,
  invited_by  uuid,
  invited_at  timestamptz not null default now(),
  note        text
);

create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         text not null,
  display_name  text,
  is_admin      boolean not null default false,
  created_at    timestamptz not null default now()
);

alter table public.allowlist
  add constraint allowlist_invited_by_fkey foreign key (invited_by) references public.profiles (id) on delete set null;

-- True when the signed-in user is an admin. Security definer so policies on profiles
-- can call it without recursing into their own row-level security.
create function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false)
$$;

-- Auth hook: runs before Supabase Auth creates a user. Rejects any email not on the allowlist.
-- Enable it in Dashboard > Authentication > Hooks > "Before User Created" > Postgres > this function.
create function public.hook_before_user_created(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  em text := lower(event -> 'user' ->> 'email');
begin
  if em is not null and exists (select 1 from public.allowlist a where a.email = em) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'ShotGrade is invite-only. Ask the person who invited you to add this email.'));
end;
$$;
revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;

-- Create the profile when the account is created, copying admin status from the allowlist.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, is_admin)
  values (
    new.id,
    lower(new.email),
    coalesce((select a.is_admin from public.allowlist a where a.email = lower(new.email)), false)
  );
  return new;
end;
$$;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.allowlist enable row level security;
alter table public.profiles  enable row level security;

create policy allowlist_admin_all on public.allowlist
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy profiles_read on public.profiles
  for select to authenticated using (id = (select auth.uid()) or public.is_admin());
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- A golfer may change their display name, never their own admin flag or email.
revoke update on public.profiles from authenticated;
grant update (display_name) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Courses
-- ---------------------------------------------------------------------------

create table public.course_snapshots (
  owner_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  id          text not null,
  name        text not null,
  tee         text not null,
  rating      numeric(4,1),
  slope       integer,
  yards       integer,
  source      text not null check (source in ('manual', 'preset', 'golfcourseapi')),
  source_id   text,
  version     integer not null default 1,
  updated_at  timestamptz not null default now(),
  primary key (owner_id, id)
);

create table public.snapshot_holes (
  owner_id      uuid not null default auth.uid(),
  snapshot_id   text not null,
  hole_number   smallint not null check (hole_number between 1 and 18),
  par           smallint not null check (par between 3 and 6),
  yards         integer,
  stroke_index  smallint check (stroke_index between 1 and 18),
  primary key (owner_id, snapshot_id, hole_number),
  foreign key (owner_id, snapshot_id) references public.course_snapshots (owner_id, id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Rounds
-- ---------------------------------------------------------------------------

create table public.rounds (
  owner_id            uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  id                  text not null,
  course_snapshot_id  text not null,
  date                date not null,
  hole_count          smallint not null check (hole_count in (9, 18)),
  status              text not null check (status in ('in_progress', 'complete')),
  current_hole        smallint not null,
  rubric_version      text not null,
  temperature         text,
  wind                text,
  notes               text,
  created_at          timestamptz not null,
  updated_at          timestamptz not null,           -- when the golfer last changed it (device clock)
  synced_at           timestamptz not null default now(), -- when the server last stored it (sync cursor)
  deleted_at          timestamptz,                    -- soft delete, so deletions reach other devices
  primary key (owner_id, id),
  foreign key (owner_id, course_snapshot_id) references public.course_snapshots (owner_id, id)
);
create index rounds_owner_synced on public.rounds (owner_id, synced_at);
create index rounds_owner_date on public.rounds (owner_id, date desc);

create table public.round_holes (
  owner_id     uuid not null default auth.uid(),
  round_id     text not null,
  hole_number  smallint not null check (hole_number between 1 and 18),
  par          smallint not null check (par between 3 and 6),
  fairway      text not null check (fairway in ('yes', 'no', 'unknown', 'na')),
  gir          text not null check (gir in ('yes', 'no', 'unknown')),
  completed    boolean not null default false,
  primary key (owner_id, round_id, hole_number),
  foreign key (owner_id, round_id) references public.rounds (owner_id, id) on delete cascade
);

create table public.hole_events (
  owner_id         uuid not null default auth.uid(),
  round_id         text not null,
  hole_number      smallint not null,
  id               text not null,
  seq              smallint not null,
  kind             text not null check (kind in ('shot', 'penalty')),
  category         text check (category in ('T', 'A', 'S', 'R', 'P')),
  grade            text check (grade in ('A', 'B', 'C', 'D')),
  miss             text check (miss in ('L', 'R', 'S', 'O', 'F', 'T', 'X', 'M', 'U')),
  penalty_strokes  smallint check (penalty_strokes > 0),
  at               timestamptz not null,
  primary key (owner_id, round_id, id),
  unique (owner_id, round_id, hole_number, seq),
  foreign key (owner_id, round_id, hole_number)
    references public.round_holes (owner_id, round_id, hole_number) on delete cascade,
  -- A shot has a category and grade; a penalty has strokes and is never graded.
  check (
    (kind = 'shot' and category is not null and grade is not null and penalty_strokes is null)
    or (kind = 'penalty' and penalty_strokes is not null and category is null and grade is null and miss is null)
  )
);

-- ---------------------------------------------------------------------------
-- Owner-only security on every golf table
-- ---------------------------------------------------------------------------

alter table public.course_snapshots enable row level security;
alter table public.snapshot_holes   enable row level security;
alter table public.rounds           enable row level security;
alter table public.round_holes      enable row level security;
alter table public.hole_events      enable row level security;

create policy owner_all on public.course_snapshots for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_all on public.snapshot_holes for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_all on public.rounds for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_all on public.round_holes for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy owner_all on public.hole_events for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- Signed-out visitors get nothing at all.
revoke all on public.allowlist, public.profiles, public.course_snapshots, public.snapshot_holes,
  public.rounds, public.round_holes, public.hole_events from anon;

-- ---------------------------------------------------------------------------
-- Whole-round save and load (the app's only way in and out)
-- ---------------------------------------------------------------------------

-- ISO 8601 in UTC with milliseconds, exactly as JavaScript's toISOString() writes it.
create function public.iso(t timestamptz) returns text
language sql immutable set search_path = ''
as $$ select to_char(t at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;

-- Store one course snapshot (the app's CourseSnapshot object) for the signed-in golfer.
create function public.save_course(c jsonb) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  insert into public.course_snapshots as cs (owner_id, id, name, tee, rating, slope, yards, source, source_id, version, updated_at)
  values (me, c ->> 'id', c ->> 'name', c ->> 'tee', (c ->> 'rating')::numeric, (c ->> 'slope')::int,
          (c ->> 'yards')::int, c ->> 'source', c ->> 'sourceId', coalesce((c ->> 'version')::int, 1), now())
  on conflict (owner_id, id) do update set
    name = excluded.name, tee = excluded.tee, rating = excluded.rating, slope = excluded.slope,
    yards = excluded.yards, source = excluded.source, source_id = excluded.source_id,
    version = excluded.version, updated_at = now();
  delete from public.snapshot_holes where owner_id = me and snapshot_id = c ->> 'id';
  insert into public.snapshot_holes (owner_id, snapshot_id, hole_number, par, yards, stroke_index)
  select me, c ->> 'id', (h ->> 'number')::smallint, (h ->> 'par')::smallint, (h ->> 'yards')::int,
         (h ->> 'strokeIndex')::smallint
  from jsonb_array_elements(c -> 'holes') h;
end;
$$;

-- Store one whole round (the app's Round object) in a single transaction.
-- Newest edit wins: if the server already has a newer copy (by updatedAt), nothing changes
-- and the function returns false, so the app knows to download the newer copy instead.
create function public.save_round(r jsonb) returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  me uuid := auth.uid();
  rid text := r ->> 'id';
  incoming timestamptz := (r ->> 'updatedAt')::timestamptz;
  existing timestamptz;
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;

  select x.updated_at into existing from public.rounds x where x.owner_id = me and x.id = rid for update;
  if existing is not null and existing > incoming then
    return false;
  end if;

  perform public.save_course(r -> 'course');

  insert into public.rounds as x (owner_id, id, course_snapshot_id, date, hole_count, status, current_hole,
    rubric_version, temperature, wind, notes, created_at, updated_at, synced_at, deleted_at)
  values (me, rid, r -> 'course' ->> 'id', (r ->> 'date')::date, (r ->> 'holeCount')::smallint, r ->> 'status',
    (r ->> 'currentHole')::smallint, r ->> 'rubricVersion', r -> 'conditions' ->> 'temperature',
    r -> 'conditions' ->> 'wind', r -> 'conditions' ->> 'notes', (r ->> 'createdAt')::timestamptz, incoming,
    now(), null)
  on conflict (owner_id, id) do update set
    course_snapshot_id = excluded.course_snapshot_id, date = excluded.date, hole_count = excluded.hole_count,
    status = excluded.status, current_hole = excluded.current_hole, rubric_version = excluded.rubric_version,
    temperature = excluded.temperature, wind = excluded.wind, notes = excluded.notes,
    created_at = excluded.created_at, updated_at = excluded.updated_at, synced_at = now(), deleted_at = null;

  -- Replace the round's holes and events (about 110 rows for 18 holes).
  delete from public.round_holes where owner_id = me and round_id = rid;

  insert into public.round_holes (owner_id, round_id, hole_number, par, fairway, gir, completed)
  select me, rid, (h ->> 'number')::smallint, (h ->> 'par')::smallint, h ->> 'fairway', h ->> 'gir',
         coalesce((h ->> 'completed')::boolean, false)
  from jsonb_array_elements(r -> 'holes') h;

  insert into public.hole_events (owner_id, round_id, hole_number, id, seq, kind, category, grade, miss,
    penalty_strokes, at)
  select me, rid, (h ->> 'number')::smallint, e ->> 'id', e_ord::smallint, e ->> 'kind',
         e ->> 'category', e ->> 'grade', e ->> 'miss', (e ->> 'strokes')::smallint, (e ->> 'at')::timestamptz
  from jsonb_array_elements(r -> 'holes') h,
       jsonb_array_elements(h -> 'events') with ordinality as ev(e, e_ord);

  return true;
end;
$$;

-- Soft-delete one round, so the deletion reaches the golfer's other devices.
create function public.delete_round(round_id text) returns void
language sql security invoker set search_path = ''
as $$
  update public.rounds set deleted_at = now(), synced_at = now()
  where owner_id = auth.uid() and id = round_id;
$$;

-- Rebuild a course snapshot as the app's CourseSnapshot object.
create function public.course_json(owner uuid, snapshot text) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', c.id, 'name', c.name, 'tee', c.tee, 'rating', c.rating, 'slope', c.slope, 'yards', c.yards,
    'source', c.source, 'sourceId', c.source_id, 'version', c.version,
    'holes', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                'number', h.hole_number, 'par', h.par, 'yards', h.yards, 'strokeIndex', h.stroke_index))
              order by h.hole_number), '[]'::jsonb)
              from public.snapshot_holes h where h.owner_id = c.owner_id and h.snapshot_id = c.id)))
  from public.course_snapshots c where c.owner_id = owner and c.id = snapshot
$$;

-- Rounds the signed-in golfer stored or deleted after a given time, rebuilt as the app's Round objects.
-- Deleted rounds come back as {id, deleted: true}. Pass null to get everything.
create function public.rounds_since(since timestamptz) returns table (round jsonb, synced_at timestamptz)
language sql stable security invoker set search_path = ''
as $$
  select
    case when r.deleted_at is not null then jsonb_build_object('id', r.id, 'deleted', true)
    else jsonb_strip_nulls(jsonb_build_object(
      'id', r.id,
      'createdAt', public.iso(r.created_at),
      'updatedAt', public.iso(r.updated_at),
      'date', to_char(r.date, 'YYYY-MM-DD'),
      'course', public.course_json(r.owner_id, r.course_snapshot_id),
      'holeCount', r.hole_count,
      'conditions', nullif(jsonb_strip_nulls(jsonb_build_object(
        'temperature', r.temperature, 'wind', r.wind, 'notes', r.notes)), '{}'::jsonb),
      'rubricVersion', r.rubric_version,
      'status', r.status,
      'currentHole', r.current_hole))
      || jsonb_build_object('holes', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'number', h.hole_number,
          'par', h.par,
          'events', (
            select coalesce(jsonb_agg(
              case when e.kind = 'shot' then jsonb_build_object(
                'kind', 'shot', 'id', e.id, 'category', e.category, 'grade', e.grade, 'miss', e.miss,
                'at', public.iso(e.at))
              else jsonb_build_object('kind', 'penalty', 'id', e.id, 'strokes', e.penalty_strokes,
                'at', public.iso(e.at)) end
              order by e.seq), '[]'::jsonb)
            from public.hole_events e
            where e.owner_id = h.owner_id and e.round_id = h.round_id and e.hole_number = h.hole_number),
          'fairway', h.fairway,
          'gir', h.gir,
          'completed', h.completed) order by h.hole_number), '[]'::jsonb)
        from public.round_holes h where h.owner_id = r.owner_id and h.round_id = r.id))
    end,
    r.synced_at
  from public.rounds r
  where r.owner_id = auth.uid() and (since is null or r.synced_at > since)
  order by r.synced_at
$$;

-- ---------------------------------------------------------------------------
-- One row per shot, for your own SQL. Runs with the reader's rights, so it is owner-only too.
-- ---------------------------------------------------------------------------

create view public.shot_view with (security_invoker = true) as
select
  e.owner_id, r.id as round_id, r.date, c.name as course, c.tee, r.status,
  h.hole_number, h.par, h.fairway, h.gir,
  e.seq, e.kind, e.category, e.grade, e.miss, e.penalty_strokes, e.at
from public.hole_events e
join public.round_holes h on h.owner_id = e.owner_id and h.round_id = e.round_id and h.hole_number = e.hole_number
join public.rounds r on r.owner_id = e.owner_id and r.id = e.round_id
join public.course_snapshots c on c.owner_id = r.owner_id and c.id = r.course_snapshot_id
where r.deleted_at is null;

revoke all on public.shot_view from anon;
