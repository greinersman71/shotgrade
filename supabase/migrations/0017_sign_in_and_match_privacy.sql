-- ShotGrade cloud database: two security fixes. Run once in the Supabase SQL editor.
-- Needs 0001 to 0013. It doesn't depend on 0014, 0015 or 0016, so it can run before or after them.

-- 1. ShotGrade signs in with emailed codes only, so no account may ever hold a password.
--    Without this, someone could set a password on an email before its owner first signs in.
create or replace function public.no_passwords() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.encrypted_password := '';
  return new;
end;
$$;
revoke execute on function public.no_passwords() from public, anon, authenticated;

create trigger shotgrade_no_passwords
  before insert or update of encrypted_password on auth.users
  for each row execute function public.no_passwords();

-- Clear any password already there. Nobody is signed out, and codes keep working.
update auth.users set encrypted_password = '' where encrypted_password is distinct from '';

-- 2. A golfer who was invited to a live match but declined it, or hasn't answered, can't read the
--    other golfer's round. Accepting is what shares the two rounds. Same rule as match_player_round.
create or replace function public.match_opponent_round(m uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select public.round_json(p.player_id, p.round_id)
  from public.match_players p
  join public.matches x on x.id = p.match_id
  where p.match_id = m and p.player_id <> auth.uid() and p.round_id is not null
    and p.accepted_at is not null and x.status <> 'invited' and public.in_match(m)
    and exists (select 1 from public.match_players q
                where q.match_id = m and q.player_id = auth.uid() and q.accepted_at is not null)
$$;
