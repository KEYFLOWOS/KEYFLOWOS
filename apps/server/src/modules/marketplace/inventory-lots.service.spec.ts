/**
 * ATLAS-E5 (CAP-LOT-EXPIRY-UOM; packet Claude-RSCH-20261217-E5-r2, owner ruling LC-D63d): lots and
 * product units over an in-memory Prisma (no database). Covers, for this slice:
 *
 *   AC-5   BASE_UNIT_LOCKED with stock or lines; UNIT_IN_USE for a unit used on a movement.
 *   AC-10  RECALLED is one-way and never allocated; the trace lists each movement with its order
 *          and customer (Q3 = A).
 *   AC-11  every refusal carries a code, a server field name and fixed text; never the value sent.
 *   AC-12  a clinical note is refused with 422 in NON_PHI_PRACTICE (kinds and field names only,
 *          nothing stored) and stored in STANDARD.
 *   AC-13  (PRE-E6) switching lot tracking on is 409 CAPABILITY_OFF; lot routes 404 for a
 *          business with no lot rows.
 *   AC-15  another business's lot or product is a 404 identical to a missing one.
 *   write-off: lot and stock move together under the lock order (stock rows, then lots); the
 *          lot/stock invariant is checked in the transaction and a violation writes nothing.
 *   preview: FEFO over stored lots on the business date (AC-1 order through the service).
 *   testPlan[1]: no-echo helper on every error test; module-scope matrix.
 */
import 'reflect-metadata';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { HttpException } from '@nestjs/common';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { MODULE_SCOPE_KEY, ModuleScopeGuard } from '../../core/auth/module-scope.guard';
import { InventoryLotsService } from './inventory-lots.service';
import { InventoryLotsController, ProductUnitsController } from './inventory-lots.controller';

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

const BIZ_A = 'biz_e5_a';
const BIZ_B = 'biz_e5_b';
const NOW = new Date('2026-12-17T15:00:00.000Z'); // 11:00 on 17 Dec in America/Port_of_Spain

function day(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

/* ------------------------------ in-memory Prisma ------------------------------ */

function matchValue(actual: unknown, cond: unknown): boolean {
  if (cond instanceof Date) return actual instanceof Date && actual.getTime() === cond.getTime();
  if (cond !== null && typeof cond === 'object' && !Array.isArray(cond)) {
    const c = cond as Record<string, unknown>;
    if ('in' in c && !(c.in as unknown[]).includes(actual)) return false;
    if ('notIn' in c && (c.notIn as unknown[]).includes(actual)) return false;
    if ('not' in c) {
      if (c.not === null ? actual === null || actual === undefined : matchValue(actual, c.not)) return false;
    }
    const num = (v: unknown) => (v instanceof Date ? v.getTime() : (v as number));
    if ('gt' in c && !(actual !== null && actual !== undefined && num(actual) > num(c.gt))) return false;
    if ('lte' in c && !(actual !== null && actual !== undefined && num(actual) <= num(c.lte))) return false;
    return true;
  }
  if (cond === null) return actual === null || actual === undefined;
  return actual === cond;
}

function matches(row: Row, where: Record<string, unknown> = {}): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (cond === undefined) return true;
    if (key === 'OR') return (cond as Record<string, unknown>[]).some((w) => matches(row, w));
    if (key === 'productId_code') {
      const pc = cond as { productId: string; code: string };
      return row.productId === pc.productId && row.code === pc.code;
    }
    return matchValue(row[key], cond);
  });
}

function sortRows(rows: Row[], orderBy: unknown): Row[] {
  const list = Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : [];
  return [...rows].sort((a, b) => {
    for (const o of list as Record<string, 'asc' | 'desc'>[]) {
      const [field, dir] = Object.entries(o)[0];
      const av = a[field] instanceof Date ? (a[field] as Date).getTime() : a[field];
      const bv = b[field] instanceof Date ? (b[field] as Date).getTime() : b[field];
      if (av === bv) continue;
      if (av === null || av === undefined) return 1; // nulls last
      if (bv === null || bv === undefined) return -1;
      const cmp = (av as number | string) < (bv as number | string) ? -1 : 1;
      return dir === 'desc' ? -cmp : cmp;
    }
    return 0;
  });
}

let seq = 0;

