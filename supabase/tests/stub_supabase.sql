-- Minimal stand-in for the parts of Supabase the migration relies on, so the schema and its
-- security rules can be tested against a plain local Postgres. Not used in production.
create role anon nologin;
create role authenticated nologin;
create role supabase_auth_admin nologin;
create schema auth;
create table auth.users (id uuid primary key, email text);
-- Supabase reads the signed-in user from the request's JWT; tests set the same setting.
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth, public to anon, authenticated, supabase_auth_admin;
grant execute on function auth.uid() to anon, authenticated;
-- Supabase grants table rights in public to these roles by default; row-level security does the rest.
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
