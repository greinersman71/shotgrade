-- ShotGrade cloud database: live stroke play for up to four golfers (phase 4 of the friends,
-- matches and games plan). Run once in the Supabase SQL editor after 0011.
--
-- Design:
--   * Same tables as live match play. A game now has a format ('match' or 'stroke') and up to
--     four golfers: the host plus up to three friends.
--   * Each invited golfer accepts or declines on their own. A stroke play game goes live when the
--     first friend accepts; the others can still join after it has started.
--   * A golfer who declines, or leaves a stroke play game, is marked as left (left_at) rather than
--     removed, so their scores so far stay with the game. When nobody is left but the host, the
--     game is called off. The host calling it off ends it for everyone, as in match play.
--   * match_player_round lets each golfer read any other accepted golfer's round in the game, for
--     the post-round card. Accepting shares that one round's grades with the others in the game.

alter table public.matches drop constraint matches_format_check;
alter table public.matches add constraint matches_format_check check (format in ('match', 'stroke'));

alter table public.match_players add column left_at timestamptz;

-- ---------------------------------------------------------------------------
-- Setting up
-- ---------------------------------------------------------------------------

-- Start a live game with one to three friends. `others` is a JSON array of {id, strokes};
-- `my_strokes` is what the host receives. Match play takes exactly one friend.
create function public.create_game(fmt text, setup jsonb, my_round text, my_strokes integer, others jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  mid uuid;
  n integer := jsonb_array_length(coalesce(others, '[]'::jsonb));
  o jsonb;
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if fmt not in ('match', 'stroke') then raise exception 'Unknown game.' using errcode = '22023'; end if;
  if n < 1 or n > 3 or (fmt = 'match' and n <> 1) then
    raise exception 'Match play is one friend; stroke play is one to three.' using errcode = '22023';
  end if;
  if (select count(distinct e ->> 'id') from jsonb_array_elements(others) e) <> n
     or exists (select 1 from jsonb_array_elements(others) e where (e ->> 'id')::uuid = me) then
    raise exception 'Each friend can only be in the game once.' using errcode = '22023';
  end if;
  for o in select * from jsonb_array_elements(others) loop
    if not exists (select 1 from public.friendships f
                   where f.owner_id = me and f.friend_id = (o ->> 'id')::uuid and f.status = 'accepted') then
      raise exception 'You can only start a match with a friend.' using errcode = '42501';
    end if;
  end loop;
  insert into public.matches (created_by, setup, format) values (me, setup, fmt) returning id into mid;
  insert into public.match_players (match_id, player_id, strokes, round_id, accepted_at)
  values (mid, me, my_strokes, my_round, now());
  insert into public.match_players (match_id, player_id, strokes)
  select mid, (e ->> 'id')::uuid, (e ->> 'strokes')::smallint from jsonb_array_elements(others) e;
  return mid;
end;
$$;

-- Calls the game off when nobody but the host is still in it.
create function public.end_if_alone(m uuid) returns void
language sql security definer set search_path = ''
as $$
  update public.matches x set status = 'cancelled', updated_at = now()
  where x.id = m and x.status <> 'cancelled'
    and not exists (select 1 from public.match_players p
                    where p.match_id = m and p.player_id <> x.created_by and p.left_at is null)
$$;
revoke execute on function public.end_if_alone(uuid) from public, anon, authenticated;

-- Accept (with the round you'll play) or decline. Stroke play can be joined after it has started.
create or replace function public.respond_match(m uuid, accept boolean, my_round text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if not exists (select 1 from public.match_players p join public.matches x on x.id = p.match_id
                 where p.match_id = m and p.player_id = me and p.accepted_at is null and p.left_at is null
                   and (x.status = 'invited' or (x.status = 'active' and x.format = 'stroke'))) then
    raise exception 'No open invite for that match.' using errcode = 'P0002';
  end if;
  if accept then
    update public.match_players set accepted_at = now(), round_id = my_round where match_id = m and player_id = me;
    update public.matches set status = 'active', updated_at = now() where id = m and status = 'invited';
  else
    update public.match_players set left_at = now() where match_id = m and player_id = me;
    update public.matches set updated_at = now() where id = m;
    perform public.end_if_alone(m);
  end if;
end;
$$;

-- The host, or either golfer in match play, calls the game off for everyone. Anyone else in a
-- stroke play game leaves it; the others play on.
create or replace function public.cancel_match(m uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if not public.in_match(m) then raise exception 'Not your match.' using errcode = '42501'; end if;
  if exists (select 1 from public.matches x where x.id = m and (x.created_by = me or x.format = 'match')) then
    update public.matches set status = 'cancelled', updated_at = now() where id = m;
  else
    update public.match_players set left_at = coalesce(left_at, now()) where match_id = m and player_id = me;
    update public.matches set updated_at = now() where id = m;
    perform public.end_if_alone(m);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Playing
-- ---------------------------------------------------------------------------

create or replace function public.post_scores(m uuid, scores jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if not exists (select 1 from public.match_players p join public.matches x on x.id = p.match_id
                 where p.match_id = m and p.player_id = me and p.accepted_at is not null and p.left_at is null
                   and x.status = 'active') then
    raise exception 'That match isn''t live.' using errcode = '42501';
  end if;
  insert into public.match_scores as s (match_id, player_id, hole, gross, updated_at)
  select m, me, (e ->> 'hole')::smallint, (e ->> 'gross')::smallint, now()
  from jsonb_array_elements(scores) e
  where e ->> 'gross' is not null
  on conflict (match_id, player_id, hole) do update set gross = excluded.gross, updated_at = now()
  where s.gross is distinct from excluded.gross;
  delete from public.match_scores s
  using jsonb_array_elements(scores) e
  where s.match_id = m and s.player_id = me and s.hole = (e ->> 'hole')::smallint and e ->> 'gross' is null;
end;
$$;

-- Same as before, plus each golfer's leftAt.
create or replace function public.match_state(m uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when public.in_match(m) then jsonb_build_object(
    'id', x.id,
    'status', x.status,
    'format', x.format,
    'createdBy', x.created_by,
    'createdAt', public.iso(x.created_at),
    'setup', x.setup,
    'players', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'playerId', p.player_id,
        'name', coalesce(pr.display_name, split_part(pr.email, '@', 1)),
        'strokes', p.strokes,
        'roundId', p.round_id,
        'acceptedAt', public.iso(p.accepted_at),
        'leftAt', public.iso(p.left_at))) order by p.player_id = x.created_by desc, pr.display_name)
      from public.match_players p join public.profiles pr on pr.id = p.player_id where p.match_id = x.id),
    'scores', (select coalesce(jsonb_agg(jsonb_build_object(
        'playerId', s.player_id, 'hole', s.hole, 'gross', s.gross, 'at', public.iso(s.updated_at))
        order by s.hole), '[]'::jsonb)
      from public.match_scores s where s.match_id = x.id))
  end
  from public.matches x where x.id = m
$$;

-- Your games: invites waiting for you and live games you're still in, newest first (last 30 days).
create or replace function public.my_matches() returns setof jsonb
language sql stable security definer set search_path = ''
as $$
  select public.match_state(x.id)
  from public.matches x
  join public.match_players me on me.match_id = x.id and me.player_id = auth.uid()
  where x.status in ('invited', 'active') and me.left_at is null and x.created_at > now() - interval '30 days'
  order by x.created_at desc
$$;

-- Another golfer's round in your game, with its grades, for the post-round card.
create function public.match_player_round(m uuid, player uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select public.round_json(p.player_id, p.round_id)
  from public.match_players p
  join public.matches x on x.id = p.match_id
  where p.match_id = m and p.player_id = player and p.player_id <> auth.uid() and p.round_id is not null
    and p.accepted_at is not null and x.status <> 'invited' and public.in_match(m)
    and exists (select 1 from public.match_players q where q.match_id = m and q.player_id = auth.uid() and q.accepted_at is not null)
$$;

revoke execute on function public.create_game(text, jsonb, text, integer, jsonb), public.match_player_round(uuid, uuid) from public, anon;
grant execute on function public.create_game(text, jsonb, text, integer, jsonb), public.match_player_round(uuid, uuid) to authenticated;
