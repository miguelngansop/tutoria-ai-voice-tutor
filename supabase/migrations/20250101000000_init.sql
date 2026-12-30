-- ============================================================================
-- Tutoria — Supabase schema (Postgres + pgvector)
-- Run in the Supabase SQL editor, or via `supabase db push`.
--
-- Embeddings are stored as vector(1536). We use OpenAI text-embedding-3-large
-- shortened to 1536 dims (the `dimensions` param) because pgvector's HNSW index
-- supports at most 2000 dimensions — 3072 cannot be indexed directly.
-- ============================================================================

create extension if not exists vector;
create extension if not exists pg_trgm;

-- ---- Profiles --------------------------------------------------------------
create table if not exists profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  email         text,
  full_name     text,
  plan          text default 'free',
  sessions_left int  default 10,
  voice_id      text default 'aria',
  tutor_persona text default 'socratic',
  created_at    timestamptz default now()
);

-- ---- Study sets (subjects) -------------------------------------------------
create table if not exists study_sets (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  name       text not null,
  color_tint text default 'mint',
  emoji      text default '📘',
  created_at timestamptz default now()
);

-- ---- Documents -------------------------------------------------------------
create type doc_status as enum ('uploading','parsing','indexing','ready','failed');

create table if not exists documents (
  id            uuid primary key default gen_random_uuid(),
  study_set_id  uuid references study_sets(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  title         text not null,
  storage_path  text,                -- path in the private 'materials' bucket
  page_count    int default 0,
  status        doc_status default 'uploading',
  error         text,
  created_at    timestamptz default now()
);

-- ---- Chunks (the RAG index) ------------------------------------------------
create table if not exists chunks (
  id                 uuid primary key default gen_random_uuid(),
  document_id        uuid not null references documents(id) on delete cascade,
  user_id            uuid not null references auth.users(id) on delete cascade,
  content            text not null,
  contextual_header  text,           -- "{doc title} › {section}" prepended before embedding
  page               int,
  section            text,
  token_count        int,
  embedding          vector(1536),
  tsv tsvector generated always as (to_tsvector('english', coalesce(content,''))) stored,
  created_at         timestamptz default now()
);

-- HyPE: hypothetical questions generated per chunk at index time (boosts recall
-- on messy spoken queries). Each row embeds a question that points to its chunk.
create table if not exists hype_questions (
  id          uuid primary key default gen_random_uuid(),
  chunk_id    uuid not null references chunks(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  question    text not null,
  embedding   vector(1536)
);

-- ---- Tutor sessions --------------------------------------------------------
create table if not exists sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  study_set_id uuid references study_sets(id) on delete set null,
  started_at   timestamptz default now(),
  ended_at     timestamptz,
  transcript   jsonb,
  summary      text,
  screen_shared boolean default false
);

-- ---- Quizzes ---------------------------------------------------------------
create table if not exists quizzes (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  study_set_id uuid references study_sets(id) on delete cascade,
  document_id  uuid references documents(id) on delete set null,
  title        text,
  difficulty   text default 'medium',
  created_at   timestamptz default now()
);

create table if not exists quiz_questions (
  id                 uuid primary key default gen_random_uuid(),
  quiz_id            uuid not null references quizzes(id) on delete cascade,
  type               text not null,         -- 'mcq' | 'short'
  prompt             text not null,
  options            jsonb,                 -- for mcq
  answer             text,                  -- index (mcq) or model answer (short)
  source_document_id uuid references documents(id) on delete set null,
  source_page        int,
  explanation        text
);

create table if not exists quiz_attempts (
  id          uuid primary key default gen_random_uuid(),
  quiz_id     uuid not null references quizzes(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  score       int,
  started_at  timestamptz default now(),
  finished_at timestamptz
);

create table if not exists attempt_answers (
  id          uuid primary key default gen_random_uuid(),
  attempt_id  uuid not null references quiz_attempts(id) on delete cascade,
  question_id uuid not null references quiz_questions(id) on delete cascade,
  given       text,
  is_correct  boolean,
  feedback    text
);

-- ---- Indexes ---------------------------------------------------------------
create index if not exists chunks_embedding_idx
  on chunks using hnsw (embedding vector_cosine_ops);
create index if not exists chunks_tsv_idx on chunks using gin (tsv);
create index if not exists chunks_document_idx on chunks (document_id);
create index if not exists hype_embedding_idx
  on hype_questions using hnsw (embedding vector_cosine_ops);

-- ============================================================================
-- Hybrid retrieval: vector + full-text fused with Reciprocal Rank Fusion (RRF).
-- Also unions HyPE question matches, mapped back to their parent chunk.
-- ============================================================================
create or replace function match_chunks(
  query_embedding vector(1536),
  query_text      text,
  owner           uuid,
  match_count     int default 12,
  rrf_k           int default 60
)
returns table (
  id uuid,
  document_id uuid,
  content text,
  contextual_header text,
  page int,
  section text,
  score float
)
language sql stable
as $$
  with semantic as (
    select c.id, row_number() over (order by c.embedding <=> query_embedding) as rank
    from chunks c
    where c.user_id = owner and c.embedding is not null
    order by c.embedding <=> query_embedding
    limit 40
  ),
  hype as (
    select h.chunk_id as id,
           row_number() over (order by h.embedding <=> query_embedding) as rank
    from hype_questions h
    where h.user_id = owner and h.embedding is not null
    order by h.embedding <=> query_embedding
    limit 40
  ),
  lexical as (
    select c.id,
           row_number() over (
             order by ts_rank_cd(c.tsv, websearch_to_tsquery('english', query_text)) desc
           ) as rank
    from chunks c
    where c.user_id = owner
      and c.tsv @@ websearch_to_tsquery('english', query_text)
    limit 40
  ),
  fused as (
    select id, sum(w) as score from (
      select id, 1.0/(rrf_k + rank) as w from semantic
      union all
      select id, 1.0/(rrf_k + rank) as w from hype
      union all
      select id, 1.0/(rrf_k + rank) as w from lexical
    ) all_ranks
    group by id
  )
  select c.id, c.document_id, c.content, c.contextual_header, c.page, c.section, f.score
  from fused f
  join chunks c on c.id = f.id
  order by f.score desc
  limit match_count;
$$;

-- ============================================================================
-- Row Level Security — a user can only ever see/retrieve their own rows.
-- ============================================================================
alter table profiles        enable row level security;
alter table study_sets      enable row level security;
alter table documents       enable row level security;
alter table chunks          enable row level security;
alter table hype_questions  enable row level security;
alter table sessions        enable row level security;
alter table quizzes         enable row level security;
alter table quiz_questions  enable row level security;
alter table quiz_attempts   enable row level security;
alter table attempt_answers enable row level security;

create policy "own profile"      on profiles        for all using (id = auth.uid())      with check (id = auth.uid());
create policy "own study_sets"   on study_sets      for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own documents"    on documents       for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own chunks"       on chunks          for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own hype"         on hype_questions  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own sessions"     on sessions        for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own quizzes"      on quizzes         for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Child tables inherit ownership through their parent quiz.
create policy "own quiz_questions" on quiz_questions for all
  using (exists (select 1 from quizzes q where q.id = quiz_id and q.user_id = auth.uid()));
create policy "own quiz_attempts"  on quiz_attempts  for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own attempt_answers" on attempt_answers for all
  using (exists (select 1 from quiz_attempts a where a.id = attempt_id and a.user_id = auth.uid()));

-- New auth users get a profile row automatically.
create or replace function handle_new_user()
returns trigger language plpgsql security definer as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ============================================================================
-- Role grants. Hosted Supabase applies these automatically via the default
-- privileges configured for the dashboard role; replicate them explicitly so
-- the schema behaves identically on a self-hosted / CLI-migrated database.
-- RLS (above) still restricts which ROWS each role can see — these grants only
-- open the tables/functions to PostgREST; anon/authenticated remain row-scoped
-- to auth.uid(), and service_role keeps its RLS bypass for server-side workers.
-- ============================================================================
grant usage on schema public to anon, authenticated, service_role;

grant all on all tables    in schema public to anon, authenticated, service_role;
grant all on all functions in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;

alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
