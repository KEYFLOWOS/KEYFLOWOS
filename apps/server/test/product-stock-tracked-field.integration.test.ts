/**
 * FU-L-082 (PRODUCT-STOCK-TRACKED-FIELD, RND-E packet 9, D-137):
 * CatalogService.listProducts (backing both GET /catalog/businesses/:businessId/products
 * and GET /commerce/businesses/:businessId/products) serves a derived `stockTracked: boolean`
 * beside the stored `inventoryMode` without overwriting `inventoryMode`, using only the
 * business's own `inventory_stocks` rows (`ownStockRows`).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CatalogService } from '../src/modules/catalog/catalog.service';
import type { PrismaService } from '../src/core/prisma/prisma.service';
import { sqlLikePrefix } from './helpers/sql-like.js';

const P = 'v99l_';
const ID = {
  userA: `${P}usr_a`,
  userB: `${P}usr_b`,
  bizA: `${P}biz_a`,
  bizB: `${P}biz_b`,
  whA: `${P}wh_a`,
  whB: `${P}wh_b`,
  prodExplicitTracked: `${P}prod_exp_tracked`,
  prodExplicitUntracked: `${P}prod_exp_untracked`,
  prodExplicitVirtual: `${P}prod_exp_virtual`,
  prodNullWithOwnStock: `${P}prod_null_own`,
  prodNullNoStock: `${P}prod_null_none`,
  prodNullOtherTenantStock: `${P}prod_null_other`,
  stockUntracked: `${P}stk_untracked`,
  stockNullOwn: `${P}stk_null_own`,
  stockPlantedOther: `${P}stk_planted_other`,
};

const db = new PrismaClient();
const catalog = new CatalogService(
  { client: db } as unknown as PrismaService,
  new EventEmitter2(),
);

async function cleanup() {
  const stmts = [
    `DELETE FROM inventory_stocks WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM warehouses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM products WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ];
  for (const sql of stmts) {
    await db.$executeRawUnsafe(sql);
  }
}

describe('FU-L-082 (PRODUCT-STOCK-TRACKED-FIELD): CatalogService.listProducts derives stockTracked from own stock rows', () => {
  beforeAll(async () => {
    await cleanup();
    await db.user.createMany({
      data: [
        { id: ID.userA, email: `${P}owner-a@example.test`, name: 'Owner A' },
        { id: ID.userB, email: `${P}owner-b@example.test`, name: 'Owner B' },
      ],
    });
    await db.business.createMany({
      data: [
        { id: ID.bizA, name: 'Stock Tracked A', slug: `${P}biz-a`, ownerId: ID.userA, currency: 'TTD' },
        { id: ID.bizB, name: 'Stock Tracked B', slug: `${P}biz-b`, ownerId: ID.userB, currency: 'TTD' },
      ],
    });
    await db.warehouse.createMany({
      data: [
        { id: ID.whA, businessId: ID.bizA, name: 'Main A', isActive: true },
        { id: ID.whB, businessId: ID.bizB, name: 'Main B', isActive: true },
      ],
    });
    await db.product.createMany({
      data: [
        { id: ID.prodExplicitTracked, businessId: ID.bizA, name: 'Explicit Tracked', price: 100, currency: 'TTD', category: 'PRODUCT', inventoryMode: 'tracked' },
        { id: ID.prodExplicitUntracked, businessId: ID.bizA, name: 'Explicit Untracked', price: 100, currency: 'TTD', category: 'PRODUCT', inventoryMode: 'untracked' },
        { id: ID.prodExplicitVirtual, businessId: ID.bizA, name: 'Explicit Virtual', price: 100, currency: 'TTD', category: 'PRODUCT', inventoryMode: 'virtual' },
        { id: ID.prodNullWithOwnStock, businessId: ID.bizA, name: 'Null With Own Stock', price: 100, currency: 'TTD', category: 'PRODUCT', inventoryMode: null },
        { id: ID.prodNullNoStock, businessId: ID.bizA, name: 'Null No Stock', price: 100, currency: 'TTD', category: 'PRODUCT', inventoryMode: null },
        { id: ID.prodNullOtherTenantStock, businessId: ID.bizA, name: 'Null Other Tenant Stock', price: 100, currency: 'TTD', category: 'PRODUCT', inventoryMode: null },
      ],
    });
    await db.inventoryStock.createMany({
      data: [
        { id: ID.stockUntracked, businessId: ID.bizA, productId: ID.prodExplicitUntracked, warehouseId: ID.whA, quantity: 5, reserved: 0 },
        { id: ID.stockNullOwn, businessId: ID.bizA, productId: ID.prodNullWithOwnStock, warehouseId: ID.whA, quantity: 8, reserved: 0 },
        // D-137 planted cross-tenant stock row pointing at bizA's product under bizB's businessId/warehouseId
        { id: ID.stockPlantedOther, businessId: ID.bizB, productId: ID.prodNullOtherTenantStock, warehouseId: ID.whB, quantity: 10, reserved: 0 },
      ],
    });
  }, 30_000);

  afterAll(async () => {
    await cleanup();
    await db.$disconnect();
  });

  it('PSTF-01: preserves stored inventoryMode verbatim, strips _count, and derives stockTracked per ownStockRows (D-137)', async () => {
    const res = await catalog.listProducts(ID.bizA, 1, 50);
    const byId = new Map(res.data.map((p) => [p.id, p]));

    expect(byId.get(ID.prodExplicitTracked)).toMatchObject({ inventoryMode: 'tracked', stockTracked: true });
    expect(byId.get(ID.prodExplicitUntracked)).toMatchObject({ inventoryMode: 'untracked', stockTracked: false });
    expect(byId.get(ID.prodExplicitVirtual)).toMatchObject({ inventoryMode: 'virtual', stockTracked: false });
    expect(byId.get(ID.prodNullWithOwnStock)).toMatchObject({ inventoryMode: null, stockTracked: true });
    expect(byId.get(ID.prodNullNoStock)).toMatchObject({ inventoryMode: null, stockTracked: false });
    expect(byId.get(ID.prodNullOtherTenantStock)).toMatchObject({ inventoryMode: null, stockTracked: false });

    for (const row of res.data) {
      expect('_count' in row).toBe(false);
    }
  });
});
