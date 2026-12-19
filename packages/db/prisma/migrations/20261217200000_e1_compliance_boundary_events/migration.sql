-- E1 CAP-NON-PHI-GUARD (LC-D57c, migration M1): append-only Non-PHI boundary event log + PostgreSQL RLS.
-- Additive only, no backfill. Down: DROP TABLE "compliance_boundary_events".
-- Idempotent DDL so both fresh `migrate deploy` and `db push -> migrate deploy` adoption succeed cleanly.

CREATE TABLE IF NOT EXISTS "compliance_boundary_events" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "surface" TEXT,
    "entity_type" TEXT,
    "entity_id" TEXT,
    "actor_kind" TEXT NOT NULL,
    "actor_user_id" TEXT,
    "violation_kinds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "violation_paths" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "mode_from" TEXT,
    "mode_to" TEXT,
    "resolved_from" TEXT,
    "counts" JSONB,
    "request_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compliance_boundary_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "compliance_boundary_events_business_id_created_at_idx" ON "compliance_boundary_events"("business_id", "created_at");
CREATE INDEX IF NOT EXISTS "compliance_boundary_events_business_id_kind_created_at_idx" ON "compliance_boundary_events"("business_id", "kind", "created_at");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'compliance_boundary_events_business_id_fkey') THEN
    ALTER TABLE "compliance_boundary_events" ADD CONSTRAINT "compliance_boundary_events_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- EG-011 PostgreSQL Row-Level Security (non-breaking NULL pass-through + tenant isolation)
DO $$
BEGIN
  EXECUTE 'ALTER TABLE public.compliance_boundary_events ENABLE ROW LEVEL SECURITY';
  EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_policy ON public.compliance_boundary_events';
  EXECUTE 'CREATE POLICY tenant_isolation_policy ON public.compliance_boundary_events USING (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL OR business_id::text = current_setting(''app.current_business_id'', true)) WITH CHECK (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL OR business_id::text = current_setting(''app.current_business_id'', true))';
END $$;
