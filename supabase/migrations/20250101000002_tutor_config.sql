-- ============================================================================
-- Tutoria — per-classeur tutor + study-set-scoped retrieval
--
-- 1) Each study_set carries its own tutor persona (name, language/locale, tone,
--    optional ElevenLabs voice) so the voice + text tutor speak and teach the
--    way the student configured for THAT subject.
-- 2) match_chunks gains an optional `set_id`: when provided, retrieval is scoped
--    to documents in that study set (so the tutor only "knows" the active
--    classeur). When null it behaves exactly as before (all of the user's docs).
-- ============================================================================

-- ---- Per-set tutor persona -------------------------------------------------
alter table study_sets
  add column if not exists tutor_name     text,
  add column if not exists tutor_locale   text default 'en-US',  -- 'en-US' | 'fr-FR' | 'fr-CA'
  add column if not exists tutor_tone     text default 'socratic',
  add column if not exists tutor_voice_id text;                   -- ElevenLabs voice id (optional)

-- Speeds up the study-set filter in match_chunks below.
create index if not exists documents_study_set_idx on documents (study_set_id);

-- ---- Study-set-scoped hybrid retrieval -------------------------------------
-- Drop the old 5-arg signature first so the named-arg RPC stays unambiguous.
drop function if exists match_chunks(vector, text, uuid, int, int);

create or replace function match_chunks(
  query_embedding vector(1536),
  query_text      text,
  owner           uuid,
  match_count     int default 12,
  rrf_k           int default 60,
  set_id          uuid default null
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
      and (set_id is null or exists (
        select 1 from documents d where d.id = c.document_id and d.study_set_id = set_id))
    order by c.embedding <=> query_embedding
    limit 40
  ),
  hype as (
    select h.chunk_id as id,
           row_number() over (order by h.embedding <=> query_embedding) as rank
    from hype_questions h
    where h.user_id = owner and h.embedding is not null
      and (set_id is null or exists (
        select 1 from chunks c2
        join documents d on d.id = c2.document_id
        where c2.id = h.chunk_id and d.study_set_id = set_id))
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
      and (set_id is null or exists (
        select 1 from documents d where d.id = c.document_id and d.study_set_id = set_id))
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
