-- ShotGrade cloud database: golfers' display names.
-- Run once in the Supabase SQL editor after 0005.

-- Golfers set their own name in Settings > Account (the update grant on display_name is in 0001/0003).
-- Keep it short and never just spaces; blank means "no name".
alter table public.profiles
  add constraint profiles_display_name_check
  check (display_name is null or (char_length(display_name) <= 40 and btrim(display_name) <> ''));

-- The invite screen also shows each signed-up golfer's name. The return type changes, so recreate it.
drop function public.admin_members();
create function public.admin_members()
returns table (email text, is_admin boolean, invited_at timestamptz, note text,
               signed_up_at timestamptz, rounds integer, last_synced_at timestamptz,
               display_name text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can see members' using errcode = '42501';
  end if;
  return query
    select a.email, a.is_admin, a.invited_at, a.note, p.created_at,
           (select count(*)::int from public.rounds r where r.owner_id = p.id and r.deleted_at is null),
           (select max(r.synced_at) from public.rounds r where r.owner_id = p.id),
           p.display_name
    from public.allowlist a
    left join public.profiles p on p.email = a.email
    order by p.created_at is null desc, a.invited_at desc;
end;
$$;
revoke execute on function public.admin_members() from public, anon;
grant execute on function public.admin_members() to authenticated;
