-- LC-D41 Phase 3 (EG-011 / M02): PostgreSQL Row-Level Security Defense-in-Depth
--
-- Enables RLS on 29 core tenant-scoped tables (verified to carry `business_id`).
-- Explicitly EXCLUDES `payments`, `marketplace_orders`, and `webhook_events` per BAN-005.
--
-- Non-breaking defense-in-depth semantics:
--   When `app.current_business_id` is set in the active transaction via
--   `set_config('app.current_business_id', $1, true)` (see `withTenantRlsContext`
--   in packages/db/src/rls.ts), PostgreSQL strictly enforces `business_id`
--   isolation on all reads and writes at the database kernel layer.
--   When `app.current_business_id` is unset/blank (e.g. migrations, background
--   admin sweeps, or unmigrated call sites), the policy permits access so zero
--   existing runtime paths break during progressive rollout.

DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
    'contracts',
    'contacts',
    'deals',
    'calendar_events',
    'products',
    'quotes',
    'invoices',
    'staff_members',
    'services',
    'bookings',
    'social_posts',
    'automations',
    'projects',
    'project_tasks',
    'support_tickets',
    'sites',
    'notifications',
    'expenses',
    'email_campaigns',
    'document_instances',
    'ai_execution_logs',
    'ai_goals',
    'key_cortex_memories',
    'command_items',
    'ai_plans',
    'approval_requests',
    'assets',
    'cortex_sessions',
    'documents'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I', tbl);
      EXECUTE format(
        'CREATE POLICY tenant_isolation_policy ON %I ' ||
        'USING (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL ' ||
        'OR business_id = current_setting(''app.current_business_id'', true)) ' ||
        'WITH CHECK (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL ' ||
        'OR business_id = current_setting(''app.current_business_id'', true))',
        tbl
      );
    END IF;
  END LOOP;
END $$;
