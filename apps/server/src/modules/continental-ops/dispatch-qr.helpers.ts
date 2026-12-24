import { Logger as __KfNfLogger } from '@nestjs/common';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { isNonPublicAddress } from '../../core/security/outbound-address';
import type { CrewRole, DispatchCrewMember, DispatchJob, DispatchJobStatus, DispatchLocation, DispatchQrStore, ProofPhotoEvidence, QrBookingCampaign, QrCrmAttribution, QrSourceChannel } from './dispatch-qr.types';

export const __kfNfLogger = new __KfNfLogger('NonFatalError');

export const STORE_KEY = 'dispatchQrBoard';

export const MAX_LOCATIONS = 50;

export const MAX_CREW = 200;

export const MAX_CAMPAIGNS = 200;

export const MAX_JOBS = 2000;

export const MAX_PROOF_PHOTOS_PER_JOB = 10;

export const MAX_RESCHEDULE_ATTEMPTS = 5;

export const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const INVISIBLE_OR_BIDI_RE = /[\p{Cf}\u034F\uFE00-\uFE0F\u2028\u2029\u00AD\u061C\u180E]/u;

export const STRICT_ISO_TZ_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

export const DNS_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export const CAMPAIGN_CODE_RE = /^[A-Z0-9][A-Z0-9_-]{1,63}$/;

export const SHA256_RE = /^[a-f0-9]{64}$/;

export const ALLOWED_CREW_ROLES = new Set<CrewRole>([
  'TECHNICIAN',
  'AUDIOLOGIST',
  'INSTALLER',
  'CLINICIAN',
  'SUPERVISOR',
]);

export const ALLOWED_QR_CHANNELS = new Set<QrSourceChannel>([
  'QR_POSTER',
  'QR_BROCHURE',
  'QR_VEHICLE',
  'QR_CLINIC_DESK',
  'QR_EVENT',
]);

export const ALLOWED_JOB_STATUSES = new Set<DispatchJobStatus>([
  'SCHEDULED',
  'DISPATCHED',
  'IN_PROGRESS',
  'COMPLETED',
  'INCOMPLETE_NEEDS_RESCHEDULE',
  'RESCHEDULED',
  'CANCELLED',
]);

export const ACTIVE_CAPACITY_STATUSES = new Set<DispatchJobStatus>([
  'SCHEDULED',
  'DISPATCHED',
  'IN_PROGRESS',
  'COMPLETED',
  'INCOMPLETE_NEEDS_RESCHEDULE',
]);

export const COMPLETABLE_STATUSES = new Set<DispatchJobStatus>([
  'SCHEDULED',
  'DISPATCHED',
  'IN_PROGRESS',
]);

export const RESCHEDULABLE_STATUSES = new Set<DispatchJobStatus>([
  'SCHEDULED',
  'DISPATCHED',
  'IN_PROGRESS',
  'INCOMPLETE_NEEDS_RESCHEDULE',
]);

export function hasForbiddenKeysDeep(value: unknown, depth = 0): boolean {
  if (depth > 12) return true;
  if (Array.isArray(value)) {
    for (const item of value) {
      if (hasForbiddenKeysDeep(item, depth + 1)) return true;
    }
    return false;
  }
  if (value !== null && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return true;
    for (const key of Object.keys(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(key)) return true;
      if (hasForbiddenKeysDeep((value as Record<string, unknown>)[key], depth + 1)) {
        return true;
      }
    }
  }
  return false;
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return false;
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) return false;
  }
  return true;
}

export function hasControlOrInvisibleChar(raw: string, allowNewlines: boolean): boolean {
  if (INVISIBLE_OR_BIDI_RE.test(raw)) return true;
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (allowNewlines && (code === 0x0a || code === 0x0d)) {
      continue;
    }
    if (code <= 0x1f || code === 0x7f || (code >= 0x80 && code <= 0x9f)) {
      return true;
    }
  }
  return false;
}

