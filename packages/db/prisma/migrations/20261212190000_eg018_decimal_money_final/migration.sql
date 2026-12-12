-- LC-D41 Wave 37n (EG-018 FINAL CLOSURE): Migrate the final 7 legacy IEEE-754 Float money columns to exact DECIMAL(18,4).
-- Covers 7 columns across Invoice (5) and InvoiceItem (2) (7 -> 0 locked Float money columns — 121/121 = 100% eliminated!).
-- Reversal: ALTER COLUMN ... TYPE DOUBLE PRECISION.

ALTER TABLE "invoices"
  ALTER COLUMN "subtotal" TYPE DECIMAL(18,4) USING ROUND("subtotal"::numeric, 4),
  ALTER COLUMN "tax_amount" TYPE DECIMAL(18,4) USING ROUND("tax_amount"::numeric, 4),
  ALTER COLUMN "discount_value" TYPE DECIMAL(18,4) USING ROUND("discount_value"::numeric, 4),
  ALTER COLUMN "discount_amount" TYPE DECIMAL(18,4) USING ROUND("discount_amount"::numeric, 4),
  ALTER COLUMN "total" TYPE DECIMAL(18,4) USING ROUND("total"::numeric, 4);

ALTER TABLE "invoice_items"
  ALTER COLUMN "unit_price" TYPE DECIMAL(18,4) USING ROUND("unit_price"::numeric, 4),
  ALTER COLUMN "total" TYPE DECIMAL(18,4) USING ROUND("total"::numeric, 4);
