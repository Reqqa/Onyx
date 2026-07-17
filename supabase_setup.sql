-- ============================================================
-- ONYX: Prompt Interception & Decision Audit Trail
-- Run this in the Supabase SQL Editor (Dashboard -> SQL Editor)
-- ============================================================

create table if not exists prompt_interceptions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),

  -- Who / where
  user_id text not null default 'demo-user@onyx.dev',
  source_tool text not null default 'Unknown',      -- ChatGPT | Claude | Gemini | ...

  -- What was intercepted
  prompt_excerpt text,                              -- first 500 chars (demo; encrypt in prod)
  prompt_length int default 0,
  file_names text[] not null default '{}',

  -- Analysis results
  detected_issues jsonb not null default '[]',      -- [{type, subtype, severity, text, recommendation, file?}]
  total_issues int not null default 0,
  risk_classification text not null default 'LOW',  -- LOW | MEDIUM | HIGH | CRITICAL

  -- User decision (the audit-critical field)
  user_action text,                                 -- auto_allowed | send_anyway | modify | cancel
  is_blocked boolean not null default false,
  decision_at timestamptz
);

create index if not exists idx_pi_created on prompt_interceptions (created_at desc);
create index if not exists idx_pi_user on prompt_interceptions (user_id);
create index if not exists idx_pi_risk on prompt_interceptions (risk_classification);

-- Hackathon-permissive access for the anon key (mirror of privacy_breaches setup).
alter table prompt_interceptions enable row level security;

drop policy if exists "anon insert interceptions" on prompt_interceptions;
create policy "anon insert interceptions" on prompt_interceptions
  for insert to anon with check (true);

drop policy if exists "anon update interceptions" on prompt_interceptions;
create policy "anon update interceptions" on prompt_interceptions
  for update to anon using (true) with check (true);

drop policy if exists "anon read interceptions" on prompt_interceptions;
create policy "anon read interceptions" on prompt_interceptions
  for select to anon using (true);

-- Enable realtime streaming for the dashboard live view.
alter publication supabase_realtime add table prompt_interceptions;
