-- ShotGrade cloud database: friends (phase 1 of the friends, matches and games plan).
-- Run once in the Supabase SQL editor after 0007.
--
-- Design:
--   * A friendship is two rows, one per direction. The row (owner_id = A, friend_id = B) holds what
--     A shares with B, so each golfer owns their own sharing level.
--   * Sharing levels: 'index' (index only), 'index_rounds' (plus the rounds behind the index),
--     'all_rounds' (plus every finished round with its shot grades).
--   * The index is computed in the app. Each golfer's app saves a small snapshot of it (the number,
--     how many rounds stand behind it, and the scorecard rows of the last 20 rounds) so friends can
--     see it without being handed every round.
--   * Golfers never read friendships or another golfer's rows directly. Everything goes through the
--     functions below, which check the friendship and sharing level on every call. The owner-only
--     policies on the golf tables stay exactly as they were.

create table public.friendships (
  owner_id      uuid not null references public.profiles (id) on delete cascade,
  friend_id     uuid not null references public.profiles (id) on delete cascade,
  status        text not null default 'pending' check (status in ('pending', 'accepted')),
  share_level   text not null default 'index' check (share_level in ('index', 'index_rounds', 'all_rounds')),
  requested_by  uuid not null references public.profiles (id) on delete cascade,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (owner_id, friend_id),
  check (owner_id <> friend_id)
);
create index friendships_friend on public.friendships (friend_id);

alter table public.friendships enable row level security;
-- No policies and no grants: only the security-definer functions below touch this table.
revoke all on public.friendships from anon, authenticated;

create table public.index_snapshots (
  owner_id         uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  sg_index         numeric(4,1),            -- null until there are 3 rounds
  rounds           integer not null default 0 check (rounds >= 0), -- rounds behind the index (max 20)
  last_round_date  date,
  entries          jsonb not null default '[]'::jsonb, -- scorecard rows of the last 20 rounds
  computed_at      timestamptz not null default now()
);

alter table public.index_snapshots enable row level security;
create policy owner_all on public.index_snapshots for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke all on public.index_snapshots from anon;
grant select, insert, update, delete on public.index_snapshots to authenticated;

-- How much a level shows, for comparisons.
create function public.share_rank(level text) returns integer
language sql immutable set search_path = ''
as $$ select case level when 'index' then 1 when 'index_rounds' then 2 when 'all_rounds' then 3 else 0 end $$;

-- What the golfer `owner` shares with the golfer `viewer`: 0 when they are not accepted friends.
create function public.shared_rank(owner uuid, viewer uuid) returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce((select public.share_rank(f.share_level) from public.friendships f
                   where f.owner_id = owner and f.friend_id = viewer and f.status = 'accepted'), 0)
