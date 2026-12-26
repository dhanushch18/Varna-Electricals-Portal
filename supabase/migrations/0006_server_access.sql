-- The users API route (secret key) reads and updates profiles. Newer Supabase projects do not grant this by default.
grant usage on schema public to service_role;
grant select, update on public.profiles to service_role;
