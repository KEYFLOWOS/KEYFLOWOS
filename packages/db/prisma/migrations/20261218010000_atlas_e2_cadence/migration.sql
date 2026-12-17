-- ATLAS-E2 (LC-D63d; packet Claude-RSCH-20261217-E2-r2): relational store for
-- CAP-RECALL-AND-MAINTENANCE-CADENCE. Additive only: four new tables, no column
-- dropped, Business.complianceData untouched. Idempotent DDL so both a fresh
-- `migrate deploy` and a `db push -> migrate deploy` adoption succeed.

CREATE TABLE IF NOT EXISTS "cadence_rules" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "interval_unit" TEXT NOT NULL DEFAULT 'DAY',
    "interval_count" INTEGER NOT NULL DEFAULT 0,
    "lead_notice_days" INTEGER NOT NULL DEFAULT 14,
    "overdue_grace_days" INTEGER NOT NULL DEFAULT 0,
    "anchor" TEXT NOT NULL DEFAULT 'LAST_COMPLETED',
    "subject_type" TEXT NOT NULL DEFAULT 'CONTACT',
    "trigger_service_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "settle_on_service_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "source" TEXT NOT NULL DEFAULT 'USER',
    "source_pack_id" TEXT,
    "user_edited" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cadence_rules_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "service_equipment" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "model_number" TEXT,
    "serial_number" TEXT,
    "site_label" TEXT,
    "installed_at" TIMESTAMP(3),
    "warranty_expires_at" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "service_equipment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "cadence_enrollments" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "rule_id" TEXT NOT NULL,
    "contact_id" TEXT,
    "equipment_id" TEXT,
    "external_ref" TEXT,
    "subject_key" TEXT NOT NULL,
    "subject_label" TEXT NOT NULL,
    "last_completed_at" TIMESTAMP(3),
    "explicit_due_at" TIMESTAMP(3),
    "next_due_at" TIMESTAMP(3),
    "next_due_date" TEXT,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "paused_reason" TEXT,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cadence_enrollments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "cadence_completions" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "enrollment_id" TEXT NOT NULL,
    "completed_at" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL,
    "source_ref" TEXT,
    "actor_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cadence_completions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "cadence_rules_business_id_key_key" ON "cadence_rules"("business_id", "key");
CREATE INDEX IF NOT EXISTS "cadence_rules_business_id_active_idx" ON "cadence_rules"("business_id", "active");

CREATE UNIQUE INDEX IF NOT EXISTS "service_equipment_business_id_serial_number_key" ON "service_equipment"("business_id", "serial_number");
CREATE INDEX IF NOT EXISTS "service_equipment_business_id_contact_id_idx" ON "service_equipment"("business_id", "contact_id");

CREATE UNIQUE INDEX IF NOT EXISTS "cadence_enrollments_rule_id_subject_key_key" ON "cadence_enrollments"("rule_id", "subject_key");
CREATE INDEX IF NOT EXISTS "cadence_enrollments_business_id_next_due_at_idx" ON "cadence_enrollments"("business_id", "next_due_at");
CREATE INDEX IF NOT EXISTS "cadence_enrollments_business_id_contact_id_idx" ON "cadence_enrollments"("business_id", "contact_id");
CREATE INDEX IF NOT EXISTS "cadence_enrollments_business_id_equipment_id_idx" ON "cadence_enrollments"("business_id", "equipment_id");

CREATE UNIQUE INDEX IF NOT EXISTS "cadence_completions_enrollment_id_source_ref_key" ON "cadence_completions"("enrollment_id", "source_ref");
CREATE INDEX IF NOT EXISTS "cadence_completions_business_id_enrollment_id_idx" ON "cadence_completions"("business_id", "enrollment_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cadence_rules_business_id_fkey') THEN
    ALTER TABLE "cadence_rules" ADD CONSTRAINT "cadence_rules_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_equipment_business_id_fkey') THEN
    ALTER TABLE "service_equipment" ADD CONSTRAINT "service_equipment_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_equipment_contact_id_fkey') THEN
    ALTER TABLE "service_equipment" ADD CONSTRAINT "service_equipment_contact_id_fkey"
      FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cadence_enrollments_business_id_fkey') THEN
    ALTER TABLE "cadence_enrollments" ADD CONSTRAINT "cadence_enrollments_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cadence_enrollments_rule_id_fkey') THEN
    ALTER TABLE "cadence_enrollments" ADD CONSTRAINT "cadence_enrollments_rule_id_fkey"
      FOREIGN KEY ("rule_id") REFERENCES "cadence_rules"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cadence_enrollments_contact_id_fkey') THEN
    ALTER TABLE "cadence_enrollments" ADD CONSTRAINT "cadence_enrollments_contact_id_fkey"
      FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cadence_enrollments_equipment_id_fkey') THEN
    ALTER TABLE "cadence_enrollments" ADD CONSTRAINT "cadence_enrollments_equipment_id_fkey"
      FOREIGN KEY ("equipment_id") REFERENCES "service_equipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cadence_completions_business_id_fkey') THEN
    ALTER TABLE "cadence_completions" ADD CONSTRAINT "cadence_completions_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cadence_completions_enrollment_id_fkey') THEN
    ALTER TABLE "cadence_completions" ADD CONSTRAINT "cadence_completions_enrollment_id_fkey"
      FOREIGN KEY ("enrollment_id") REFERENCES "cadence_enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- EG-011 PostgreSQL Row-Level Security (non-breaking NULL pass-through + tenant isolation),
-- as 20261211010000_universal_tenant_rls_all_business_tables applies to every business table.
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'cadence_rules',
    'service_equipment',
    'cadence_enrollments',
    'cadence_completions'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON public.%I USING (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL OR business_id IS NULL OR business_id::text = current_setting(''app.current_business_id'', true)) WITH CHECK (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL OR business_id IS NULL OR business_id::text = current_setting(''app.current_business_id'', true))',
      tbl
    );
  END LOOP;
END $$;
