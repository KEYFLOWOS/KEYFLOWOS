-- IA-012 R8 (R7A-S2 / R6A-S4 UPDATE half, D-384 Ruling 3):
-- Additive migration (does NOT modify 20261202000000_ia012_r7_contact_phone_trigger)
-- closing the UPDATE half of the contact phone-change trigger: when an UPDATE
-- changes no phone column, phone_updated_at may never be moved backwards or cleared
-- to NULL. Approval-only updates (approve-contact) keep OLD.phone_updated_at and
-- their written approval columns intact.
--
-- Reversal:
--   Re-apply 20261202000000_ia012_r7_contact_phone_trigger/migration.sql function body.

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
  ELSE
    -- Prevent stamp-only backdating or clearing when no phone column changed.
    IF OLD.phone_updated_at IS NOT NULL THEN
      IF NEW.phone_updated_at IS NULL OR NEW.phone_updated_at < OLD.phone_updated_at THEN
        NEW.phone_updated_at := OLD.phone_updated_at;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
