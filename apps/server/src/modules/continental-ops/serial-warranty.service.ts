import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import type {
  AdvanceImportOrderStageInput,
  AftercareCheckupItem,
  AftercareDueQueueItem,
  AftercareDueQueueReport,
  CreateImportSlaOrderInput,
  EvaluatedImportSlaOrder,
  FileWarrantyClaimInput,
  HearingAidEarSide,
  ImportOrderLineItem,
  ImportOrderStage,
  ImportSlaBoardReport,
  ImportSlaOrderRecord,
  ImportSlaStatus,
  RegisterSerializedWarrantyInput,
  SerialAssetCategory,
  SerializedWarrantyRecord,
  SerialWarrantyStore,
} from './serial-warranty.types';

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_SLA_TARGET_DAYS = 30;
const MIN_SLA_TARGET_DAYS = 1;
const MAX_SLA_TARGET_DAYS = 180;
const DEFAULT_WARRANTY_MONTHS = 24;
const MIN_WARRANTY_MONTHS = 1;
const MAX_WARRANTY_MONTHS = 120;
const MAX_IMPORT_ORDERS = 500;
const MAX_WARRANTIES = 1000;
const MAX_CLAIMS_PER_WARRANTY = 50;
const MAX_CERT_COLLISION_ATTEMPTS = 16;
const MIN_YEAR_UTC = 2000;
const MAX_YEAR_UTC = 2100;

const STAGE_SEQUENCE: readonly ImportOrderStage[] = [
  'ORDERED',
  'IN_TRANSIT',
  'CUSTOMS_CLEARED',
  'GOODS_RECEIVED',
  'INVOICED',
  'DELIVERED_SIGNED',
];
const STAGE_INDEX = new Map<ImportOrderStage, number>(
  STAGE_SEQUENCE.map((stage, idx) => [stage, idx]),
);

const VALID_CATEGORIES = new Set<SerialAssetCategory>([
  'HVAC_UNIT',
  'HEARING_AID',
  'MEDICAL_DEVICE',
  'EQUIPMENT',
]);
const VALID_EAR_SIDES = new Set<HearingAidEarSide>([
  'LEFT',
  'RIGHT',
  'BILATERAL',
]);
const VALID_WARRANTY_STATUSES = new Set(['ACTIVE', 'CLAIM_OPEN', 'VOIDED']);
const VALID_CHECKUP_STATUSES = new Set(['SCHEDULED', 'COMPLETED']);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasControlChar(value: string, allowNewlines = true): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (!allowNewlines && (code === 9 || code === 10 || code === 13)) {
      return true;
    }
    if (
      (code >= 0 && code <= 8) ||
      code === 11 ||
      code === 12 ||
      (code >= 14 && code <= 31) ||
      code === 127
    ) {
      return true;
    }
  }
  return false;
}

function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function normalizeIdentifierKey(value: string): string {
  return value.replace(/\s+/g, '').toLowerCase();
}

function requireCleanString(
  raw: unknown,
  field: string,
  minLen: number,
  maxLen: number,
): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (value.length < minLen || value.length > maxLen || hasControlChar(value, true)) {
    throw new BadRequestException(
      `${field} must be ${minLen}..${maxLen} characters without control characters`,
    );
  }
  return value;
}

function requireIdentifierString(
  raw: unknown,
  field: string,
  minLen: number,
  maxLen: number,
): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (
    value.length < minLen ||
    value.length > maxLen ||
    hasControlChar(value, false) ||
    /\s/.test(value)
  ) {
    throw new BadRequestException(
      `${field} must be ${minLen}..${maxLen} single-token characters without whitespace or control characters`,
    );
  }
  return value;
}

function optionalIdentifierString(
  raw: unknown,
  field: string,
  maxLen: number,
): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw new BadRequestException(`${field} must be a string`);
  }
  const value = raw.trim();
  if (value.length === 0) return null;
  if (
    value.length > maxLen ||
    hasControlChar(value, false) ||
    /\s/.test(value)
  ) {
    throw new BadRequestException(
      `${field} must be <= ${maxLen} single-token characters without whitespace or control characters`,
    );
  }
  return value;
}

