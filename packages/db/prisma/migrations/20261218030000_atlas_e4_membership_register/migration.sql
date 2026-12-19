-- ATLAS-E4 (LC-D57d E4, CAP-SPLIT-PAYER-AND-DUES part B), packet Claude-RSCH-20261217-E4-r2, first slice:
-- the association membership register (plans, members on contacts, committees and seats).
-- Additive only: four new tables; no existing table or row is changed. Idempotent DDL.
-- Dues are integer minor units (BIGINT); calendar dates are DATE read in the business time zone.

CREATE TABLE IF NOT EXISTS "membership_plans" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "tier_code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "dues_amount_minor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "grace_days" INTEGER NOT NULL DEFAULT 30,
    "voting_eligible" BOOLEAN NOT NULL DEFAULT true,
    "credits_required_hundredths" INTEGER,
    "cycle_months" INTEGER,
    "category_minimums" JSONB,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "membership_plans_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "membership_plans_business_id_tier_code_key" ON "membership_plans"("business_id", "tier_code");
CREATE INDEX IF NOT EXISTS "membership_plans_business_id_idx" ON "membership_plans"("business_id");

CREATE TABLE IF NOT EXISTS "association_members" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "plan_id" TEXT NOT NULL,
    "member_number" TEXT,
    "joined_on" DATE NOT NULL,
    "paid_through" DATE,
    "suspended_at" TIMESTAMP(3),
    "suspension_reason" TEXT,
    "cycle_start_on" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "association_members_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "association_members_business_id_contact_id_key" ON "association_members"("business_id", "contact_id");
CREATE UNIQUE INDEX IF NOT EXISTS "association_members_business_id_member_number_key" ON "association_members"("business_id", "member_number");
CREATE INDEX IF NOT EXISTS "association_members_business_id_plan_id_idx" ON "association_members"("business_id", "plan_id");

CREATE TABLE IF NOT EXISTS "committees" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "committees_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "committees_business_id_idx" ON "committees"("business_id");

CREATE TABLE IF NOT EXISTS "committee_seats" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "committee_id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "voting_seat" BOOLEAN NOT NULL DEFAULT false,
    "from_on" DATE NOT NULL,
    "to_on" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "committee_seats_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "committee_seats_business_id_committee_id_idx" ON "committee_seats"("business_id", "committee_id");
CREATE INDEX IF NOT EXISTS "committee_seats_business_id_member_id_idx" ON "committee_seats"("business_id", "member_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'membership_plans_business_id_fkey') THEN
    ALTER TABLE "membership_plans" ADD CONSTRAINT "membership_plans_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'association_members_business_id_fkey') THEN
    ALTER TABLE "association_members" ADD CONSTRAINT "association_members_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'association_members_contact_id_fkey') THEN
    ALTER TABLE "association_members" ADD CONSTRAINT "association_members_contact_id_fkey"
      FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'association_members_plan_id_fkey') THEN
    ALTER TABLE "association_members" ADD CONSTRAINT "association_members_plan_id_fkey"
      FOREIGN KEY ("plan_id") REFERENCES "membership_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'committees_business_id_fkey') THEN
    ALTER TABLE "committees" ADD CONSTRAINT "committees_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'committee_seats_business_id_fkey') THEN
    ALTER TABLE "committee_seats" ADD CONSTRAINT "committee_seats_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'committee_seats_committee_id_fkey') THEN
    ALTER TABLE "committee_seats" ADD CONSTRAINT "committee_seats_committee_id_fkey"
      FOREIGN KEY ("committee_id") REFERENCES "committees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'committee_seats_member_id_fkey') THEN
    ALTER TABLE "committee_seats" ADD CONSTRAINT "committee_seats_member_id_fkey"
      FOREIGN KEY ("member_id") REFERENCES "association_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- EG-011 PostgreSQL Row-Level Security (non-breaking NULL pass-through + tenant isolation)
DO $$
BEGIN
  EXECUTE 'ALTER TABLE public.membership_plans ENABLE ROW LEVEL SECURITY';
  EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_policy ON public.membership_plans';
  EXECUTE 'CREATE POLICY tenant_isolation_policy ON public.membership_plans USING (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL OR business_id IS NULL OR business_id::text = current_setting(''app.current_business_id'', true)) WITH CHECK (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL OR business_id IS NULL OR business_id::text = current_setting(''app.current_business_id'', true))';
  EXECUTE 'ALTER TABLE public.association_members ENABLE ROW LEVEL SECURITY';
  EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_policy ON public.association_members';
  EXECUTE 'CREATE POLICY tenant_isolation_policy ON public.association_members USING (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL OR business_id IS NULL OR business_id::text = current_setting(''app.current_business_id'', true)) WITH CHECK (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL OR business_id IS NULL OR business_id::text = current_setting(''app.current_business_id'', true))';
  EXECUTE 'ALTER TABLE public.committees ENABLE ROW LEVEL SECURITY';
  EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_policy ON public.committees';
  EXECUTE 'CREATE POLICY tenant_isolation_policy ON public.committees USING (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL OR business_id IS NULL OR business_id::text = current_setting(''app.current_business_id'', true)) WITH CHECK (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL OR business_id IS NULL OR business_id::text = current_setting(''app.current_business_id'', true))';
  EXECUTE 'ALTER TABLE public.committee_seats ENABLE ROW LEVEL SECURITY';
  EXECUTE 'DROP POLICY IF EXISTS tenant_isolation_policy ON public.committee_seats';
  EXECUTE 'CREATE POLICY tenant_isolation_policy ON public.committee_seats USING (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL OR business_id IS NULL OR business_id::text = current_setting(''app.current_business_id'', true)) WITH CHECK (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL OR business_id IS NULL OR business_id::text = current_setting(''app.current_business_id'', true))';
END $$;
