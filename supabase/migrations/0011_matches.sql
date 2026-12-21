-- ShotGrade cloud database: live two-golfer matches (phase 3 of the friends, matches and games plan).
-- Run once in the Supabase SQL editor after 0010.
--
-- Design:
--   * A match links two friends' own rounds. Each golfer keeps grading their own round on their own
--     phone; only a hole score (gross strokes) is shared live, one row per golfer per hole.
--   * The host sets the match up (course, holes, each golfer's tee, index and strokes) and the friend
--     accepts on their phone. The setup is stored as the host's app sent it, so both phones show the
--     same strokes.
--   * Each golfer writes only their own scores. Both golfers can read the match and both sets of
--     scores; nobody else can. Supabase Realtime pushes score changes under the same rules, and the
--     app reloads the whole match after every push or reconnect, so a missed message never matters.
--   * Accepting a match shares that one round's grades with the opponent, for the Why You Won card.

create table public.matches (
  id          uuid primary key default gen_random_uuid(),
  created_by  uuid not null references public.profiles (id) on delete cascade,
  status      text not null default 'invited' check (status in ('invited', 'active', 'cancelled')),
  format      text not null default 'match' check (format in ('match')),
  setup       jsonb not null,          -- course, hole count, start hole, allowance, golfers' tees and indexes
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.match_players (
  match_id     uuid not null references public.matches (id) on delete cascade,
  player_id    uuid not null references public.profiles (id) on delete cascade,
  strokes      smallint not null default 0 check (strokes between -54 and 54), -- off the low golfer
  round_id     text,                   -- the golfer's own round for this match
  accepted_at  timestamptz,
  primary key (match_id, player_id)
);
create index match_players_player on public.match_players (player_id);

create table public.match_scores (
  match_id    uuid not null references public.matches (id) on delete cascade,
  player_id   uuid not null references public.profiles (id) on delete cascade,
  hole        smallint not null check (hole between 1 and 18),
  gross       smallint not null check (gross between 1 and 20),
  updated_at  timestamptz not null default now(),
  primary key (match_id, player_id, hole),
  foreign key (match_id, player_id) references public.match_players (match_id, player_id) on delete cascade
);

-- True when the signed-in golfer is in the match. Security definer so policies can call it
-- without recursing into match_players' own row-level security.
create function public.in_match(m uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.match_players p where p.match_id = m and p.player_id = auth.uid())
$$;
revoke execute on function public.in_match(uuid) from public, anon;
grant execute on function public.in_match(uuid) to authenticated;

alter table public.matches       enable row level security;
alter table public.match_players enable row level security;
alter table public.match_scores  enable row level security;

-- Golfers read their own matches directly (Realtime needs a select policy); every change goes
-- through the functions below.
create policy match_read on public.matches for select to authenticated using (public.in_match(id));
create policy match_players_read on public.match_players for select to authenticated using (public.in_match(match_id));
create policy match_scores_read on public.match_scores for select to authenticated using (public.in_match(match_id));

revoke all on public.matches, public.match_players, public.match_scores from anon, authenticated;
grant select on public.matches, public.match_players, public.match_scores to authenticated;

-- Live updates for scores and match status.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.match_scores, public.matches;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Setting up
-- ---------------------------------------------------------------------------

-- Invite a friend to a live match. `setup` is the host's match setup; `my_strokes` and
-- `their_strokes` are the strokes each golfer receives (off the low golfer).
create function public.create_match(friend uuid, setup jsonb, my_round text, my_strokes integer, their_strokes integer)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  mid uuid;
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if not exists (select 1 from public.friendships f
                 where f.owner_id = me and f.friend_id = friend and f.status = 'accepted') then
    raise exception 'You can only start a match with a friend.' using errcode = '42501';
  end if;
  insert into public.matches (created_by, setup) values (me, setup) returning id into mid;
  insert into public.match_players (match_id, player_id, strokes, round_id, accepted_at)
  values (mid, me, my_strokes, my_round, now()), (mid, friend, their_strokes, null, null);
  return mid;
end;
$$;

-- Accept (with the round you'll play) or decline a match you were invited to.
create function public.respond_match(m uuid, accept boolean, my_round text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if not exists (select 1 from public.match_players p join public.matches x on x.id = p.match_id
                 where p.match_id = m and p.player_id = me and p.accepted_at is null and x.status = 'invited') then
    raise exception 'No open invite for that match.' using errcode = 'P0002';
  end if;
  if accept then
    update public.match_players set accepted_at = now(), round_id = my_round where match_id = m and player_id = me;
    update public.matches set status = 'active', updated_at = now() where id = m;
  else
    update public.matches set status = 'cancelled', updated_at = now() where id = m;
  end if;
end;
$$;

-- Either golfer can call a match off. Scores already sent stay readable to both.
create function public.cancel_match(m uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.in_match(m) then raise exception 'Not your match.' using errcode = '42501'; end if;
  update public.matches set status = 'cancelled', updated_at = now() where id = m;
end;
$$;

-- ---------------------------------------------------------------------------
-- Playing
-- ---------------------------------------------------------------------------

-- Store your hole scores for a match: a JSON array of {hole, gross}. Sending the same holes
-- again is harmless, so the app simply re-sends every finished hole until it gets through.
-- An empty gross (null) removes that hole's score, for a hole that was reopened.
create function public.post_scores(m uuid, scores jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if not exists (select 1 from public.match_players p join public.matches x on x.id = p.match_id
                 where p.match_id = m and p.player_id = me and p.accepted_at is not null and x.status = 'active') then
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

-- Everything a phone needs to draw a match: the setup, both golfers, and every score.
create function public.match_state(m uuid) returns jsonb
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
        'acceptedAt', public.iso(p.accepted_at))) order by p.player_id = x.created_by desc)
      from public.match_players p join public.profiles pr on pr.id = p.player_id where p.match_id = x.id),
    'scores', (select coalesce(jsonb_agg(jsonb_build_object(
        'playerId', s.player_id, 'hole', s.hole, 'gross', s.gross, 'at', public.iso(s.updated_at))
        order by s.hole), '[]'::jsonb)
      from public.match_scores s where s.match_id = x.id))
  end
  from public.matches x where x.id = m
$$;

-- Your matches: invites waiting for you and live matches, newest first (last 30 days).
create function public.my_matches() returns setof jsonb
language sql stable security definer set search_path = ''
as $$
  select public.match_state(x.id)
  from public.matches x
  join public.match_players me on me.match_id = x.id and me.player_id = auth.uid()
  where x.status in ('invited', 'active') and x.created_at > now() - interval '30 days'
  order by x.created_at desc
$$;

-- Your opponent's round for a match, with its grades, for the Why You Won card.
create function public.match_opponent_round(m uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select public.round_json(p.player_id, p.round_id)
  from public.match_players p
  join public.matches x on x.id = p.match_id
  where p.match_id = m and p.player_id <> auth.uid() and p.round_id is not null
    and p.accepted_at is not null and x.status <> 'invited' and public.in_match(m)
$$;

revoke execute on function public.create_match(uuid, jsonb, text, integer, integer), public.respond_match(uuid, boolean, text),
  public.cancel_match(uuid), public.post_scores(uuid, jsonb), public.match_state(uuid), public.my_matches(),
  public.match_opponent_round(uuid) from public, anon;
grant execute on function public.create_match(uuid, jsonb, text, integer, integer), public.respond_match(uuid, boolean, text),
  public.cancel_match(uuid), public.post_scores(uuid, jsonb), public.match_state(uuid), public.my_matches(),
  public.match_opponent_round(uuid) to authenticated;
