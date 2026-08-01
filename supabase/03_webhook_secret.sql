-- ============================================================================
-- Add the webhook_secret column to the agencies table so the inbound
-- /api/webhooks/leads route can authenticate portal callbacks.
-- Run this AFTER 01_schema.sql and 02_rls.sql.
-- ============================================================================

alter table public.agencies
  add column if not exists webhook_secret text;

-- RLS already restricts access to the agency's own row, so the secret
-- is naturally protected.  We do, however, want to allow a service-role
-- client (used by the webhook handler) to read the column.
-- No additional policy is needed because the service role bypasses RLS.
