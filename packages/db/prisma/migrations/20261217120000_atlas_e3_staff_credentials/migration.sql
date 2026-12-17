-- ATLAS-E3 (LC-D57d E3, CAP-CREDENTIALS-RESOURCES-COMMISSIONS), packet Claude-RSCH-20261217-E3-r3 M1, first slice:
-- staff credentials as rows linked to a staff member, and the credential codes a service requires.
-- Additive only: a new table and a defaulted column; no data rewritten. Idempotent DDL.

CREATE TABLE IF NOT EXISTS "staff_credentials" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "staff_member_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "issued_on" DATE,
    "expires_on" DATE,
    "verified_at" TIMESTAMP(3),
    "verified_by_user_id" TEXT,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "staff_credentials_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "staff_credentials_business_id_staff_member_id_idx" ON "staff_credentials"("business_id", "staff_member_id");
CREATE INDEX IF NOT EXISTS "staff_credentials_business_id_code_expires_on_idx" ON "staff_credentials"("business_id", "code", "expires_on");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'staff_credentials_business_id_fkey') THEN
    ALTER TABLE "staff_credentials" ADD CONSTRAINT "staff_credentials_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'staff_credentials_staff_member_id_fkey') THEN
    ALTER TABLE "staff_credentials" ADD CONSTRAINT "staff_credentials_staff_member_id_fkey"
      FOREIGN KEY ("staff_member_id") REFERENCES "staff_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "services" ADD COLUMN IF NOT EXISTS "required_qualification_codes" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- EG-011 PostgreSQL Row-Level Security (non-breaking NULL pass-through + tenant isolation)
DO $$
BEGIN
  EXECUTE 'ALTER TABLE public.staff_credentials ENABLE ROW LEVEL SECURITY';
  EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_policy ON public.staff_credentials';
  EXECUTE 'CREATE POLICY tenant_isolation_policy ON public.staff_credentials USING (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL OR business_id IS NULL OR business_id::text = current_setting(''app.current_business_id'', true)) WITH CHECK (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL OR business_id IS NULL OR business_id::text = current_setting(''app.current_business_id'', true))';
END $$;
