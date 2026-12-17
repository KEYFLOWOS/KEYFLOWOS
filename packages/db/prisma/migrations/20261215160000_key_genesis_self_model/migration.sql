-- KEY GENESIS (KEY-GENESIS-001 / KG-02): Persistent Bitemporal Self-Model Tables + PostgreSQL RLS
-- Idempotent DDL so both fresh `migrate deploy` and `db push -> migrate deploy` adoption succeed cleanly.

CREATE TABLE IF NOT EXISTS "key_self_model_snapshots" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'PLATFORM',
    "business_id" TEXT,
    "state_kind" TEXT NOT NULL DEFAULT 'CURRENT',
    "version" INTEGER NOT NULL,
    "commit_sha" TEXT NOT NULL,
    "content_hash" TEXT NOT NULL,
    "parent_hash" TEXT,
    "valid_from" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "valid_to" TIMESTAMP(3),
    "recorded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "facets" JSONB NOT NULL DEFAULT '{}',
    "unavailable" JSONB NOT NULL DEFAULT '[]',
    "calibration" JSONB NOT NULL DEFAULT '{}',
    "summary" JSONB NOT NULL DEFAULT '{}',
    "created_by" TEXT NOT NULL,
    "verified_receipt" JSONB,

    CONSTRAINT "key_self_model_snapshots_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "key_self_model_entities" (
    "id" TEXT NOT NULL,
    "snapshot_id" TEXT NOT NULL,
    "business_id" TEXT,
    "entity_key" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "dimension" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "source_path" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "key_self_model_entities_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "key_self_model_edges" (
    "id" TEXT NOT NULL,
    "snapshot_id" TEXT NOT NULL,
    "business_id" TEXT,
    "from_key" TEXT NOT NULL,
    "to_key" TEXT NOT NULL,
    "relation_type" TEXT NOT NULL,
    "dimension" TEXT NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "key_self_model_edges_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "key_epistemic_claims" (
    "id" TEXT NOT NULL,
    "snapshot_id" TEXT NOT NULL,
    "business_id" TEXT,
    "subject_key" TEXT NOT NULL,
    "predicate" TEXT NOT NULL,
    "truth_value" TEXT NOT NULL,
    "claimed_value" JSONB,
    "confidence" DECIMAL(6,4) NOT NULL DEFAULT 0,
    "provenance_uri" TEXT NOT NULL,
    "provenance_hash" TEXT NOT NULL,
    "conflict_sources" JSONB NOT NULL DEFAULT '[]',
    "observed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "key_epistemic_claims_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "key_self_model_snapshots_scope_business_id_version_key" ON "key_self_model_snapshots"("scope", "business_id", "version");
CREATE INDEX IF NOT EXISTS "key_self_model_snapshots_scope_state_kind_valid_from_idx" ON "key_self_model_snapshots"("scope", "state_kind", "valid_from");
CREATE INDEX IF NOT EXISTS "key_self_model_snapshots_business_id_state_kind_idx" ON "key_self_model_snapshots"("business_id", "state_kind");
CREATE INDEX IF NOT EXISTS "key_self_model_snapshots_content_hash_idx" ON "key_self_model_snapshots"("content_hash");
CREATE INDEX IF NOT EXISTS "key_self_model_snapshots_commit_sha_idx" ON "key_self_model_snapshots"("commit_sha");

CREATE UNIQUE INDEX IF NOT EXISTS "key_self_model_entities_snapshot_id_entity_key_key" ON "key_self_model_entities"("snapshot_id", "entity_key");
CREATE INDEX IF NOT EXISTS "key_self_model_entities_snapshot_id_dimension_idx" ON "key_self_model_entities"("snapshot_id", "dimension");
CREATE INDEX IF NOT EXISTS "key_self_model_entities_business_id_idx" ON "key_self_model_entities"("business_id");

CREATE INDEX IF NOT EXISTS "key_self_model_edges_snapshot_id_from_key_idx" ON "key_self_model_edges"("snapshot_id", "from_key");
CREATE INDEX IF NOT EXISTS "key_self_model_edges_snapshot_id_to_key_idx" ON "key_self_model_edges"("snapshot_id", "to_key");
CREATE INDEX IF NOT EXISTS "key_self_model_edges_business_id_idx" ON "key_self_model_edges"("business_id");

CREATE INDEX IF NOT EXISTS "key_epistemic_claims_snapshot_id_truth_value_idx" ON "key_epistemic_claims"("snapshot_id", "truth_value");
CREATE INDEX IF NOT EXISTS "key_epistemic_claims_subject_key_predicate_idx" ON "key_epistemic_claims"("subject_key", "predicate");
CREATE INDEX IF NOT EXISTS "key_epistemic_claims_business_id_idx" ON "key_epistemic_claims"("business_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'key_self_model_entities_snapshot_id_fkey') THEN
    ALTER TABLE "key_self_model_entities" ADD CONSTRAINT "key_self_model_entities_snapshot_id_fkey"
      FOREIGN KEY ("snapshot_id") REFERENCES "key_self_model_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'key_self_model_edges_snapshot_id_fkey') THEN
    ALTER TABLE "key_self_model_edges" ADD CONSTRAINT "key_self_model_edges_snapshot_id_fkey"
      FOREIGN KEY ("snapshot_id") REFERENCES "key_self_model_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'key_epistemic_claims_snapshot_id_fkey') THEN
    ALTER TABLE "key_epistemic_claims" ADD CONSTRAINT "key_epistemic_claims_snapshot_id_fkey"
      FOREIGN KEY ("snapshot_id") REFERENCES "key_self_model_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- EG-011 PostgreSQL Row-Level Security (non-breaking NULL pass-through + tenant isolation)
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
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON public.%I USING (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL OR business_id IS NULL OR business_id::text = current_setting(''app.current_business_id'', true)) WITH CHECK (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL OR business_id IS NULL OR business_id::text = current_setting(''app.current_business_id'', true))',
      tbl
    );
  END LOOP;
END $$;
