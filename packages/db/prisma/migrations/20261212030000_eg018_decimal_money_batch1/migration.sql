-- LC-D41 Wave 37b (EG-018): Migrate Batch 1 of legacy IEEE-754 Float money columns to exact DECIMAL.
-- Covers 9 columns across 6 isolated models (121 -> 112 locked Float money columns).
-- Reversal: ALTER COLUMN ... TYPE DOUBLE PRECISION.

ALTER TABLE "autonomy_daily_spends"
  ALTER COLUMN "amount_ttd" TYPE DECIMAL(18,4) USING ROUND("amount_ttd"::numeric, 4);

ALTER TABLE "change_orders"
  ALTER COLUMN "additional_amount" TYPE DECIMAL(18,4) USING ROUND("additional_amount"::numeric, 4);

ALTER TABLE "customs_declarations"
  ALTER COLUMN "duty_amount" TYPE DECIMAL(18,4) USING ROUND("duty_amount"::numeric, 4),
  ALTER COLUMN "vat_amount" TYPE DECIMAL(18,4) USING ROUND("vat_amount"::numeric, 4);

ALTER TABLE "llm_provider_costs"
  ALTER COLUMN "input_cost" TYPE DECIMAL(18,6) USING ROUND("input_cost"::numeric, 6),
  ALTER COLUMN "output_cost" TYPE DECIMAL(18,6) USING ROUND("output_cost"::numeric, 6),
  ALTER COLUMN "total_cost" TYPE DECIMAL(18,6) USING ROUND("total_cost"::numeric, 6);

ALTER TABLE "supplier_variants"
  ALTER COLUMN "price" TYPE DECIMAL(18,4) USING ROUND("price"::numeric, 4);

ALTER TABLE "community_resource_downloads"
  ALTER COLUMN "price_paid" TYPE DECIMAL(18,4) USING ROUND("price_paid"::numeric, 4);
