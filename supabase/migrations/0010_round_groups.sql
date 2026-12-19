-- ShotGrade cloud database: keep a round's group (who you played with, for strokes) in the cloud.
-- Run once in the Supabase SQL editor after 0009.
--
-- The group is small and only ever read with its round, so it is stored as one jsonb value on the
-- round: the format, the handicap allowance, and each golfer's name, index and tee on the day.
-- Strokes are computed in the app from it, never stored.

alter table public.rounds add column if not exists round_group jsonb;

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
    rubric_version, temperature, wind, notes, created_at, updated_at, synced_at, deleted_at, round_group)
  values (me, rid, r -> 'course' ->> 'id', (r ->> 'date')::date, (r ->> 'holeCount')::smallint, r ->> 'status',
    (r ->> 'currentHole')::smallint, r ->> 'rubricVersion', r -> 'conditions' ->> 'temperature',
    r -> 'conditions' ->> 'wind', r -> 'conditions' ->> 'notes', (r ->> 'createdAt')::timestamptz, incoming,
    now(), null, r -> 'group')
  on conflict (owner_id, id) do update set
    course_snapshot_id = excluded.course_snapshot_id, date = excluded.date, hole_count = excluded.hole_count,
    status = excluded.status, current_hole = excluded.current_hole, rubric_version = excluded.rubric_version,
    temperature = excluded.temperature, wind = excluded.wind, notes = excluded.notes,
    created_at = excluded.created_at, updated_at = excluded.updated_at, synced_at = now(), deleted_at = null,
    round_group = excluded.round_group;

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
