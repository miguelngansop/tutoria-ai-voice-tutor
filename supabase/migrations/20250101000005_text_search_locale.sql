-- Locale-aware full-text search.
--
-- THE PROBLEM
-- -----------
-- The lexical arm of the hybrid retrieval was hardcoded to English, on both
-- sides: the generated tsvector (`to_tsvector('english', content)`) and the
-- query (`websearch_to_tsquery('english', query_text)`). This app is
-- French-first — it ships fr.json and study_sets.tutor_locale accepts
-- 'fr-FR' / 'fr-CA' — so French material was indexed by an English analyzer.
--
-- WHAT THAT ACTUALLY COST (measured on PostgreSQL 16, not assumed)
-- ----------------------------------------------------------------
--   • Stop-words: "Les cellules de la plante dans le sol" produced EIGHT
--     lexemes under english — 'cellul' 'dan' 'de' 'la' 'le' 'les' 'plant'
--     'sol' — five of them noise that ts_rank_cd then ranked on. Under french
--     it produces four. Half the index was junk on French prose.
--   • Accents: a student typing "photosynthese" or "energie" (no accent —
--     constant in typed queries, and in speech-to-text transcripts) did NOT
--     match "photosynthèse" / "énergie" under english.
--   • The contextual_header ("{doc title} › {section}") is stored and embedded,
--     but was NOT part of the tsvector — so section and document-title words
--     were lexically unsearchable.
--
-- WHAT IT DID *NOT* COST, so nobody expects a miracle:
--   • Verb conjugation. French Snowball does not stem the -ent ending either
--     ("mangent", "fabriquent" survive whole), exactly like english. That is a
--     wash, not a win.
--
-- THE FIX
-- -------
-- Per-document analyzer, chosen from the classeur's tutor_locale, plus
-- `unaccent` ahead of the stemmer so accented and unaccented spellings collide.
-- Verified: with fr_unaccent, all of energie/énergie/photosynthese/photosynthèse
-- match the same document, and the French stop-words stay out.
--
-- NOTE ON THE GENERATED COLUMN: `to_tsvector(regconfig, text)` (the two-arg
-- form) is IMMUTABLE, so it is legal in a generated column and may reference
-- another column of the row. The one-arg `to_tsvector(text)` is only STABLE —
-- which is why the original schema had to hardcode a config in the first place.

begin;

create extension if not exists unaccent;

-- ---- Accent-insensitive configurations --------------------------------------
-- unaccent runs BEFORE the stemmer, so "énergie" and "energie" reach french_stem
-- as the same token. Applied to both languages: accent-insensitivity is right
-- for English too (résumé/resume), and it keeps the two paths symmetric.

do $$
begin
  if not exists (select 1 from pg_ts_config where cfgname = 'fr_unaccent') then
    create text search configuration fr_unaccent ( copy = french );
    alter text search configuration fr_unaccent
      alter mapping for hword, hword_part, word, asciiword, asciihword
      with unaccent, french_stem;
  end if;
  if not exists (select 1 from pg_ts_config where cfgname = 'en_unaccent') then
    create text search configuration en_unaccent ( copy = english );
    alter text search configuration en_unaccent
      alter mapping for hword, hword_part, word, asciiword, asciihword
      with unaccent, english_stem;
  end if;
end $$;

-- ---- Which analyzer a document's text should use ----------------------------
-- PER DOCUMENT, and CHOSEN BY THE USER at upload — not derived from the
-- classeur's tutor_locale, which says which language the tutor SPEAKS. A French
-- classeur can perfectly well hold an English textbook, and deriving the
-- analyzer from the locale would be the original bug mirrored: the French
-- analyzer applied to English prose.
--
-- Not detected either. The person uploading the file knows what language it is
-- in, so asking beats guessing.
--
-- `language` lives on documents so it is visible and correctable; `lang` is
-- denormalised onto chunks because a generated column can only reference its
-- own row. Changing it later is CHEAP: chunks.tsv is generated over chunks.lang,
-- so an UPDATE makes Postgres rebuild the vectors itself — no re-parsing, no
-- re-embedding (embeddings are language-agnostic and stay put). That is what
-- makes a language toggle in the UI reasonable rather than a re-upload.

alter table documents
  add column if not exists language text not null default 'fr_unaccent'
    check (language in ('en_unaccent', 'fr_unaccent'));

alter table chunks
  add column if not exists lang regconfig not null default 'fr_unaccent';

-- Documents indexed BEFORE this migration keep the column default (French).
-- No detection pass and no guess from tutor_locale: the owner knows what
-- language their file is in, and the UI lets them flip it per document. That
-- switch is a plain UPDATE — see the note on the generated column below — so a
-- wrong default costs one click, not a re-upload.

update chunks c
   set lang = d.language::regconfig
  from documents d
 where d.id = c.document_id
   and c.lang <> d.language::regconfig;

-- ---- Rebuild the tsvector ---------------------------------------------------
-- Now locale-aware AND covering contextual_header. Dropping a generated column
-- rewrites the table, so expect this migration to take a while on a large
-- corpus — run it in a quiet window.

drop index if exists chunks_tsv_idx;
alter table chunks drop column if exists tsv;
alter table chunks
  add column tsv tsvector generated always as (
    to_tsvector(lang, coalesce(contextual_header, '') || ' ' || coalesce(content, ''))
  ) stored;

create index chunks_tsv_idx on chunks using gin (tsv);
create index if not exists chunks_lang_idx on chunks (lang);

-- ---- Hybrid retrieval, locale-aware ----------------------------------------
-- Two changes beyond the language:
--   1. The lexical CTE had NO statement-level ORDER BY before its LIMIT 40,
--      unlike semantic and hype. It relied on the WindowAgg's emission order,
--      which is a plan detail, not a guarantee — under a parallel plan it could
--      return an arbitrary 40 of the matches. Now ordered explicitly, with c.id
--      as a tiebreaker so the result is deterministic.
--   2. The query is parsed with the CHUNK's own analyzer, so a French chunk is
--      matched by a French-parsed query even in a mixed-language classeur.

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
  lexical_hits as (
    select c.id, ts_rank_cd(c.tsv, q.query) as rk
    from chunks c
    cross join lateral (select websearch_to_tsquery(c.lang, query_text) as query) q
    where c.user_id = owner
      and c.tsv @@ q.query
      and (set_id is null or exists (
        select 1 from documents d where d.id = c.document_id and d.study_set_id = set_id))
    order by rk desc, c.id
    limit 40
  ),
  lexical as (
    select id, row_number() over (order by rk desc, id) as rank
    from lexical_hits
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

commit;
