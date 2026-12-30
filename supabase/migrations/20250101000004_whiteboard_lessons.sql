-- ============================================================================
-- AI Whiteboard — saved lessons & reusable templates.
--
-- A lesson is generated as a DSL op list (see src/lib/whiteboard.ts), rendered
-- onto a tldraw canvas, then optionally hand-edited and saved. We keep BOTH:
--   • ops      — the re-renderable DSL (cheap to regenerate / restyle)
--   • snapshot — the tldraw store snapshot, i.e. the user's exact hand-edits
-- A row with is_template = true and no document_id is a reusable skeleton.
-- ============================================================================

create table if not exists whiteboard_lessons (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  study_set_id uuid references study_sets(id) on delete cascade,
  document_id  uuid references documents(id) on delete set null,
  title        text,
  prompt       text,                 -- the exercise / ask that produced it
  ops          jsonb,                -- DrawLessonResult.ops
  snapshot     jsonb,                -- getSnapshot(editor.store) — hand-edits
  is_template  boolean default false,
  created_at   timestamptz default now(),
  updated_at   timestamptz default now()
);

create index if not exists whiteboard_lessons_set_idx  on whiteboard_lessons (study_set_id);
create index if not exists whiteboard_lessons_user_idx on whiteboard_lessons (user_id);

-- Row Level Security — a user only ever sees their own lessons (matches the
-- conventions in 20250101000000_init.sql).
alter table whiteboard_lessons enable row level security;
create policy "own whiteboard_lessons" on whiteboard_lessons
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- The blanket grants + default privileges in the init migration already cover
-- new tables in `public`; RLS above is what scopes rows per user.