export function sanitizeRequiredText(
  raw: unknown,
  label: string,
  maxLen: number,
  allowNewlines = false,
): string {
  if (typeof raw !== 'string') {
    throw new BadRequestException(`${label} must be a non-empty string`);
  }
  if (raw.length > maxLen + 64) {
    throw new BadRequestException(`${label} exceeds maximum length of ${maxLen}`);
  }
  if (hasControlOrInvisibleChar(raw, allowNewlines)) {
    throw new BadRequestException(`${label} contains forbidden control or invisible characters`);
  }
  const cleaned = raw.trim();
  if (cleaned.length === 0) {
    throw new BadRequestException(`${label} cannot be blank`);
  }
  if (cleaned.length > maxLen) {
    throw new BadRequestException(`${label} exceeds maximum length of ${maxLen}`);
  }
  return cleaned;
}

export function sanitizeOptionalText(
  raw: unknown,
  label: string,
  maxLen: number,
  allowNewlines = false,
): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  return sanitizeRequiredText(raw, label, maxLen, allowNewlines);
}

export function sanitizeToken(raw: unknown, label: string, maxLen = 64): string {
  const text = sanitizeRequiredText(raw, label, maxLen, false).toUpperCase();
  if (!CAMPAIGN_CODE_RE.test(text)) {
    throw new BadRequestException(`${label} must match ^[A-Z0-9][A-Z0-9_-]{1,63}$`);
  }
  return text;
}

export function parseStrictBoolean(raw: unknown, label: string, defaultValue: boolean): boolean {
  if (raw === undefined) return defaultValue;
  if (typeof raw !== 'boolean') {
    throw new BadRequestException(`${label} must be a boolean`);
  }
  return raw;
}

export function parseIntRange(raw: unknown, label: string, min: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < min || raw > max) {
    throw new BadRequestException(`${label} must be an integer between ${min} and ${max}`);
  }
  return raw;
}