function makePrisma(tables: Tables) {
  const rawCalls: string[] = [];
  const clone = (t: Tables): Tables =>
    Object.fromEntries(Object.entries(t).map(([k, rows]) => [k, rows.map((r) => ({ ...r }))]));

  const joins = (row: Row, include?: Record<string, unknown>): Row => {
    if (!include) return { ...row };
    const out: Row = { ...row };
    if (include.product) out.product = { ...(tables.product.find((p) => p.id === row.productId) ?? {}) };
    if (include.warehouse) out.warehouse = { ...(tables.warehouse.find((w) => w.id === row.warehouseId) ?? {}) };
    return out;
  };

  const delegate = (table: string) => ({
    findFirst: async (args: { where?: Row; include?: Row } = {}) => {
      const row = tables[table].find((r) => matches(r, args.where));
      return row ? joins(row, args.include) : null;
    },
    findUnique: async (args: { where?: Row } = {}) => {
      const row = tables[table].find((r) => matches(r, args.where));
      return row ? { ...row } : null;
    },
    findMany: async (args: { where?: Row; orderBy?: unknown; skip?: number; take?: number; include?: Row } = {}) => {
      let rows = sortRows(tables[table].filter((r) => matches(r, args.where)), args.orderBy);
      if (args.skip) rows = rows.slice(args.skip);
      if (args.take !== undefined) rows = rows.slice(0, args.take);
      return rows.map((r) => joins(r, args.include));
    },
    count: async (args: { where?: Row } = {}) => tables[table].filter((r) => matches(r, args.where)).length,
    aggregate: async (args: { where?: Row; _sum: Record<string, true> }) => {
      const rows = tables[table].filter((r) => matches(r, args.where));
      const sum: Record<string, number | null> = {};
      for (const key of Object.keys(args._sum)) {
        sum[key] = rows.length ? rows.reduce((s, r) => s + (r[key] as number), 0) : null;
      }
      return { _sum: sum };
    },
    create: async (args: { data: Row }) => {
      const row = { id: `${table}_${++seq}`, createdAt: new Date(), ...args.data };
      tables[table].push(row);
      return { ...row };
    },
    update: async (args: { where: Row; data: Row }) => {
      const row = tables[table].find((r) => matches(r, args.where));
      if (!row) throw new Error(`update: no ${table} row`);
      Object.assign(row, args.data);
      return { ...row };
    },
    upsert: async (args: { where: Row; create: Row; update: Row }) => {
      const row = tables[table].find((r) => matches(r, args.where));
      if (row) {
        Object.assign(row, args.update);
        return { ...row };
      }
      const created = { id: `${table}_${++seq}`, ...args.create };
      tables[table].push(created);
      return { ...created };
    },
    deleteMany: async (args: { where?: Row } = {}) => {
      const before = tables[table].length;
      tables[table] = tables[table].filter((r) => !matches(r, args.where));
      return { count: before - tables[table].length };
    },
  });

  const client: Record<string, unknown> = {
    $queryRaw: async (strings: TemplateStringsArray) => {
      rawCalls.push(strings.join('?'));
      return [];
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      const snapshot = clone(tables);
      try {
        return await fn(client);
      } catch (err) {
        for (const key of Object.keys(tables)) tables[key] = snapshot[key];
        throw err;
      }
    },
  };
  for (const table of Object.keys(tables)) client[table] = delegate(table);
  return { prisma: { client }, rawCalls };
}

function seed(mode: { a?: 'STANDARD' | 'NON_PHI_PRACTICE' } = {}): Tables {
  return {
    business: [
      { id: BIZ_A, timezone: 'America/Port_of_Spain', archetype: null, complianceData: { complianceMode: mode.a ?? 'STANDARD' } },
      { id: BIZ_B, timezone: 'America/Port_of_Spain', archetype: null, complianceData: { complianceMode: 'STANDARD' } },
    ],
    product: [
      { id: 'prod_a', businessId: BIZ_A, name: 'Wax guards', sku: 'WG-1', deletedAt: null, baseUnitCode: 'each', lotTracked: true, expiryTracked: true, expiryWarningDays: null, expiryCriticalDays: null },
      { id: 'prod_plain', businessId: BIZ_A, name: 'Cable', sku: 'CB-1', deletedAt: null, baseUnitCode: 'each', lotTracked: false, expiryTracked: false, expiryWarningDays: null, expiryCriticalDays: null },
      { id: 'prod_b', businessId: BIZ_B, name: 'Other', sku: 'OT-1', deletedAt: null, baseUnitCode: 'each', lotTracked: true, expiryTracked: true, expiryWarningDays: null, expiryCriticalDays: null },
    ],
    productUnit: [],
    warehouse: [
      { id: 'wh_a', businessId: BIZ_A, name: 'Main' },
      { id: 'wh_b', businessId: BIZ_B, name: 'Other main' },
    ],
    inventoryStock: [
      { id: 'stk_a', businessId: BIZ_A, productId: 'prod_a', warehouseId: 'wh_a', quantity: 73, reserved: 0 },
      { id: 'stk_b', businessId: BIZ_B, productId: 'prod_b', warehouseId: 'wh_b', quantity: 4, reserved: 0 },
    ],
    // AC-1's lots, as rows: A (2027-01-10, 10), B (2026-12-20, 5), C (no expiry, 50), D (2026-12-16, 8).
    inventoryLot: [
      lotRow('lot_A', '2027-01-10', 10),
      lotRow('lot_B', '2026-12-20', 5),
      lotRow('lot_C', null, 50),
      lotRow('lot_D', '2026-12-16', 8),
      { ...lotRow('lot_other', '2027-03-01', 4), businessId: BIZ_B, productId: 'prod_b', warehouseId: 'wh_b', inventoryStockId: 'stk_b' },
    ],
    stockMovement: [],
    invoiceItem: [],
    quoteItem: [],
    marketplaceOrderItem: [],
    marketplaceOrder: [
      { id: 'ord_1', businessId: BIZ_A, orderNumber: 'SO-0001', customerName: 'Harbour Clinic Supplies', createdAt: new Date('2026-12-10T10:00:00Z') },
    ],
  };
}

