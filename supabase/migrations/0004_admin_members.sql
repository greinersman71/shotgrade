-- ShotGrade cloud database, phase 3: the in-app invite screen.
-- Run once in the Supabase SQL editor after 0003.

-- Invites record who sent them.
alter table public.allowlist alter column invited_by set default auth.uid();

-- For admins only: every invite with whether that golfer has signed up, how many rounds they
-- have stored and when they last synced. Counts and dates only; never their scores or shots.
create function public.admin_members()
returns table (email text, is_admin boolean, invited_at timestamptz, note text,
               signed_up_at timestamptz, rounds integer, last_synced_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can see members' using errcode = '42501';
  end if;
  return query
    select a.email, a.is_admin, a.invited_at, a.note, p.created_at,
           (select count(*)::int from public.rounds r where r.owner_id = p.id and r.deleted_at is null),
           (select max(r.synced_at) from public.rounds r where r.owner_id = p.id)
    from public.allowlist a
    left join public.profiles p on p.email = a.email
    order by p.created_at is null desc, a.invited_at desc;
end;
$$;
revoke execute on function public.admin_members() from public, anon;
grant execute on function public.admin_members() to authenticated;
