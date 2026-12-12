-- LC-D41 Wave 37d (EG-018): Migrate Batch 3 of legacy IEEE-754 Float money columns to exact DECIMAL(18,4).
-- Covers 18 columns across 10 Storefront, Commerce, Retainer, Keystore, SEO & Finance Genome models (86 -> 68 locked Float money columns).
-- Reversal: ALTER COLUMN ... TYPE DOUBLE PRECISION.

ALTER TABLE "storefront_conversion_daily"
  ALTER COLUMN "revenue" TYPE DECIMAL(18,4) USING ROUND("revenue"::numeric, 4);

ALTER TABLE "pre_orders"
  ALTER COLUMN "deposit_amount" TYPE DECIMAL(18,4) USING ROUND("deposit_amount"::numeric, 4),
  ALTER COLUMN "total" TYPE DECIMAL(18,4) USING ROUND("total"::numeric, 4),
  ALTER COLUMN "unit_price" TYPE DECIMAL(18,4) USING ROUND("unit_price"::numeric, 4);

ALTER TABLE "project_milestones"
  ALTER COLUMN "amount" TYPE DECIMAL(18,4) USING ROUND("amount"::numeric, 4);

ALTER TABLE "time_cost_entries"
  ALTER COLUMN "cost_amount" TYPE DECIMAL(18,4) USING ROUND("cost_amount"::numeric, 4);

ALTER TABLE "community_quote_requests"
  ALTER COLUMN "budget_max" TYPE DECIMAL(18,4) USING ROUND("budget_max"::numeric, 4),
  ALTER COLUMN "budget_min" TYPE DECIMAL(18,4) USING ROUND("budget_min"::numeric, 4);

ALTER TABLE "retainer_periods"
  ALTER COLUMN "amount_billed" TYPE DECIMAL(18,4) USING ROUND("amount_billed"::numeric, 4);

ALTER TABLE "seo_pages"
  ALTER COLUMN "revenue" TYPE DECIMAL(18,4) USING ROUND("revenue"::numeric, 4);

ALTER TABLE "genome_finance_snapshots"
  ALTER COLUMN "gross_profit" TYPE DECIMAL(18,4) USING ROUND("gross_profit"::numeric, 4),
  ALTER COLUMN "net_profit" TYPE DECIMAL(18,4) USING ROUND("net_profit"::numeric, 4),
  ALTER COLUMN "revenue" TYPE DECIMAL(18,4) USING ROUND("revenue"::numeric, 4),
  ALTER COLUMN "tax_reserve" TYPE DECIMAL(18,4) USING ROUND("tax_reserve"::numeric, 4);

ALTER TABLE "keystore_service_orders"
  ALTER COLUMN "deposit_amount" TYPE DECIMAL(18,4) USING ROUND("deposit_amount"::numeric, 4),
  ALTER COLUMN "estimated_price" TYPE DECIMAL(18,4) USING ROUND("estimated_price"::numeric, 4),
  ALTER COLUMN "final_price" TYPE DECIMAL(18,4) USING ROUND("final_price"::numeric, 4);

ALTER TABLE "retainer_agreements"
  ALTER COLUMN "monthly_amount" TYPE DECIMAL(18,4) USING ROUND("monthly_amount"::numeric, 4);