function parseIsoTimestamp(raw: unknown, field: string): Date {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    throw new BadRequestException(`${field} must be a valid ISO timestamp`);
  }
  const ms = Date.parse(raw.trim());
  if (!Number.isFinite(ms)) {
    throw new BadRequestException(`${field} must be a valid ISO timestamp`);
  }
  const d = new Date(ms);
  const year = d.getUTCFullYear();
  if (year < MIN_YEAR_UTC || year > MAX_YEAR_UTC) {
    throw new BadRequestException(
      `${field} year must be between ${MIN_YEAR_UTC} and ${MAX_YEAR_UTC}`,
    );
  }
  return d;
}

/**
 * Adds calendar months in UTC clamping to the target month's last day
 * (e.g., Jan 31 + 1 month -> Feb 28/29 instead of overflowing to March).
 */
function addUtcMonthsClamped(base: Date, months: number): Date {
  const year = base.getUTCFullYear();
  const month = base.getUTCMonth() + months;
  const targetYear = year + Math.floor(month / 12);
  const targetMonth = ((month % 12) + 12) % 12;
  const lastDayOfMonth = new Date(
    Date.UTC(targetYear, targetMonth + 1, 0),
  ).getUTCDate();
  const clampedDay = Math.min(base.getUTCDate(), lastDayOfMonth);
  return new Date(
    Date.UTC(
      targetYear,
      targetMonth,
      clampedDay,
      base.getUTCHours(),
      base.getUTCMinutes(),
      base.getUTCSeconds(),
      base.getUTCMilliseconds(),
    ),
  );
}

function parseStore(rawMeta: unknown): SerialWarrantyStore {
  if (rawMeta === null || rawMeta === undefined) {
    return { version: 1, importOrders: [], warranties: [] };
  }
  if (!isPlainRecord(rawMeta)) {
    throw new ServiceUnavailableException(
      'Business metadata is corrupted; refusing fail-open serial warranty fallback',
    );
  }
  const raw = rawMeta.serialWarrantyStore;
  if (raw === undefined || raw === null) {
    return { version: 1, importOrders: [], warranties: [] };
  }
  if (
    !isPlainRecord(raw) ||
    raw.version !== 1 ||
    !Array.isArray(raw.importOrders) ||
    !Array.isArray(raw.warranties)
  ) {
    throw new ServiceUnavailableException(
      'Stored serialWarrantyStore is corrupted; refusing fail-open fallback',
    );
  }

  for (const order of raw.importOrders) {
    if (
      !isPlainRecord(order) ||
      typeof order.id !== 'string' ||
      order.id.length === 0 ||
      typeof order.importOrderRef !== 'string' ||
      order.importOrderRef.length === 0 ||
      typeof order.stage !== 'string' ||
      !STAGE_INDEX.has(order.stage as ImportOrderStage) ||
      typeof order.slaTargetDays !== 'number' ||
      !Number.isInteger(order.slaTargetDays) ||
      order.slaTargetDays < MIN_SLA_TARGET_DAYS ||
      order.slaTargetDays > MAX_SLA_TARGET_DAYS ||
      typeof order.orderedAt !== 'string' ||
      !Number.isFinite(Date.parse(order.orderedAt)) ||
      (order.goodsReceivedAt !== null &&
        order.goodsReceivedAt !== undefined &&
        (typeof order.goodsReceivedAt !== 'string' ||
          !Number.isFinite(Date.parse(order.goodsReceivedAt))))
    ) {
      throw new ServiceUnavailableException(
        'Stored serialWarrantyStore.importOrders contains a corrupted record',
      );
    }
  }

  for (const w of raw.warranties) {
    if (
      !isPlainRecord(w) ||
      typeof w.id !== 'string' ||
      w.id.length === 0 ||
      typeof w.certificateNumber !== 'string' ||
      w.certificateNumber.length === 0 ||
      typeof w.serialNumber !== 'string' ||
      w.serialNumber.length === 0 ||
      typeof w.assetCategory !== 'string' ||
      !VALID_CATEGORIES.has(w.assetCategory as SerialAssetCategory) ||
      typeof w.status !== 'string' ||
      !VALID_WARRANTY_STATUSES.has(w.status) ||
      typeof w.commissionDate !== 'string' ||
      !Number.isFinite(Date.parse(w.commissionDate)) ||
      typeof w.warrantyExpiresAt !== 'string' ||
      !Number.isFinite(Date.parse(w.warrantyExpiresAt)) ||
      !Array.isArray(w.aftercareSchedule) ||
      !Array.isArray(w.claims)
    ) {
      throw new ServiceUnavailableException(
        'Stored serialWarrantyStore.warranties contains a corrupted record',
      );
    }

    for (const chk of w.aftercareSchedule) {
      if (
        !isPlainRecord(chk) ||
        typeof chk.checkupId !== 'string' ||
        chk.checkupId.length === 0 ||
        typeof chk.label !== 'string' ||
        typeof chk.status !== 'string' ||
        !VALID_CHECKUP_STATUSES.has(chk.status) ||
        typeof chk.dueAt !== 'string' ||
        !Number.isFinite(Date.parse(chk.dueAt))
      ) {
        throw new ServiceUnavailableException(
          'Stored serialWarrantyStore.warranties contains a corrupted aftercareSchedule entry',
        );
      }
    }

    for (const claim of w.claims) {
      if (
        !isPlainRecord(claim) ||
        typeof claim.claimId !== 'string' ||
        typeof claim.issueDescription !== 'string' ||
        typeof claim.filedAt !== 'string' ||
        !Number.isFinite(Date.parse(claim.filedAt))
      ) {
        throw new ServiceUnavailableException(
          'Stored serialWarrantyStore.warranties contains a corrupted claim entry',
        );
      }
    }
  }

  return {
    version: 1,
    importOrders: raw.importOrders as ImportSlaOrderRecord[],
    warranties: raw.warranties as SerializedWarrantyRecord[],
  };
}

