-- Phase 7: renaming pages from the editor.
-- Run after 0001-0004.
-- A page keeps its original path as a stable id (comments, owners and revisions point to it).
-- A rename is stored on the revision:
--   title         the page's current title (null = the original file name)
--   former_titles earlier names, so [[old links]] and old URLs keep working
alter table public.note_revisions
  add column title text check (title is null or length(title) between 1 and 100),
  add column former_titles text[] not null default '{}' check (cardinality(former_titles) <= 30);

drop view public.note_overrides;
create view public.note_overrides with (security_invoker = true) as
  select distinct on (note_path)
         note_path, kind, body, frontmatter, file_hash, visibility, title, former_titles, reviewed_at
  from public.note_revisions
  where status = 'approved'
  order by note_path, reviewed_at desc;
revoke all on public.note_overrides from anon, authenticated;
grant select on public.note_overrides to service_role;
