-- H1-E3-DISPATCH-SCHEMA (D-414 Rulings #4, #5, #6 — OQ-E3-01, OQ-E3-02, OQ-E3-03)
-- 1. Extend staff_members with optional per-business unique membership_id and is_contractor (non-seat resource profile).
-- 2. Create normalized dispatch & persistent worker-device session tables:
--      location_profiles (1:1 extension on org_units),
--      dispatch_campaigns (server-minted >=128-bit public_code),
--      dispatch_jobs (1:1 on bookings + requires_authenticated_completion + completion audit),
--      crew_assignments (free business role label per D-388),
--      job_proof_photos (bound to media_assets),
--      worker_device_sessions (device-bound rotating SHA-256 hashed refresh session with instant revocation).
-- 3. Enable & FORCE fail-closed PostgreSQL Row-Level Security (app.rls_strict) on all 6 new tenant tables.

-- 1. StaffMember additive extensions
ALTER TABLE "staff_members"
  ADD COLUMN IF NOT EXISTS "membership_id" TEXT,
  ADD COLUMN IF NOT EXISTS "is_contractor" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS "staff_members_business_id_membership_id_key"
  ON "staff_members"("business_id", "membership_id");
CREATE INDEX IF NOT EXISTS "staff_members_membership_id_idx"
  ON "staff_members"("membership_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'staff_members_membership_id_fkey') THEN
    ALTER TABLE "staff_members"
      ADD CONSTRAINT "staff_members_membership_id_fkey"
      FOREIGN KEY ("membership_id") REFERENCES "memberships"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 2. LocationProfile (1:1 extension on OrgUnit where type = 'BRANCH', OQ-E3-01)
CREATE TABLE IF NOT EXISTS "location_profiles" (
  "id" TEXT NOT NULL,
  "business_id" TEXT NOT NULL,
  "org_unit_id" TEXT NOT NULL,
  "timezone" TEXT NOT NULL DEFAULT 'UTC',
  "daily_job_cap" INTEGER NOT NULL DEFAULT 20,
  "slot_duration_minutes" INTEGER NOT NULL DEFAULT 60,
  "is_public" BOOLEAN NOT NULL DEFAULT false,
  "public_key" TEXT,
  "opening_hours" JSONB,
  "portal_notes" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "legacy_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "location_profiles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "location_profiles_org_unit_id_key"
  ON "location_profiles"("org_unit_id");
CREATE UNIQUE INDEX IF NOT EXISTS "location_profiles_public_key_key"
  ON "location_profiles"("public_key");
CREATE UNIQUE INDEX IF NOT EXISTS "location_profiles_business_id_legacy_id_key"
  ON "location_profiles"("business_id", "legacy_id");
CREATE INDEX IF NOT EXISTS "location_profiles_business_id_idx"
  ON "location_profiles"("business_id");
CREATE INDEX IF NOT EXISTS "location_profiles_business_id_active_idx"
  ON "location_profiles"("business_id", "active");
CREATE INDEX IF NOT EXISTS "location_profiles_org_unit_id_idx"
  ON "location_profiles"("org_unit_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'location_profiles_business_id_fkey') THEN
    ALTER TABLE "location_profiles"
      ADD CONSTRAINT "location_profiles_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'location_profiles_org_unit_id_fkey') THEN
    ALTER TABLE "location_profiles"
      ADD CONSTRAINT "location_profiles_org_unit_id_fkey"
      FOREIGN KEY ("org_unit_id") REFERENCES "org_units"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 3. DispatchCampaign (E3 §3.4)
CREATE TABLE IF NOT EXISTS "dispatch_campaigns" (
  "id" TEXT NOT NULL,
  "business_id" TEXT NOT NULL,
  "org_unit_id" TEXT,
  "service_id" TEXT,
  "label" TEXT NOT NULL,
  "public_code" TEXT NOT NULL,
  "cap_override" INTEGER,
  "source_channel" TEXT,
  "utm_source" TEXT,
  "utm_campaign" TEXT,
  "starts_at" TIMESTAMP(3),
  "ends_at" TIMESTAMP(3),
  "active" BOOLEAN NOT NULL DEFAULT true,
  "legacy_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "dispatch_campaigns_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "dispatch_campaigns_public_code_key"
  ON "dispatch_campaigns"("public_code");
CREATE UNIQUE INDEX IF NOT EXISTS "dispatch_campaigns_business_id_legacy_id_key"
  ON "dispatch_campaigns"("business_id", "legacy_id");
CREATE INDEX IF NOT EXISTS "dispatch_campaigns_business_id_active_idx"
  ON "dispatch_campaigns"("business_id", "active");
CREATE INDEX IF NOT EXISTS "dispatch_campaigns_org_unit_id_idx"
  ON "dispatch_campaigns"("org_unit_id");
CREATE INDEX IF NOT EXISTS "dispatch_campaigns_service_id_idx"
  ON "dispatch_campaigns"("service_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dispatch_campaigns_business_id_fkey') THEN
    ALTER TABLE "dispatch_campaigns"
      ADD CONSTRAINT "dispatch_campaigns_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dispatch_campaigns_org_unit_id_fkey') THEN
    ALTER TABLE "dispatch_campaigns"
      ADD CONSTRAINT "dispatch_campaigns_org_unit_id_fkey"
      FOREIGN KEY ("org_unit_id") REFERENCES "org_units"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dispatch_campaigns_service_id_fkey') THEN
    ALTER TABLE "dispatch_campaigns"
      ADD CONSTRAINT "dispatch_campaigns_service_id_fkey"
      FOREIGN KEY ("service_id") REFERENCES "services"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 4. DispatchJob (1:1 on Booking, E3 §3.1 + D-414 Ruling #5)
CREATE TABLE IF NOT EXISTS "dispatch_jobs" (
  "id" TEXT NOT NULL,
  "business_id" TEXT NOT NULL,
  "booking_id" TEXT NOT NULL,
  "org_unit_id" TEXT,
  "campaign_id" TEXT,
  "job_number" TEXT NOT NULL,
  "field_state" TEXT NOT NULL DEFAULT 'ASSIGNED',
  "requires_authenticated_completion" BOOLEAN NOT NULL DEFAULT true,
  "site_address" TEXT,
  "access_notes" TEXT,
  "completion_notes" TEXT,
  "incomplete_reason" TEXT,
  "completed_by_user_id" TEXT,
  "completed_by_membership_id" TEXT,
  "completion_override_by_user_id" TEXT,
  "completion_override_reason" TEXT,
  "completed_at" TIMESTAMP(3),
  "reschedule_count" INTEGER NOT NULL DEFAULT 0,
  "parent_job_id" TEXT,
  "legacy_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "dispatch_jobs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "dispatch_jobs_booking_id_key"
  ON "dispatch_jobs"("booking_id");
CREATE UNIQUE INDEX IF NOT EXISTS "dispatch_jobs_business_id_job_number_key"
  ON "dispatch_jobs"("business_id", "job_number");
CREATE UNIQUE INDEX IF NOT EXISTS "dispatch_jobs_business_id_legacy_id_key"
  ON "dispatch_jobs"("business_id", "legacy_id");
CREATE INDEX IF NOT EXISTS "dispatch_jobs_business_id_field_state_idx"
  ON "dispatch_jobs"("business_id", "field_state");
CREATE INDEX IF NOT EXISTS "dispatch_jobs_business_id_org_unit_id_idx"
  ON "dispatch_jobs"("business_id", "org_unit_id");
CREATE INDEX IF NOT EXISTS "dispatch_jobs_campaign_id_idx"
  ON "dispatch_jobs"("campaign_id");
CREATE INDEX IF NOT EXISTS "dispatch_jobs_parent_job_id_idx"
  ON "dispatch_jobs"("parent_job_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dispatch_jobs_business_id_fkey') THEN
    ALTER TABLE "dispatch_jobs"
      ADD CONSTRAINT "dispatch_jobs_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dispatch_jobs_booking_id_fkey') THEN
    ALTER TABLE "dispatch_jobs"
      ADD CONSTRAINT "dispatch_jobs_booking_id_fkey"
      FOREIGN KEY ("booking_id") REFERENCES "bookings"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dispatch_jobs_org_unit_id_fkey') THEN
    ALTER TABLE "dispatch_jobs"
      ADD CONSTRAINT "dispatch_jobs_org_unit_id_fkey"
      FOREIGN KEY ("org_unit_id") REFERENCES "org_units"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dispatch_jobs_campaign_id_fkey') THEN
    ALTER TABLE "dispatch_jobs"
      ADD CONSTRAINT "dispatch_jobs_campaign_id_fkey"
      FOREIGN KEY ("campaign_id") REFERENCES "dispatch_campaigns"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dispatch_jobs_parent_job_id_fkey') THEN
    ALTER TABLE "dispatch_jobs"
      ADD CONSTRAINT "dispatch_jobs_parent_job_id_fkey"
      FOREIGN KEY ("parent_job_id") REFERENCES "dispatch_jobs"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 5. CrewAssignment (E3 §3.2 — free business role label per D-388)
CREATE TABLE IF NOT EXISTS "crew_assignments" (
  "id" TEXT NOT NULL,
  "business_id" TEXT NOT NULL,
  "dispatch_job_id" TEXT NOT NULL,
  "staff_member_id" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'worker',
  "is_lead" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "crew_assignments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "crew_assignments_dispatch_job_id_staff_member_id_key"
  ON "crew_assignments"("dispatch_job_id", "staff_member_id");
CREATE INDEX IF NOT EXISTS "crew_assignments_business_id_staff_member_id_idx"
  ON "crew_assignments"("business_id", "staff_member_id");
CREATE INDEX IF NOT EXISTS "crew_assignments_dispatch_job_id_idx"
  ON "crew_assignments"("dispatch_job_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crew_assignments_business_id_fkey') THEN
    ALTER TABLE "crew_assignments"
      ADD CONSTRAINT "crew_assignments_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crew_assignments_dispatch_job_id_fkey') THEN
    ALTER TABLE "crew_assignments"
      ADD CONSTRAINT "crew_assignments_dispatch_job_id_fkey"
      FOREIGN KEY ("dispatch_job_id") REFERENCES "dispatch_jobs"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crew_assignments_staff_member_id_fkey') THEN
    ALTER TABLE "crew_assignments"
      ADD CONSTRAINT "crew_assignments_staff_member_id_fkey"
      FOREIGN KEY ("staff_member_id") REFERENCES "staff_members"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 6. JobProofPhoto (E3 §3.7 — references MediaAsset)
CREATE TABLE IF NOT EXISTS "job_proof_photos" (
  "id" TEXT NOT NULL,
  "business_id" TEXT NOT NULL,
  "dispatch_job_id" TEXT NOT NULL,
  "media_asset_id" TEXT NOT NULL,
  "caption" TEXT,
  "sha256_hex" TEXT,
  "metadata_stripped" BOOLEAN NOT NULL DEFAULT false,
  "captured_by_user_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "job_proof_photos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "job_proof_photos_dispatch_job_id_media_asset_id_key"
  ON "job_proof_photos"("dispatch_job_id", "media_asset_id");
CREATE INDEX IF NOT EXISTS "job_proof_photos_business_id_dispatch_job_id_idx"
  ON "job_proof_photos"("business_id", "dispatch_job_id");
CREATE INDEX IF NOT EXISTS "job_proof_photos_media_asset_id_idx"
  ON "job_proof_photos"("media_asset_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'job_proof_photos_business_id_fkey') THEN
    ALTER TABLE "job_proof_photos"
      ADD CONSTRAINT "job_proof_photos_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'job_proof_photos_dispatch_job_id_fkey') THEN
    ALTER TABLE "job_proof_photos"
      ADD CONSTRAINT "job_proof_photos_dispatch_job_id_fkey"
      FOREIGN KEY ("dispatch_job_id") REFERENCES "dispatch_jobs"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'job_proof_photos_media_asset_id_fkey') THEN
    ALTER TABLE "job_proof_photos"
      ADD CONSTRAINT "job_proof_photos_media_asset_id_fkey"
      FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 7. WorkerDeviceSession (D-414 Ruling #5 — persistent device-bound rotating session with instant revocation)
CREATE TABLE IF NOT EXISTS "worker_device_sessions" (
  "id" TEXT NOT NULL,
  "business_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "membership_id" TEXT NOT NULL,
  "device_id" TEXT NOT NULL,
  "device_label" TEXT,
  "token_hash" TEXT NOT NULL,
  "token_family_id" TEXT NOT NULL,
  "previous_token_hash" TEXT,
  "rotation_count" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "revoked_at" TIMESTAMP(3),
  "revoked_by_user_id" TEXT,
  "revoke_reason" TEXT,
  "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "worker_device_sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "worker_device_sessions_token_hash_key"
  ON "worker_device_sessions"("token_hash");
CREATE UNIQUE INDEX IF NOT EXISTS "worker_device_sessions_business_id_membership_id_device_id_key"
  ON "worker_device_sessions"("business_id", "membership_id", "device_id");
CREATE INDEX IF NOT EXISTS "worker_device_sessions_business_id_user_id_status_idx"
  ON "worker_device_sessions"("business_id", "user_id", "status");
CREATE INDEX IF NOT EXISTS "worker_device_sessions_business_id_membership_id_status_idx"
  ON "worker_device_sessions"("business_id", "membership_id", "status");
CREATE INDEX IF NOT EXISTS "worker_device_sessions_token_family_id_idx"
  ON "worker_device_sessions"("token_family_id");
CREATE INDEX IF NOT EXISTS "worker_device_sessions_user_id_idx"
  ON "worker_device_sessions"("user_id");
CREATE INDEX IF NOT EXISTS "worker_device_sessions_membership_id_idx"
  ON "worker_device_sessions"("membership_id");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'worker_device_sessions_business_id_fkey') THEN
    ALTER TABLE "worker_device_sessions"
      ADD CONSTRAINT "worker_device_sessions_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'worker_device_sessions_user_id_fkey') THEN
    ALTER TABLE "worker_device_sessions"
      ADD CONSTRAINT "worker_device_sessions_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'worker_device_sessions_membership_id_fkey') THEN
    ALTER TABLE "worker_device_sessions"
      ADD CONSTRAINT "worker_device_sessions_membership_id_fkey"
      FOREIGN KEY ("membership_id") REFERENCES "memberships"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 8. Fail-closed PostgreSQL RLS (ENABLE + FORCE ROW LEVEL SECURITY + app.rls_strict) on all 6 new tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'location_profiles',
    'dispatch_campaigns',
    'dispatch_jobs',
    'crew_assignments',
    'job_proof_photos',
    'worker_device_sessions'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON public.%I '
      'USING ('
      '  (COALESCE(current_setting(''app.rls_strict'', true), '''') <> ''on'' '
      '   AND NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL) '
      '  OR ("business_id")::text = NULLIF(current_setting(''app.current_business_id'', true), '''')'
      ') '
      'WITH CHECK ('
      '  (COALESCE(current_setting(''app.rls_strict'', true), '''') <> ''on'' '
      '   AND NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL) '
      '  OR ("business_id")::text = NULLIF(current_setting(''app.current_business_id'', true), '''')'
      ')',
      tbl
    );
  END LOOP;
END $$;
