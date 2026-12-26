-- ShotGrade cloud database: free accounts, and the Golfers screen that manages them.
-- Run once in the Supabase SQL editor after 0018.

-- An account an admin has made free never has to pay. The invite carries the choice until the golfer
-- signs up; after that the profile holds it.
alter table public.allowlist add column is_free boolean not null default false;
-- Golfers can read their own flag but not change it: 0001 and 0003 let them update display_name only.
alter table public.profiles  add column is_free boolean not null default false;

-- Create the profile when the account is created, copying admin and free status from the allowlist.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, is_admin, is_free)
  select new.id, lower(new.email), coalesce(a.is_admin, false), coalesce(a.is_free, false)
  from (select 1) one
  left join public.allowlist a on a.email = lower(new.email);
  return new;
end;
$$;

-- For admins only: make a golfer's account free, or put it back to a regular one. Works for an invite
-- that hasn't been used yet as well as for a signed-up golfer.
create function public.admin_set_free(member_email text, free boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  em text := lower(btrim(member_email));
  invited boolean;
begin
  if not public.is_admin() then
    raise exception 'Only admins can change who is free' using errcode = '42501';
  end if;
  if free is null then
    raise exception 'Say whether the account is free' using errcode = '22004';
  end if;
  update public.allowlist a set is_free = free where a.email = em;
  invited := found;
  update public.profiles p set is_free = free where p.email = em;
  if not invited and not found then
    raise exception 'No golfer with that email' using errcode = 'P0002';
  end if;
end;
$$;
revoke execute on function public.admin_set_free(text, boolean) from public, anon;
grant execute on function public.admin_set_free(text, boolean) to authenticated;

-- The Golfers screen lists everyone: unused invites and every account, invited or not. The return
-- type changes, so recreate it.
drop function public.admin_members();
create function public.admin_members()
returns table (email text, is_admin boolean, invited_at timestamptz, note text,
               signed_up_at timestamptz, rounds integer, last_synced_at timestamptz,
               display_name text, is_free boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can see members' using errcode = '42501';
  end if;
  return query
    -- Same as 0006: "signed up" means the golfer has typed a sign-in code at least once.
    select coalesce(p.email, a.email), coalesce(p.is_admin, a.is_admin), coalesce(a.invited_at, p.created_at),
           a.note, u.email_confirmed_at,
           (select count(*)::int from public.rounds r where r.owner_id = p.id and r.deleted_at is null),
           (select max(r.synced_at) from public.rounds r where r.owner_id = p.id),
           p.display_name, coalesce(p.is_free, a.is_free)
    from public.allowlist a
    full join public.profiles p on p.email = a.email
    left join auth.users u on u.id = p.id
    order by u.email_confirmed_at is null desc, coalesce(a.invited_at, p.created_at) desc;
end;
$$;
revoke execute on function public.admin_members() from public, anon;
grant execute on function public.admin_members() to authenticated;