function lotRow(id: string, expiresOn: string | null, quantity: number): Row {
  return {
    id,
    businessId: BIZ_A,
    productId: 'prod_a',
    warehouseId: 'wh_a',
    inventoryStockId: 'stk_a',
    lotNumber: id.replace('lot_', 'L-'),
    lotNumberKey: id.replace('lot_', 'L-').toUpperCase(),
    expiresOn: expiresOn ? day(expiresOn) : null,
    receivedAt: new Date('2026-11-01T12:00:00Z'),
    quantity,
    reserved: 0,
    status: 'AVAILABLE',
    sourceType: 'PO_RECEIPT',
  };
}

/** CatalogService.updateProduct as the lot service uses it: on the caller's transaction, defined fields only. */
function fakeCatalog(calls: Array<{ input: Row; tx: unknown }>) {
  return {
    updateProduct: async (input: Row, tx: { product: { update: (a: { where: Row; data: Row }) => Promise<Row> } }) => {
      calls.push({ input, tx });
      const { businessId, productId, ...rest } = input;
      const data = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
      return tx.product.update({ where: { id: productId, businessId }, data });
    },
  };
}

function harness(tables: Tables = seed()) {
  const { prisma, rawCalls } = makePrisma(tables);
  const catalogCalls: Array<{ input: Row; tx: unknown }> = [];
  const svc = new InventoryLotsService(prisma as never, new NonPhiBoundaryService(), fakeCatalog(catalogCalls) as never);
  return { svc, tables, rawCalls, catalogCalls, prisma };
}

