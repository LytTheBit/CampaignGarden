-- Phase 3: comments, edit proposals, character-sheet ownership.
-- Notes still live in the repo's content/ folder. An approved revision is stored here and
-- laid over the file at render time ("overlay"). Visibility of notes is decided by the app
-- (it lives in the note's frontmatter), so reads of revisions/comments for display go through
-- the server with the service-role key; row-level security guards who may WRITE what.

-- ---------------------------------------------------------------- ownership
-- Which player may edit which character sheet directly (set by the master).
create table public.note_owners (
  note_path text not null check (length(note_path) between 1 and 400),
  user_id   uuid not null references public.profiles (id) on delete cascade,
  primary key (note_path, user_id)
);
alter table public.note_owners enable row level security;

create policy owners_read on public.note_owners for select to authenticated
  using (user_id = auth.uid() or public.current_app_role() = 'master');
create policy owners_master_write on public.note_owners for all to authenticated
  using (public.current_app_role() = 'master') with check (public.current_app_role() = 'master');

-- ---------------------------------------------------------------- revisions
-- kind 'edit': new body for a note that exists as a file (file_hash = hash of that file's body
--              when the edit was made; if the file changes later the overlay is ignored as stale).
-- kind 'new' : a page that exists only here (file_hash is null).
create table public.note_revisions (
  id          uuid primary key default gen_random_uuid(),
  note_path   text not null check (length(note_path) between 1 and 400),
  kind        text not null check (kind in ('edit', 'new')),
  body        text not null check (length(body) between 1 and 200000),
  file_hash   text,
  visibility  text not null default 'players' check (visibility in ('dm', 'players', 'public')),
  message     text not null default '' check (length(message) <= 500),
  author_id   uuid not null references public.profiles (id) on delete cascade,
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_note text not null default '' check (length(review_note) <= 500),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at  timestamptz not null default now(),
  check (kind = 'new' or file_hash is not null)
);
create index note_revisions_approved_idx on public.note_revisions (note_path, reviewed_at desc) where status = 'approved';
create index note_revisions_status_idx   on public.note_revisions (status, created_at);

alter table public.note_revisions enable row level security;

create policy revisions_read on public.note_revisions for select to authenticated
  using (author_id = auth.uid() or public.current_app_role() = 'master');

-- Players and the master can always PROPOSE (status pending).
create policy revisions_propose on public.note_revisions for insert to authenticated
  with check (
    public.current_app_role() in ('player', 'master')
    and author_id = auth.uid()
    and status = 'pending' and reviewed_by is null and reviewed_at is null
  );

-- The master may publish directly.
create policy revisions_master_direct on public.note_revisions for insert to authenticated
  with check (
    public.current_app_role() = 'master'
    and author_id = auth.uid()
    and status = 'approved' and reviewed_by = auth.uid() and reviewed_at is not null
  );

-- A player may publish edits directly, but only on a sheet they own.
create policy revisions_owner_direct on public.note_revisions for insert to authenticated
  with check (
    public.current_app_role() = 'player'
    and author_id = auth.uid()
    and kind = 'edit'
    and status = 'approved' and reviewed_by = auth.uid() and reviewed_at is not null
    and exists (
      select 1 from public.note_owners o
      where o.note_path = note_revisions.note_path and o.user_id = auth.uid()
    )
  );

-- Only the master reviews (approve / reject).
create policy revisions_review on public.note_revisions for update to authenticated
  using (public.current_app_role() = 'master') with check (public.current_app_role() = 'master');

-- Latest approved revision per note. Server-only: never exposed through the public API.
create view public.note_overrides with (security_invoker = true) as
  select distinct on (note_path)
         note_path, kind, body, file_hash, visibility, reviewed_at
  from public.note_revisions
  where status = 'approved'
  order by note_path, reviewed_at desc;
revoke all on public.note_overrides from anon, authenticated;

-- ---------------------------------------------------------------- comments
create table public.comments (
  id         uuid primary key default gen_random_uuid(),
  note_path  text not null check (length(note_path) between 1 and 400),
  author_id  uuid not null references public.profiles (id) on delete cascade,
  body       text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index comments_note_idx on public.comments (note_path, created_at);

alter table public.comments enable row level security;

create policy comments_read on public.comments for select to authenticated
  using (author_id = auth.uid() or public.current_app_role() = 'master');
create policy comments_insert on public.comments for insert to authenticated
  with check (public.current_app_role() in ('player', 'master') and author_id = auth.uid());
create policy comments_delete on public.comments for delete to authenticated
  using (author_id = auth.uid() or public.current_app_role() = 'master');

-- The server reads these with the service-role key.
grant select on public.note_overrides, public.note_revisions, public.comments, public.note_owners, public.profiles to service_role;
