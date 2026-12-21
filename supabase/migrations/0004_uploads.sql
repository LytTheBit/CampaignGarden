-- Phase 6: images and PDFs uploaded from the page editor.
-- Run after 0001-0003.

-- Public bucket: files are read through their (unguessable) URL, like avatars.
-- Layout: uploads/<your user id>/<readable-name>-<random>.<ext>
-- Players and the master may write to their own folder; the master may delete anything.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'uploads', 'uploads', true, 26214400,
  array['image/webp', 'image/png', 'image/jpeg', 'image/gif', 'application/pdf']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Storage's upload and delete calls also need to read the row, hence the select policies.
create policy uploads_select_own on storage.objects for select to authenticated
  using (
    bucket_id = 'uploads'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.current_app_role() = 'master')
  );

create policy uploads_insert_writers on storage.objects for insert to authenticated
  with check (
    bucket_id = 'uploads'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.current_app_role() in ('player', 'master')
  );

create policy uploads_delete_own_or_master on storage.objects for delete to authenticated
  using (
    bucket_id = 'uploads'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.current_app_role() = 'master')
  );
