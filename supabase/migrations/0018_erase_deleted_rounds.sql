-- ShotGrade cloud database: deleting a round really erases it. Run once in the Supabase SQL editor
-- after 0017.
--
-- Until now a deleted round was only hidden: its holes, shots and notes stayed in the database.
-- Now they are erased. What stays is an empty marker (the round's random id and when it was
-- last changed and deleted), which is what tells the golfer's other devices to drop it too.
--
-- This also erases the contents of rounds that golfers deleted before this update. That can't be undone.

alter table public.rounds
  alter column course_snapshot_id drop not null,
  alter column date drop not null,
  alter column hole_count drop not null,
  alter column status drop not null,
  alter column current_hole drop not null,
  alter column rubric_version drop not null,
  alter column created_at drop not null;

-- Holes go first; their shots go with them by cascade.
delete from public.round_holes h
using public.rounds r
where r.owner_id = h.owner_id and r.id = h.round_id and r.deleted_at is not null;

update public.rounds set
  course_snapshot_id = null, date = null, hole_count = null, status = null, current_hole = null,
  rubric_version = null, temperature = null, wind = null, notes = null, round_group = null, created_at = null
where deleted_at is not null;

-- A round is either complete or an empty marker, never something in between.
alter table public.rounds add constraint rounds_kept_or_erased check (
  case when deleted_at is null
    then num_nulls(course_snapshot_id, date, hole_count, status, current_hole, rubric_version, created_at) = 0
    else num_nonnulls(course_snapshot_id, date, hole_count, status, current_hole, rubric_version, created_at,
                      temperature, wind, notes, round_group) = 0
  end);

-- Erase one round, leaving the marker. Same name and rights as before, so the app doesn't change.
create or replace function public.delete_round(round_id text) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  delete from public.round_holes h where h.owner_id = auth.uid() and h.round_id = delete_round.round_id;
  update public.rounds r set
    course_snapshot_id = null, date = null, hole_count = null, status = null, current_hole = null,
    rubric_version = null, temperature = null, wind = null, notes = null, round_group = null, created_at = null,
    deleted_at = now(), synced_at = now()
  where r.owner_id = auth.uid() and r.id = delete_round.round_id;
end;
$$;
