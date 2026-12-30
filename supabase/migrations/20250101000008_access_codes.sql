-- One code per book, not per copy — and the publisher is the customer.
--
-- WHY THIS REPLACES `copies`
-- --------------------------
-- A unique code per printed copy exists to control access copy by copy, which
-- only earns its cost if the READER pays or if piracy is a real concern. The
-- publisher pays here, per title and per end-user usage. So per-copy control had
-- no purpose, while it forced variable-data printing into every deal — a third
-- party, an added cost, and an added failure mode on the print run.
--
-- A book now carries ONE code (usually one per edition), printed at pre-press in
-- the colophon like the ISBN or the legal deposit line. The publisher can do
-- that alone; no printing service is required. Per-copy codes remain possible
-- later — that is what `max_activations` is for — but they are not the model.
--
-- Nothing real is lost: `copies` never held production data, and title_access
-- already tolerated a null copy reference.

begin;

-- ---- The code that opens a book's assistant ---------------------------------
create table if not exists access_codes (
  id            uuid primary key default gen_random_uuid(),
  study_set_id  uuid not null references study_sets(id) on delete cascade,
  -- Unique across every book, so a reader never has to say which one they hold.
  code          text not null unique,
  -- What this code covers, in the publisher's words: « 4e édition », « tirage 2026-09 ».
  label         text,
  -- NULL = unlimited, which is the V1 default: the publisher pays for usage, so
  -- capping readers protects nobody. A number turns this back into a per-copy or
  -- per-classroom code without another migration.
  max_activations int check (max_activations is null or max_activations > 0),
  activations   int not null default 0,
  active        boolean not null default true,
  created_at    timestamptz default now()
);
create index if not exists access_codes_set_idx on access_codes (study_set_id);

-- ---- Point reader access at the code, not at a copy --------------------------
alter table title_access add column if not exists code_id uuid;
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_name = 'title_access' and column_name = 'copy_id') then
    alter table title_access drop column copy_id;
  end if;
end $$;
alter table title_access drop constraint if exists title_access_code_id_fkey;
alter table title_access
  add constraint title_access_code_id_fkey
  foreign key (code_id) references access_codes(id) on delete set null;

drop table if exists copies cascade;

-- ---- What the publisher agreed to with us -----------------------------------
-- Our customer is the publisher: they pay per title and per end-user usage,
-- which is what covers tokens and hosting. How they then charge their own
-- readers — bundled into the book's price or not — is their business, not a
-- thing this system models.
alter table study_sets
  add column if not exists billing_plan text not null default 'usage'
    check (billing_plan in ('usage', 'subscription'));

-- ---- RLS --------------------------------------------------------------------
alter table access_codes enable row level security;

-- Codes are the publisher's. A reader never lists them — they type the one
-- printed in their book, and the activation route reads it with the service role.
drop policy if exists "owner manages access codes" on access_codes;
create policy "owner manages access codes" on access_codes for all
  using (owns_title(study_set_id)) with check (owns_title(study_set_id));

commit;
