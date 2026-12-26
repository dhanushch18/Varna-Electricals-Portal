-- Run after adding the owner in Supabase: Authentication > Users > Add user.
-- Change the email below to that user's email.
update profiles set role = 'admin', active = true, full_name = 'Shop Admin' where email = 'owner@example.com';
select email, role, active from profiles;
