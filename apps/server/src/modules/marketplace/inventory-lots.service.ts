import { Inject, Injectable } from '@nestjs/common';
import {
  allocateStockLotsFefo,
  assertProductUnits,
  businessLocalDate,
  daysBetweenDates,
  fromBaseQuantity,
  isValidLotNumber,
  isValidUnitCode,
  isValidUnitLabel,
  normalizeLotNumberKey,
  stockLotExpirySeverity,
  toBaseQuantity,
  DEFAULT_BUSINESS_TIME_ZONE,
  DEFAULT_EXPIRY_CRITICAL_DAYS,
  DEFAULT_EXPIRY_WARNING_DAYS,
  STOCK_LOT_STATUSES,
  type ProductUnitDef,
  type StockLot,
  type StockLotStatus,
} from '@keyflow/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import type { BusinessMetaTx } from '../../core/prisma/business-meta';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import {
  lockLotRowsInOrder,
  lockStockRowPairsInOrder,
  STOCK_LOCK_TX_OPTIONS,
} from '../../core/inventory/stock-lock-order';
import { CatalogService } from '../catalog/catalog.service';
import { InventoryLotError, rethrowLotEngineError } from './inventory-lot-errors';

/**
 * ATLAS-E5 (CAP-LOT-EXPIRY-UOM; packet Claude-RSCH-20261217-E5-r2, owner ruling LC-D63d), first slice.
 *
 * Built to the packet's recommended answers: Q1 = A (stock in whole base units; units are exact
 * integer multiples), Q2 = A (expired stock is never allocated), Q3 = A (trace shows the customer
 * on the sale), Q4 = A (a lot is sellable through the end of its expiry date in Business.timezone).
 *
 * WHAT THIS SLICE DOES
 *   - Product units (every business; Q1 = A packActivation.rule): read and replace a product's
 *     units and its tracking switches and expiry windows, with BASE_UNIT_LOCKED and UNIT_IN_USE.
 *   - Lots (InventoryLot rows): list with days left and severity on the business date, lot-number
 *     lookup, quarantine / release / recall (RECALLED is one-way), write-off under the stock lock
 *     order with the lot/stock invariant checked in the same transaction, recall trace, and a FEFO
 *     preview over the stored lots (never caller lots).
 *
 * WHAT IT DOES NOT DO YET (remainder, named in the PR): receive lots on the stock-in paths, take
 * FEFO on the stock-out paths (checkout, fulfilment, adjust, transfer), Today obligations, domain
 * events, the web Lots tab, and retiring the reusable-capabilities lot/UOM routes.
 *
 * WHY TRACKING CANNOT BE SWITCHED ON HERE (PRE-E6): turning lotTracked on is the write that would
 * start E5 behaviour on a product. Until E6's isCapabilityEnabled is merged and the stock paths
 * above keep lots and stock together, it answers 409 CAPABILITY_OFF (packet AC-13), so no lot can
 * drift from its stock row. Lot routes follow E6's "has rows" read rule: a business with no lot rows
 * gets 404 CAPABILITY_NOT_ENABLED, and one with rows can read and manage them.
 *
 * NON-PHI (PRE-E1): lot numbers and unit codes are pattern-checked; unit labels and notes are
 * scanned by NonPhiBoundaryService in NON_PHI_PRACTICE workspaces and a refusal returns the kinds
 * and server field names only, never the matched text.
 */

export const LOT_STATUS_TARGETS = ['QUARANTINED', 'AVAILABLE', 'RECALLED'] as const;
export type LotStatusTarget = (typeof LOT_STATUS_TARGETS)[number];

export const LOT_WRITE_OFF_REASONS = ['EXPIRED_WRITE_OFF', 'DAMAGE', 'RECALL_RETURN'] as const;
export type LotWriteOffReason = (typeof LOT_WRITE_OFF_REASONS)[number];

/** StockMovement.reasonCode of a status change (packet spec.dataModel.reasonCodes; RECALL marks a recall). */
const STATUS_MOVEMENT_REASON: Readonly<Record<LotStatusTarget, string>> = {
  QUARANTINED: 'QUARANTINE',
  AVAILABLE: 'RELEASE',
  RECALLED: 'RECALL',
};

