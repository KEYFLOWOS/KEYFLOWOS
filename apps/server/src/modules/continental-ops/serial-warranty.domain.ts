import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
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

export const DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_SLA_TARGET_DAYS = 30;
export const MIN_SLA_TARGET_DAYS = 1;
export const MAX_SLA_TARGET_DAYS = 180;
export const DEFAULT_WARRANTY_MONTHS = 24;
export const MIN_WARRANTY_MONTHS = 1;
export const MAX_WARRANTY_MONTHS = 120;
export const MAX_IMPORT_ORDERS = 500;
export const MAX_WARRANTIES = 1000;
export const MAX_CLAIMS_PER_WARRANTY = 50;
export const MAX_CERT_COLLISION_ATTEMPTS = 16;
export const MIN_YEAR_UTC = 2000;
export const MAX_YEAR_UTC = 2100;

export const STAGE_SEQUENCE: readonly ImportOrderStage[] = [
  'ORDERED',
  'IN_TRANSIT',
  'CUSTOMS_CLEARED',
  'GOODS_RECEIVED',
  'INVOICED',
  'DELIVERED_SIGNED',
];
export const STAGE_INDEX = new Map<ImportOrderStage, number>(
  STAGE_SEQUENCE.map((stage, idx) => [stage, idx]),
);

export const VALID_CATEGORIES = new Set<SerialAssetCategory>([
  'HVAC_UNIT',
  'HEARING_AID',
  'MEDICAL_DEVICE',
  'EQUIPMENT',
]);
export const VALID_EAR_SIDES = new Set<HearingAidEarSide>([
  'LEFT',
  'RIGHT',
  'BILATERAL',
]);
export const VALID_WARRANTY_STATUSES = new Set(['ACTIVE', 'CLAIM_OPEN', 'VOIDED']);
export const VALID_CHECKUP_STATUSES = new Set(['SCHEDULED', 'COMPLETED']);

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function hasControlChar(value: string, allowNewlines = true): boolean {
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

export function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function normalizeIdentifierKey(value: string): string {
  return value.replace(/\s+/g, '').toLowerCase();
}

export function requireCleanString(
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

export function requireIdentifierString(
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

export function optionalIdentifierString(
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

export function parseIsoTimestamp(raw: unknown, field: string): Date {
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
export function addUtcMonthsClamped(base: Date, months: number): Date {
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

export function parseStore(rawMeta: unknown): SerialWarrantyStore {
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

export function buildAftercareSchedule(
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

export function mintUniqueCertificateNumber(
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


export function resolveWarrantyNowMs(nowMs?: number): number {
  if (nowMs === undefined) return Date.now();
  if (typeof nowMs !== 'number' || !Number.isFinite(nowMs) || nowMs <= 0) {
    throw new BadRequestException('nowMs must be a positive finite timestamp');
  }
  return nowMs;
}

export function assertWarrantyActorId(actorId: string): string {
  return requireIdentifierString(actorId, 'actorId', 1, 120);
}
