-- ShotGrade cloud database, phase 2: download saved courses to a golfer's other devices.
-- Run once in the Supabase SQL editor after 0001.

create index if not exists course_snapshots_owner_updated on public.course_snapshots (owner_id, updated_at);

-- Course snapshots the signed-in golfer stored after a given time, as the app's CourseSnapshot objects.
-- Pass null to get everything.
create function public.courses_since(since timestamptz) returns table (course jsonb, updated_at timestamptz)
language sql stable security invoker set search_path = ''
as $$
  select public.course_json(c.owner_id, c.id), c.updated_at
  from public.course_snapshots c
  where c.owner_id = auth.uid() and (since is null or c.updated_at > since)
  order by c.updated_at
$$;
