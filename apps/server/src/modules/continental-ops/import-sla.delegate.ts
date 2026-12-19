import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import type {
  AdvanceImportOrderStageInput,
  CreateImportSlaOrderInput,
  EvaluatedImportSlaOrder,
  ImportOrderLineItem,
  ImportOrderStage,
  ImportSlaBoardReport,
  ImportSlaOrderRecord,
  ImportSlaStatus,
} from './serial-warranty.types';
import {
  DAY_MS,
  DEFAULT_SLA_TARGET_DAYS,
  MAX_IMPORT_ORDERS,
  MAX_SLA_TARGET_DAYS,
  MIN_SLA_TARGET_DAYS,
  STAGE_INDEX,
  STAGE_SEQUENCE,
  assertWarrantyActorId,
  compareAscii,
  isPlainRecord,
  normalizeIdentifierKey,
  optionalIdentifierString,
  parseIsoTimestamp,
  parseStore,
  requireCleanString,
  requireIdentifierString,
  resolveWarrantyNowMs,
} from './serial-warranty.domain';

/**
 * Import SLA Order lifecycle delegate (DM-06; Fowler 2018 Extract Class).
 * Extracted from SerialWarrantyService with zero DI or caller contract changes.
 */
export class ImportSlaDelegate {
  constructor(private readonly prisma: PrismaService) {}

  async createImportSlaOrder(
    businessId: string,
    actorId: string,
    input: CreateImportSlaOrderInput,
  ): Promise<ImportSlaOrderRecord> {
    const cleanActor = assertWarrantyActorId(actorId);
    if (!isPlainRecord(input)) {
      throw new BadRequestException('Import order payload must be a JSON object');
    }

    const importOrderRef = requireIdentifierString(
      input.importOrderRef,
      'importOrderRef',
      2,
      80,
    );
    const quoteId = requireIdentifierString(input.quoteId, 'quoteId', 1, 120);
    const downpaymentReceiptId = requireIdentifierString(
      input.downpaymentReceiptId,
      'downpaymentReceiptId',
      1,
      120,
    );
    const supplierName = requireCleanString(
      input.supplierName,
      'supplierName',
      2,
      160,
    );
    const orderedAt = parseIsoTimestamp(input.orderedAtIso, 'orderedAtIso');

    const slaTargetDays =
      input.slaTargetDays === undefined
        ? DEFAULT_SLA_TARGET_DAYS
        : input.slaTargetDays;
    if (
      typeof slaTargetDays !== 'number' ||
      !Number.isInteger(slaTargetDays) ||
      slaTargetDays < MIN_SLA_TARGET_DAYS ||
      slaTargetDays > MAX_SLA_TARGET_DAYS
    ) {
      throw new BadRequestException(
        `slaTargetDays must be an integer between ${MIN_SLA_TARGET_DAYS} and ${MAX_SLA_TARGET_DAYS}`,
      );
    }

    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new BadRequestException('items must be a non-empty array');
    }
    if (input.items.length > 100) {
      throw new BadRequestException('Maximum 100 items per import order');
    }

    const cleanedItems: ImportOrderLineItem[] = input.items.map((raw, idx) => {
      if (!isPlainRecord(raw)) {
        throw new BadRequestException(`items[${idx}] must be an object`);
      }
      const sku = requireIdentifierString(raw.sku, `items[${idx}].sku`, 1, 80);
      const description = requireCleanString(
        raw.description,
        `items[${idx}].description`,
        1,
        240,
      );
      if (
        typeof raw.quantity !== 'number' ||
        !Number.isInteger(raw.quantity) ||
        raw.quantity < 1 ||
        raw.quantity > 100_000
      ) {
        throw new BadRequestException(
          `items[${idx}].quantity must be an integer between 1 and 100000`,
        );
      }
      return { sku, quantity: raw.quantity, description };
    });

