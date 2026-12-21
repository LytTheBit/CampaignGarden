-- Phase 7: bringing web edits back into the Obsidian vault (npm run pull:edits).
-- Run in the Supabase SQL editor BEFORE deploying the matching code (saving an edit writes to the new table).

-- Text of the file as it was when the edit was made, needed to detect conflicts with the vault.
-- Kept in its own table because it may contain DM boxes: RLS is on and there is no policy,
-- so only the service-role key (used by the server and by the local script) can read or write it.
create table public.note_revision_bases (
  revision_id uuid primary key references public.note_revisions (id) on delete cascade,
  body        text not null check (length(body) <= 200000)
);
alter table public.note_revision_bases enable row level security;
revoke all on public.note_revision_bases from anon, authenticated;
grant select, insert on public.note_revision_bases to service_role;

-- When the edit was written into the vault (null = not yet).
alter table public.note_revisions add column applied_at timestamptz;
grant update (applied_at) on public.note_revisions to service_role;
create index note_revisions_unapplied_idx on public.note_revisions (reviewed_at)
  where status = 'approved' and applied_at is null;
