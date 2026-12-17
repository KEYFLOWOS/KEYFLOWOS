-- Audit Finding 6: Convert remaining money columns from IEEE-754 double precision
-- (`DOUBLE PRECISION` / Float) to exact `DECIMAL(18,4)` to prevent cent-level
-- rounding drift across pipeline value, hourly rates, customer spend, and customs.

ALTER TABLE "contacts"
  ALTER COLUMN "average_spend" TYPE DECIMAL(18,4)
  USING CASE WHEN "average_spend" IS NULL THEN NULL ELSE ROUND("average_spend"::numeric, 4) END;

ALTER TABLE "deals"
  ALTER COLUMN "value" TYPE DECIMAL(18,4)
  USING CASE WHEN "value" IS NULL THEN NULL ELSE ROUND("value"::numeric, 4) END;

ALTER TABLE "staff_members"
  ALTER COLUMN "hourly_rate" TYPE DECIMAL(18,4)
  USING CASE WHEN "hourly_rate" IS NULL THEN NULL ELSE ROUND("hourly_rate"::numeric, 4) END;

ALTER TABLE "projects"
  ALTER COLUMN "hourly_rate" TYPE DECIMAL(18,4)
  USING CASE WHEN "hourly_rate" IS NULL THEN NULL ELSE ROUND("hourly_rate"::numeric, 4) END;

ALTER TABLE "time_entries"
  ALTER COLUMN "hourly_rate" TYPE DECIMAL(18,4)
  USING CASE WHEN "hourly_rate" IS NULL THEN NULL ELSE ROUND("hourly_rate"::numeric, 4) END;

ALTER TABLE "customs_declarations"
  ALTER COLUMN "declared_value" TYPE DECIMAL(18,4)
  USING CASE WHEN "declared_value" IS NULL THEN NULL ELSE ROUND("declared_value"::numeric, 4) END,
  ALTER COLUMN "total_charges" TYPE DECIMAL(18,4)
  USING CASE WHEN "total_charges" IS NULL THEN NULL ELSE ROUND("total_charges"::numeric, 4) END;
