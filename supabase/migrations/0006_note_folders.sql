-- Phase 8: moving pages between folders from the editor.
-- Run after 0001-0005.
-- A page keeps its original path as a stable id. A move is stored on the revision:
--   folder  the folder the page is shown in (null = its original folder, '' = the vault root)
alter table public.note_revisions
  add column folder text check (folder is null or length(folder) <= 300);

drop view public.note_overrides;
create view public.note_overrides with (security_invoker = true) as
  select distinct on (note_path)
         note_path, kind, body, frontmatter, file_hash, visibility, title, former_titles, folder, reviewed_at
  from public.note_revisions
  where status = 'approved'
  order by note_path, reviewed_at desc;
revoke all on public.note_overrides from anon, authenticated;
grant select on public.note_overrides to service_role;
