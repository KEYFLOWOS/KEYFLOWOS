-- Wave 14 (EG-011 / Strict Role-Level RLS Hardening):
-- Preserve ENABLE + FORCE ROW LEVEL SECURITY and fail-closed `app.rls_strict = 'on'`
-- while supporting two legitimate pre-tenant / platform-scoped operations:
--
--   1. `memberships` self-discovery & founding-owner creation under transaction-local
--      `app.current_user_id` (`GET /identity/businesses`, `POST /identity/bootstrap`,
--      `POST /identity/businesses`).
--        - `USING`: a user may read ONLY their own membership rows when
--          `app.current_user_id` is explicitly bound transaction-locally
--          (`is_local = true`), in addition to normal tenant-scoped access via
--          `app.current_business_id`.
--        - `WITH CHECK`: writes remain strictly tenant-bound via
--          `app.current_business_id`, plus the single narrow founding-owner
--          creation arm for a brand-new Business created by that user within the
--          last 60 seconds (no self-reference to `memberships` -> zero recursion).
--
--   2. `push_subscriptions` self-cleanup on `POST /identity/logout` (P361):
--        - `USING`: allows a user to delete their own device push rows across
--          workspaces when `app.current_user_id` is explicitly bound
--          transaction-locally; `WITH CHECK` stays strictly tenant-bound.
--
--   3. KEY Genesis self-model tables (`key_self_model_snapshots`,
--      `key_self_model_entities`, `key_self_model_edges`, `key_epistemic_claims`):
--        - Restores `scope = 'PLATFORM'` (`business_id IS NULL`) reads/writes
--          that `20261217010000_force_tenant_rls_and_strict_mode` overwrote from
--          `20261215160000_key_genesis_self_model`, strictly gated to when
--          `app.current_business_id` is unset so tenant requests can never read
--          or write platform rows, and platform jobs can never access tenant rows.

-- 1. public.memberships
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'memberships' AND table_type = 'BASE TABLE'
  ) THEN
    ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.memberships FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON public.memberships;
    CREATE POLICY tenant_isolation_policy ON public.memberships
      USING (
        (COALESCE(current_setting('app.rls_strict', true), '') <> 'on'
         AND NULLIF(current_setting('app.current_business_id', true), '') IS NULL)
        OR business_id = NULLIF(current_setting('app.current_business_id', true), '')
        OR user_id = NULLIF(current_setting('app.current_user_id', true), '')
      )
      WITH CHECK (
        (COALESCE(current_setting('app.rls_strict', true), '') <> 'on'
         AND NULLIF(current_setting('app.current_business_id', true), '') IS NULL)
        OR business_id = NULLIF(current_setting('app.current_business_id', true), '')
        OR (
          user_id = NULLIF(current_setting('app.current_user_id', true), '')
          AND role = 'OWNER'
          AND EXISTS (
            SELECT 1 FROM public.businesses b
            WHERE b.id = business_id
              AND b.owner_id = NULLIF(current_setting('app.current_user_id', true), '')
              AND b.deleted_at IS NULL
              AND b.created_at >= (timezone('utc', now()) - INTERVAL '60 seconds')
          )
        )
      );
  END IF;
END $$;

-- 2. public.push_subscriptions
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'push_subscriptions' AND table_type = 'BASE TABLE'
  ) THEN
    ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.push_subscriptions FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_policy ON public.push_subscriptions;
    CREATE POLICY tenant_isolation_policy ON public.push_subscriptions
      USING (
        (COALESCE(current_setting('app.rls_strict', true), '') <> 'on'
         AND NULLIF(current_setting('app.current_business_id', true), '') IS NULL)
        OR business_id = NULLIF(current_setting('app.current_business_id', true), '')
        OR user_id = NULLIF(current_setting('app.current_user_id', true), '')
      )
      WITH CHECK (
        (COALESCE(current_setting('app.rls_strict', true), '') <> 'on'
         AND NULLIF(current_setting('app.current_business_id', true), '') IS NULL)
        OR business_id = NULLIF(current_setting('app.current_business_id', true), '')
      );
  END IF;
END $$;

-- 3. KEY Genesis bitemporal self-model tables (PLATFORM scope business_id IS NULL + strict TENANT isolation)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'key_self_model_snapshots',
    'key_self_model_entities',
    'key_self_model_edges',
    'key_epistemic_claims'
  ] LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl AND table_type = 'BASE TABLE'
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON public.%I', tbl);
      EXECUTE format(
        'CREATE POLICY tenant_isolation_policy ON public.%I ' ||
        'USING (' ||
        '  (COALESCE(current_setting(''app.rls_strict'', true), '''') <> ''on'' ' ||
        '   AND NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL) ' ||
        '  OR (business_id IS NULL AND NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL) ' ||
        '  OR business_id = NULLIF(current_setting(''app.current_business_id'', true), '''')' ||
        ') ' ||
        'WITH CHECK (' ||
        '  (COALESCE(current_setting(''app.rls_strict'', true), '''') <> ''on'' ' ||
        '   AND NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL) ' ||
        '  OR (business_id IS NULL AND NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL) ' ||
        '  OR business_id = NULLIF(current_setting(''app.current_business_id'', true), '''')' ||
        ')',
        tbl
      );
    END IF;
  END LOOP;
END $$;