export function validateIanaTimezone(raw: unknown): string {
  const tz = sanitizeRequiredText(raw, 'timezone', 64, false);
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
  } catch (__nfErr) { __kfNfLogger.warn(`[dispatch-qr.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
    throw new BadRequestException(`timezone "${tz}" is not a valid IANA timezone`);
  }
  return tz;
}

export function isValidCalendarDateString(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

export function validateServiceDate(raw: unknown, label = 'serviceDate'): string {
  const s = sanitizeRequiredText(raw, label, 10, false);
  if (!isValidCalendarDateString(s)) {
    throw new BadRequestException(`${label} must be a valid YYYY-MM-DD calendar date (2000..2100)`);
  }
  return s;
}

export function parseClockMinutesStrict(s: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function parseClockMinutes(raw: unknown, label: string): { text: string; minutes: number } {
  const s = sanitizeRequiredText(raw, label, 5, false);
  const minutes = parseClockMinutesStrict(s);
  if (minutes === null) {
    throw new BadRequestException(`${label} must be 24-hour HH:MM`);
  }
  return { text: s, minutes };
}

export function validateSlotWindow(slotStart: unknown, slotEnd: unknown): {
  slotStart: string;
  slotEnd: string;
  startMin: number;
  endMin: number;
} {
  const start = parseClockMinutes(slotStart, 'slotStart');
  const end = parseClockMinutes(slotEnd, 'slotEnd');
  if (end.minutes <= start.minutes) {
    throw new BadRequestException('slotEnd must be strictly after slotStart');
  }
  return {
    slotStart: start.text,
    slotEnd: end.text,
    startMin: start.minutes,
    endMin: end.minutes,
  };
}

export function slotsOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): boolean {
  const aS = parseClockMinutesStrict(aStart);
  const aE = parseClockMinutesStrict(aEnd);
  const bS = parseClockMinutesStrict(bStart);
  const bE = parseClockMinutesStrict(bEnd);
  if (aS === null || aE === null || bS === null || bE === null) {
    throw new ServiceUnavailableException('Corrupted job time slot in dispatch store');
  }
  return aS < bE && bS < aE;
}

export function isValidStrictIsoTimestamp(s: string): boolean {
  if (!STRICT_ISO_TZ_RE.test(s)) return false;
  const ms = Date.parse(s);
  if (!Number.isFinite(ms)) return false;
  const year = new Date(ms).getUTCFullYear();
  return year >= 2000 && year <= 2100;
}

export function validateIsoTimestamp(raw: unknown, label: string): string {
  const s = sanitizeRequiredText(raw, label, 40, false);
  if (!isValidStrictIsoTimestamp(s)) {
    throw new BadRequestException(
      `${label} must be a valid ISO-8601 timestamp with timezone (2000..2100)`,
    );
  }
  return new Date(Date.parse(s)).toISOString();
}

export function validateProofPhotoUrl(raw: unknown): string {
  const cleaned = sanitizeRequiredText(raw, 'proofPhoto.url', 1024, false);
  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch (__nfErr) { __kfNfLogger.warn(`[dispatch-qr.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
    throw new BadRequestException('proofPhoto.url must be a valid HTTPS URL');
  }
  if (parsed.protocol !== 'https:') {
    throw new BadRequestException('proofPhoto.url must use HTTPS');
  }
  if (parsed.username !== '' || parsed.password !== '') {
    throw new BadRequestException('proofPhoto.url must not embed credentials');
  }
  if (parsed.port !== '' && parsed.port !== '443') {
    throw new BadRequestException('proofPhoto.url must use standard port 443');
  }
  const rawHost = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  const bareHost =
    rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;
  if (bareHost.length === 0) {
    throw new BadRequestException('proofPhoto.url host must be non-empty');
  }
  if (isIP(bareHost) !== 0) {
    if (isNonPublicAddress(bareHost)) {
      throw new BadRequestException(
        'proofPhoto.url cannot target non-public or metadata IP addresses',
      );
    }
    throw new BadRequestException('proofPhoto.url must use a public DNS hostname, not a raw IP');
  }
  if (
    bareHost === 'localhost' ||
    bareHost.endsWith('.localhost') ||
    bareHost.endsWith('.local') ||
    bareHost.endsWith('.localdomain') ||
    bareHost.endsWith('.internal') ||
    bareHost.endsWith('.home.arpa') ||
    !bareHost.includes('.')
  ) {
    throw new BadRequestException('proofPhoto.url host must be a public FQDN');
  }
  const labels = bareHost.split('.');
  if (labels.length < 2 || labels.some((lbl) => !DNS_LABEL_RE.test(lbl))) {
    throw new BadRequestException('proofPhoto.url host contains invalid DNS labels');
  }
  const tld = labels[labels.length - 1];
  if (tld.length < 2 || /^\d+$/.test(tld)) {
    throw new BadRequestException('proofPhoto.url host must end with a valid non-numeric TLD');
  }
  return parsed.toString();
}

export function validateSha256Hex(raw: unknown): string {
  const cleaned = sanitizeRequiredText(raw, 'proofPhoto.sha256Hex', 64, false).toLowerCase();
  if (!SHA256_RE.test(cleaned)) {
    throw new BadRequestException(
      'proofPhoto.sha256Hex must be a 64-character lowercase hex SHA-256 digest',
    );
  }
  return cleaned;
}

export function validateCrmAttribution(raw: unknown): QrCrmAttribution {
  if (!isPlainRecord(raw)) {
    throw new BadRequestException('crmAttribution must be an object');
  }
  const channel = raw.sourceChannel as QrSourceChannel;
  if (!ALLOWED_QR_CHANNELS.has(channel)) {
    throw new BadRequestException('crmAttribution.sourceChannel is invalid');
  }
  const utmSource = sanitizeRequiredText(raw.utmSource, 'crmAttribution.utmSource', 120);
  const utmCampaign = sanitizeRequiredText(raw.utmCampaign, 'crmAttribution.utmCampaign', 120);
  const referralPartner = sanitizeOptionalText(
    raw.referralPartner,
    'crmAttribution.referralPartner',
    160,
  );
  return referralPartner !== null
    ? { sourceChannel: channel, utmSource, utmCampaign, referralPartner }
    : { sourceChannel: channel, utmSource, utmCampaign };
}

export function makeId(prefix: string): string {
  return `${prefix}_${randomBytes(8).toString('hex')}`;
}

export function emptyStore(): DispatchQrStore {
  return {
    version: 1,
    locations: [],
    crew: [],
    campaigns: [],
    jobs: [],
    nextJobSequence: 1,
  };
}

export function isNonEmptyStr(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

export function parseStore(metaData: unknown, expectedBusinessId: string): DispatchQrStore {
  if (metaData === null || metaData === undefined) return emptyStore();
  if (!isPlainRecord(metaData)) {
    throw new ServiceUnavailableException(
      'Business metadata is corrupted; refusing fail-open dispatch store fallback',
    );
  }
  const raw = metaData[STORE_KEY];
  if (raw === undefined || raw === null) return emptyStore();
  if (
    !isPlainRecord(raw) ||
    hasForbiddenKeysDeep(raw) ||
    raw.version !== 1 ||
    !Array.isArray(raw.locations) ||
    !Array.isArray(raw.crew) ||
    !Array.isArray(raw.campaigns) ||
    !Array.isArray(raw.jobs) ||
    raw.locations.length > MAX_LOCATIONS ||
    raw.crew.length > MAX_CREW ||
    raw.campaigns.length > MAX_CAMPAIGNS ||
    raw.jobs.length > MAX_JOBS ||
    typeof raw.nextJobSequence !== 'number' ||
    !Number.isSafeInteger(raw.nextJobSequence) ||
    raw.nextJobSequence < 1
  ) {
    throw new ServiceUnavailableException(
      'Stored dispatchQrBoard is corrupted; refusing fail-open fallback',
    );
  }

  const locations: DispatchLocation[] = [];
  for (const item of raw.locations) {
    if (
      !isPlainRecord(item) ||
      !isNonEmptyStr(item.id) ||
      !isNonEmptyStr(item.name) ||
      !isNonEmptyStr(item.address) ||
      !isNonEmptyStr(item.timezone) ||
      typeof item.dailyCapacityCap !== 'number' ||
      !Number.isInteger(item.dailyCapacityCap) ||
      item.dailyCapacityCap < 1 ||
      item.dailyCapacityCap > 500 ||
      typeof item.slotDurationMinutes !== 'number' ||
      !Number.isInteger(item.slotDurationMinutes) ||
      item.slotDurationMinutes < 15 ||
      item.slotDurationMinutes > 480 ||
      typeof item.active !== 'boolean' ||
      !isNonEmptyStr(item.createdAt) ||
      !isNonEmptyStr(item.updatedAt)
    ) {
      throw new ServiceUnavailableException(
        'Stored dispatchQrBoard.locations contains a corrupted record',
      );
    }
    locations.push({
      id: item.id,
      name: item.name,
      address: item.address,
      timezone: item.timezone,
      dailyCapacityCap: item.dailyCapacityCap,
      slotDurationMinutes: item.slotDurationMinutes,
      active: item.active,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    });
  }

  const crew: DispatchCrewMember[] = [];
  for (const item of raw.crew) {
    if (
      !isPlainRecord(item) ||
      !isNonEmptyStr(item.id) ||
      !isNonEmptyStr(item.name) ||
      !ALLOWED_CREW_ROLES.has(item.role as CrewRole) ||
      !Array.isArray(item.locationIds) ||
      item.locationIds.length === 0 ||
      item.locationIds.length > MAX_LOCATIONS ||
      !item.locationIds.every((lid) => isNonEmptyStr(lid)) ||
      typeof item.maxJobsPerDay !== 'number' ||
      !Number.isInteger(item.maxJobsPerDay) ||
      item.maxJobsPerDay < 1 ||
      item.maxJobsPerDay > 50 ||
      typeof item.active !== 'boolean' ||
      !isNonEmptyStr(item.createdAt) ||
      !isNonEmptyStr(item.updatedAt)
    ) {
      throw new ServiceUnavailableException(
        'Stored dispatchQrBoard.crew contains a corrupted record',
      );
    }
    crew.push({
      id: item.id,
      name: item.name,
      role: item.role as CrewRole,
      locationIds: [...(item.locationIds as string[])],
      maxJobsPerDay: item.maxJobsPerDay,
      active: item.active,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    });
  }

  const campaigns: QrBookingCampaign[] = [];
  for (const item of raw.campaigns) {
    if (
      !isPlainRecord(item) ||
      !isNonEmptyStr(item.id) ||
      !isNonEmptyStr(item.locationId) ||
      !isNonEmptyStr(item.code) ||
      !CAMPAIGN_CODE_RE.test(item.code) ||
      !isNonEmptyStr(item.label) ||
      !isNonEmptyStr(item.serviceType) ||
      (item.dailyCapOverride !== null &&
        (typeof item.dailyCapOverride !== 'number' ||
          !Number.isInteger(item.dailyCapOverride) ||
          item.dailyCapOverride < 1 ||
          item.dailyCapOverride > 500)) ||
      !isPlainRecord(item.crmAttribution) ||
      !ALLOWED_QR_CHANNELS.has(item.crmAttribution.sourceChannel as QrSourceChannel) ||
      !isNonEmptyStr(item.crmAttribution.utmSource) ||
      !isNonEmptyStr(item.crmAttribution.utmCampaign) ||
      typeof item.active !== 'boolean' ||
      (item.expiresAt !== null &&
        (typeof item.expiresAt !== 'string' || !isValidStrictIsoTimestamp(item.expiresAt))) ||
      !isNonEmptyStr(item.createdAt) ||
      !isNonEmptyStr(item.updatedAt)
    ) {
      throw new ServiceUnavailableException(
        'Stored dispatchQrBoard.campaigns contains a corrupted record',
      );
    }
    const attr: QrCrmAttribution = {
      sourceChannel: item.crmAttribution.sourceChannel as QrSourceChannel,
      utmSource: item.crmAttribution.utmSource,
      utmCampaign: item.crmAttribution.utmCampaign,
      ...(typeof item.crmAttribution.referralPartner === 'string'
        ? { referralPartner: item.crmAttribution.referralPartner }
        : {}),
    };
    campaigns.push({
      id: item.id,
      locationId: item.locationId,
      code: item.code,
      label: item.label,
      serviceType: item.serviceType,
      dailyCapOverride: item.dailyCapOverride,
      crmAttribution: attr,
      active: item.active,
      expiresAt: item.expiresAt,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    });
  }

  const jobs: DispatchJob[] = [];
  for (const item of raw.jobs) {
    const startMin = typeof item === 'object' && item !== null && typeof (item as Record<string, unknown>).slotStart === 'string'
      ? parseClockMinutesStrict((item as Record<string, unknown>).slotStart as string)
      : null;
    const endMin = typeof item === 'object' && item !== null && typeof (item as Record<string, unknown>).slotEnd === 'string'
      ? parseClockMinutesStrict((item as Record<string, unknown>).slotEnd as string)
      : null;

    if (
      !isPlainRecord(item) ||
      !isNonEmptyStr(item.id) ||
      !isNonEmptyStr(item.jobNumber) ||
      item.businessId !== expectedBusinessId ||
      !isNonEmptyStr(item.locationId) ||
      (item.crewMemberId !== null && !isNonEmptyStr(item.crewMemberId)) ||
      typeof item.serviceDate !== 'string' ||
      !isValidCalendarDateString(item.serviceDate) ||
      startMin === null ||
      endMin === null ||
      endMin <= startMin ||
      !isNonEmptyStr(item.customerName) ||
      (item.contactId !== null && !isNonEmptyStr(item.contactId)) ||
      !isNonEmptyStr(item.serviceType) ||
      (item.source !== 'INTERNAL' && item.source !== 'QR_BOOKING') ||
      (item.qrCampaignId !== null && !isNonEmptyStr(item.qrCampaignId)) ||
      !ALLOWED_JOB_STATUSES.has(item.status as DispatchJobStatus) ||
      !Array.isArray(item.proofPhotos) ||
      item.proofPhotos.length > MAX_PROOF_PHOTOS_PER_JOB ||
      typeof item.rescheduleCount !== 'number' ||
      !Number.isInteger(item.rescheduleCount) ||
      item.rescheduleCount < 0 ||
      item.rescheduleCount > MAX_RESCHEDULE_ATTEMPTS ||
      (item.completionNotes !== null && typeof item.completionNotes !== 'string') ||
      (item.incompleteReason !== null && typeof item.incompleteReason !== 'string') ||
      (item.rescheduledToJobId !== null && !isNonEmptyStr(item.rescheduledToJobId)) ||
      (item.rescheduledFromJobId !== null && !isNonEmptyStr(item.rescheduledFromJobId)) ||
      !isNonEmptyStr(item.createdAt) ||
      !isNonEmptyStr(item.updatedAt) ||
      (item.completedAt !== null && typeof item.completedAt !== 'string')
    ) {
      throw new ServiceUnavailableException(
        'Stored dispatchQrBoard.jobs contains a corrupted or cross-tenant record',
      );
    }

    const photos: ProofPhotoEvidence[] = [];
    for (const p of item.proofPhotos) {
      if (
        !isPlainRecord(p) ||
        !isNonEmptyStr(p.id) ||
        !isNonEmptyStr(p.url) ||
        !isNonEmptyStr(p.caption) ||
        typeof p.sha256Hex !== 'string' ||
        !SHA256_RE.test(p.sha256Hex) ||
        !isNonEmptyStr(p.capturedAt) ||
        !isNonEmptyStr(p.capturedByUserId)
      ) {
        throw new ServiceUnavailableException(
          'Stored dispatchQrBoard.jobs.proofPhotos contains a corrupted record',
        );
      }
      photos.push({
        id: p.id,
        url: p.url,
        caption: p.caption,
        sha256Hex: p.sha256Hex,
        capturedAt: p.capturedAt,
        capturedByUserId: p.capturedByUserId,
      });
    }

    let attr: QrCrmAttribution | null = null;
    if (item.crmAttribution !== null) {
      if (
        !isPlainRecord(item.crmAttribution) ||
        !ALLOWED_QR_CHANNELS.has(item.crmAttribution.sourceChannel as QrSourceChannel) ||
        !isNonEmptyStr(item.crmAttribution.utmSource) ||
        !isNonEmptyStr(item.crmAttribution.utmCampaign)
      ) {
        throw new ServiceUnavailableException(
          'Stored dispatchQrBoard.jobs.crmAttribution is corrupted',
        );
      }
      attr = {
        sourceChannel: item.crmAttribution.sourceChannel as QrSourceChannel,
        utmSource: item.crmAttribution.utmSource,
        utmCampaign: item.crmAttribution.utmCampaign,
        ...(typeof item.crmAttribution.referralPartner === 'string'
          ? { referralPartner: item.crmAttribution.referralPartner }
          : {}),
      };
    }

    jobs.push({
      id: item.id,
      jobNumber: item.jobNumber,
      businessId: expectedBusinessId,
      locationId: item.locationId,
      crewMemberId: item.crewMemberId,
      serviceDate: item.serviceDate,
      slotStart: item.slotStart as string,
      slotEnd: item.slotEnd as string,
      customerName: item.customerName,
      contactId: item.contactId,
      serviceType: item.serviceType,
      source: item.source,
      qrCampaignId: item.qrCampaignId,
      crmAttribution: attr,
      status: item.status as DispatchJobStatus,
      proofPhotos: photos,
      completionNotes: item.completionNotes,
      incompleteReason: item.incompleteReason,
      rescheduledToJobId: item.rescheduledToJobId,
      rescheduledFromJobId: item.rescheduledFromJobId,
      rescheduleCount: item.rescheduleCount,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      completedAt: item.completedAt,
    });
  }

  return {
    version: 1,
    locations,
    crew,
    campaigns,
    jobs,
    nextJobSequence: raw.nextJobSequence,
  };
}