$$;
revoke execute on function public.shared_rank(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Requests
-- ---------------------------------------------------------------------------

-- Ask a golfer to be friends, by email. Returns 'sent', or 'accepted' when they had already asked you.
create function public.request_friend(friend_email text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  them uuid;
  existing public.friendships;
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  select p.id into them from public.profiles p where p.email = lower(btrim(friend_email));
  if them is null then
    raise exception 'No ShotGrade golfer has that email yet. Invite them first, or check the spelling.' using errcode = 'P0002';
  end if;
  if them = me then raise exception 'That''s your own email.' using errcode = '22023'; end if;

  select * into existing from public.friendships f where f.owner_id = me and f.friend_id = them;
  if found then
    if existing.status = 'accepted' then return 'already'; end if;
    if existing.requested_by = me then return 'sent'; end if;
    -- They asked first, so asking back accepts.
    update public.friendships set status = 'accepted', updated_at = now()
    where (owner_id = me and friend_id = them) or (owner_id = them and friend_id = me);
    return 'accepted';
  end if;

  insert into public.friendships (owner_id, friend_id, requested_by) values (me, them, me), (them, me, me);
  return 'sent';
end;
$$;

-- Accept or decline a request someone sent you.
create function public.respond_friend(friend uuid, accept boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if not exists (select 1 from public.friendships f
                 where f.owner_id = me and f.friend_id = friend and f.status = 'pending' and f.requested_by = friend) then
    raise exception 'No request from that golfer.' using errcode = 'P0002';
  end if;
  if accept then
    update public.friendships set status = 'accepted', updated_at = now()
    where (owner_id = me and friend_id = friend) or (owner_id = friend and friend_id = me);
  else
    delete from public.friendships
    where (owner_id = me and friend_id = friend) or (owner_id = friend and friend_id = me);
  end if;
end;
$$;

-- Remove a friend, or cancel a request you sent. Both sides lose access at once.
create function public.remove_friend(friend uuid) returns void
language sql security definer set search_path = ''
as $$
  delete from public.friendships
  where (owner_id = auth.uid() and friend_id = friend) or (owner_id = friend and friend_id = auth.uid());
$$;

-- Change what you share with one friend.
create function public.set_share_level(friend uuid, level text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if public.share_rank(level) = 0 then raise exception 'Unknown sharing level' using errcode = '22023'; end if;
  update public.friendships set share_level = level, updated_at = now()
  where owner_id = auth.uid() and friend_id = friend;
  if not found then raise exception 'Not your friend.' using errcode = 'P0002'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reading
-- ---------------------------------------------------------------------------

-- Your friends and requests. `index` is the friend's index snapshot as they share it with you:
-- the number and rounds behind it for 'index', plus the scorecard rows for 'index_rounds' and up.
create function public.friend_list()
returns table (friend_id uuid, display_name text, email text, status text, incoming boolean,
               i_share text, they_share text, index_info jsonb)
language sql stable security definer set search_path = ''
as $$
  select
    mine.friend_id, p.display_name, p.email, mine.status,
    mine.status = 'pending' and mine.requested_by <> mine.owner_id,
    mine.share_level,
    case when mine.status = 'accepted' then theirs.share_level end,
    case when mine.status = 'accepted' and s.owner_id is not null then
      jsonb_strip_nulls(jsonb_build_object(
        'index', s.sg_index, 'rounds', s.rounds,
        'lastRoundDate', to_char(s.last_round_date, 'YYYY-MM-DD'),
        'computedAt', public.iso(s.computed_at),
        'entries', case when public.share_rank(theirs.share_level) >= 2 then s.entries end))
    end
  from public.friendships mine
  join public.friendships theirs on theirs.owner_id = mine.friend_id and theirs.friend_id = mine.owner_id
  join public.profiles p on p.id = mine.friend_id
  left join public.index_snapshots s on s.owner_id = mine.friend_id
  where mine.owner_id = auth.uid()
  order by mine.status = 'accepted', lower(coalesce(p.display_name, p.email))
$$;

-- Golfers you invited or who invited you, who have signed in and aren't friends or asked yet.
create function public.friend_suggestions()
returns table (friend_id uuid, display_name text, email text)
language sql stable security definer set search_path = ''
as $$
  with me as (select p.id, p.email from public.profiles p where p.id = auth.uid())
  select p.id, p.display_name, p.email
  from public.profiles p, me
  where p.id <> me.id
    and (exists (select 1 from public.allowlist a where a.email = p.email and a.invited_by = me.id)
         or exists (select 1 from public.allowlist a where a.email = me.email and a.invited_by = p.id))
    and not exists (select 1 from public.friendships f where f.owner_id = me.id and f.friend_id = p.id)
  order by lower(coalesce(p.display_name, p.email))
$$;

-- One round as the app's Round object (same shape as rounds_since). Runs with the caller's rights;
-- the friend functions below call it after checking access.
create function public.round_json(owner uuid, rid text) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
      'id', r.id,
      'createdAt', public.iso(r.created_at),
      'updatedAt', public.iso(r.updated_at),
      'date', to_char(r.date, 'YYYY-MM-DD'),
      'course', public.course_json(r.owner_id, r.course_snapshot_id),
      'holeCount', r.hole_count,
      'conditions', nullif(jsonb_strip_nulls(jsonb_build_object(
        'temperature', r.temperature, 'wind', r.wind, 'notes', r.notes)), '{}'::jsonb),
      'rubricVersion', r.rubric_version,
      'status', r.status,
      'currentHole', r.current_hole))
    || jsonb_build_object('holes', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'number', h.hole_number,
        'par', h.par,
        'events', (
          select coalesce(jsonb_agg(
            case when e.kind = 'shot' then jsonb_build_object(
              'kind', 'shot', 'id', e.id, 'category', e.category, 'grade', e.grade, 'miss', e.miss,
              'at', public.iso(e.at))
            else jsonb_build_object('kind', 'penalty', 'id', e.id, 'strokes', e.penalty_strokes,
              'at', public.iso(e.at)) end
            order by e.seq), '[]'::jsonb)
          from public.hole_events e
          where e.owner_id = h.owner_id and e.round_id = h.round_id and e.hole_number = h.hole_number),
        'fairway', h.fairway,
        'gir', h.gir,
        'completed', h.completed) order by h.hole_number), '[]'::jsonb)
      from public.round_holes h where h.owner_id = r.owner_id and h.round_id = r.id))
  from public.rounds r
  where r.owner_id = owner and r.id = rid and r.deleted_at is null
$$;
revoke execute on function public.round_json(uuid, text) from public, anon;

-- A friend's finished rounds, newest first (up to 50), when they share All Rounds with you.
-- Returns nothing at any lower level, or when you are not friends.
create function public.friend_rounds(friend uuid) returns setof jsonb
language sql stable security definer set search_path = ''
as $$
  select public.round_json(r.owner_id, r.id)
  from public.rounds r
  where r.owner_id = friend and r.status = 'complete' and r.deleted_at is null
    and public.shared_rank(friend, auth.uid()) >= 3
  order by r.date desc, r.created_at desc
  limit 50
$$;

revoke execute on function public.request_friend(text), public.respond_friend(uuid, boolean),
  public.remove_friend(uuid), public.set_share_level(uuid, text), public.friend_list(),
  public.friend_suggestions(), public.friend_rounds(uuid) from public, anon;
grant execute on function public.request_friend(text), public.respond_friend(uuid, boolean),
  public.remove_friend(uuid), public.set_share_level(uuid, text), public.friend_list(),
  public.friend_suggestions(), public.friend_rounds(uuid) to authenticated;
