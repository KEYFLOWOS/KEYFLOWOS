-- LC-D41 Wave 37e (EG-018): Migrate Batch 4a of legacy IEEE-754 Float money columns to exact DECIMAL(18,4).
-- Covers 10 columns across 10 Project/Shipping/Expense/Subscription/Course/Revenue models (68 -> 58 locked Float money columns).
-- Reversal: ALTER COLUMN ... TYPE DOUBLE PRECISION.

ALTER TABLE "project_plan_events"
  ALTER COLUMN "estimated_cost" TYPE DECIMAL(18,4) USING ROUND("estimated_cost"::numeric, 4);

ALTER TABLE "project_plans"
  ALTER COLUMN "estimated_budget" TYPE DECIMAL(18,4) USING ROUND("estimated_budget"::numeric, 4);

ALTER TABLE "shipping_zones"
  ALTER COLUMN "base_fee" TYPE DECIMAL(18,4) USING ROUND("base_fee"::numeric, 4);

ALTER TABLE "expense_budgets"
  ALTER COLUMN "amount" TYPE DECIMAL(18,4) USING ROUND("amount"::numeric, 4);

ALTER TABLE "subscription_payments"
  ALTER COLUMN "amount" TYPE DECIMAL(18,4) USING ROUND("amount"::numeric, 4);

ALTER TABLE "recurring_expenses"
  ALTER COLUMN "amount" TYPE DECIMAL(18,4) USING ROUND("amount"::numeric, 4);

ALTER TABLE "courses"
  ALTER COLUMN "price" TYPE DECIMAL(18,4) USING ROUND("price"::numeric, 4);

ALTER TABLE "shipments"
  ALTER COLUMN "shipping_cost" TYPE DECIMAL(18,4) USING ROUND("shipping_cost"::numeric, 4);

ALTER TABLE "revenue_attributions"
  ALTER COLUMN "amount" TYPE DECIMAL(18,4) USING ROUND("amount"::numeric, 4);

ALTER TABLE "revenue_actions"
  ALTER COLUMN "amount_at_risk" TYPE DECIMAL(18,4) USING ROUND("amount_at_risk"::numeric, 4);
