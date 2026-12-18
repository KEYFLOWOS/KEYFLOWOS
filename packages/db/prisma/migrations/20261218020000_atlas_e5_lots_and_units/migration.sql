-- ATLAS-E5 (CAP-LOT-EXPIRY-UOM; packet Claude-RSCH-20261217-E5-r2, owner ruling LC-D63d):
-- lots with expiry under the existing InventoryStock rows, and per-product units that are exact
-- integer multiples of a whole-number base unit (Q1 = A).
--   1. products: base_unit_code (default 'each'), lot_tracked, expiry_tracked, expiry warning/critical days.
--   2. product_units (new) + backfill of one base-unit row per product ('each', multiple 1).
--   3. inventory_lots (new). Its product, warehouse and stock-row FKs are NO ACTION, as is
--      stock_movements.lot_id: a product, warehouse or stock row that has lots cannot be hard-deleted
--      on its own, so no lot or lot movement (the recall trace) is lost or left dangling. The app
--      soft-deletes products and warehouses; deleting a business still cascades through all of them
--      in one statement (NO ACTION is checked at the end of the statement). A non-expiring lot number
--      is unique per stock row through a partial unique index (NULL expiry dates are distinct in the
--      plain unique index).
--   4. stock_movements: lot_id, unit_code, quantity_in_unit, lot_override_reason.
--   5. quote_items, invoice_items, marketplace_order_items: unit_code, base_quantity.
--   6. Row-level security on the two new tables (EG-011 tenant_isolation_policy).
-- Every new products column has a default and lot_tracked/expiry_tracked default false, so existing
-- stock flows are unchanged. No existing column changes type. Idempotent DDL.
-- Reverse: drop the two tables and the added columns; InventoryStock stays authoritative.

-- 1. products
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "base_unit_code" TEXT NOT NULL DEFAULT 'each';
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "lot_tracked" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "expiry_tracked" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "expiry_warning_days" INTEGER;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "expiry_critical_days" INTEGER;

