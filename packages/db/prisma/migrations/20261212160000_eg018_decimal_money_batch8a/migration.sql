-- LC-D41 Wave 37l (EG-018): Migrate Batch 8a of legacy IEEE-754 Float money columns to exact DECIMAL(18,4).
-- Covers 7 columns across Quote (5) and QuoteItem (2) (16 -> 9 locked Float money columns).
-- Reversal: ALTER COLUMN ... TYPE DOUBLE PRECISION.

ALTER TABLE "quotes"
  ALTER COLUMN "subtotal" TYPE DECIMAL(18,4) USING ROUND("subtotal"::numeric, 4),
  ALTER COLUMN "tax_amount" TYPE DECIMAL(18,4) USING ROUND("tax_amount"::numeric, 4),
  ALTER COLUMN "discount_value" TYPE DECIMAL(18,4) USING ROUND("discount_value"::numeric, 4),
  ALTER COLUMN "discount_amount" TYPE DECIMAL(18,4) USING ROUND("discount_amount"::numeric, 4),
  ALTER COLUMN "total" TYPE DECIMAL(18,4) USING ROUND("total"::numeric, 4);

ALTER TABLE "quote_items"
  ALTER COLUMN "unit_price" TYPE DECIMAL(18,4) USING ROUND("unit_price"::numeric, 4),
  ALTER COLUMN "total" TYPE DECIMAL(18,4) USING ROUND("total"::numeric, 4);
