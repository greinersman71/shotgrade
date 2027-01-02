-- ShotGrade cloud database: rounds that start on hole 10.
-- Run once in the Supabase SQL editor after 0020, before merging the pull request.
--
--   * A round remembers that it started on 10 (start_hole), so every phone shows 10-18, then 1-9.
--     Rounds that start on hole 1 leave it empty, and nothing changes for rounds already saved.
--   * In a live game the host can move the whole group between 1 and 10 until someone finishes a hole.
--
-- save_round, rounds_since and round_json are the same as in 0010 plus start_hole.

alter table public.rounds add column if not exists start_hole smallint check (start_hole = 10);

create or replace function public.save_round(r jsonb) returns boolean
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
    rubric_version, temperature, wind, notes, created_at, updated_at, synced_at, deleted_at, round_group, start_hole)
  values (me, rid, r -> 'course' ->> 'id', (r ->> 'date')::date, (r ->> 'holeCount')::smallint, r ->> 'status',
    (r ->> 'currentHole')::smallint, r ->> 'rubricVersion', r -> 'conditions' ->> 'temperature',
    r -> 'conditions' ->> 'wind', r -> 'conditions' ->> 'notes', (r ->> 'createdAt')::timestamptz, incoming,
    now(), null, r -> 'group', (r ->> 'startHole')::smallint)
  on conflict (owner_id, id) do update set
    course_snapshot_id = excluded.course_snapshot_id, date = excluded.date, hole_count = excluded.hole_count,
    status = excluded.status, current_hole = excluded.current_hole, rubric_version = excluded.rubric_version,
    temperature = excluded.temperature, wind = excluded.wind, notes = excluded.notes,
    created_at = excluded.created_at, updated_at = excluded.updated_at, synced_at = now(), deleted_at = null,
    round_group = excluded.round_group, start_hole = excluded.start_hole;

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

create or replace function public.rounds_since(since timestamptz) returns table (round jsonb, synced_at timestamptz)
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
      'startHole', r.start_hole,
      'conditions', nullif(jsonb_strip_nulls(jsonb_build_object(
        'temperature', r.temperature, 'wind', r.wind, 'notes', r.notes)), '{}'::jsonb),
      'rubricVersion', r.rubric_version,
      'status', r.status,
      'currentHole', r.current_hole,
      'group', r.round_group))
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

create or replace function public.round_json(owner uuid, rid text) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
      'id', r.id,
      'createdAt', public.iso(r.created_at),
      'updatedAt', public.iso(r.updated_at),
      'date', to_char(r.date, 'YYYY-MM-DD'),
      'course', public.course_json(r.owner_id, r.course_snapshot_id),
      'holeCount', r.hole_count,
      'startHole', r.start_hole,
      'conditions', nullif(jsonb_strip_nulls(jsonb_build_object(
        'temperature', r.temperature, 'wind', r.wind, 'notes', r.notes)), '{}'::jsonb),
      'rubricVersion', r.rubric_version,
      'status', r.status,
      'currentHole', r.current_hole,
      'group', r.round_group))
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
  from public.rounds r
  where r.owner_id = owner and r.id = rid and r.deleted_at is null
$$;

-- The host moves the group's starting hole. The other phones hear about it the same way as any other
-- change to the game.
create or replace function public.set_match_start(m uuid, start_hole integer) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  game public.matches;
begin
  select * into game from public.matches x where x.id = m and x.created_by = auth.uid() for update;
  if not found then raise exception 'Only the golfer who set up the game can change the starting hole.' using errcode = '42501'; end if;
  if start_hole is null or start_hole not in (1, 10) or (game.setup ->> 'holeCount') is distinct from '18' then
    raise exception 'An 18-hole game starts on hole 1 or 10.' using errcode = '22023';
  end if;
  if game.status = 'cancelled' then raise exception 'That game was called off.' using errcode = '22023'; end if;
  if exists (select 1 from public.match_scores s where s.match_id = m) then
    raise exception 'Someone has already finished a hole, so the starting hole is set.' using errcode = '22023';
  end if;
  update public.matches x set setup = jsonb_set(x.setup, '{startHole}', to_jsonb(start_hole)), updated_at = now() where x.id = m;
end;
$$;

revoke execute on function public.set_match_start(uuid, integer) from public, anon;
grant execute on function public.set_match_start(uuid, integer) to authenticated;
