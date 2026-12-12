-- LC-D41 Wave 37j (EG-018): Migrate Batch 7a of legacy IEEE-754 Float money columns to exact DECIMAL(18,4).
-- Covers 4 columns across Service (2) and Expense (2) (22 -> 18 locked Float money columns).
-- Reversal: ALTER COLUMN ... TYPE DOUBLE PRECISION.

ALTER TABLE "services"
  ALTER COLUMN "price" TYPE DECIMAL(18,4) USING ROUND("price"::numeric, 4),
  ALTER COLUMN "deposit_value" TYPE DECIMAL(18,4) USING ROUND("deposit_value"::numeric, 4);

ALTER TABLE "expenses"
  ALTER COLUMN "amount" TYPE DECIMAL(18,4) USING ROUND("amount"::numeric, 4),
  ALTER COLUMN "tax_amount" TYPE DECIMAL(18,4) USING ROUND("tax_amount"::numeric, 4);
