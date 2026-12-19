-- ShotGrade cloud database: let the course-lookup Edge Function use its cache.
-- Run once in the Supabase SQL editor. It doesn't depend on 0008, so it can run before or after it.
--
-- course-lookup reads and writes public.course_cache with the project's secret key (the
-- service_role database role). Like authenticated (see 0003), service_role gets no rights on new
-- tables in newer Supabase projects, so every cache read and write failed and each search spent a
-- GolfCourseAPI call. Golfers still get no rights on this table.
grant usage on schema public to service_role;
grant select, insert, update on public.course_cache to service_role;