export const MAX_NOTE_LENGTH = 500;
const MAX_WINDOW_DAYS = 3650;
const MAX_PAGE_SIZE = 200;
const MAX_TRACE_MOVEMENTS = 500;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export interface InventoryLotListQuery {
  productId?: string;
  warehouseId?: string;
  status?: string;
  lotNumber?: string;
  expiringWithinDays?: string;
  page?: string;
  pageSize?: string;
}

interface LotRow {
  id: string;
  businessId: string;
  productId: string;
  warehouseId: string;
  inventoryStockId: string;
  lotNumber: string;
  lotNumberKey: string;
  expiresOn: Date | null;
  receivedAt: Date;
  quantity: number;
  reserved: number;
  status: string;
}

interface ProductUnitsView {
  id: string;
  productId: string;
  baseUnitCode: string;
  lotTracked: boolean;
  expiryTracked: boolean;
  expiryWarningDays: number | null;
  expiryCriticalDays: number | null;
  units: Array<{ code: string; label: string; baseMultiple: number; isPurchaseUnit: boolean; isSaleUnit: boolean }>;
}

function toIsoDay(d: Date | null): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

function parseWholeQuery(value: string | undefined, field: string, min: number, max: number): number | undefined {
  if (value === undefined || value === '') return undefined;
  if (!/^\d{1,6}$/.test(value)) throw new InventoryLotError('FILTER_INVALID', field);
  const n = Number(value);
  if (n < min || n > max) throw new InventoryLotError('FILTER_INVALID', field);
  return n;
}

/** Runs a pure engine call; a LotEngineError becomes its route error (code and server field name only). */
function engine<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    return rethrowLotEngineError(err);
  }
}

/** Expiry severity with the product's windows; stored windows that do not hold fall back to the defaults. */
function lotExpiryOrDefault(
  expiresOn: string | null,
  asOfDate: string,
  warningDays: number | null,
  criticalDays: number | null,
): { daysLeft: number; severity: string } | null {
  try {
    return stockLotExpirySeverity(expiresOn, asOfDate, { warningDays, criticalDays });
  } catch {
    return stockLotExpirySeverity(expiresOn, asOfDate);
  }
}

function asStatus(value: string): StockLotStatus {
  return (STOCK_LOT_STATUSES as readonly string[]).includes(value) ? (value as StockLotStatus) : 'QUARANTINED';
}

/** A note: absent, or text of at most 500 characters (NOTE_INVALID otherwise). */
function checkNote(note: unknown): string | undefined {
  if (note === undefined || note === null) return undefined;
  if (typeof note !== 'string' || note.length > MAX_NOTE_LENGTH) throw new InventoryLotError('NOTE_INVALID', 'note');
  const trimmed = note.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function checkWindow(value: unknown, field: string): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > MAX_WINDOW_DAYS) {
    throw new InventoryLotError('EXPIRY_WINDOWS_INVALID', field);
  }
  return value;
}

function checkBoolean(value: unknown, field: string): boolean | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'boolean') throw new InventoryLotError('TRACKING_INVALID', field);
  return value;
}

