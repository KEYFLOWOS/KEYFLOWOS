-- EG-018 Batch 7b (LC-D41): Migrate Product legacy Float money columns to DECIMAL(18,4).
-- Zero-drift reversible migration shrinking float-money-columns-baseline.json 18 -> 16.

ALTER TABLE "products"
  ALTER COLUMN "price" TYPE DECIMAL(18,4) USING ("price"::numeric::decimal(18,4)),
  ALTER COLUMN "compare_at_price" TYPE DECIMAL(18,4) USING ("compare_at_price"::numeric::decimal(18,4));
