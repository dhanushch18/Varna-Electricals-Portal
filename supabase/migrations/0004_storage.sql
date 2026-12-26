-- Images go to Storage, not the database. The bucket rejects anything over 200 KB,
-- so the in-browser compression (about 80 KB) cannot be bypassed.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 204800, array['image/webp','image/jpeg','image/png']),
       ('expense-files', 'expense-files', false, 204800, array['image/webp','image/jpeg','image/png'])
on conflict (id) do nothing;

create policy "admin manages shop images" on storage.objects for all to authenticated
  using (bucket_id in ('product-images','expense-files') and public.is_admin())
  with check (bucket_id in ('product-images','expense-files') and public.is_admin());
