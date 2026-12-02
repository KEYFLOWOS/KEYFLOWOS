-- IA-012 R7 (R6A-S3, R6A-S4, R6A-S6 / R6A-C6, D-384 Ruling 3):
-- Separate additive migration (restoring 20261201000000_ia012_r5_governance_columns
-- to its original column-only R5 body) that backfills phone_updated_at and installs
-- the UTC, INSERT-hardened contact phone-change trigger.
--
-- Deploy note (R6A-C6):
--   - The backfill UPDATE rewrites existing rows that have a phone number and NULL
--     phone_updated_at in one statement; safe at pilot scale.
--   - Changing phone_normalized also triggers a 24-hour wait reset and clears prior
--     owner approvals (fail-closed), so running scripts/backfill-phone-keys.ts on
--     rows whose phone_normalized changes will restart their wait.
--
-- Reversal:
--   DROP TRIGGER IF EXISTS trg_contacts_stamp_phone_updated_at ON "contacts";
--   DROP FUNCTION IF EXISTS public.kf_contacts_stamp_phone_updated_at();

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
-- data-quality, Google Contacts sync, signature parser, tRPC, raw SQL):
--   - INSERT with any phone forces UTC phone_updated_at and clears supplied approval columns (R6A-S3, R6A-S4).
--   - UPDATE changing any phone column forces UTC phone_updated_at and clears owner approvals (R6A-S3).
CREATE OR REPLACE FUNCTION public.kf_contacts_stamp_phone_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF COALESCE(TRIM(NEW.phone), '') <> ''
       OR COALESCE(TRIM(NEW.phone_normalized), '') <> ''
       OR COALESCE(TRIM(NEW.secondary_phone), '') <> ''
       OR COALESCE(TRIM(NEW.whatsapp_number), '') <> ''
    THEN
      NEW.phone_updated_at := (NOW() AT TIME ZONE 'UTC');
    END IF;
    NEW.phone_voice_approved_at := NULL;
    NEW.phone_voice_approved_by := NULL;
    NEW.phone_voice_approved_phone := NULL;
    RETURN NEW;
  END IF;

  IF NEW.phone IS DISTINCT FROM OLD.phone
     OR NEW.phone_normalized IS DISTINCT FROM OLD.phone_normalized
     OR NEW.secondary_phone IS DISTINCT FROM OLD.secondary_phone
     OR NEW.whatsapp_number IS DISTINCT FROM OLD.whatsapp_number
  THEN
    NEW.phone_updated_at := (NOW() AT TIME ZONE 'UTC');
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
