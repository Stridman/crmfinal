-- ============================================================================
-- CRMprop — Add AI analysis columns to leads
-- Run AFTER 01_schema.sql, 02_rls.sql, 03_webhook_secret.sql
-- ============================================================================

alter table public.leads
  add column if not exists lead_score      text
    check (lead_score is null or lead_score in ('hot', 'warm', 'cold')),
  add column if not exists lead_score_reason text,
  add column if not exists intent          text,           -- e.g. 'buy', 'rent', 'sell', 'viewing'
  add column if not exists timeline        text,           -- e.g. 'asap', '1-3 months', 'browsing'
  add column if not exists specific_needs  text,           -- free-text extracted needs
  add column if not exists ai_draft_subject text,
  add column if not exists ai_draft_body    text,
  add column if not exists ai_analyzed_at   timestamptz,
  add column if not exists ai_model         text;          -- e.g. 'gpt-4o-mini' / 'claude-3-5-sonnet'

-- No RLS changes needed — the existing policies already cover these columns.
