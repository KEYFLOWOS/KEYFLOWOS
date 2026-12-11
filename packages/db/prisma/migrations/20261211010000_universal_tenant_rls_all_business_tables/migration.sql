-- LC-D41 Wave 20 (EG-011 / M02): Universal PostgreSQL Row-Level Security Defense-in-Depth
--
-- Extends `tenant_isolation_policy` from the 29 core tables (PR #527) to 100% of
-- eligible tenant-scoped base tables in `public` carrying a `business_id` or
-- `"businessId"` text/varchar column (347 Prisma models at authoring time).
--
-- Explicitly EXCLUDES `payments`, `marketplace_orders`, and `webhook_events`
-- per BAN-005 (provider callbacks and cross-tenant payment/marketplace lookups),
-- plus Prisma's internal `_prisma_migrations` metadata table.
--
-- Non-breaking defense-in-depth semantics:
--   - When `app.current_business_id` is set transaction-locally via
--     `set_config('app.current_business_id', $1, true)` (see `withTenantRlsContext`
--     in packages/db/src/rls.ts), PostgreSQL enforces strict tenant isolation on
--     all reads and writes at the database kernel layer.
--   - When `app.current_business_id` is unset/blank (migrations, admin sweeps,
--     unauthenticated webhooks, or unmigrated call sites), the policy permits
--     access so zero existing runtime paths break.

DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN
    SELECT DISTINCT c.table_name, c.column_name
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema
     AND t.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND t.table_type = 'BASE TABLE'
      AND c.column_name IN ('business_id', 'businessId')
      AND c.data_type IN ('text', 'character varying')
      AND c.table_name NOT IN (
        'payments',
        'marketplace_orders',
        'webhook_events',
        '_prisma_migrations'
      )
    ORDER BY c.table_name, c.column_name
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', rec.table_name);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON public.%I', rec.table_name);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON public.%I ' ||
      'USING (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL ' ||
      'OR %I = current_setting(''app.current_business_id'', true)) ' ||
      'WITH CHECK (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL ' ||
      'OR %I = current_setting(''app.current_business_id'', true))',
      rec.table_name,
      rec.column_name,
      rec.column_name
    );
  END LOOP;
END $$;