    const nowIso = new Date().toISOString();
    const record: ImportSlaOrderRecord = {
      id: `imp_${randomUUID()}`,
      businessId,
      importOrderRef,
      quoteId,
      downpaymentReceiptId,
      supplierName,
      orderedAt: orderedAt.toISOString(),
      slaTargetDays,
      stage: 'ORDERED',
      items: cleanedItems,
      goodsReceiptId: null,
      goodsReceivedAt: null,
      invoiceId: null,
      deliveryNoteId: null,
      customerSignedConfirmed: false,
      createdAt: nowIso,
      createdBy: cleanActor,
      updatedAt: nowIso,
      updatedBy: cleanActor,
    };

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const store = parseStore(business.metaData);
      if (store.importOrders.length >= MAX_IMPORT_ORDERS) {
        throw new BadRequestException(
          `Maximum stored import orders (${MAX_IMPORT_ORDERS}) reached`,
        );
      }
      const normalizedRef = normalizeIdentifierKey(importOrderRef);
      if (
        store.importOrders.some(
          (o) => normalizeIdentifierKey(o.importOrderRef) === normalizedRef,
        )
      ) {
        throw new ConflictException(
          `Import order reference "${importOrderRef}" already exists`,
        );
      }

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            serialWarrantyStore: {
              ...store,
              importOrders: [...store.importOrders, record],
            },
          } as never,
        },
      });

      return record;
    });
  }

  async advanceImportOrderStage(
    businessId: string,
    actorId: string,
    orderId: string,
    input: AdvanceImportOrderStageInput,
    nowMs?: number,
  ): Promise<ImportSlaOrderRecord> {
    const cleanActor = assertWarrantyActorId(actorId);
    const resolvedNow = resolveWarrantyNowMs(nowMs);
    if (!isPlainRecord(input)) {
      throw new BadRequestException('Stage transition payload must be an object');
    }
    if (
      typeof input.nextStage !== 'string' ||
      !STAGE_INDEX.has(input.nextStage)
    ) {
      throw new BadRequestException('nextStage is invalid');
    }

    const nextStage = input.nextStage;
    const goodsReceiptId = optionalIdentifierString(
      input.goodsReceiptId,
      'goodsReceiptId',
      120,
    );
    const invoiceId = optionalIdentifierString(input.invoiceId, 'invoiceId', 120);
    const deliveryNoteId = optionalIdentifierString(
      input.deliveryNoteId,
      'deliveryNoteId',
      120,
    );

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const store = parseStore(business.metaData);
      const idx = store.importOrders.findIndex((o) => o.id === orderId);
      if (idx === -1) {
        throw new NotFoundException(`Import order "${orderId}" not found`);
      }
      const current = store.importOrders[idx];
      if (current.stage === 'DELIVERED_SIGNED') {
        throw new ConflictException(
          'Import order has already reached final DELIVERED_SIGNED stage',
        );
      }

      const curIdx = STAGE_INDEX.get(current.stage)!;
      const nextIdx = STAGE_INDEX.get(nextStage)!;
      if (nextIdx !== curIdx + 1) {
        throw new BadRequestException(
          `Invalid stage transition "${current.stage}" -> "${nextStage}" (expected "${STAGE_SEQUENCE[curIdx + 1]}")`,
        );
      }

      if (nextStage === 'GOODS_RECEIVED') {
        if (!goodsReceiptId) {
          throw new BadRequestException(
            'GOODS_RECEIVED transition requires a non-empty goodsReceiptId',
          );
        }
        const orderedMs = Date.parse(current.orderedAt);
        if (resolvedNow < orderedMs) {
          throw new BadRequestException(
            'GOODS_RECEIVED timestamp cannot precede orderedAt',
          );
        }
      }
      if (nextStage === 'INVOICED' && !invoiceId) {
        throw new BadRequestException(
          'INVOICED transition requires a non-empty invoiceId',
        );
      }
      if (
        nextStage === 'DELIVERED_SIGNED' &&
        (!deliveryNoteId || input.customerSignedConfirmed !== true)
      ) {
        throw new BadRequestException(
          'DELIVERED_SIGNED transition requires deliveryNoteId and customerSignedConfirmed=true',
        );
      }

      const nowIso = new Date(resolvedNow).toISOString();
      const updated: ImportSlaOrderRecord = {
        ...current,
        stage: nextStage,
        goodsReceiptId:
          nextStage === 'GOODS_RECEIVED'
            ? goodsReceiptId
            : current.goodsReceiptId,
        goodsReceivedAt:
          nextStage === 'GOODS_RECEIVED' ? nowIso : current.goodsReceivedAt,
        invoiceId: nextStage === 'INVOICED' ? invoiceId : current.invoiceId,
        deliveryNoteId:
          nextStage === 'DELIVERED_SIGNED'
            ? deliveryNoteId
            : current.deliveryNoteId,
        customerSignedConfirmed:
          nextStage === 'DELIVERED_SIGNED'
            ? true
            : current.customerSignedConfirmed,
        updatedAt: nowIso,
        updatedBy: cleanActor,
      };

      const nextOrders = [...store.importOrders];
      nextOrders[idx] = updated;
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            serialWarrantyStore: {
              ...store,
              importOrders: nextOrders,
            },
          } as never,
        },
      });

      return updated;
    });
  }

  async evaluateImportSlaBoard(
    businessId: string,
    nowMs?: number,
  ): Promise<ImportSlaBoardReport> {
    const resolvedNow = resolveWarrantyNowMs(nowMs);
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business "${businessId}" not found`);
    }
    const store = parseStore(business.metaData);

    const evaluated: EvaluatedImportSlaOrder[] = store.importOrders.map((order) => {
      const orderedMs = Date.parse(order.orderedAt);
      const targetMs = order.slaTargetDays * DAY_MS;

      if (order.goodsReceivedAt) {
        const receivedMs = Date.parse(order.goodsReceivedAt);
        const elapsedMs = Math.max(0, receivedMs - orderedMs);
        const elapsedDays = Math.floor(elapsedMs / DAY_MS);
        const metSla = elapsedMs <= targetMs;
        // Preserve signed remainingDays (negative when cleared late) for honest SLA reporting
        const remainingDays = metSla
          ? Math.max(0, order.slaTargetDays - elapsedDays)
          : Math.min(-1, order.slaTargetDays - Math.ceil(elapsedMs / DAY_MS));
        return {
          order,
          elapsedDays,
          remainingDays,
          slaStatus: 'CLEARED',
          metSla,
        };
      }

      const elapsedMs = Math.max(0, resolvedNow - orderedMs);
      const elapsedDays = Math.floor(elapsedMs / DAY_MS);
      const ratio = elapsedMs / targetMs;

      let slaStatus: ImportSlaStatus;
      let remainingDays: number;
      if (elapsedMs > targetMs) {
        slaStatus = 'BREACHED';
        remainingDays = Math.min(-1, order.slaTargetDays - Math.ceil(elapsedMs / DAY_MS));
      } else if (ratio > 0.7) {
        slaStatus = 'AT_RISK';
        remainingDays = order.slaTargetDays - elapsedDays;
      } else {
        slaStatus = 'ON_TRACK';
        remainingDays = order.slaTargetDays - elapsedDays;
      }

      return {
        order,
        elapsedDays,
        remainingDays,
        slaStatus,
        metSla: null,
      };
    });

    const rank: Record<ImportSlaStatus, number> = {
      BREACHED: 0,
      AT_RISK: 1,
      ON_TRACK: 2,
      CLEARED: 3,
    };
    evaluated.sort((a, b) => {
      if (rank[a.slaStatus] !== rank[b.slaStatus]) {
        return rank[a.slaStatus] - rank[b.slaStatus];
      }
      if (a.remainingDays !== b.remainingDays) {
        return a.remainingDays - b.remainingDays;
      }
      return compareAscii(a.order.id, b.order.id);
    });

    return {
      businessId,
      evaluatedAt: new Date(resolvedNow).toISOString(),
      summary: {
        totalOrders: evaluated.length,
        onTrackCount: evaluated.filter((o) => o.slaStatus === 'ON_TRACK').length,
        atRiskCount: evaluated.filter((o) => o.slaStatus === 'AT_RISK').length,
        breachedCount: evaluated.filter((o) => o.slaStatus === 'BREACHED').length,
        clearedCount: evaluated.filter((o) => o.slaStatus === 'CLEARED').length,
      },
      orders: evaluated,
    };
  }
}
