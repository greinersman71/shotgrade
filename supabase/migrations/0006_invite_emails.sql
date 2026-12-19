-- ShotGrade cloud database: invites sent by email (the invite-golfer Edge Function).
-- Run once in the Supabase SQL editor after 0005.

-- Sending an Invite email creates the golfer's account (and profile) right away, before they
-- ever sign in. So "signed up" now means the golfer has typed a sign-in code at least once
-- (auth.users.email_confirmed_at), not merely that a profile exists.
create or replace function public.admin_members()
returns table (email text, is_admin boolean, invited_at timestamptz, note text,
               signed_up_at timestamptz, rounds integer, last_synced_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can see members' using errcode = '42501';
  end if;
  return query
    select a.email, a.is_admin, a.invited_at, a.note, u.email_confirmed_at,
           (select count(*)::int from public.rounds r where r.owner_id = p.id and r.deleted_at is null),
           (select max(r.synced_at) from public.rounds r where r.owner_id = p.id)
    from public.allowlist a
    left join public.profiles p on p.email = a.email
    left join auth.users u on u.id = p.id
    order by u.email_confirmed_at is null desc, a.invited_at desc;
end;
$$;
revoke execute on function public.admin_members() from public, anon;
grant execute on function public.admin_members() to authenticated;
