-- Audit Finding 3 (EG-011 Hardening): Enforce FORCE ROW LEVEL SECURITY and
-- support fail-closed strict mode (`app.rls_strict = 'on'`) across all eligible
-- tenant-scoped base tables in `public`.
--
-- Why this migration exists:
--   1. `20261211010000_universal_tenant_rls_all_business_tables` ran
--      `ENABLE ROW LEVEL SECURITY` without `FORCE ROW LEVEL SECURITY`, allowing
--      table-owner connections (such as the default `keyflow` role) to bypass
--      RLS policies entirely. Adding `FORCE ROW LEVEL SECURITY` closes that
--      bypass so RLS applies even to table owners.
--   2. Adds a strict fail-closed GUC (`app.rls_strict = 'on'`). When active
--      (e.g. via the non-owner `keyflow_app` role or `withStrictTenantRlsContext`),
--      an unset/blank `app.current_business_id` admits ZERO rows and rejects
--      all writes instead of failing open.
--   3. Preserves BAN-005 exclusions (`payments`, `marketplace_orders`,
--      `webhook_events`) and `_prisma_migrations`.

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
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', rec.table_name);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON public.%I', rec.table_name);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON public.%I ' ||
      'USING (' ||
      '  (COALESCE(current_setting(''app.rls_strict'', true), '''') <> ''on'' ' ||
      '   AND NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL) ' ||
      '  OR %I = NULLIF(current_setting(''app.current_business_id'', true), '''')' ||
      ') ' ||
      'WITH CHECK (' ||
      '  (COALESCE(current_setting(''app.rls_strict'', true), '''') <> ''on'' ' ||
      '   AND NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL) ' ||
      '  OR %I = NULLIF(current_setting(''app.current_business_id'', true), '''')' ||
      ')',
      rec.table_name,
      rec.column_name,
      rec.column_name
    );
  END LOOP;
END $$;