-- 2. product_units
CREATE TABLE IF NOT EXISTS "product_units" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "base_multiple" INTEGER NOT NULL,
    "is_purchase_unit" BOOLEAN NOT NULL DEFAULT true,
    "is_sale_unit" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_units_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "product_units_base_multiple_check" CHECK ("base_multiple" >= 1),
    CONSTRAINT "product_units_code_check" CHECK ("code" ~ '^[a-z0-9_]{1,16}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS "product_units_product_id_code_key" ON "product_units"("product_id", "code");
CREATE INDEX IF NOT EXISTS "product_units_business_id_product_id_idx" ON "product_units"("business_id", "product_id");

-- 3. inventory_lots
CREATE TABLE IF NOT EXISTS "inventory_lots" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "inventory_stock_id" TEXT NOT NULL,
    "lot_number" TEXT NOT NULL,
    "lot_number_key" TEXT NOT NULL,
    "expires_on" DATE,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "source_type" TEXT NOT NULL,
    "source_id" TEXT,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inventory_lots_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "inventory_lots_quantity_check" CHECK ("quantity" >= 0),
    CONSTRAINT "inventory_lots_reserved_check" CHECK ("reserved" >= 0 AND "reserved" <= "quantity"),
    CONSTRAINT "inventory_lots_status_check" CHECK ("status" IN ('AVAILABLE', 'QUARANTINED', 'RECALLED', 'WRITTEN_OFF', 'DEPLETED')),
    CONSTRAINT "inventory_lots_source_type_check" CHECK ("source_type" IN ('PO_RECEIPT', 'SET_STOCK', 'IMPORT', 'ADJUSTMENT', 'TRANSFER_IN', 'OPENING', 'MIGRATED'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "inventory_lots_inventory_stock_id_lot_number_key_expires_on_key" ON "inventory_lots"("inventory_stock_id", "lot_number_key", "expires_on");
-- Postgres treats NULLs as distinct in the unique index above, so two non-expiring lots with one lot
-- number under one stock row need this partial index (not expressible in schema.prisma).
CREATE UNIQUE INDEX IF NOT EXISTS "inventory_lots_stock_lot_no_expiry_key" ON "inventory_lots"("inventory_stock_id", "lot_number_key") WHERE "expires_on" IS NULL;
CREATE INDEX IF NOT EXISTS "inventory_lots_business_id_expires_on_idx" ON "inventory_lots"("business_id", "expires_on");
CREATE INDEX IF NOT EXISTS "inventory_lots_business_id_product_id_idx" ON "inventory_lots"("business_id", "product_id");
CREATE INDEX IF NOT EXISTS "inventory_lots_inventory_stock_id_idx" ON "inventory_lots"("inventory_stock_id");

-- 4. stock_movements
ALTER TABLE "stock_movements" ADD COLUMN IF NOT EXISTS "lot_id" TEXT;
ALTER TABLE "stock_movements" ADD COLUMN IF NOT EXISTS "unit_code" TEXT;
ALTER TABLE "stock_movements" ADD COLUMN IF NOT EXISTS "quantity_in_unit" INTEGER;
ALTER TABLE "stock_movements" ADD COLUMN IF NOT EXISTS "lot_override_reason" TEXT;
CREATE INDEX IF NOT EXISTS "stock_movements_lot_id_idx" ON "stock_movements"("lot_id");

-- 5. line units
ALTER TABLE "quote_items" ADD COLUMN IF NOT EXISTS "unit_code" TEXT;
ALTER TABLE "quote_items" ADD COLUMN IF NOT EXISTS "base_quantity" INTEGER;
ALTER TABLE "invoice_items" ADD COLUMN IF NOT EXISTS "unit_code" TEXT;
ALTER TABLE "invoice_items" ADD COLUMN IF NOT EXISTS "base_quantity" INTEGER;
ALTER TABLE "marketplace_order_items" ADD COLUMN IF NOT EXISTS "unit_code" TEXT;
ALTER TABLE "marketplace_order_items" ADD COLUMN IF NOT EXISTS "base_quantity" INTEGER;

-- Foreign keys
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_units_business_id_fkey') THEN
        ALTER TABLE "product_units" ADD CONSTRAINT "product_units_business_id_fkey"
            FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_units_product_id_fkey') THEN
        ALTER TABLE "product_units" ADD CONSTRAINT "product_units_product_id_fkey"
            FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_lots_business_id_fkey') THEN
        ALTER TABLE "inventory_lots" ADD CONSTRAINT "inventory_lots_business_id_fkey"
            FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_lots_product_id_fkey') THEN
        ALTER TABLE "inventory_lots" ADD CONSTRAINT "inventory_lots_product_id_fkey"
            FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_lots_warehouse_id_fkey') THEN
        ALTER TABLE "inventory_lots" ADD CONSTRAINT "inventory_lots_warehouse_id_fkey"
            FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_lots_inventory_stock_id_fkey') THEN
        ALTER TABLE "inventory_lots" ADD CONSTRAINT "inventory_lots_inventory_stock_id_fkey"
            FOREIGN KEY ("inventory_stock_id") REFERENCES "inventory_stocks"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_movements_lot_id_fkey') THEN
        ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_lot_id_fkey"
            FOREIGN KEY ("lot_id") REFERENCES "inventory_lots"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
    END IF;
END $$;

-- Backfill: every product reads its base unit from a row ('each', multiple 1). Deterministic id per
-- product, so a re-run inserts nothing twice.
INSERT INTO "product_units" ("id", "business_id", "product_id", "code", "label", "base_multiple", "is_purchase_unit", "is_sale_unit", "created_at", "updated_at")
SELECT 'pu_' || md5(p."id" || ':each'), p."business_id", p."id", 'each', 'Each', 1, true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
  FROM "products" p
ON CONFLICT DO NOTHING;

-- 6. EG-011 PostgreSQL Row-Level Security (non-breaking NULL pass-through + tenant isolation)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'product_units',
    'inventory_lots'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON public.%I USING (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL OR business_id IS NULL OR business_id::text = current_setting(''app.current_business_id'', true)) WITH CHECK (NULLIF(current_setting(''app.current_business_id'', true), '''') IS NULL OR business_id IS NULL OR business_id::text = current_setting(''app.current_business_id'', true))',
      tbl
    );
  END LOOP;
END $$;
