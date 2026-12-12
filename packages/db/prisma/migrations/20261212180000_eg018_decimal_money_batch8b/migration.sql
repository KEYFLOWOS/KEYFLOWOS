-- LC-D41 Wave 37m (EG-018): Migrate Batch 8b of legacy IEEE-754 Float money columns to exact DECIMAL(18,4).
-- Covers 2 columns on Payment (amount, processor_fee) (9 -> 7 locked Float money columns).
-- Reversal: ALTER COLUMN ... TYPE DOUBLE PRECISION.

ALTER TABLE "payments"
  ALTER COLUMN "amount" TYPE DECIMAL(18,4) USING ROUND("amount"::numeric, 4),
  ALTER COLUMN "processor_fee" TYPE DECIMAL(18,4) USING ROUND("processor_fee"::numeric, 4);
