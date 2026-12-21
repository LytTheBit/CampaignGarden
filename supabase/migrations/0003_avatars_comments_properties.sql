-- Phase 4: avatars, spectators may comment, editable properties.
-- Run after 0001 and 0002.

-- ------------------------------------------------------------------ profiles
alter table public.profiles add column avatar_path text check (avatar_path is null or length(avatar_path) <= 200);

-- Everyone may edit their own profile row (name, avatar)...
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- ...but only the master may change roles. RLS cannot restrict single columns, so a trigger does.
-- Calls with no signed-in user (SQL editor, service role) are trusted and skip the check.
create function public.profiles_protect_columns() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    if new.id is distinct from old.id
       or new.email is distinct from old.email
       or new.created_at is distinct from old.created_at then
      raise exception 'id, email and created_at cannot be changed';
    end if;
    if new.role is distinct from old.role and coalesce(public.current_app_role()::text, '') <> 'master' then
      raise exception 'only the master can change roles';
    end if;
  end if;
  return new;
end $$;

create trigger profiles_protect_columns
  before update on public.profiles
  for each row execute function public.profiles_protect_columns();

-- ------------------------------------------------------------------ avatar storage
-- Public bucket (images are shown next to comments, which guests can read).
-- Writes are limited to your own folder: avatars/<your user id>/...
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 262144, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Storage's upload and delete calls also need to read the row, hence the select policy
-- (own folder only; the public bucket serves the images themselves).
create policy avatars_select_own on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ------------------------------------------------------------------ spectators may comment
drop policy comments_insert on public.comments;
create policy comments_insert on public.comments for insert to authenticated
  with check (
    public.current_app_role() in ('spectator', 'player', 'master')
    and author_id = auth.uid()
  );

-- ------------------------------------------------------------------ properties in revisions
-- kind 'edit' : only the changed properties (a patch laid over the file's frontmatter)
-- kind 'new'  : the full frontmatter of a page that exists only here
alter table public.note_revisions
  add column frontmatter jsonb not null default '{}'::jsonb
  check (jsonb_typeof(frontmatter) = 'object' and length(frontmatter::text) <= 50000);

drop view public.note_overrides;
create view public.note_overrides with (security_invoker = true) as
  select distinct on (note_path)
         note_path, kind, body, frontmatter, file_hash, visibility, reviewed_at
  from public.note_revisions
  where status = 'approved'
  order by note_path, reviewed_at desc;
revoke all on public.note_overrides from anon, authenticated;
grant select on public.note_overrides to service_role;