/** Awaits `p`, expects an HttpException with `status` and `code`, and that its body carries none of `needles`. */
async function expectRefusal(p: Promise<unknown>, status: number, code: string, needles: readonly string[] = []) {
  let caught: unknown;
  try {
    await p;
  } catch (e) {
    caught = e;
  }
  expect(caught, `expected ${code}`).toBeInstanceOf(HttpException);
  const err = caught as HttpException;
  expect(err.getStatus()).toBe(status);
  const body = err.getResponse() as Record<string, unknown>;
  expect(body.code).toBe(code);
  const text = JSON.stringify(body) + err.message;
  for (const needle of needles) expect(text.includes(needle), `reply must not echo ${JSON.stringify(needle)}`).toBe(false);
  return body;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

/* ---------------------------------- units ---------------------------------- */

describe('ATLAS-E5 product units (Q1 = A)', () => {
  const UNITS = [
    { code: 'each', label: 'Each', baseMultiple: 1 },
    { code: 'box', label: 'Box (24)', baseMultiple: 24 },
    { code: 'case', label: 'Case', baseMultiple: 288 },
  ];

  it('a product with no unit rows reads as its base unit alone', async () => {
    const { svc } = harness();
    const view = await svc.getProductUnits(BIZ_A, 'prod_plain');
    expect(view.units).toEqual([{ code: 'each', label: 'each', baseMultiple: 1, isPurchaseUnit: true, isSaleUnit: true }]);
  });

  it('stores a unit list and reads it back in base-multiple order', async () => {
    const { svc, tables, rawCalls, catalogCalls, prisma } = harness();
    const view = await svc.setProductUnits(BIZ_A, 'prod_plain', { baseUnitCode: 'each', units: UNITS });
    expect(view.units.map((u) => [u.code, u.baseMultiple])).toEqual([
      ['each', 1],
      ['box', 24],
      ['case', 288],
    ]);
    expect(tables.productUnit.every((u) => u.businessId === BIZ_A && u.productId === 'prod_plain')).toBe(true);
    // the product row is locked first, and the Product write goes through CatalogService on the same transaction
    expect(rawCalls[0]).toContain('FROM products');
    expect(rawCalls[0]).toContain('FOR UPDATE');
    expect(catalogCalls).toHaveLength(1);
    expect(catalogCalls[0].tx).toBe(prisma.client);
    expect(catalogCalls[0].input).toMatchObject({ businessId: BIZ_A, productId: 'prod_plain', baseUnitCode: 'each', lotTracked: false });
  });

  it('AC-5: a new base unit is 409 BASE_UNIT_LOCKED once the product has stock', async () => {
    const { svc } = harness();
    await expectRefusal(
      svc.setProductUnits(BIZ_A, 'prod_a', { baseUnitCode: 'g', units: [{ code: 'g', label: 'Gram', baseMultiple: 1 }] }),
      409,
      'BASE_UNIT_LOCKED',
    );
  });

  it('AC-5: a new base unit is 409 BASE_UNIT_LOCKED once the product is on a document line; allowed before', async () => {
    const tables = seed();
    const { svc } = harness(tables);
    const cm = { baseUnitCode: 'cm', units: [{ code: 'cm', label: 'Centimetre', baseMultiple: 1 }, { code: 'm', label: 'Metre', baseMultiple: 100 }] };
    await svc.setProductUnits(BIZ_A, 'prod_plain', cm);
    tables.invoiceItem.push({ id: 'ii_1', productId: 'prod_plain', unitCode: null });
    await expectRefusal(
      svc.setProductUnits(BIZ_A, 'prod_plain', { baseUnitCode: 'mm', units: [{ code: 'mm', label: 'Millimetre', baseMultiple: 1 }] }),
      409,
      'BASE_UNIT_LOCKED',
    );
  });

  it('AC-5: removing a unit used on a stock movement is 409 UNIT_IN_USE; adding one is fine', async () => {
    const tables = seed();
    const { svc } = harness(tables);
    await svc.setProductUnits(BIZ_A, 'prod_plain', { baseUnitCode: 'each', units: UNITS });
    tables.stockMovement.push({ id: 'mv_1', businessId: BIZ_A, productId: 'prod_plain', unitCode: 'box', quantityChange: -24 });
    await expectRefusal(
      svc.setProductUnits(BIZ_A, 'prod_plain', { baseUnitCode: 'each', units: [UNITS[0], UNITS[2]] }),
      409,
      'UNIT_IN_USE',
    );
    const more = await svc.setProductUnits(BIZ_A, 'prod_plain', { baseUnitCode: 'each', units: [...UNITS, { code: 'pack', label: 'Pack', baseMultiple: 6 }] });
    expect(more.units.map((u) => u.code)).toEqual(['each', 'pack', 'box', 'case']);
  });

  it('AC-5: re-sizing a unit used on a movement is 409 UNIT_IN_USE and writes nothing; an unused one may be re-sized', async () => {
    const tables = seed();
    const { svc } = harness(tables);
    await svc.setProductUnits(BIZ_A, 'prod_plain', { baseUnitCode: 'each', units: UNITS });
    tables.stockMovement.push({ id: 'mv_2', businessId: BIZ_A, productId: 'prod_plain', unitCode: 'box', quantityChange: -24 });
    await expectRefusal(
      svc.setProductUnits(BIZ_A, 'prod_plain', { baseUnitCode: 'each', units: [UNITS[0], { ...UNITS[1], baseMultiple: 12 }, UNITS[2]] }),
      409,
      'UNIT_IN_USE',
    );
    expect(tables.productUnit.find((u) => u.code === 'box')!.baseMultiple).toBe(24);
    const view = await svc.setProductUnits(BIZ_A, 'prod_plain', { baseUnitCode: 'each', units: [UNITS[0], UNITS[1], { ...UNITS[2], baseMultiple: 240 }] });
    expect(view.units.find((u) => u.code === 'case')!.baseMultiple).toBe(240);
  });

  it('AC-13 (PRE-E6): switching lot or expiry tracking on is 409 CAPABILITY_OFF and writes nothing', async () => {
    const { svc, tables } = harness();
    await expectRefusal(
      svc.setProductUnits(BIZ_A, 'prod_plain', { baseUnitCode: 'each', units: [UNITS[0]], lotTracked: true }),
      409,
      'CAPABILITY_OFF',
    );
    expect(tables.product.find((p) => p.id === 'prod_plain')!.lotTracked).toBe(false);
    expect(tables.productUnit).toEqual([]);
  });

  it('switching lot tracking off while lots hold stock is 409 LOT_TRACKING_LOCKED', async () => {
    const { svc } = harness();
    await expectRefusal(
      svc.setProductUnits(BIZ_A, 'prod_a', { baseUnitCode: 'each', units: [UNITS[0]], lotTracked: false, expiryTracked: false }),
      409,
      'LOT_TRACKING_LOCKED',
    );
  });

  it('AC-11: malformed units are refused with codes and server field names, never the value sent', async () => {
    const { svc } = harness();
    const body = await expectRefusal(
      svc.setProductUnits(BIZ_A, 'prod_plain', { baseUnitCode: 'each', units: [{ code: 'each', label: 'dx: H90.3', baseMultiple: 1 }] }),
      400,
      'UNIT_LABEL_INVALID',
      ['H90', 'dx:'],
    );
    expect(body.field).toBe('label');
    await expectRefusal(
      svc.setProductUnits(BIZ_A, 'prod_plain', { baseUnitCode: 'ICD-10: H90.3', units: [{ code: 'each', label: 'Each', baseMultiple: 1 }] }),
      400,
      'UNIT_CODE_INVALID',
      ['H90', 'ICD'],
    );
    await expectRefusal(
      svc.setProductUnits(BIZ_A, 'prod_plain', { baseUnitCode: 'each', units: [{ code: 'each', label: 'Each', baseMultiple: 1 }, { code: 'box', label: 'Box', baseMultiple: 2.5 }] }),
      400,
      'UNITS_INVALID',
      ['2.5'],
    );
    await expectRefusal(
      svc.setProductUnits(BIZ_A, 'prod_plain', { baseUnitCode: 'each', units: [UNITS[0]], expiryWarningDays: 10, expiryCriticalDays: 30 }),
      400,
      'EXPIRY_WINDOWS_INVALID',
      ['30'],
    );
  });

  it('AC-12: a clinical unit label is refused with 422 in NON_PHI_PRACTICE (kinds and field names only) and stored in STANDARD', async () => {
    const label = '20 mg daily';
    const nonPhi = harness(seed({ a: 'NON_PHI_PRACTICE' }));
    const body = await expectRefusal(
      nonPhi.svc.setProductUnits(BIZ_A, 'prod_plain', { baseUnitCode: 'each', units: [{ code: 'each', label, baseMultiple: 1 }] }),
      422,
      'NON_PHI_BOUNDARY_VIOLATION',
      ['20 mg', 'daily'],
    );
    expect(body.kinds).toEqual(['PRESCRIPTION_OR_DOSAGE']);
    expect(body.fields).toEqual(['units']);
    expect(nonPhi.tables.productUnit).toEqual([]);

    const standard = harness(seed({ a: 'STANDARD' }));
    const view = await standard.svc.setProductUnits(BIZ_A, 'prod_plain', { baseUnitCode: 'each', units: [{ code: 'each', label, baseMultiple: 1 }] });
    expect(view.units[0].label).toBe(label);
  });

  it('AC-15: another business product is a 404 identical to a missing one', async () => {
    const { svc } = harness();
    const foreign = await expectRefusal(svc.getProductUnits(BIZ_B, 'prod_a'), 404, 'PRODUCT_NOT_FOUND');
    const missing = await expectRefusal(svc.getProductUnits(BIZ_B, 'prod_nope'), 404, 'PRODUCT_NOT_FOUND');
    expect(foreign).toEqual(missing);
    await expectRefusal(
      svc.setProductUnits(BIZ_B, 'prod_a', { baseUnitCode: 'each', units: [UNITS[0]] }),
      404,
      'PRODUCT_NOT_FOUND',
    );
  });
});

/* ----------------------------------- lots ----------------------------------- */

describe('ATLAS-E5 lots: list, status, write-off, trace, preview', () => {
  it('AC-13 (PRE-E6 has-rows rule): a business with no lot rows gets 404 CAPABILITY_NOT_ENABLED', async () => {
    const tables = seed();
    tables.inventoryLot = tables.inventoryLot.filter((l) => l.businessId !== BIZ_B);
    const { svc } = harness(tables);
    await expectRefusal(svc.listLots(BIZ_B, {}), 404, 'CAPABILITY_NOT_ENABLED');
    await expectRefusal(svc.previewAllocation(BIZ_B, { productId: 'prod_b', quantity: 1, unitCode: 'each' }), 404, 'CAPABILITY_NOT_ENABLED');
  });

  it('lists lots in expiry order with days left and severity on the business date', async () => {
    const { svc } = harness();
    const res = await svc.listLots(BIZ_A, {});
    expect(res.asOfDate).toBe('2026-12-17');
    expect(res.total).toBe(4);
    expect(res.items.map((i) => [i.id, i.daysLeft, i.severity])).toEqual([
      ['lot_D', -1, 'EXPIRED'],
      ['lot_B', 3, 'CRITICAL'],
      ['lot_A', 24, 'WARNING'],
      ['lot_C', null, null],
    ]);
    const soon = await svc.listLots(BIZ_A, { expiringWithinDays: '5' });
    expect(soon.items.map((i) => i.id)).toEqual(['lot_D', 'lot_B']);
    const byNumber = await svc.listLots(BIZ_A, { lotNumber: 'l-a' });
    expect(byNumber.items.map((i) => i.id)).toEqual(['lot_A']);
  });

  it('AC-11: a lot number such as "ICD-10: H90.3" is LOT_NUMBER_INVALID and not echoed; bad filters are FILTER_INVALID', async () => {
    const { svc } = harness();
    const body = await expectRefusal(svc.listLots(BIZ_A, { lotNumber: 'ICD-10: H90.3' }), 400, 'LOT_NUMBER_INVALID', ['H90', 'ICD']);
    expect(body.field).toBe('lotNumber');
    await expectRefusal(svc.listLots(BIZ_A, { status: 'H90.3' }), 400, 'FILTER_INVALID', ['H90']);
    await expectRefusal(svc.listLots(BIZ_A, { expiringWithinDays: '-3' }), 400, 'FILTER_INVALID', ['-3']);
  });

  it('AC-1 through the service: the FEFO preview over stored lots takes B 5 then A 7 and never D', async () => {
    const { svc, tables } = harness();
    const before = JSON.stringify(tables.inventoryLot);
    const res = await svc.previewAllocation(BIZ_A, { productId: 'prod_a', quantity: 12, unitCode: 'each' });
    expect(res.allocations.map((a) => [a.lotId, a.quantity])).toEqual([
      ['lot_B', 5],
      ['lot_A', 7],
    ]);
    expect(res.skipped).toEqual([{ lotId: 'lot_D', reason: 'EXPIRED' }]);
    expect(JSON.stringify(tables.inventoryLot)).toBe(before); // a preview writes nothing
  });

  it('AC-10: a recalled lot is never allocated, and RECALLED is one-way', async () => {
    const { svc, tables } = harness();
    const recalled = await svc.updateLotStatus(BIZ_A, 'lot_B', { status: 'RECALLED', note: 'Supplier notice 44' }, 'user_1');
    expect(recalled).toMatchObject({ id: 'lot_B', status: 'RECALLED', changed: true });
    const res = await svc.previewAllocation(BIZ_A, { productId: 'prod_a', quantity: 12, unitCode: 'each' });
    expect(res.allocations.map((a) => [a.lotId, a.quantity])).toEqual([
      ['lot_A', 10],
      ['lot_C', 2],
    ]);
    await expectRefusal(svc.updateLotStatus(BIZ_A, 'lot_B', { status: 'AVAILABLE' }), 409, 'LOT_STATUS_LOCKED');
    const mv = tables.stockMovement.find((m) => m.lotId === 'lot_B');
    expect(mv).toMatchObject({ type: 'LOT_STATUS', quantityChange: 0, reasonCode: 'RECALL', createdBy: 'user_1' });
  });

  it('quarantine and release round trip, each recorded as a zero-quantity movement', async () => {
    const { svc, tables } = harness();
    await svc.updateLotStatus(BIZ_A, 'lot_A', { status: 'QUARANTINED' });
    await svc.updateLotStatus(BIZ_A, 'lot_A', { status: 'AVAILABLE' });
    expect(tables.stockMovement.filter((m) => m.lotId === 'lot_A').map((m) => m.reasonCode)).toEqual(['QUARANTINE', 'RELEASE']);
    await expectRefusal(svc.updateLotStatus(BIZ_A, 'lot_A', { status: 'WRITTEN_OFF' }), 400, 'STATUS_INVALID', ['WRITTEN_OFF']);
  });

  it('AC-10: the trace lists every movement of the lot with its order, date and customer (Q3 = A)', async () => {
    const tables = seed();
    tables.stockMovement.push({
      id: 'mv_sale',
      businessId: BIZ_A,
      productId: 'prod_a',
      warehouseId: 'wh_a',
      lotId: 'lot_B',
      type: 'SALE',
      quantityChange: -2,
      unitCode: 'each',
      quantityInUnit: 2,
      reasonCode: null,
      referenceId: 'ord_1',
      createdAt: new Date('2026-12-10T10:05:00Z'),
    });
    const { svc } = harness(tables);
    const trace = await svc.traceLot(BIZ_A, 'lot_B');
    expect(trace.movements).toHaveLength(1);
    expect(trace.movements[0]).toMatchObject({
      quantityChange: -2,
      order: { id: 'ord_1', orderNumber: 'SO-0001', customerName: 'Harbour Clinic Supplies' },
    });
  });

  it('AC-12: a clinical note is refused with 422 in NON_PHI_PRACTICE, nothing stored, no matched text in the reply', async () => {
    const { svc, tables } = harness(seed({ a: 'NON_PHI_PRACTICE' }));
    const body = await expectRefusal(
      svc.updateLotStatus(BIZ_A, 'lot_A', { status: 'QUARANTINED', note: 'dx: H90.3' }),
      422,
      'NON_PHI_BOUNDARY_VIOLATION',
      ['H90', 'dx:'],
    );
    expect(body.kinds).toEqual(['ICD10_DIAGNOSIS_CODE']);
    expect(body.fields).toEqual(['note']);
    expect(tables.inventoryLot.find((l) => l.id === 'lot_A')!.status).toBe('AVAILABLE');
    expect(tables.stockMovement).toEqual([]);
    await expectRefusal(
      svc.writeOffLot(BIZ_A, 'lot_D', { quantity: 1, unitCode: 'each', reasonCode: 'EXPIRED_WRITE_OFF', note: 'dx: H90.3' }),
      422,
      'NON_PHI_BOUNDARY_VIOLATION',
      ['H90'],
    );
  });

  it('AC-12: in STANDARD the same note is stored', async () => {
    const { svc, tables } = harness(seed({ a: 'STANDARD' }));
    await svc.updateLotStatus(BIZ_A, 'lot_A', { status: 'QUARANTINED', note: 'dx: H90.3' });
    expect(tables.stockMovement[0].note).toBe('dx: H90.3');
  });

  it('writes off an expired lot: lot and stock move together, one movement names the lot, locks stock then lots', async () => {
    const { svc, tables, rawCalls } = harness();
    const res = await svc.writeOffLot(BIZ_A, 'lot_D', { quantity: 8, unitCode: 'each', reasonCode: 'EXPIRED_WRITE_OFF' }, 'user_1');
    expect(res).toMatchObject({ id: 'lot_D', quantity: 0, status: 'WRITTEN_OFF', writtenOff: 8, stockQuantity: 65 });
    expect(tables.inventoryStock.find((s) => s.id === 'stk_a')!.quantity).toBe(65);
    expect(tables.stockMovement).toHaveLength(1);
    expect(tables.stockMovement[0]).toMatchObject({
      lotId: 'lot_D',
      type: 'WRITE_OFF',
      quantityChange: -8,
      unitCode: 'each',
      quantityInUnit: 8,
      reasonCode: 'EXPIRED_WRITE_OFF',
      createdBy: 'user_1',
    });
    expect(rawCalls).toHaveLength(2);
    expect(rawCalls[0]).toContain('inventory_stocks');
    expect(rawCalls[0]).toContain('FOR UPDATE');
    expect(rawCalls[1]).toContain('inventory_lots');
    expect(rawCalls[1]).toContain('FOR UPDATE');
  });

  it('writes off in a pack unit: 1 box of 24 from a lot', async () => {
    const tables = seed();
    tables.productUnit.push(
      { id: 'pu_1', businessId: BIZ_A, productId: 'prod_a', code: 'each', label: 'Each', baseMultiple: 1, isPurchaseUnit: true, isSaleUnit: true },
      { id: 'pu_2', businessId: BIZ_A, productId: 'prod_a', code: 'box', label: 'Box', baseMultiple: 24, isPurchaseUnit: true, isSaleUnit: true },
    );
    tables.inventoryLot.find((l) => l.id === 'lot_C')!.quantity = 50;
    const { svc } = harness(tables);
    const res = await svc.writeOffLot(BIZ_A, 'lot_C', { quantity: 1, unitCode: 'box', reasonCode: 'DAMAGE' });
    expect(res).toMatchObject({ quantity: 26, writtenOff: 24, stockQuantity: 49 });
  });

  it('refuses a write-off above the free stock, of a written-off lot, or with an unknown reason or unit (no echo)', async () => {
    const { svc } = harness();
    await expectRefusal(svc.writeOffLot(BIZ_A, 'lot_B', { quantity: 6, unitCode: 'each', reasonCode: 'DAMAGE' }), 409, 'INSUFFICIENT_LOT_STOCK');
    await expectRefusal(svc.writeOffLot(BIZ_A, 'lot_B', { quantity: 1, unitCode: 'each', reasonCode: 'H90.3' }), 400, 'INVALID_REASON', ['H90']);
    await expectRefusal(svc.writeOffLot(BIZ_A, 'lot_B', { quantity: 1, unitCode: 'icd-10: h90.3', reasonCode: 'DAMAGE' }), 400, 'UNIT_UNKNOWN', ['h90', 'icd']);
    await expectRefusal(svc.writeOffLot(BIZ_A, 'lot_B', { quantity: 1, unitCode: 'pallet', reasonCode: 'DAMAGE' }), 400, 'UNIT_UNKNOWN', ['pallet']);
    await expectRefusal(svc.writeOffLot(BIZ_A, 'lot_B', { quantity: 1.5, unitCode: 'each', reasonCode: 'DAMAGE' }), 400, 'QUANTITY_INVALID', ['1.5']);
    await expectRefusal(svc.writeOffLot(BIZ_A, 'lot_B', { quantity: 1, unitCode: 'each', reasonCode: 'DAMAGE', note: 'x'.repeat(501) }), 400, 'NOTE_INVALID');
    await svc.writeOffLot(BIZ_A, 'lot_B', { quantity: 5, unitCode: 'each', reasonCode: 'DAMAGE' });
    await expectRefusal(svc.writeOffLot(BIZ_A, 'lot_B', { quantity: 1, unitCode: 'each', reasonCode: 'DAMAGE' }), 409, 'LOT_STATUS_LOCKED');
  });

  it('a lot/stock invariant violation aborts the write-off and writes nothing', async () => {
    const tables = seed();
    tables.inventoryStock.find((s) => s.id === 'stk_a')!.quantity = 74; // lots hold 73
    const { svc } = harness(tables);
    await expectRefusal(svc.writeOffLot(BIZ_A, 'lot_A', { quantity: 1, unitCode: 'each', reasonCode: 'DAMAGE' }), 409, 'LOT_INVARIANT_VIOLATION');
    expect(tables.inventoryLot.find((l) => l.id === 'lot_A')!.quantity).toBe(10);
    expect(tables.inventoryStock.find((s) => s.id === 'stk_a')!.quantity).toBe(74);
    expect(tables.stockMovement).toEqual([]);
  });

  it('AC-15: another business lot is a 404 identical to a missing one, on every lot route', async () => {
    const { svc } = harness();
    const foreign = await expectRefusal(svc.traceLot(BIZ_B, 'lot_A'), 404, 'LOT_NOT_FOUND');
    const missing = await expectRefusal(svc.traceLot(BIZ_B, 'lot_nope'), 404, 'LOT_NOT_FOUND');
    expect(foreign).toEqual(missing);
    await expectRefusal(svc.updateLotStatus(BIZ_B, 'lot_A', { status: 'QUARANTINED' }), 404, 'LOT_NOT_FOUND');
    await expectRefusal(svc.writeOffLot(BIZ_B, 'lot_A', { quantity: 1, unitCode: 'each', reasonCode: 'DAMAGE' }), 404, 'LOT_NOT_FOUND');
    await expectRefusal(svc.previewAllocation(BIZ_B, { productId: 'prod_a', quantity: 1, unitCode: 'each' }), 404, 'PRODUCT_NOT_FOUND');
    const list = await svc.listLots(BIZ_B, { productId: 'prod_a' });
    expect(list.items).toEqual([]);
  });
});

/* ------------------------------- scope matrix ------------------------------- */

describe('ATLAS-E5 module-scope matrix (packet rolesAndAccess)', () => {
  const scopeOf = (handler: unknown) => Reflect.getMetadata(MODULE_SCOPE_KEY, handler as object);

  it('lot reads, trace and preview need storefront read; status and write-off need storefront write', () => {
    const p = InventoryLotsController.prototype;
    expect(scopeOf(p.listLots)).toEqual({ module: 'storefront', minLevel: 'read' });
    expect(scopeOf(p.traceLot)).toEqual({ module: 'storefront', minLevel: 'read' });
    expect(scopeOf(p.previewAllocation)).toEqual({ module: 'storefront', minLevel: 'read' });
    expect(scopeOf(p.updateLotStatus)).toEqual({ module: 'storefront', minLevel: 'write' });
    expect(scopeOf(p.writeOffLot)).toEqual({ module: 'storefront', minLevel: 'write' });
    expect(Reflect.getMetadata(GUARDS_METADATA, InventoryLotsController)).toContain(ModuleScopeGuard);
  });

  it('product units need revenue read to read and revenue write to change', () => {
    const p = ProductUnitsController.prototype;
    expect(scopeOf(p.getProductUnits)).toEqual({ module: 'revenue', minLevel: 'read' });
    expect(scopeOf(p.setProductUnits)).toEqual({ module: 'revenue', minLevel: 'write' });
    expect(Reflect.getMetadata(GUARDS_METADATA, ProductUnitsController)).toContain(ModuleScopeGuard);
  });
});
