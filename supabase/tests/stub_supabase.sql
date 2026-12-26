-- Minimal stand-in for the parts of Supabase the migration relies on, so the schema and its
-- security rules can be tested against a plain local Postgres. Not used in production.
create role anon nologin;
create role authenticated nologin;
create role supabase_auth_admin nologin;
-- The secret key's role: skips row-level security, but still needs table rights.
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, encrypted_password text);
-- Supabase reads the signed-in user from the request's JWT; tests set the same setting.
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth, public to anon, authenticated, supabase_auth_admin;
grant execute on function auth.uid() to anon, authenticated;
-- Newer Supabase projects grant no table rights to these roles by default, so the migrations
-- must grant what the app needs. The stub matches that, so a missing grant fails the tests.
-- Supabase's Realtime publication; migrations add tables to it.
create publication supabase_realtime;