function buildAftercareSchedule(
  category: SerialAssetCategory,
  commissionDate: Date,
  warrantyMonths: number,
  warrantyExpiresAt: Date,
): AftercareCheckupItem[] {
  const items: AftercareCheckupItem[] = [];

  if (category === 'HEARING_AID') {
    // Clamp 30-day follow-up so it never exceeds warrantyExpiresAt on 1-month Feb warranties
    const day30Ms = Math.min(
      commissionDate.getTime() + 30 * DAY_MS,
      warrantyExpiresAt.getTime(),
    );
    items.push({
      checkupId: 'chk_30d',
      label: '30-day fitting & fine-tuning follow-up',
      dueAt: new Date(day30Ms).toISOString(),
      status: 'SCHEDULED',
      completedAt: null,
      completedBy: null,
      notes: null,
    });
    for (let m = 6; m <= Math.min(warrantyMonths, 24); m += 6) {
      items.push({
        checkupId: `chk_${m}m`,
        label: `${m}-month audiology cleaning & warranty checkup`,
        dueAt: addUtcMonthsClamped(commissionDate, m).toISOString(),
        status: 'SCHEDULED',
        completedAt: null,
        completedBy: null,
        notes: null,
      });
    }
    return items;
  }

  if (category === 'HVAC_UNIT') {
    for (let m = 6; m <= Math.min(warrantyMonths, 24); m += 6) {
      items.push({
        checkupId: `chk_${m}m`,
        label: `${m}-month HVAC preventative coil & filter service`,
        dueAt: addUtcMonthsClamped(commissionDate, m).toISOString(),
        status: 'SCHEDULED',
        completedAt: null,
        completedBy: null,
        notes: null,
      });
    }
    return items;
  }

  const milestones = [6, 12, 24].filter((m) => m <= warrantyMonths);
  for (const m of milestones) {
    items.push({
      checkupId: `chk_${m}m`,
      label: `${m}-month preventative calibration & inspection`,
      dueAt: addUtcMonthsClamped(commissionDate, m).toISOString(),
      status: 'SCHEDULED',
      completedAt: null,
      completedBy: null,
      notes: null,
    });
  }
  return items;
}

