-- LC-D41 Wave 37g (EG-018): Migrate Batch 5 of legacy IEEE-754 Float money columns to exact DECIMAL.
-- Covers 12 columns across 8 Operations, AI Usage, Authority, Calendar, Finance, Inventory & Procurement models (47 -> 35 locked Float money columns).
-- Reversal: ALTER COLUMN ... TYPE DOUBLE PRECISION.

ALTER TABLE "calendar_events"
  ALTER COLUMN "amount" TYPE DECIMAL(18,4) USING ROUND("amount"::numeric, 4);

ALTER TABLE "activities"
  ALTER COLUMN "revenue_impact" TYPE DECIMAL(18,4) USING ROUND("revenue_impact"::numeric, 4);

ALTER TABLE "ai_usage_logs"
  ALTER COLUMN "estimated_cost" TYPE DECIMAL(18,6) USING ROUND("estimated_cost"::numeric, 6);

ALTER TABLE "inventory_stocks"
  ALTER COLUMN "cost_per_unit" TYPE DECIMAL(24,12) USING ROUND("cost_per_unit"::numeric, 12);

ALTER TABLE "purchase_orders"
  ALTER COLUMN "subtotal" TYPE DECIMAL(18,4) USING ROUND("subtotal"::numeric, 4),
  ALTER COLUMN "shipping_cost" TYPE DECIMAL(18,4) USING ROUND("shipping_cost"::numeric, 4),
  ALTER COLUMN "tax_amount" TYPE DECIMAL(18,4) USING ROUND("tax_amount"::numeric, 4),
  ALTER COLUMN "total" TYPE DECIMAL(18,4) USING ROUND("total"::numeric, 4);

ALTER TABLE "authority_grants"
  ALTER COLUMN "max_amount" TYPE DECIMAL(18,4) USING ROUND("max_amount"::numeric, 4);

ALTER TABLE "finance_action_items"
  ALTER COLUMN "amount" TYPE DECIMAL(18,4) USING ROUND("amount"::numeric, 4);

ALTER TABLE "community_opportunities"
  ALTER COLUMN "budget_min" TYPE DECIMAL(18,4) USING ROUND("budget_min"::numeric, 4),
  ALTER COLUMN "budget_max" TYPE DECIMAL(18,4) USING ROUND("budget_max"::numeric, 4);
