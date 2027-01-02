-- ShotGrade cloud database: sign up by scanning a ShotGrade card.
-- Run once in the Supabase SQL editor after 0021.
--
-- The QR code on a card opens https://shotgradegolf.com/#/c/<code>. Anyone with a working code can add
-- their own email to the invite list, then sign in with an emailed code as usual. Everyone else still
-- needs an invite: the invite-only hook (0001) is unchanged.
--
-- The code is made here and never appears in this repository, which is public. An admin makes the link,
-- copies it and turns it off in Settings > Golfers.

create table public.invite_cards (
  id          bigint generated always as identity primary key,
  code        text not null unique,
  is_on       boolean not null default true,
  created_at  timestamptz not null default now()
);

-- When each new email was added by a card. Only the time is kept, so removing an invite or deleting an
-- account doesn't give back a place in the daily limit.
create table public.invite_card_uses (
  card_id  bigint not null references public.invite_cards (id) on delete cascade,
  used_at  timestamptz not null default now()
);
create index invite_card_uses_used on public.invite_card_uses (used_at);

-- No policies and no grants: only the functions below touch these tables.
alter table public.invite_cards enable row level security;
alter table public.invite_card_uses enable row level security;
revoke all on public.invite_cards, public.invite_card_uses from anon, authenticated;

-- Which card an invite came from, if any.
alter table public.allowlist add column card_id bigint references public.invite_cards (id) on delete set null;

-- New emails all cards together can add in 24 hours. Sign-in codes share a daily email allowance, so a
-- link that gets passed around can't use it up.
create function public.card_daily_limit() returns integer
language sql immutable set search_path = ''
as $$ select 25 $$;
revoke execute on function public.card_daily_limit() from public, anon, authenticated;

-- Called signed out, from the page a card opens. Returns 'ok' (ask for a sign-in code next), 'off'
-- (unknown code, or the link is turned off), 'full' (daily limit reached) or 'bad_email'.
create function public.join_with_card(card_code text, member_email text) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  em text := lower(btrim(member_email));
  card bigint;
begin
  select c.id into card from public.invite_cards c where c.code = lower(btrim(card_code)) and c.is_on;
  if card is null then return 'off'; end if;
  if em is null or char_length(em) > 254 or em !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    return 'bad_email';
  end if;

  -- One at a time, so sign-ups made at the same moment can't slip past the limit.
  perform pg_advisory_xact_lock(hashtext('shotgrade.card'));
  -- Already invited or signed up: nothing to add, and they just sign in.
  if exists (select 1 from public.allowlist a where a.email = em) then return 'ok'; end if;
  if (select count(*) from public.invite_card_uses u where u.used_at > now() - interval '24 hours')
     >= public.card_daily_limit() then
    return 'full';
  end if;

  -- No invited_by: whoever invited a golfer shows up, with their email, as that golfer's suggested friend.
  insert into public.allowlist (email, invited_by, note, card_id) values (em, null, 'From a card', card);
  insert into public.invite_card_uses (card_id) values (card);
  return 'ok';
end;
$$;
revoke execute on function public.join_with_card(text, text) from public;
grant usage on schema public to anon;
grant execute on function public.join_with_card(text, text) to anon, authenticated;

-- For admins only: the current link (the newest one), or no rows if none has been made.
create function public.admin_card_link()
returns table (code text, is_on boolean, created_at timestamptz, joined integer, last_day integer, daily_limit integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can see the card link' using errcode = '42501';
  end if;
  return query
    select c.code, c.is_on, c.created_at,
           -- Joined means they typed a sign-in code, as on the Golfers list.
           (select count(*)::int from public.allowlist a
              join public.profiles p on p.email = a.email
              join auth.users u on u.id = p.id
            where a.card_id = c.id and u.email_confirmed_at is not null),
           (select count(*)::int from public.invite_card_uses u where u.used_at > now() - interval '24 hours'),
           public.card_daily_limit()
    from public.invite_cards c
    order by c.id desc
    limit 1;
end;
$$;

-- For admins only: make a new link. Any earlier link stops working for good.
create function public.admin_new_card_link() returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  letters constant text := 'abcdefghjkmnpqrstuvwxyz23456789'; -- no i, l, o, 0 or 1
  -- Bytes 6 and 8 of a random uuid hold its version, so skip them. The rest are strongly random.
  raw constant bytea := uuid_send(gen_random_uuid());
  picks constant integer[] := array[0, 1, 2, 3, 4, 5, 9, 10, 11, 12];
  made text := '';
  i integer;
begin
  if not public.is_admin() then
    raise exception 'Only admins can make a card link' using errcode = '42501';
  end if;
  foreach i in array picks loop
    made := made || substr(letters, 1 + get_byte(raw, i) % 31, 1);
  end loop;
  update public.invite_cards c set is_on = false where c.is_on;
  insert into public.invite_cards (code) values (made);
end;
$$;

-- For admins only: turn the current link off, or back on. Golfers who already joined aren't affected.
create function public.admin_set_card_link(turn_on boolean) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can change the card link' using errcode = '42501';
  end if;
  update public.invite_cards c set is_on = coalesce(turn_on, false)
  where c.id = (select max(x.id) from public.invite_cards x);
end;
$$;

revoke execute on function
  public.admin_card_link(), public.admin_new_card_link(), public.admin_set_card_link(boolean)
  from public, anon;
grant execute on function
  public.admin_card_link(), public.admin_new_card_link(), public.admin_set_card_link(boolean)
  to authenticated;
