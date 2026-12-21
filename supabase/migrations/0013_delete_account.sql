-- ShotGrade cloud database: Delete My Account (Settings > Account). Run once in the Supabase SQL
-- editor after 0012.
--
-- How a deletion works (the delete-account Edge Function):
--   1. The function calls prepare_account_deletion() as the signed-in golfer. It takes the golfer's
--      email off the invite allowlist, so a deleted account can't quietly sign up again.
--   2. The function then deletes the Supabase Auth user. Every ShotGrade table hangs off the
--      golfer's profile with ON DELETE CASCADE (profile -> courses, rounds, holes, shots, friends
--      both ways, index snapshot, live games they host or play in), so that one delete removes
--      all of their data in a single step.
--
-- Admins can't delete themselves in the app, so the invite list is never left without an admin.
-- Golfers this golfer invited keep their accounts (allowlist.invited_by is simply cleared).

create function public.prepare_account_deletion() returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if public.is_admin() then
    raise exception 'Admins can''t delete their own account in the app' using errcode = '42501';
  end if;
  delete from public.allowlist a
  using public.profiles p
  where p.id = me and a.email = p.email;
  return me;
end;
$$;
revoke execute on function public.prepare_account_deletion() from public, anon;
grant execute on function public.prepare_account_deletion() to authenticated;
