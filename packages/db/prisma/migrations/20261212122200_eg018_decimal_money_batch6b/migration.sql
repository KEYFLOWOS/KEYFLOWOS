-- LC-D41 Wave 37i (EG-018): Migrate Batch 6b of legacy IEEE-754 Float money columns to exact DECIMAL(18,4).
-- Covers 8 columns across MarketplaceOrder (6) and MarketplaceOrderItem (2) (30 -> 22 locked Float money columns).
-- Reversal: ALTER COLUMN ... TYPE DOUBLE PRECISION.

ALTER TABLE "marketplace_orders"
  ALTER COLUMN "subtotal" TYPE DECIMAL(18,4) USING ROUND("subtotal"::numeric, 4),
  ALTER COLUMN "shipping_fee" TYPE DECIMAL(18,4) USING ROUND("shipping_fee"::numeric, 4),
  ALTER COLUMN "tax_amount" TYPE DECIMAL(18,4) USING ROUND("tax_amount"::numeric, 4),
  ALTER COLUMN "duty_amount" TYPE DECIMAL(18,4) USING ROUND("duty_amount"::numeric, 4),
  ALTER COLUMN "discount_amount" TYPE DECIMAL(18,4) USING ROUND("discount_amount"::numeric, 4),
  ALTER COLUMN "total" TYPE DECIMAL(18,4) USING ROUND("total"::numeric, 4);

ALTER TABLE "marketplace_order_items"
  ALTER COLUMN "unit_price" TYPE DECIMAL(18,4) USING ROUND("unit_price"::numeric, 4),
  ALTER COLUMN "total" TYPE DECIMAL(18,4) USING ROUND("total"::numeric, 4);