function mintUniqueCertificateNumber(
  businessId: string,
  serialNumber: string,
  commissionDate: Date,
  existingNumbers: ReadonlySet<string>,
): string {
  const year = commissionDate.getUTCFullYear();
  const baseSeed = `${businessId}:${normalizeIdentifierKey(serialNumber)}:${commissionDate.toISOString()}`;
  for (let attempt = 0; attempt < MAX_CERT_COLLISION_ATTEMPTS; attempt += 1) {
    const seed = attempt === 0 ? baseSeed : `${baseSeed}:retry:${attempt}`;
    const certHash = createHash('sha256')
      .update(seed)
      .digest('hex')
      .slice(0, 8)
      .toUpperCase();
    const candidate = `WTY-${year}-${certHash}`;
    if (!existingNumbers.has(candidate)) {
      return candidate;
    }
  }
  throw new ConflictException(
    'Unable to mint a unique warranty certificate number without collision',
  );
}

@Injectable()
export class SerialWarrantyService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private resolveNowMs(nowMs?: number): number {
    if (nowMs === undefined) return Date.now();
    if (typeof nowMs !== 'number' || !Number.isFinite(nowMs) || nowMs <= 0) {
      throw new BadRequestException('nowMs must be a positive finite timestamp');
    }
    return nowMs;
  }

  private assertActorId(actorId: string): string {
    return requireIdentifierString(actorId, 'actorId', 1, 120);
  }

  async createImportSlaOrder(
    businessId: string,
    actorId: string,
    input: CreateImportSlaOrderInput,
  ): Promise<ImportSlaOrderRecord> {
    const cleanActor = this.assertActorId(actorId);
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
    const cleanActor = this.assertActorId(actorId);
    const resolvedNow = this.resolveNowMs(nowMs);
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
    const resolvedNow = this.resolveNowMs(nowMs);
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

  async listWarranties(
    businessId: string,
  ): Promise<SerializedWarrantyRecord[]> {
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business "${businessId}" not found`);
    }
    const store = parseStore(business.metaData);
    return [...store.warranties].sort((a, b) =>
      compareAscii(a.certificateNumber, b.certificateNumber),
    );
  }

  async registerSerializedWarranty(
    businessId: string,
    actorId: string,
    input: RegisterSerializedWarrantyInput,
  ): Promise<SerializedWarrantyRecord> {
    const cleanActor = this.assertActorId(actorId);
    if (!isPlainRecord(input)) {
      throw new BadRequestException('Warranty registration payload must be an object');
    }

    const serialNumber = requireIdentifierString(
      input.serialNumber,
      'serialNumber',
      2,
      80,
    );
    if (
      typeof input.assetCategory !== 'string' ||
      !VALID_CATEGORIES.has(input.assetCategory)
    ) {
      throw new BadRequestException('assetCategory is invalid');
    }
    const assetCategory = input.assetCategory;

    let earSide: HearingAidEarSide | null = null;
    if (assetCategory === 'HEARING_AID') {
      if (
        typeof input.earSide !== 'string' ||
        !VALID_EAR_SIDES.has(input.earSide)
      ) {
        throw new BadRequestException(
          'HEARING_AID warranty registration requires earSide (LEFT, RIGHT, or BILATERAL)',
        );
      }
      earSide = input.earSide;
    } else if (input.earSide !== undefined && input.earSide !== null) {
      throw new BadRequestException('earSide is only valid for HEARING_AID assets');
    }

    const modelName = requireCleanString(input.modelName, 'modelName', 2, 160);
    const customerName = requireCleanString(
      input.customerName,
      'customerName',
      2,
      160,
    );
    const deliveryNoteId = requireIdentifierString(
      input.deliveryNoteId,
      'deliveryNoteId',
      1,
      120,
    );
    if (input.customerSignedConfirmed !== true) {
      throw new BadRequestException(
        'Cannot issue warranty certificate without customerSignedConfirmed=true on the Delivery Note',
      );
    }

    const commissionDate = parseIsoTimestamp(
      input.commissionDateIso,
      'commissionDateIso',
    );
    const warrantyMonths =
      input.warrantyMonths === undefined
        ? DEFAULT_WARRANTY_MONTHS
        : input.warrantyMonths;
    if (
      typeof warrantyMonths !== 'number' ||
      !Number.isInteger(warrantyMonths) ||
      warrantyMonths < MIN_WARRANTY_MONTHS ||
      warrantyMonths > MAX_WARRANTY_MONTHS
    ) {
      throw new BadRequestException(
        `warrantyMonths must be an integer between ${MIN_WARRANTY_MONTHS} and ${MAX_WARRANTY_MONTHS}`,
      );
    }

    const customerId = optionalIdentifierString(input.customerId, 'customerId', 120);
    const importOrderId = optionalIdentifierString(
      input.importOrderId,
      'importOrderId',
      120,
    );
    const inputQuoteId = optionalIdentifierString(input.quoteId, 'quoteId', 120);
    const inputGoodsReceiptId = optionalIdentifierString(
      input.goodsReceiptId,
      'goodsReceiptId',
      120,
    );
    const inputInvoiceId = optionalIdentifierString(input.invoiceId, 'invoiceId', 120);

    const warrantyExpiresAt = addUtcMonthsClamped(commissionDate, warrantyMonths);
    const aftercareSchedule = buildAftercareSchedule(
      assetCategory,
      commissionDate,
      warrantyMonths,
      warrantyExpiresAt,
    );

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const store = parseStore(business.metaData);
      if (store.warranties.length >= MAX_WARRANTIES) {
        throw new BadRequestException(
          `Maximum stored serialized warranties (${MAX_WARRANTIES}) reached`,
        );
      }

      const normalizedSerial = normalizeIdentifierKey(serialNumber);
      if (
        store.warranties.some(
          (w) => normalizeIdentifierKey(w.serialNumber) === normalizedSerial,
        )
      ) {
        throw new ConflictException(
          `Serial number "${serialNumber}" is already registered`,
        );
      }

      let resolvedQuoteId = inputQuoteId;
      let resolvedGoodsReceiptId = inputGoodsReceiptId;
      let resolvedInvoiceId = inputInvoiceId;

      if (importOrderId) {
        const linked = store.importOrders.find((o) => o.id === importOrderId);
        if (!linked) {
          throw new NotFoundException(
            `Linked import order "${importOrderId}" not found`,
          );
        }
        if (linked.stage !== 'DELIVERED_SIGNED') {
          throw new BadRequestException(
            `Linked import order "${importOrderId}" must reach DELIVERED_SIGNED before warranty issuance (current stage: ${linked.stage})`,
          );
        }
        // Strict chain-of-custody verification against the linked import order
        if (linked.deliveryNoteId !== deliveryNoteId) {
          throw new BadRequestException(
            `deliveryNoteId "${deliveryNoteId}" does not match linked import order deliveryNoteId "${linked.deliveryNoteId}"`,
          );
        }
        if (inputQuoteId !== null && inputQuoteId !== linked.quoteId) {
          throw new BadRequestException(
            `quoteId "${inputQuoteId}" conflicts with linked import order quoteId "${linked.quoteId}"`,
          );
        }
        if (
          inputGoodsReceiptId !== null &&
          inputGoodsReceiptId !== linked.goodsReceiptId
        ) {
          throw new BadRequestException(
            `goodsReceiptId "${inputGoodsReceiptId}" conflicts with linked import order goodsReceiptId`,
          );
        }
        if (inputInvoiceId !== null && inputInvoiceId !== linked.invoiceId) {
          throw new BadRequestException(
            `invoiceId "${inputInvoiceId}" conflicts with linked import order invoiceId`,
          );
        }
        resolvedQuoteId = linked.quoteId;
        resolvedGoodsReceiptId = linked.goodsReceiptId;
        resolvedInvoiceId = linked.invoiceId;
      }

      const existingCertNumbers = new Set(
        store.warranties.map((w) => w.certificateNumber),
      );
      const certificateNumber = mintUniqueCertificateNumber(
        businessId,
        serialNumber,
        commissionDate,
        existingCertNumbers,
      );

      const nowIso = new Date().toISOString();
      const record: SerializedWarrantyRecord = {
        id: `wty_${randomUUID()}`,
        businessId,
        certificateNumber,
        serialNumber,
        assetCategory,
        earSide,
        modelName,
        customerName,
        customerId,
        importOrderId,
        quoteId: resolvedQuoteId,
        goodsReceiptId: resolvedGoodsReceiptId,
        invoiceId: resolvedInvoiceId,
        deliveryNoteId,
        customerSignedConfirmed: true,
        commissionDate: commissionDate.toISOString(),
        warrantyMonths,
        warrantyExpiresAt: warrantyExpiresAt.toISOString(),
        status: 'ACTIVE',
        voidReason: null,
        voidedAt: null,
        voidedBy: null,
        claims: [],
        aftercareSchedule,
        createdAt: nowIso,
        createdBy: cleanActor,
        updatedAt: nowIso,
      };

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            serialWarrantyStore: {
              ...store,
              warranties: [...store.warranties, record],
            },
          } as never,
        },
      });

      return record;
    });
  }

  async fileWarrantyClaim(
    businessId: string,
    actorId: string,
    warrantyId: string,
    input: FileWarrantyClaimInput,
    nowMs?: number,
  ): Promise<SerializedWarrantyRecord> {
    const cleanActor = this.assertActorId(actorId);
    const resolvedNow = this.resolveNowMs(nowMs);
    if (!isPlainRecord(input)) {
      throw new BadRequestException('Warranty claim payload must be an object');
    }
    const issueDescription = requireCleanString(
      input.issueDescription,
      'issueDescription',
      5,
      2000,
    );

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const store = parseStore(business.metaData);
      const idx = store.warranties.findIndex((w) => w.id === warrantyId);
      if (idx === -1) {
        throw new NotFoundException(`Warranty "${warrantyId}" not found`);
      }
      const current = store.warranties[idx];
      if (current.status === 'VOIDED') {
        throw new ConflictException(
          'Cannot file warranty claim against a VOIDED warranty',
        );
      }
      if (current.claims.length >= MAX_CLAIMS_PER_WARRANTY) {
        throw new BadRequestException(
          `Maximum claims per warranty (${MAX_CLAIMS_PER_WARRANTY}) reached`,
        );
      }

      const commissionedMs = Date.parse(current.commissionDate);
      if (resolvedNow < commissionedMs) {
        throw new BadRequestException(
          'Cannot file a warranty claim prior to the unit commissionDate',
        );
      }

      const expiresMs = Date.parse(current.warrantyExpiresAt);
      if (resolvedNow > expiresMs) {
        throw new BadRequestException(
          `Warranty ${current.certificateNumber} expired on ${current.warrantyExpiresAt}`,
        );
      }

      const nowIso = new Date(resolvedNow).toISOString();
      const updated: SerializedWarrantyRecord = {
        ...current,
        status: 'CLAIM_OPEN',
        claims: [
          ...current.claims,
          {
            claimId: `clm_${randomUUID()}`,
            issueDescription,
            filedAt: nowIso,
            filedBy: cleanActor,
          },
        ],
        updatedAt: nowIso,
      };

      const nextWarranties = [...store.warranties];
      nextWarranties[idx] = updated;
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            serialWarrantyStore: {
              ...store,
              warranties: nextWarranties,
            },
          } as never,
        },
      });

      return updated;
    });
  }

  async completeAftercareCheckup(
    businessId: string,
    actorId: string,
    warrantyId: string,
    checkupId: string,
    notes: string,
  ): Promise<SerializedWarrantyRecord> {
    const cleanActor = this.assertActorId(actorId);
    const cleanNotes = requireCleanString(notes, 'notes', 2, 1000);

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const store = parseStore(business.metaData);
      const wIdx = store.warranties.findIndex((w) => w.id === warrantyId);
      if (wIdx === -1) {
        throw new NotFoundException(`Warranty "${warrantyId}" not found`);
      }
      const current = store.warranties[wIdx];
      if (current.status === 'VOIDED') {
        throw new ConflictException(
          'Cannot complete aftercare checkup on a VOIDED warranty',
        );
      }

      const cIdx = current.aftercareSchedule.findIndex(
        (c) => c.checkupId === checkupId,
      );
      if (cIdx === -1) {
        throw new NotFoundException(
          `Aftercare checkup "${checkupId}" not found on warranty "${warrantyId}"`,
        );
      }
      if (current.aftercareSchedule[cIdx].status === 'COMPLETED') {
        throw new ConflictException(
          `Aftercare checkup "${checkupId}" is already COMPLETED`,
        );
      }

      const nowIso = new Date().toISOString();
      const nextSchedule = [...current.aftercareSchedule];
      nextSchedule[cIdx] = {
        ...nextSchedule[cIdx],
        status: 'COMPLETED',
        completedAt: nowIso,
        completedBy: cleanActor,
        notes: cleanNotes,
      };

      const updated: SerializedWarrantyRecord = {
        ...current,
        aftercareSchedule: nextSchedule,
        updatedAt: nowIso,
      };

      const nextWarranties = [...store.warranties];
      nextWarranties[wIdx] = updated;
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            serialWarrantyStore: {
              ...store,
              warranties: nextWarranties,
            },
          } as never,
        },
      });

      return updated;
    });
  }

  async voidWarranty(
    businessId: string,
    actorId: string,
    warrantyId: string,
    reason: string,
  ): Promise<SerializedWarrantyRecord> {
    const cleanActor = this.assertActorId(actorId);
    const cleanReason = requireCleanString(reason, 'reason', 5, 500);

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const store = parseStore(business.metaData);
      const idx = store.warranties.findIndex((w) => w.id === warrantyId);
      if (idx === -1) {
        throw new NotFoundException(`Warranty "${warrantyId}" not found`);
      }
      const current = store.warranties[idx];
      if (current.status === 'VOIDED') {
        throw new ConflictException(`Warranty "${warrantyId}" is already VOIDED`);
      }

      const nowIso = new Date().toISOString();
      const updated: SerializedWarrantyRecord = {
        ...current,
        status: 'VOIDED',
        voidReason: cleanReason,
        voidedAt: nowIso,
        voidedBy: cleanActor,
        updatedAt: nowIso,
      };

      const nextWarranties = [...store.warranties];
      nextWarranties[idx] = updated;
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            serialWarrantyStore: {
              ...store,
              warranties: nextWarranties,
            },
          } as never,
        },
      });

      return updated;
    });
  }

  async getAftercareDueQueue(
    businessId: string,
    horizonDays = 30,
    nowMs?: number,
  ): Promise<AftercareDueQueueReport> {
    const resolvedNow = this.resolveNowMs(nowMs);
    if (
      typeof horizonDays !== 'number' ||
      !Number.isInteger(horizonDays) ||
      horizonDays < 0 ||
      horizonDays > 365
    ) {
      throw new BadRequestException(
        'horizonDays must be an integer between 0 and 365',
      );
    }

    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business "${businessId}" not found`);
    }
    const store = parseStore(business.metaData);
    const horizonEndMs = resolvedNow + horizonDays * DAY_MS;

    const items: Array<{ dueMs: number; item: AftercareDueQueueItem }> = [];
    for (const w of store.warranties) {
      if (w.status === 'VOIDED') continue;
      for (const chk of w.aftercareSchedule) {
        if (chk.status !== 'SCHEDULED') continue;
        const dueMs = Date.parse(chk.dueAt);
        if (dueMs > horizonEndMs) continue;
        const deltaDays = Math.floor((dueMs - resolvedNow) / DAY_MS);
        items.push({
          dueMs,
          item: {
            warrantyId: w.id,
            certificateNumber: w.certificateNumber,
            serialNumber: w.serialNumber,
            assetCategory: w.assetCategory,
            customerName: w.customerName,
            checkupId: chk.checkupId,
            label: chk.label,
            dueAt: chk.dueAt,
            daysDelta: deltaDays,
            urgency: dueMs < resolvedNow ? 'OVERDUE' : 'DUE_SOON',
          },
        });
      }
    }

    items.sort((a, b) => {
      if (a.item.urgency !== b.item.urgency) {
        return a.item.urgency === 'OVERDUE' ? -1 : 1;
      }
      if (a.dueMs !== b.dueMs) return a.dueMs - b.dueMs;
      const wCmp = compareAscii(a.item.warrantyId, b.item.warrantyId);
      if (wCmp !== 0) return wCmp;
      return compareAscii(a.item.checkupId, b.item.checkupId);
    });

    const sortedItems = items.map((x) => x.item);
    const overdueCount = sortedItems.filter((i) => i.urgency === 'OVERDUE').length;
    const dueSoonCount = sortedItems.length - overdueCount;

    return {
      businessId,
      evaluatedAt: new Date(resolvedNow).toISOString(),
      horizonDays,
      summary: {
        overdueCount,
        dueSoonCount,
        totalDue: sortedItems.length,
      },
      items: sortedItems,
    };
  }
}
