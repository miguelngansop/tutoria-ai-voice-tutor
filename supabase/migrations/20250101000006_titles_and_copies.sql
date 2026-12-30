-- Titles, printed copies, and reader access.
--
-- THE SHIFT
-- ---------
-- Every table so far is guarded by `user_id = auth.uid()` — pure OWNERSHIP: the
-- student uploaded it, the student owns it. The publisher model needs ACCESS:
-- a reader does not own the title, the publisher does; the reader reaches it by
-- activating the code printed in their copy.
--
-- EVERYTHING HERE IS ADDITIVE
-- ---------------------------
-- No existing column, policy or function is modified. New nullable columns, two
-- new tables, and new SELECT policies that Postgres ORs with the existing ones.
-- A student classeur (publisher IS NULL, no copies) behaves exactly as before.
--
-- MODEL
-- -----
--   study_sets  = the title. It already carries the name, the tutor persona and
--                 the language; publisher metadata makes it an éditeur's ouvrage.
--   copies      = one row per PRINTED copy — the printer's variable data. The
--                 code is what ends up on paper.
--   title_access= reader ↔ title, granted when a copy is activated.

begin;

-- ---- The title's publishing identity ----------------------------------------
alter table study_sets
  add column if not exists publisher      text,   -- « Éditions Saint-Laurent »
  add column if not exists isbn           text,
  add column if not exists edition        text,   -- « 4e édition »
  add column if not exists published_year int;

create index if not exists study_sets_isbn_idx on study_sets (isbn) where isbn is not null;

-- ---- Printed copies ---------------------------------------------------------
create table if not exists copies (
  id            uuid primary key default gen_random_uuid(),
  study_set_id  uuid not null references study_sets(id) on delete cascade,
  -- The code printed in the book. Unique across ALL titles so a reader never
  -- has to say which book they are activating — the code says it.
  code          text not null unique,
  -- The print run this copy belongs to (« tirage 2026-09 », 4 000 ex.).
  print_run     text,
  activated_by  uuid references auth.users(id) on delete set null,
  activated_at  timestamptz,
  created_at    timestamptz default now()
);
create index if not exists copies_set_idx on copies (study_set_id);
create index if not exists copies_activated_idx on copies (activated_by) where activated_by is not null;

-- ---- Reader access ----------------------------------------------------------
create table if not exists title_access (
  user_id       uuid not null references auth.users(id) on delete cascade,
  study_set_id  uuid not null references study_sets(id) on delete cascade,
  copy_id       uuid references copies(id) on delete set null,
  granted_at    timestamptz default now(),
  primary key (user_id, study_set_id)
);
create index if not exists title_access_set_idx on title_access (study_set_id);

-- ---- Row-level security -----------------------------------------------------
alter table copies       enable row level security;
alter table title_access enable row level security;

-- Membership checks as SECURITY DEFINER functions. A policy on study_sets that
-- reads title_access, while a policy on title_access reads study_sets, is a
-- cycle — Postgres detects it and errors with "infinite recursion detected in
-- policy". Definer functions evaluate WITHOUT the caller's RLS, so a policy can
-- ask "does this user have access?" without re-entering another table's policy.
-- STABLE so the planner may cache them within a statement; search_path pinned
-- so the definer cannot be hijacked through a caller-controlled schema.
create or replace function public.has_title_access(set_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from title_access a where a.study_set_id = set_id and a.user_id = auth.uid())
$$;
create or replace function public.owns_title(set_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from study_sets s where s.id = set_id and s.user_id = auth.uid())
$$;
revoke all on function public.has_title_access(uuid) from public;
revoke all on function public.owns_title(uuid) from public;
grant execute on function public.has_title_access(uuid) to authenticated, service_role;
grant execute on function public.owns_title(uuid) to authenticated, service_role;

-- Copies are the publisher's (and printer's) data: only the title owner sees or
-- manages them. Activation by a reader goes through a server route with the
-- service role, so the code itself is never exposed through RLS.
drop policy if exists "owner manages copies" on copies;
create policy "owner manages copies" on copies for all
  using (owns_title(study_set_id)) with check (owns_title(study_set_id));

-- A reader sees their own access rows; the owner sees who reads their title.
drop policy if exists "reader sees own access" on title_access;
create policy "reader sees own access" on title_access for select
  using (user_id = auth.uid() or owns_title(study_set_id));

-- READ access to a title and its content for anyone who activated a copy.
-- These are ADDITIONAL select policies — the existing "own …" policies stay,
-- and Postgres grants the row if ANY policy passes. Writes remain owner-only.
drop policy if exists "reader reads accessed title" on study_sets;
create policy "reader reads accessed title" on study_sets for select
  using (has_title_access(id));

drop policy if exists "reader reads accessed documents" on documents;
create policy "reader reads accessed documents" on documents for select
  using (study_set_id is not null and has_title_access(study_set_id));

-- chunks → documents is one direction only (documents never reads chunks), so
-- this join cannot cycle; documents' own policies then resolve via the definer.
drop policy if exists "reader reads accessed chunks" on chunks;
create policy "reader reads accessed chunks" on chunks for select
  using (exists (
    select 1 from documents d
    where d.id = document_id and d.study_set_id is not null and has_title_access(d.study_set_id)));

commit;
