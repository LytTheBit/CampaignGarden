-- Phase 2: accounts and roles.
-- Run in the Supabase SQL editor (or `supabase db push`). Notes still live in the
-- repo's content/ folder; the comments / proposals tables arrive in phase 3.

-- pending = just signed up, waiting for approval (sees public notes only)
create type public.app_role as enum ('pending', 'spectator', 'player', 'master');

create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text,
  display_name text not null,
  role         public.app_role not null default 'pending',
  created_at   timestamptz not null default now()
);

-- Every new auth user gets a profile, always as "pending".
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    new.email,
    left(coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1)), 60)
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Role of the caller. security definer avoids recursive RLS on profiles.
create function public.current_app_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid()
$$;

alter table public.profiles enable row level security;

-- You can read your own profile; the master can read and change all of them.
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.current_app_role() = 'master');

create policy profiles_master_update on public.profiles for update to authenticated
  using (public.current_app_role() = 'master')
  with check (public.current_app_role() = 'master');

-- There is intentionally no insert/delete policy: profiles are created by the trigger only.

-- ---------------------------------------------------------------------------
-- After you sign up with your own email, make yourself master (run once):
--
--   update public.profiles set role = 'master' where email = 'your@email.here';
-- ---------------------------------------------------------------------------
