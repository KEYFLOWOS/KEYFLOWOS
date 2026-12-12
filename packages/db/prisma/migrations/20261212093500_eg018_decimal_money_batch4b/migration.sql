-- LC-D41 Wave 37f (EG-018): Migrate Batch 4b of legacy IEEE-754 Float money columns to exact DECIMAL(18,4).
-- Covers 12 columns across 6 Costing, Margin, Supplier, Tier-Pricing & SubscriptionPayment models (59 -> 47 locked Float money columns).
-- Reversal: ALTER COLUMN ... TYPE DOUBLE PRECISION.

ALTER TABLE "product_cost_profiles"
  ALTER COLUMN "landed_cost_estimate" TYPE DECIMAL(18,4) USING ROUND("landed_cost_estimate"::numeric, 4),
  ALTER COLUMN "packaging_cost" TYPE DECIMAL(18,4) USING ROUND("packaging_cost"::numeric, 4),
  ALTER COLUMN "source_cost" TYPE DECIMAL(18,4) USING ROUND("source_cost"::numeric, 4),
  ALTER COLUMN "transaction_cost" TYPE DECIMAL(18,4) USING ROUND("transaction_cost"::numeric, 4);

ALTER TABLE "margin_snapshots"
  ALTER COLUMN "gross_profit" TYPE DECIMAL(18,4) USING ROUND("gross_profit"::numeric, 4),
  ALTER COLUMN "landed_cost_estimate" TYPE DECIMAL(18,4) USING ROUND("landed_cost_estimate"::numeric, 4),
  ALTER COLUMN "selling_price" TYPE DECIMAL(18,4) USING ROUND("selling_price"::numeric, 4),
  ALTER COLUMN "source_cost" TYPE DECIMAL(18,4) USING ROUND("source_cost"::numeric, 4);

ALTER TABLE "supplier_products"
  ALTER COLUMN "normalized_price" TYPE DECIMAL(18,4) USING ROUND("normalized_price"::numeric, 4);

ALTER TABLE "product_source_links"
  ALTER COLUMN "source_cost" TYPE DECIMAL(18,4) USING ROUND("source_cost"::numeric, 4);

ALTER TABLE "product_tier_prices"
  ALTER COLUMN "price" TYPE DECIMAL(18,4) USING ROUND("price"::numeric, 4);

ALTER TABLE "subscription_payments"
  ALTER COLUMN "amount" TYPE DECIMAL(18,4) USING ROUND("amount"::numeric, 4);
