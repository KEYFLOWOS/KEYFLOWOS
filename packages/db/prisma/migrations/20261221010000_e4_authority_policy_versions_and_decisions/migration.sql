-- H1-E4-POLICY-SCHEMA / V1-E4-POLICY-STATES (D-383 A, D-388, D-414):
-- Immutable versioned authority policy table + append-only authority decision log
-- with PostgreSQL FORCE ROW LEVEL SECURITY, JSON policy v1 backfill, and
-- BEFORE UPDATE OR DELETE immutability triggers.

CREATE TABLE IF NOT EXISTS "authority_policy_versions" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "version_number" INTEGER NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'DRAFT',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "currency" TEXT NOT NULL,
    "policy_json" JSONB NOT NULL,
    "effective_from" TIMESTAMP(3),
    "created_by_user_id" TEXT NOT NULL,
    "confirmed_by_user_id" TEXT,
    "confirmed_at" TIMESTAMP(3),
    "approved_by" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "authority_policy_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "authority_decisions" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "policy_version_id" TEXT,
    "policy_version_number" INTEGER NOT NULL DEFAULT 0,
    "policy_state" TEXT NOT NULL,
    "approval_request_id" TEXT,
    "requester_id" TEXT NOT NULL,
    "request_type" TEXT NOT NULL,
    "amount" DECIMAL(19,4),
    "currency" TEXT NOT NULL,
    "allowed" BOOLEAN NOT NULL,
    "auto_approve_allowed" BOOLEAN NOT NULL,
    "required_approvals" INTEGER NOT NULL,
    "matched_rules" JSONB NOT NULL DEFAULT '[]',
    "violations" JSONB NOT NULL DEFAULT '[]',
    "cumulative_totals" JSONB NOT NULL DEFAULT '{}',
    "recused_user_ids" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "authority_decisions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "authority_policy_versions_business_id_version_number_key"
  ON "authority_policy_versions"("business_id", "version_number");
CREATE INDEX IF NOT EXISTS "authority_policy_versions_business_id_state_created_at_idx"
  ON "authority_policy_versions"("business_id", "state", "created_at");
CREATE INDEX IF NOT EXISTS "authority_policy_versions_business_id_created_at_idx"
  ON "authority_policy_versions"("business_id", "created_at");

CREATE INDEX IF NOT EXISTS "authority_decisions_business_id_created_at_idx"
  ON "authority_decisions"("business_id", "created_at");
CREATE INDEX IF NOT EXISTS "authority_decisions_business_id_approval_request_id_idx"
  ON "authority_decisions"("business_id", "approval_request_id");
CREATE INDEX IF NOT EXISTS "authority_decisions_business_id_policy_version_id_idx"
  ON "authority_decisions"("business_id", "policy_version_id");
