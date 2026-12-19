-- ShotGrade cloud database: explicit table rights for signed-in golfers.
-- Newer Supabase projects don't grant the API roles access to new public tables automatically,
-- so grant exactly what the app needs. Row-level security still limits every row to its owner.

grant usage on schema public to authenticated;

grant select, insert, update, delete on
  public.course_snapshots, public.snapshot_holes, public.rounds, public.round_holes, public.hole_events
  to authenticated;

grant select, insert, update, delete on public.allowlist to authenticated; -- admin-only by policy
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant select on public.shot_view to authenticated;

grant execute on function
  public.is_admin(), public.iso(timestamptz), public.save_course(jsonb), public.save_round(jsonb),
  public.delete_round(text), public.course_json(uuid, text), public.rounds_since(timestamptz),
  public.courses_since(timestamptz)
  to authenticated;