@Injectable()
export class InventoryLotsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(NonPhiBoundaryService) private readonly nonPhi: NonPhiBoundaryService,
    @Inject(CatalogService) private readonly catalog: CatalogService,
  ) {}

  /* ------------------------------ shared helpers ------------------------------ */

  /** The business-local date (YYYY-MM-DD) now, in Business.timezone (schema default when unreadable). */
  async businessDate(businessId: string, now: Date = new Date()): Promise<string> {
    const row = await this.prisma.client.business.findUnique({ where: { id: businessId }, select: { timezone: true } });
    const zone = row?.timezone || DEFAULT_BUSINESS_TIME_ZONE;
    try {
      return businessLocalDate(now, zone);
    } catch {
      return businessLocalDate(now, DEFAULT_BUSINESS_TIME_ZONE);
    }
  }

  /** PRE-E6 "has rows" read rule: lot routes exist for a business only once it has lot rows. */
  private async assertLotsVisible(businessId: string): Promise<void> {
    const count = await this.prisma.client.inventoryLot.count({ where: { businessId } });
    if (count === 0) throw new InventoryLotError('CAPABILITY_NOT_ENABLED');
  }

  /**
   * In a NON_PHI_PRACTICE workspace, refuses clinical content in the named text fields with 422:
   * the reply carries the violation kinds and the server field names, never the matched text.
   */
  private async assertNonPhiText(businessId: string, fields: Record<string, unknown>): Promise<void> {
    const mode = await this.nonPhi.resolveBusinessComplianceMode(this.prisma.client, businessId);
    if (mode !== 'NON_PHI_PRACTICE') return;
    const result = this.nonPhi.inspect(fields, mode);
    if (result.allowed) return;
    const known = new Set(Object.keys(fields));
    const kinds = [...new Set(result.violations.map((v) => v.kind))].sort();
    const names = [
      ...new Set(
        result.violations
          .map((v) => v.path.split(/[.[]/)[0])
          .filter((name) => known.has(name)),
      ),
    ].sort();
    throw new InventoryLotError('NON_PHI_BOUNDARY_VIOLATION', undefined, { kinds, fields: names });
  }

  private async findProduct(businessId: string, productId: unknown) {
    if (!isId(productId)) throw new InventoryLotError('PRODUCT_NOT_FOUND');
    const product = await this.prisma.client.product.findFirst({
      where: { id: productId, businessId, deletedAt: null },
      select: {
        id: true,
        baseUnitCode: true,
        lotTracked: true,
        expiryTracked: true,
        expiryWarningDays: true,
        expiryCriticalDays: true,
      },
    });
    if (!product) throw new InventoryLotError('PRODUCT_NOT_FOUND');
    return product;
  }

  /** A product's units; a product with no unit rows reads as its base unit alone (multiple 1). */
  private async unitsOf(businessId: string, product: { id: string; baseUnitCode: string }) {
    const rows = await this.prisma.client.productUnit.findMany({
      where: { businessId, productId: product.id },
      orderBy: [{ baseMultiple: 'asc' }, { code: 'asc' }],
      select: { code: true, label: true, baseMultiple: true, isPurchaseUnit: true, isSaleUnit: true },
    });
    if (rows.length > 0) return rows;
    return [{ code: product.baseUnitCode, label: product.baseUnitCode, baseMultiple: 1, isPurchaseUnit: true, isSaleUnit: true }];
  }

  private async findLot(businessId: string, lotId: unknown): Promise<LotRow> {
    if (!isId(lotId)) throw new InventoryLotError('LOT_NOT_FOUND');
    const lot = await this.prisma.client.inventoryLot.findFirst({ where: { id: lotId, businessId } });
    if (!lot) throw new InventoryLotError('LOT_NOT_FOUND');
    return lot;
  }

  /* ---------------------------------- units ---------------------------------- */

  async getProductUnits(businessId: string, productId: string): Promise<ProductUnitsView> {
    const product = await this.findProduct(businessId, productId);
    const units = await this.unitsOf(businessId, product);
    return {
      id: product.id,
      productId: product.id,
      baseUnitCode: product.baseUnitCode,
      lotTracked: product.lotTracked,
      expiryTracked: product.expiryTracked,
      expiryWarningDays: product.expiryWarningDays,
      expiryCriticalDays: product.expiryCriticalDays,
      units,
    };
  }

  /**
   * Replaces a product's unit list and tracking settings (PUT .../products/:productId/units).
   * Refuses, in this order: malformed codes/labels/multiples (400), clinical labels in a Non-PHI
   * workspace (422); then, in the write transaction with the product row locked: an unknown
   * product (404), switching lot or expiry tracking on (409 CAPABILITY_OFF, PRE-E6), switching lot
   * tracking off with lots holding stock (409 LOT_TRACKING_LOCKED), a new base unit once the
   * product has stock or lines (409 BASE_UNIT_LOCKED), and removing or re-sizing a unit used on a
   * movement or line (409 UNIT_IN_USE). The Product row is written through CatalogService.
   */
  async setProductUnits(
    businessId: string,
    productId: string,
    body: {
      baseUnitCode?: unknown;
      units?: Array<{ code?: unknown; label?: unknown; baseMultiple?: unknown; isPurchaseUnit?: unknown; isSaleUnit?: unknown }>;
      lotTracked?: unknown;
      expiryTracked?: unknown;
      expiryWarningDays?: unknown;
      expiryCriticalDays?: unknown;
    },
  ): Promise<ProductUnitsView> {
    if (!isValidUnitCode(body.baseUnitCode)) throw new InventoryLotError('UNIT_CODE_INVALID', 'baseUnitCode');
    const baseUnitCode = body.baseUnitCode;
    if (!Array.isArray(body.units) || body.units.length === 0 || body.units.length > 20) {
      throw new InventoryLotError('UNITS_INVALID', 'units');
    }
    const units = body.units.map((u) => {
      if (!u || !isValidUnitCode(u.code)) throw new InventoryLotError('UNIT_CODE_INVALID', 'code');
      if (!isValidUnitLabel(u.label)) throw new InventoryLotError('UNIT_LABEL_INVALID', 'label');
      if (u.isPurchaseUnit !== undefined && u.isPurchaseUnit !== null && typeof u.isPurchaseUnit !== 'boolean') {
        throw new InventoryLotError('UNITS_INVALID', 'isPurchaseUnit');
      }
      if (u.isSaleUnit !== undefined && u.isSaleUnit !== null && typeof u.isSaleUnit !== 'boolean') {
        throw new InventoryLotError('UNITS_INVALID', 'isSaleUnit');
      }
      return {
        code: u.code,
        label: u.label.trim(),
        baseMultiple: u.baseMultiple as number,
        isPurchaseUnit: typeof u.isPurchaseUnit === 'boolean' ? u.isPurchaseUnit : true,
        isSaleUnit: typeof u.isSaleUnit === 'boolean' ? u.isSaleUnit : true,
      };
    });
    engine(() => assertProductUnits(baseUnitCode, units as ProductUnitDef[]));

    const lotTrackedIn = checkBoolean(body.lotTracked, 'lotTracked');
    const expiryTrackedIn = checkBoolean(body.expiryTracked, 'expiryTracked');
    const warningIn = checkWindow(body.expiryWarningDays, 'expiryWarningDays');
    const criticalIn = checkWindow(body.expiryCriticalDays, 'expiryCriticalDays');

    await this.assertNonPhiText(businessId, { units: units.map((u) => ({ label: u.label })) });

    if (!isId(productId)) throw new InventoryLotError('PRODUCT_NOT_FOUND');

    // Every check that depends on stored state runs in the write transaction, after the product row
    // is locked, so two concurrent saves cannot both pass a check the other would fail.
    await this.prisma.client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM products WHERE id = ${productId} AND business_id = ${businessId} FOR UPDATE`;
      const product = await tx.product.findFirst({
        where: { id: productId, businessId, deletedAt: null },
        select: {
          id: true,
          baseUnitCode: true,
          lotTracked: true,
          expiryTracked: true,
          expiryWarningDays: true,
          expiryCriticalDays: true,
        },
      });
      if (!product) throw new InventoryLotError('PRODUCT_NOT_FOUND');

      const lotTracked = lotTrackedIn ?? product.lotTracked;
      const expiryTracked = expiryTrackedIn ?? product.expiryTracked;
      if (expiryTracked && !lotTracked) throw new InventoryLotError('TRACKING_INVALID', 'expiryTracked');
      const warning = warningIn === undefined ? product.expiryWarningDays : warningIn;
      const critical = criticalIn === undefined ? product.expiryCriticalDays : criticalIn;
      if ((critical ?? DEFAULT_EXPIRY_CRITICAL_DAYS) > (warning ?? DEFAULT_EXPIRY_WARNING_DAYS)) {
        throw new InventoryLotError('EXPIRY_WINDOWS_INVALID', 'expiryCriticalDays');
      }

      // PRE-E6: the write that would start lot behaviour on a product (AC-13).
      if ((lotTracked && !product.lotTracked) || (expiryTracked && !product.expiryTracked)) {
        throw new InventoryLotError('CAPABILITY_OFF', lotTracked && !product.lotTracked ? 'lotTracked' : 'expiryTracked');
      }
      if (!lotTracked && product.lotTracked) {
        const held = await tx.inventoryLot.count({
          where: { businessId, productId: product.id, quantity: { gt: 0 }, status: { notIn: ['WRITTEN_OFF', 'DEPLETED'] } },
        });
        if (held > 0) throw new InventoryLotError('LOT_TRACKING_LOCKED', 'lotTracked');
      }

      if (baseUnitCode !== product.baseUnitCode) {
        const stock = await tx.inventoryStock.count({
          where: { businessId, productId: product.id, OR: [{ quantity: { not: 0 } }, { reserved: { not: 0 } }] },
        });
        const invoiceLines = await tx.invoiceItem.count({ where: { productId: product.id } });
        const quoteLines = await tx.quoteItem.count({ where: { productId: product.id } });
        const orderLines = await tx.marketplaceOrderItem.count({ where: { productId: product.id } });
        if (stock + invoiceLines + quoteLines + orderLines > 0) {
          throw new InventoryLotError('BASE_UNIT_LOCKED', 'baseUnitCode');
        }
      }

      // A unit used on a movement or a line can be neither removed nor re-sized: the stored
      // quantities in that unit would change meaning.
      const existing = await tx.productUnit.findMany({
        where: { businessId, productId: product.id },
        select: { code: true, baseMultiple: true },
      });
      const next = new Map(units.map((u) => [u.code, u.baseMultiple] as [string, number]));
      const removed = existing.map((u) => u.code).filter((code) => !next.has(code));
      const resized = existing.filter((u) => next.has(u.code) && next.get(u.code) !== u.baseMultiple).map((u) => u.code);
      const touched = [...removed, ...resized];
      if (touched.length > 0) {
        const moves = await tx.stockMovement.count({ where: { businessId, productId: product.id, unitCode: { in: touched } } });
        const invoiceLines = await tx.invoiceItem.count({ where: { productId: product.id, unitCode: { in: touched } } });
        const quoteLines = await tx.quoteItem.count({ where: { productId: product.id, unitCode: { in: touched } } });
        const orderLines = await tx.marketplaceOrderItem.count({ where: { productId: product.id, unitCode: { in: touched } } });
        if (moves + invoiceLines + quoteLines + orderLines > 0) throw new InventoryLotError('UNIT_IN_USE', 'units');
      }

      if (removed.length > 0) {
        await tx.productUnit.deleteMany({ where: { businessId, productId: product.id, code: { in: removed } } });
      }
      for (const u of units) {
        await tx.productUnit.upsert({
          where: { productId_code: { productId: product.id, code: u.code } },
          create: {
            businessId,
            productId: product.id,
            code: u.code,
            label: u.label,
            baseMultiple: u.baseMultiple,
            isPurchaseUnit: u.isPurchaseUnit,
            isSaleUnit: u.isSaleUnit,
          },
          update: {
            label: u.label,
            baseMultiple: u.baseMultiple,
            isPurchaseUnit: u.isPurchaseUnit,
            isSaleUnit: u.isSaleUnit,
          },
        });
      }
      // Product writes go through the Catalog module (catalog.boundary.spec.ts).
      await this.catalog.updateProduct(
        {
          businessId,
          productId: product.id,
          baseUnitCode,
          lotTracked,
          expiryTracked,
          expiryWarningDays: warning,
          expiryCriticalDays: critical,
        },
        tx,
      );
    }, STOCK_LOCK_TX_OPTIONS);

    return this.getProductUnits(businessId, productId);
  }

  /* ---------------------------------- lots ----------------------------------- */

  async listLots(businessId: string, query: InventoryLotListQuery) {
    const page = parseWholeQuery(query.page, 'page', 1, 100_000) ?? 1;
    const pageSize = parseWholeQuery(query.pageSize, 'pageSize', 1, MAX_PAGE_SIZE) ?? 50;
    const within = parseWholeQuery(query.expiringWithinDays, 'expiringWithinDays', 0, MAX_WINDOW_DAYS);
    if (query.status !== undefined && query.status !== '' && !(STOCK_LOT_STATUSES as readonly string[]).includes(query.status)) {
      throw new InventoryLotError('FILTER_INVALID', 'status');
    }
    if (query.productId !== undefined && query.productId !== '' && !isId(query.productId)) {
      throw new InventoryLotError('FILTER_INVALID', 'productId');
    }
    if (query.warehouseId !== undefined && query.warehouseId !== '' && !isId(query.warehouseId)) {
      throw new InventoryLotError('FILTER_INVALID', 'warehouseId');
    }
    let lotNumberKey: string | undefined;
    if (query.lotNumber !== undefined && query.lotNumber !== '') {
      if (!isValidLotNumber(query.lotNumber)) throw new InventoryLotError('LOT_NUMBER_INVALID', 'lotNumber');
      lotNumberKey = normalizeLotNumberKey(query.lotNumber);
    }

    await this.assertLotsVisible(businessId);
    const asOfDate = await this.businessDate(businessId);

    let expiresBy: Date | undefined;
    if (within !== undefined) {
      const day = new Date(`${asOfDate}T00:00:00.000Z`);
      day.setUTCDate(day.getUTCDate() + within);
      expiresBy = day;
    }

    const where = {
      businessId,
      ...(query.productId ? { productId: query.productId } : {}),
      ...(query.warehouseId ? { warehouseId: query.warehouseId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(lotNumberKey ? { lotNumberKey } : {}),
      ...(expiresBy ? { expiresOn: { not: null, lte: expiresBy } } : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.client.inventoryLot.count({ where }),
      this.prisma.client.inventoryLot.findMany({
        where,
        orderBy: [{ expiresOn: 'asc' }, { receivedAt: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          product: {
            select: { id: true, name: true, sku: true, baseUnitCode: true, expiryWarningDays: true, expiryCriticalDays: true },
          },
          warehouse: { select: { id: true, name: true } },
        },
      }),
    ]);

    const items = rows.map((row) => {
      const expiresOn = toIsoDay(row.expiresOn);
      const expiry = lotExpiryOrDefault(expiresOn, asOfDate, row.product.expiryWarningDays, row.product.expiryCriticalDays);
      return {
        id: row.id,
        productId: row.productId,
        productName: row.product.name,
        sku: row.product.sku,
        warehouseId: row.warehouseId,
        warehouseName: row.warehouse.name,
        lotNumber: row.lotNumber,
        expiresOn,
        receivedAt: row.receivedAt.toISOString(),
        quantity: row.quantity,
        reserved: row.reserved,
        unitCode: row.product.baseUnitCode,
        status: row.status,
        daysLeft: expiry?.daysLeft ?? null,
        severity: expiry?.severity ?? null,
      };
    });

    return { asOfDate, page, pageSize, total, items };
  }

  /** Quarantine, release or recall a lot (POST .../inventory/lots/:lotId/status). RECALLED is one-way. */
  async updateLotStatus(businessId: string, lotId: string, body: { status?: unknown; note?: unknown }, userId?: string) {
    if (typeof body.status !== 'string' || !(LOT_STATUS_TARGETS as readonly string[]).includes(body.status)) {
      throw new InventoryLotError('STATUS_INVALID', 'status');
    }
    const target = body.status as LotStatusTarget;
    const note = checkNote(body.note);
    await this.assertNonPhiText(businessId, { note });
    const lot = await this.findLot(businessId, lotId);

    return this.prisma.client.$transaction(async (tx) => {
      await lockStockRowPairsInOrder(tx, businessId, [{ productId: lot.productId, warehouseId: lot.warehouseId }]);
      await lockLotRowsInOrder(tx, businessId, [lot.inventoryStockId]);
      const fresh = await tx.inventoryLot.findFirst({ where: { id: lot.id, businessId } });
      if (!fresh) throw new InventoryLotError('LOT_NOT_FOUND');
      if (fresh.status === target) return { id: fresh.id, status: fresh.status, changed: false };
      const allowed =
        (fresh.status === 'AVAILABLE' && (target === 'QUARANTINED' || target === 'RECALLED')) ||
        (fresh.status === 'QUARANTINED' && (target === 'AVAILABLE' || target === 'RECALLED'));
      if (!allowed) throw new InventoryLotError('LOT_STATUS_LOCKED', 'status');

      const updated = await tx.inventoryLot.update({ where: { id: fresh.id }, data: { status: target } });
      await tx.stockMovement.create({
        data: {
          businessId,
          warehouseId: fresh.warehouseId,
          productId: fresh.productId,
          lotId: fresh.id,
          type: 'LOT_STATUS',
          quantityChange: 0,
          reasonCode: STATUS_MOVEMENT_REASON[target],
          note: note ?? null,
          createdBy: userId ?? null,
          referenceId: fresh.id,
        },
      });
      return { id: updated.id, status: updated.status, changed: true };
    }, STOCK_LOCK_TX_OPTIONS);
  }

  /**
   * Writes off part or all of a lot's free stock (POST .../inventory/lots/:lotId/write-off): the lot
   * and its stock row are decremented together under the lock order (stock row, then its lots), one
   * StockMovement names the lot, and the lot/stock invariant is checked before commit.
   */
  async writeOffLot(
    businessId: string,
    lotId: string,
    body: { quantity?: unknown; unitCode?: unknown; reasonCode?: unknown; note?: unknown },
    userId?: string,
  ) {
    if (typeof body.reasonCode !== 'string' || !(LOT_WRITE_OFF_REASONS as readonly string[]).includes(body.reasonCode)) {
      throw new InventoryLotError('INVALID_REASON', 'reasonCode');
    }
    const reasonCode = body.reasonCode as LotWriteOffReason;
    if (typeof body.quantity !== 'number' || !Number.isSafeInteger(body.quantity) || body.quantity < 1) {
      throw new InventoryLotError('QUANTITY_INVALID', 'quantity');
    }
    const quantityInUnit = body.quantity;
    if (!isValidUnitCode(body.unitCode)) throw new InventoryLotError('UNIT_UNKNOWN', 'unitCode');
    const unitCode = body.unitCode;
    const note = checkNote(body.note);
    await this.assertNonPhiText(businessId, { note });

    const lot = await this.findLot(businessId, lotId);
    const product = await this.findProduct(businessId, lot.productId);
    const units = await this.unitsOf(businessId, product);
    const base = engine(() => toBaseQuantity(quantityInUnit, unitCode, units));

    return this.prisma.client.$transaction(async (tx) => {
      await lockStockRowPairsInOrder(tx, businessId, [{ productId: lot.productId, warehouseId: lot.warehouseId }]);
      await lockLotRowsInOrder(tx, businessId, [lot.inventoryStockId]);
      const stock = await tx.inventoryStock.findFirst({ where: { id: lot.inventoryStockId, businessId } });
      const fresh = await tx.inventoryLot.findFirst({ where: { id: lot.id, businessId } });
      if (!stock || !fresh) throw new InventoryLotError('LOT_NOT_FOUND');
      if (fresh.status === 'WRITTEN_OFF' || fresh.status === 'DEPLETED') {
        throw new InventoryLotError('LOT_STATUS_LOCKED', 'status');
      }
      if (base > fresh.quantity - fresh.reserved || base > stock.quantity - stock.reserved) {
        throw new InventoryLotError('INSUFFICIENT_LOT_STOCK', 'quantity');
      }

      const remaining = fresh.quantity - base;
      const updated = await tx.inventoryLot.update({
        where: { id: fresh.id },
        data: { quantity: remaining, ...(remaining === 0 ? { status: 'WRITTEN_OFF' } : {}) },
      });
      await tx.inventoryStock.update({ where: { id: stock.id }, data: { quantity: stock.quantity - base } });
      await tx.stockMovement.create({
        data: {
          businessId,
          warehouseId: fresh.warehouseId,
          productId: fresh.productId,
          lotId: fresh.id,
          type: 'WRITE_OFF',
          quantityChange: -base,
          unitCode,
          quantityInUnit,
          reasonCode,
          note: note ?? null,
          createdBy: userId ?? null,
          referenceId: fresh.id,
        },
      });
      await this.assertLotInvariant(tx, businessId, stock.id);
      return { id: updated.id, quantity: updated.quantity, status: updated.status, writtenOff: base, stockQuantity: stock.quantity - base };
    }, STOCK_LOCK_TX_OPTIONS);
  }

  /**
   * The packet's invariant, read on the caller's transaction after its writes: the lots of a stock
   * row (WRITTEN_OFF excluded) sum to its quantity and their reservations to its reserved. A
   * mismatch throws, so the transaction rolls back and nothing is written.
   */
  async assertLotInvariant(
    tx: BusinessMetaTx,
    businessId: string,
    inventoryStockId: string,
  ): Promise<void> {
    const stock = await tx.inventoryStock.findFirst({ where: { id: inventoryStockId, businessId } });
    const sums = await tx.inventoryLot.aggregate({
      where: { businessId, inventoryStockId, status: { not: 'WRITTEN_OFF' } },
      _sum: { quantity: true, reserved: true },
    });
    if (
      !stock ||
      (sums._sum.quantity ?? 0) !== stock.quantity ||
      (sums._sum.reserved ?? 0) !== stock.reserved
    ) {
      throw new InventoryLotError('LOT_INVARIANT_VIOLATION');
    }
  }

  /**
   * Every movement of a lot with its order, date, quantity and customer (Q3 = A: the customer on
   * the sale, nothing clinical). Movements that name no order carry their reference id only.
   */
  async traceLot(businessId: string, lotId: string) {
    const lot = await this.findLot(businessId, lotId);
    const movements = await this.prisma.client.stockMovement.findMany({
      where: { businessId, lotId: lot.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: MAX_TRACE_MOVEMENTS,
      select: {
        id: true,
        type: true,
        quantityChange: true,
        unitCode: true,
        quantityInUnit: true,
        reasonCode: true,
        referenceId: true,
        createdAt: true,
      },
    });
    const refs = [...new Set(movements.map((m) => m.referenceId).filter((r): r is string => !!r && r !== lot.id))];
    const orders = refs.length
      ? await this.prisma.client.marketplaceOrder.findMany({
          where: { businessId, id: { in: refs } },
          select: { id: true, orderNumber: true, customerName: true, createdAt: true },
        })
      : [];
    const byId = new Map<string, (typeof orders)[number]>(orders.map((o) => [o.id, o]));
    return {
      lotId: lot.id,
      lotNumber: lot.lotNumber,
      productId: lot.productId,
      warehouseId: lot.warehouseId,
      expiresOn: toIsoDay(lot.expiresOn),
      status: lot.status,
      movements: movements.map((m) => {
        const order = m.referenceId ? byId.get(m.referenceId) : undefined;
        return {
          id: m.id,
          type: m.type,
          date: m.createdAt.toISOString(),
          quantityChange: m.quantityChange,
          unitCode: m.unitCode,
          quantityInUnit: m.quantityInUnit,
          reasonCode: m.reasonCode,
          referenceId: m.referenceId,
          order: order
            ? { id: order.id, orderNumber: order.orderNumber, customerName: order.customerName, date: order.createdAt.toISOString() }
            : null,
        };
      }),
      truncated: movements.length === MAX_TRACE_MOVEMENTS,
    };
  }

  /**
   * FEFO preview over the stored lots of a product (POST .../inventory/lots/preview-allocation):
   * reads, never writes, and never takes lots from the request. Replaces lots/allocate-fefo.
   */
  async previewAllocation(
    businessId: string,
    body: { productId?: unknown; warehouseId?: unknown; quantity?: unknown; unitCode?: unknown },
  ) {
    if (typeof body.quantity !== 'number' || !Number.isSafeInteger(body.quantity) || body.quantity < 1) {
      throw new InventoryLotError('QUANTITY_INVALID', 'quantity');
    }
    if (!isValidUnitCode(body.unitCode)) throw new InventoryLotError('UNIT_UNKNOWN', 'unitCode');
    if (body.warehouseId !== undefined && body.warehouseId !== null && !isId(body.warehouseId)) {
      throw new InventoryLotError('WAREHOUSE_NOT_FOUND');
    }
    const warehouseId = typeof body.warehouseId === 'string' ? body.warehouseId : undefined;
    await this.assertLotsVisible(businessId);
    const product = await this.findProduct(businessId, body.productId);
    const units = await this.unitsOf(businessId, product);
    const quantity = body.quantity;
    const unitCode = body.unitCode;
    const requestBase = engine(() => toBaseQuantity(quantity, unitCode, units));
    const asOfDate = await this.businessDate(businessId);
    const rows = await this.prisma.client.inventoryLot.findMany({
      where: { businessId, productId: product.id, ...(warehouseId ? { warehouseId } : {}) },
      orderBy: [{ expiresOn: 'asc' }, { receivedAt: 'asc' }, { id: 'asc' }],
    });
    const lots: StockLot[] = rows.map((r) => ({
      id: r.id,
      lotNumberKey: r.lotNumberKey,
      expiresOn: toIsoDay(r.expiresOn),
      receivedAt: r.receivedAt,
      quantity: r.quantity,
      reserved: r.reserved,
      status: asStatus(r.status),
    }));
    const result = engine(() => allocateStockLotsFefo(lots, requestBase, { asOfDate }));
    const byId = new Map<string, (typeof rows)[number]>(rows.map((r) => [r.id, r]));
    return {
      asOfDate,
      productId: product.id,
      baseUnitCode: product.baseUnitCode,
      requested: result.requested,
      allocated: result.allocated,
      shortfall: result.shortfall,
      fulfilled: result.fulfilled,
      allocations: result.allocations.map((a) => {
        const r = byId.get(a.lotId)!;
        const expiresOn = toIsoDay(r.expiresOn);
        return {
          lotId: a.lotId,
          lotNumber: r.lotNumber,
          warehouseId: r.warehouseId,
          expiresOn,
          quantity: a.quantity,
          daysLeft: expiresOn ? daysBetweenDates(asOfDate, expiresOn) : null,
          inUnits: engine(() => fromBaseQuantity(a.quantity, product.baseUnitCode, units, { remainder: true })),
        };
      }),
      skipped: result.skipped,
    };
  }
}
