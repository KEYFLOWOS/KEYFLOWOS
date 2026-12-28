-- RR-MIGRATION-CASH-TARGET (V1-72, D-336 / OQ-19):
-- Additive isolated migration adding nullable cash_runway_target_months (DOUBLE PRECISION)
-- on businesses. Existing rows stay NULL (null preserves today's 3-month default); no backfill.
-- Read and written by RR-CASH-TARGET.

ALTER TABLE "businesses"
  ADD COLUMN IF NOT EXISTS "cash_runway_target_months" DOUBLE PRECISION;
