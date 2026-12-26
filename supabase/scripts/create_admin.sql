-- Creates an admin login for the shop app.
-- Run in Supabase > SQL Editor, after setup.sql. Edit ONLY the three lines marked "change".
do $$
declare
  v_email    text := lower('owner@example.com');   -- change
  v_password text := 'CHANGE-THIS-PASSWORD';       -- change (8 characters or more)
  v_name     text := 'Shop Admin';                 -- change
  v_id       uuid;
begin
  if v_email = 'owner@example.com' or v_password = 'CHANGE-THIS-PASSWORD' or length(v_password) < 8 then
    raise exception 'Set a real email and a password of at least 8 characters first.';
  end if;

  select id into v_id from auth.users where email = v_email;

  if v_id is null then
    v_id := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
      extensions.crypt(v_password, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', v_name), now(), now(),
      '', '', '', '');
    insert into auth.identities (id, user_id, provider, provider_id, identity_data, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_id, 'email', v_id::text,
      jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), now(), now(), now());
  end if;

  -- An existing user keeps their password and is only promoted.
  update public.profiles set role = 'admin', active = true, full_name = v_name where id = v_id;
  if not found then
    insert into public.profiles (id, email, full_name, role, active) values (v_id, v_email, v_name, 'admin', true);
  end if;
end $$;

-- Lets the app's "User Management" screen work (safe to run more than once).
grant usage on schema public to service_role;
grant select, update on public.profiles to service_role;

select email, role, active from public.profiles where role = 'admin';
