-- LC-D41 Wave 37h (EG-018): Migrate Batch 6a of legacy IEEE-754 Float money columns to exact DECIMAL(18,4).
-- Covers 5 columns across 5 CRM, Contracts, Projects, Subscriptions & Recurring Billing models (35 -> 30 locked Float money columns).
-- Reversal: ALTER COLUMN ... TYPE DOUBLE PRECISION.

ALTER TABLE "contracts"
  ALTER COLUMN "contract_value" TYPE DECIMAL(18,4) USING ROUND("contract_value"::numeric, 4);

ALTER TABLE "contacts"
  ALTER COLUMN "lifetime_value" TYPE DECIMAL(18,4) USING ROUND("lifetime_value"::numeric, 4);

ALTER TABLE "projects"
  ALTER COLUMN "budget_amount" TYPE DECIMAL(18,4) USING ROUND("budget_amount"::numeric, 4);

ALTER TABLE "subscriptions"
  ALTER COLUMN "price_monthly" TYPE DECIMAL(18,4) USING ROUND("price_monthly"::numeric, 4);

ALTER TABLE "recurring_invoices"
  ALTER COLUMN "amount" TYPE DECIMAL(18,4) USING ROUND("amount"::numeric, 4);
