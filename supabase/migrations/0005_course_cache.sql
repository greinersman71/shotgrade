-- ShotGrade cloud database: shared cache for course lookups.
-- Run once in the Supabase SQL editor after 0004.
--
-- The course-lookup Edge Function keeps the GolfCourseAPI key on the server and saves every
-- answer here, so one golfer's search also serves everyone else and the free plan's 35 calls a
-- day go much further. Only the function (using the project's secret key) reads or writes it:
-- golfers get no rights at all, so nobody can read the table or plant fake course data.
create table public.course_cache (
  cache_key  text primary key,
  body       jsonb not null,
  fetched_at timestamptz not null default now()
);
alter table public.course_cache enable row level security;
revoke all on table public.course_cache from public, anon, authenticated;
