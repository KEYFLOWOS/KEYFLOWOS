-- IA-012 R5/R6 (S4-R, S2-R, R5A-S1 / D-384 R3): additive, nullable, reversible
-- governance columns + contact phone-change timestamp/approval-clearing trigger.
-- Reversal:
--   DROP TRIGGER IF EXISTS trg_contacts_stamp_phone_updated_at ON "contacts";
--   DROP FUNCTION IF EXISTS public.kf_contacts_stamp_phone_updated_at();
--   ALTER TABLE "contacts"
--     DROP COLUMN IF EXISTS "phone_updated_at",
--     DROP COLUMN IF EXISTS "phone_voice_approved_at",
--     DROP COLUMN IF EXISTS "phone_voice_approved_by",
--     DROP COLUMN IF EXISTS "phone_voice_approved_phone";
--   ALTER TABLE "content_requests"
--     DROP COLUMN IF EXISTS "approval_request_id";

ALTER TABLE "contacts"
  ADD COLUMN IF NOT EXISTS "phone_updated_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "phone_voice_approved_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "phone_voice_approved_by" TEXT,
  ADD COLUMN IF NOT EXISTS "phone_voice_approved_phone" TEXT;

ALTER TABLE "content_requests"
  ADD COLUMN IF NOT EXISTS "approval_request_id" TEXT;

-- Backfill existing rows that already have a phone number so established contacts
-- preserve their historical age rather than failing closed as unstamped.
UPDATE "contacts"
SET "phone_updated_at" = COALESCE("updated_at", "created_at")
WHERE "phone_updated_at" IS NULL
  AND (
    COALESCE(TRIM("phone"), '') <> ''
    OR COALESCE(TRIM("phone_normalized"), '') <> ''
    OR COALESCE(TRIM("secondary_phone"), '') <> ''
    OR COALESCE(TRIM("whatsapp_number"), '') <> ''
  );

-- Enforce D-384 Ruling 3 at the database layer across all writers (CRM merge,
-- data-quality, Google Contacts sync, signature parser, tRPC, direct updates):
-- changing any phone column restarts the 24-hour wait and clears owner approval.
CREATE OR REPLACE FUNCTION public.kf_contacts_stamp_phone_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.phone_updated_at IS NULL AND (
      COALESCE(TRIM(NEW.phone), '') <> ''
      OR COALESCE(TRIM(NEW.phone_normalized), '') <> ''
      OR COALESCE(TRIM(NEW.secondary_phone), '') <> ''
      OR COALESCE(TRIM(NEW.whatsapp_number), '') <> ''
    ) THEN
      NEW.phone_updated_at := NOW();
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.phone IS DISTINCT FROM OLD.phone
     OR NEW.phone_normalized IS DISTINCT FROM OLD.phone_normalized
     OR NEW.secondary_phone IS DISTINCT FROM OLD.secondary_phone
     OR NEW.whatsapp_number IS DISTINCT FROM OLD.whatsapp_number
  THEN
    NEW.phone_updated_at := NOW();
    NEW.phone_voice_approved_at := NULL;
    NEW.phone_voice_approved_by := NULL;
    NEW.phone_voice_approved_phone := NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_contacts_stamp_phone_updated_at ON "contacts";
CREATE TRIGGER trg_contacts_stamp_phone_updated_at
  BEFORE INSERT OR UPDATE ON "contacts"
  FOR EACH ROW
  EXECUTE FUNCTION public.kf_contacts_stamp_phone_updated_at();

