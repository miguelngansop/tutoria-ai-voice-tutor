-- Usage ledger per title — the prerequisite for billing the publisher.
--
-- THE BUSINESS RULE THIS SERVES
-- -----------------------------
-- Pricing is per USAGE and, in V1, paid by the PUBLISHER alone (the reader pays
-- nothing in the app). What exactly the billable unit is — a voice session, a
-- question, an active reader per month — is not decided yet. So this ledger
-- records every natural usage event with enough shape that ANY of those units
-- can be derived later, rather than baking one in now.
--
-- One row per event. Append-only. Written by the server (service role) from the
-- routes where usage happens; read by the title's owner.

begin;

create table if not exists title_usage (
  id            bigserial primary key,
  study_set_id  uuid not null references study_sets(id) on delete cascade,
  -- The publisher who is billed — denormalised so billing queries never join.
  owner_id      uuid not null references auth.users(id) on delete cascade,
  -- Who used it. Equal to owner_id when the publisher tests their own title;
  -- billing should filter those out (user_id <> owner_id).
  user_id       uuid not null references auth.users(id) on delete cascade,
  kind          text not null check (kind in ('activation','session','question','search','board','quiz')),
  occurred_at   timestamptz not null default now(),
  meta          jsonb
);
create index if not exists title_usage_owner_time_idx on title_usage (owner_id, occurred_at desc);
create index if not exists title_usage_set_time_idx   on title_usage (study_set_id, occurred_at desc);

alter table title_usage enable row level security;

-- The owner reads their titles' usage. Nobody inserts through RLS: the server
-- writes with the service role, so a client cannot inflate or erase a ledger.
drop policy if exists "owner reads title usage" on title_usage;
create policy "owner reads title usage" on title_usage for select
  using (owns_title(study_set_id));

commit;
