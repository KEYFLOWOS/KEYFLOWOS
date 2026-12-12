-- LC-D41 Wave 37c (EG-018): Migrate Batch 2 of legacy IEEE-754 Float money columns to exact DECIMAL(18,4).
-- Covers 26 columns across 14 Profile, Genome, Variant & Community models (112 -> 86 locked Float money columns).
-- Reversal: ALTER COLUMN ... TYPE DOUBLE PRECISION.

ALTER TABLE "offer_profiles"
  ALTER COLUMN "price_range_high" TYPE DECIMAL(18,4) USING ROUND("price_range_high"::numeric, 4),
  ALTER COLUMN "price_range_low" TYPE DECIMAL(18,4) USING ROUND("price_range_low"::numeric, 4),
  ALTER COLUMN "production_cost" TYPE DECIMAL(18,4) USING ROUND("production_cost"::numeric, 4);

ALTER TABLE "revenue_profiles"
  ALTER COLUMN "annual_revenue" TYPE DECIMAL(18,4) USING ROUND("annual_revenue"::numeric, 4),
  ALTER COLUMN "monthly_revenue" TYPE DECIMAL(18,4) USING ROUND("monthly_revenue"::numeric, 4),
  ALTER COLUMN "target_monthly_revenue" TYPE DECIMAL(18,4) USING ROUND("target_monthly_revenue"::numeric, 4);

ALTER TABLE "finance_profiles"
  ALTER COLUMN "monthly_fixed_costs" TYPE DECIMAL(18,4) USING ROUND("monthly_fixed_costs"::numeric, 4),
  ALTER COLUMN "monthly_variable_costs" TYPE DECIMAL(18,4) USING ROUND("monthly_variable_costs"::numeric, 4);

ALTER TABLE "growth_profiles"
  ALTER COLUMN "customer_acquisition_cost" TYPE DECIMAL(18,4) USING ROUND("customer_acquisition_cost"::numeric, 4),
  ALTER COLUMN "marketing_budget" TYPE DECIMAL(18,4) USING ROUND("marketing_budget"::numeric, 4);

ALTER TABLE "goals_profiles"
  ALTER COLUMN "revenue_target_12m" TYPE DECIMAL(18,4) USING ROUND("revenue_target_12m"::numeric, 4);

ALTER TABLE "marketing_strategy_profiles"
  ALTER COLUMN "advertising_budget" TYPE DECIMAL(18,4) USING ROUND("advertising_budget"::numeric, 4);

ALTER TABLE "technology_profiles"
  ALTER COLUMN "it_budget" TYPE DECIMAL(18,4) USING ROUND("it_budget"::numeric, 4);

ALTER TABLE "customer_profiles"
  ALTER COLUMN "customer_lifetime_value" TYPE DECIMAL(18,4) USING ROUND("customer_lifetime_value"::numeric, 4);

ALTER TABLE "product_variants"
  ALTER COLUMN "price_override" TYPE DECIMAL(18,4) USING ROUND("price_override"::numeric, 4);

ALTER TABLE "community_opportunity_applications"
  ALTER COLUMN "proposed_budget" TYPE DECIMAL(18,4) USING ROUND("proposed_budget"::numeric, 4);

ALTER TABLE "genome_growth_channels"
  ALTER COLUMN "monthly_budget" TYPE DECIMAL(18,4) USING ROUND("monthly_budget"::numeric, 4);

ALTER TABLE "genome_sales_motions"
  ALTER COLUMN "cost_per_lead" TYPE DECIMAL(18,4) USING ROUND("cost_per_lead"::numeric, 4),
  ALTER COLUMN "revenue_contribution" TYPE DECIMAL(18,4) USING ROUND("revenue_contribution"::numeric, 4);

ALTER TABLE "genome_customer_segments"
  ALTER COLUMN "acquisition_cost" TYPE DECIMAL(18,4) USING ROUND("acquisition_cost"::numeric, 4),
  ALTER COLUMN "average_cost" TYPE DECIMAL(18,4) USING ROUND("average_cost"::numeric, 4),
  ALTER COLUMN "average_revenue" TYPE DECIMAL(18,4) USING ROUND("average_revenue"::numeric, 4),
  ALTER COLUMN "lifetime_value" TYPE DECIMAL(18,4) USING ROUND("lifetime_value"::numeric, 4);

ALTER TABLE "genome_customer_sales_snapshots"
  ALTER COLUMN "average_revenue_per_customer" TYPE DECIMAL(18,4) USING ROUND("average_revenue_per_customer"::numeric, 4),
  ALTER COLUMN "customer_acquisition_cost" TYPE DECIMAL(18,4) USING ROUND("customer_acquisition_cost"::numeric, 4),
  ALTER COLUMN "lifetime_value" TYPE DECIMAL(18,4) USING ROUND("lifetime_value"::numeric, 4);
