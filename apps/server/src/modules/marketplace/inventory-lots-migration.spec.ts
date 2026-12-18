/**
 * ATLAS-E5 (CAP-LOT-EXPIRY-UOM): what the lots migration promises about deletes and uniqueness, read
 * from its SQL (no database).
 *
 *   - A non-expiring lot number is unique per stock row: Postgres treats NULL expiry dates as
 *     distinct in the plain unique index, so a partial unique index WHERE expires_on IS NULL backs it.
 *   - The recall trace cannot be lost by a hard delete: inventory_lots' product, warehouse and
 *     stock-row FKs and stock_movements.lot_id are all NO ACTION, so a product, warehouse or stock
 *     row with lots (or a lot with movements) is refused; only the business FK cascades, which
 *     removes the lots, stock rows and movements in one statement.
 *   - reserved <= quantity and quantity >= 0 are database CHECKs (packet spec.dataModel.InventoryLot).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const MIGRATION = join(
  __dirname, '..', '..', '..', '..', '..',
  'packages', 'db', 'prisma', 'migrations', '20261218020000_atlas_e5_lots_and_units', 'migration.sql',
);
const sql = readFileSync(MIGRATION, 'utf8');
const code = sql.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n');

function fkAction(constraint: string): string | null {
  const re = new RegExp(`ADD CONSTRAINT "${constraint}"[\\s\\S]*?ON DELETE (CASCADE|NO ACTION|RESTRICT|SET NULL)`);
  return re.exec(code)?.[1] ?? null;
}

describe('ATLAS-E5 lots migration: deletes and uniqueness', () => {
  it('reads a non-empty migration (this gate is not vacuous)', () => {
    expect(code.length).toBeGreaterThan(1000);
    expect(code).toContain('CREATE TABLE IF NOT EXISTS "inventory_lots"');
  });

  it('backs non-expiring lot numbers with a partial unique index', () => {
    expect(code).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS "inventory_lots_stock_lot_no_expiry_key" ON "inventory_lots"\("inventory_stock_id", "lot_number_key"\) WHERE "expires_on" IS NULL;/,
    );
  });

  it('refuses hard deletes that would drop lots or their movements; only the business cascades', () => {
    expect(fkAction('inventory_lots_product_id_fkey')).toBe('NO ACTION');
    expect(fkAction('inventory_lots_warehouse_id_fkey')).toBe('NO ACTION');
    expect(fkAction('inventory_lots_inventory_stock_id_fkey')).toBe('NO ACTION');
    expect(fkAction('stock_movements_lot_id_fkey')).toBe('NO ACTION');
    expect(fkAction('inventory_lots_business_id_fkey')).toBe('CASCADE');
  });

  it('keeps quantity and reservations sane in the database', () => {
    expect(code).toContain('CHECK ("quantity" >= 0)');
    expect(code).toContain('CHECK ("reserved" >= 0 AND "reserved" <= "quantity")');
  });
});
