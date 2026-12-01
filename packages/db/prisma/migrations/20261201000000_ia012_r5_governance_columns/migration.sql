-- IA-012 R5 (S4-R, S2-R): additive, nullable, reversible governance columns.
-- Reversal:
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
