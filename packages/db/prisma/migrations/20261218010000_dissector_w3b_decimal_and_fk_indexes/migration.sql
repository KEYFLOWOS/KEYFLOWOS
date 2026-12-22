-- Wave 3B (Dissector DB Schema Hardening):
-- 1. Convert 19 remaining monetary Float columns to exact DECIMAL(18,4).
-- 2. Add 14 tenant-scoped composite indexes on hot unindexed foreign keys.

ALTER TABLE "genome_finance_snapshots"
  ALTER COLUMN "monthly_expenses" TYPE DECIMAL(18,4) USING CASE WHEN "monthly_expenses" IS NULL THEN NULL ELSE ROUND("monthly_expenses"::numeric, 4) END,
  ALTER COLUMN "cash_on_hand" TYPE DECIMAL(18,4) USING CASE WHEN "cash_on_hand" IS NULL THEN NULL ELSE ROUND("cash_on_hand"::numeric, 4) END,
  ALTER COLUMN "accounts_receivable" TYPE DECIMAL(18,4) USING CASE WHEN "accounts_receivable" IS NULL THEN NULL ELSE ROUND("accounts_receivable"::numeric, 4) END,
  ALTER COLUMN "accounts_payable" TYPE DECIMAL(18,4) USING CASE WHEN "accounts_payable" IS NULL THEN NULL ELSE ROUND("accounts_payable"::numeric, 4) END,
  ALTER COLUMN "average_ticket" TYPE DECIMAL(18,4) USING CASE WHEN "average_ticket" IS NULL THEN NULL ELSE ROUND("average_ticket"::numeric, 4) END;

ALTER TABLE "genome_growth_channels"
  ALTER COLUMN "target_cac" TYPE DECIMAL(18,4) USING CASE WHEN "target_cac" IS NULL THEN NULL ELSE ROUND("target_cac"::numeric, 4) END;

ALTER TABLE "genome_marketing_snapshots"
  ALTER COLUMN "blended_cac" TYPE DECIMAL(18,4) USING CASE WHEN "blended_cac" IS NULL THEN NULL ELSE ROUND("blended_cac"::numeric, 4) END;

ALTER TABLE "revenue_profiles"
  ALTER COLUMN "average_order_value" TYPE DECIMAL(18,4) USING CASE WHEN "average_order_value" IS NULL THEN NULL ELSE ROUND("average_order_value"::numeric, 4) END;

ALTER TABLE "finance_profiles"
  ALTER COLUMN "startup_capital" TYPE DECIMAL(18,4) USING CASE WHEN "startup_capital" IS NULL THEN NULL ELSE ROUND("startup_capital"::numeric, 4) END,
  ALTER COLUMN "current_cash_reserve" TYPE DECIMAL(18,4) USING CASE WHEN "current_cash_reserve" IS NULL THEN NULL ELSE ROUND("current_cash_reserve"::numeric, 4) END,
  ALTER COLUMN "monthly_burn_rate" TYPE DECIMAL(18,4) USING CASE WHEN "monthly_burn_rate" IS NULL THEN NULL ELSE ROUND("monthly_burn_rate"::numeric, 4) END,
  ALTER COLUMN "debt_total" TYPE DECIMAL(18,4) USING CASE WHEN "debt_total" IS NULL THEN NULL ELSE ROUND("debt_total"::numeric, 4) END,
  ALTER COLUMN "funding_raised" TYPE DECIMAL(18,4) USING CASE WHEN "funding_raised" IS NULL THEN NULL ELSE ROUND("funding_raised"::numeric, 4) END;

ALTER TABLE "promo_codes"
  ALTER COLUMN "value" TYPE DECIMAL(18,4) USING ROUND("value"::numeric, 4),
  ALTER COLUMN "min_order_value" TYPE DECIMAL(18,4) USING CASE WHEN "min_order_value" IS NULL THEN NULL ELSE ROUND("min_order_value"::numeric, 4) END;

ALTER TABLE "product_cost_profiles"
  ALTER COLUMN "shipping_estimate" TYPE DECIMAL(18,4) USING ROUND("shipping_estimate"::numeric, 4),
  ALTER COLUMN "duties_estimate" TYPE DECIMAL(18,4) USING ROUND("duties_estimate"::numeric, 4);

ALTER TABLE "business_autonomy_profiles"
  ALTER COLUMN "max_daily_spend_ttd" TYPE DECIMAL(18,4) USING ROUND("max_daily_spend_ttd"::numeric, 4);

ALTER TABLE "leads"
  ALTER COLUMN "estimated_value" TYPE DECIMAL(18,4) USING CASE WHEN "estimated_value" IS NULL THEN NULL ELSE ROUND("estimated_value"::numeric, 4) END;

-- 14 composite tenant-scoped FK indexes
CREATE INDEX IF NOT EXISTS "bookings_business_id_service_id_idx" ON "bookings"("business_id", "service_id");
CREATE INDEX IF NOT EXISTS "invoices_business_id_tax_rate_id_idx" ON "invoices"("business_id", "tax_rate_id");
CREATE INDEX IF NOT EXISTS "invoices_business_id_campaign_id_idx" ON "invoices"("business_id", "campaign_id");
CREATE INDEX IF NOT EXISTS "payment_links_business_id_invoice_id_idx" ON "payment_links"("business_id", "invoice_id");
CREATE INDEX IF NOT EXISTS "time_entries_business_id_task_id_idx" ON "time_entries"("business_id", "task_id");
CREATE INDEX IF NOT EXISTS "time_entries_business_id_invoice_id_idx" ON "time_entries"("business_id", "invoice_id");
CREATE INDEX IF NOT EXISTS "support_tickets_business_id_assigned_to_id_idx" ON "support_tickets"("business_id", "assigned_to_id");
CREATE INDEX IF NOT EXISTS "recurring_invoices_business_id_contact_id_idx" ON "recurring_invoices"("business_id", "contact_id");
CREATE INDEX IF NOT EXISTS "payroll_items_business_id_assignment_id_idx" ON "payroll_items"("business_id", "assignment_id");
CREATE INDEX IF NOT EXISTS "message_intakes_business_id_thread_id_idx" ON "message_intakes"("business_id", "thread_id");
CREATE INDEX IF NOT EXISTS "expenses_business_id_tax_rate_id_idx" ON "expenses"("business_id", "tax_rate_id");
CREATE INDEX IF NOT EXISTS "marketplace_listings_business_id_product_id_idx" ON "marketplace_listings"("business_id", "product_id");
CREATE INDEX IF NOT EXISTS "fulfillment_routes_business_id_listing_id_idx" ON "fulfillment_routes"("business_id", "listing_id");
CREATE INDEX IF NOT EXISTS "fulfillment_routes_business_id_warehouse_id_idx" ON "fulfillment_routes"("business_id", "warehouse_id");