CREATE INDEX IF NOT EXISTS "authority_decisions_policy_version_id_idx"
  ON "authority_decisions"("policy_version_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'authority_policy_versions_business_id_fkey') THEN
    ALTER TABLE "authority_policy_versions" ADD CONSTRAINT "authority_policy_versions_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'authority_decisions_business_id_fkey') THEN
    ALTER TABLE "authority_decisions" ADD CONSTRAINT "authority_decisions_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'authority_decisions_policy_version_id_fkey') THEN
    ALTER TABLE "authority_decisions" ADD CONSTRAINT "authority_decisions_policy_version_id_fkey"
      FOREIGN KEY ("policy_version_id") REFERENCES "authority_policy_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Copy any existing Business.metaData.authorityMatrix JSON policy into version 1 (idempotent).
INSERT INTO "authority_policy_versions" (
  "id",
  "business_id",
  "version_number",
  "state",
  "enabled",
  "currency",
  "policy_json",
  "effective_from",
  "created_by_user_id",
  "confirmed_by_user_id",
  "confirmed_at",
  "approved_by",
  "created_at"
)
SELECT
  'apv_mig_' || md5(b."id" || ':v1'),
  b."id",
  1,
  CASE
    WHEN COALESCE((b."meta_data"->'authorityMatrix'->>'enabled')::boolean, false) THEN 'ACTIVE'
    ELSE 'DRAFT'
  END,
  COALESCE((b."meta_data"->'authorityMatrix'->>'enabled')::boolean, false),
  COALESCE(
    NULLIF(TRIM(b."meta_data"->'authorityMatrix'->>'currency'), ''),
    NULLIF(TRIM(b."currency"), ''),
    'USD'
  ),
  b."meta_data"->'authorityMatrix',
  CASE
    WHEN COALESCE((b."meta_data"->'authorityMatrix'->>'enabled')::boolean, false) THEN CURRENT_TIMESTAMP
    ELSE NULL
  END,
  COALESCE(b."owner_id", 'system_migration'),
  CASE
    WHEN COALESCE((b."meta_data"->'authorityMatrix'->>'enabled')::boolean, false) THEN COALESCE(b."owner_id", 'system_migration')
    ELSE NULL
  END,
  CASE
    WHEN COALESCE((b."meta_data"->'authorityMatrix'->>'enabled')::boolean, false) THEN CURRENT_TIMESTAMP
    ELSE NULL
  END,
  CASE
    WHEN COALESCE((b."meta_data"->'authorityMatrix'->>'enabled')::boolean, false)
      THEN jsonb_build_array(COALESCE(b."owner_id", 'system_migration'))
    ELSE '[]'::jsonb
  END,
  CURRENT_TIMESTAMP
FROM "businesses" b
WHERE b."meta_data" IS NOT NULL
  AND jsonb_typeof(b."meta_data") = 'object'
  AND b."meta_data" ? 'authorityMatrix'
  AND jsonb_typeof(b."meta_data"->'authorityMatrix') = 'object'
  AND NOT EXISTS (
    SELECT 1
    FROM "authority_policy_versions" v
    WHERE v."business_id" = b."id"
      AND v."version_number" = 1
  );

-- EG-011 PostgreSQL FORCE ROW LEVEL SECURITY + strict fail-closed tenant_isolation_policy
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'authority_policy_versions',
    'authority_decisions'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON public.%I ' ||
      'USING (' ||
      '  (COALESCE(current_setting(''app.rls_strict'', true), '''') <> ''on'' ' ||
      '   AND NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL) ' ||
      '  OR business_id = NULLIF(current_setting(''app.current_business_id'', true), '''')' ||
      ') ' ||
      'WITH CHECK (' ||
      '  (COALESCE(current_setting(''app.rls_strict'', true), '''') <> ''on'' ' ||
      '   AND NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL) ' ||
      '  OR business_id = NULLIF(current_setting(''app.current_business_id'', true), '''')' ||
      ')',
      tbl
    );
  END LOOP;
END $$;

-- Immutability triggers: forbid UPDATE unconditionally and forbid direct DELETE
-- (pg_trigger_depth() <= 1 blocks direct SQL/Prisma DELETE while permitting
-- cascading cleanup only when the parent businesses row itself is deleted).
CREATE OR REPLACE FUNCTION keyflow_forbid_authority_ledger_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Table % is immutable and append-only: UPDATE is forbidden', TG_TABLE_NAME
      USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' AND pg_trigger_depth() <= 1 THEN
    RAISE EXCEPTION 'Table % is immutable and append-only: DELETE is forbidden', TG_TABLE_NAME
      USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS authority_policy_versions_immutable_trg ON "authority_policy_versions";
CREATE TRIGGER authority_policy_versions_immutable_trg
  BEFORE UPDATE OR DELETE ON "authority_policy_versions"
  FOR EACH ROW
  EXECUTE FUNCTION keyflow_forbid_authority_ledger_mutation();

DROP TRIGGER IF EXISTS authority_decisions_immutable_trg ON "authority_decisions";
CREATE TRIGGER authority_decisions_immutable_trg
  BEFORE UPDATE OR DELETE ON "authority_decisions"
  FOR EACH ROW
  EXECUTE FUNCTION keyflow_forbid_authority_ledger_mutation();
