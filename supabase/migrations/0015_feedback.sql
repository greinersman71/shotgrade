-- ShotGrade cloud database: limits for Send Feedback (Settings > Send Feedback). Run once in the
-- Supabase SQL editor after 0014.
--
-- The send-feedback Edge Function calls claim_feedback_send() as the signed-in golfer before it
-- emails anything. Only the time of each send is kept, never the message.
--   * Each golfer can send 5 in 24 hours.
--   * All golfers together can send 40 in 24 hours, so feedback can't use up the daily email
--     allowance that sign-in codes need.

create table public.feedback_sends (
  id        bigint generated always as identity primary key,
  owner_id  uuid not null references public.profiles (id) on delete cascade,
  sent_at   timestamptz not null default now()
);
create index feedback_sends_sent on public.feedback_sends (sent_at);
create index feedback_sends_owner on public.feedback_sends (owner_id);

-- No policies and no grants: only the function below touches this table.
alter table public.feedback_sends enable row level security;
revoke all on public.feedback_sends from anon, authenticated;

-- Uses up one send. Returns who is sending, or no rows when the limit is reached.
create function public.claim_feedback_send() returns table (email text, display_name text)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;

  -- One at a time, so sends made at the same moment can't slip past the limits.
  perform pg_advisory_xact_lock(hashtext('shotgrade.feedback'));
  delete from public.feedback_sends f where f.sent_at < now() - interval '24 hours';
  if (select count(*) from public.feedback_sends f where f.owner_id = me) >= 5
    or (select count(*) from public.feedback_sends) >= 40 then
    return;
  end if;

  insert into public.feedback_sends (owner_id) values (me);
  return query select p.email, p.display_name from public.profiles p where p.id = me;
end;
$$;
revoke execute on function public.claim_feedback_send() from public, anon;
grant execute on function public.claim_feedback_send() to authenticated;
