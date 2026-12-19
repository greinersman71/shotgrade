// Test stand-in for npm:@supabase/server, so vitest can import the course-lookup Edge Function.
export const withSupabase = (_opts: unknown, handler: unknown) => handler
