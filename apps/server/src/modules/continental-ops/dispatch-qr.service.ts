import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import type { Prisma } from '@keyflow/db';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import { isNonPublicAddress } from '../../core/security/outbound-address';
import type {
  CompleteDispatchJobInput,
  CreateDispatchJobInput,
  CreateQrCampaignInput,
  CrewRole,
  DispatchBoardSummary,
  DispatchCrewMember,
  DispatchJob,
  DispatchJobStatus,
  DispatchLocation,
  DispatchQrStore,
  MarkIncompleteAndRescheduleInput,
  ProofPhotoEvidence,
  ProofPhotoInput,
  QrBookingCampaign,
  QrCrmAttribution,
  QrSourceChannel,
  SubmitQrBookingInput,
  UpsertCrewMemberInput,
  UpsertLocationInput,
} from './dispatch-qr.types';

const STORE_KEY = 'dispatchQrBoard';

const MAX_LOCATIONS = 50;
const MAX_CREW = 200;
const MAX_CAMPAIGNS = 200;
const MAX_JOBS = 2000;
const MAX_PROOF_PHOTOS_PER_JOB = 10;
const MAX_RESCHEDULE_ATTEMPTS = 5;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const INVISIBLE_OR_BIDI_RE = /[\p{Cf}\u034F\uFE00-\uFE0F\u2028\u2029\u00AD\u061C\u180E]/u;
const STRICT_ISO_TZ_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const DNS_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const CAMPAIGN_CODE_RE = /^[A-Z0-9][A-Z0-9_-]{1,63}$/;
const SHA256_RE = /^[a-f0-9]{64}$/;

const ALLOWED_CREW_ROLES = new Set<CrewRole>([
  'TECHNICIAN',
  'AUDIOLOGIST',
  'INSTALLER',
  'CLINICIAN',
  'SUPERVISOR',
]);

const ALLOWED_QR_CHANNELS = new Set<QrSourceChannel>([
  'QR_POSTER',
  'QR_BROCHURE',
  'QR_VEHICLE',
  'QR_CLINIC_DESK',
  'QR_EVENT',
]);

const ALLOWED_JOB_STATUSES = new Set<DispatchJobStatus>([
  'SCHEDULED',
  'DISPATCHED',
  'IN_PROGRESS',
  'COMPLETED',
  'INCOMPLETE_NEEDS_RESCHEDULE',
  'RESCHEDULED',
  'CANCELLED',
]);

const ACTIVE_CAPACITY_STATUSES = new Set<DispatchJobStatus>([
  'SCHEDULED',
  'DISPATCHED',
  'IN_PROGRESS',
  'COMPLETED',
  'INCOMPLETE_NEEDS_RESCHEDULE',
]);

const COMPLETABLE_STATUSES = new Set<DispatchJobStatus>([
  'SCHEDULED',
  'DISPATCHED',
  'IN_PROGRESS',
]);

const RESCHEDULABLE_STATUSES = new Set<DispatchJobStatus>([
  'SCHEDULED',
  'DISPATCHED',
  'IN_PROGRESS',
  'INCOMPLETE_NEEDS_RESCHEDULE',
]);

function hasForbiddenKeysDeep(value: unknown, depth = 0): boolean {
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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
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

function hasControlOrInvisibleChar(raw: string, allowNewlines: boolean): boolean {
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

function sanitizeRequiredText(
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

function sanitizeOptionalText(
  raw: unknown,
  label: string,
  maxLen: number,
  allowNewlines = false,
): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  return sanitizeRequiredText(raw, label, maxLen, allowNewlines);
}

function sanitizeToken(raw: unknown, label: string, maxLen = 64): string {
  const text = sanitizeRequiredText(raw, label, maxLen, false).toUpperCase();
  if (!CAMPAIGN_CODE_RE.test(text)) {
    throw new BadRequestException(`${label} must match ^[A-Z0-9][A-Z0-9_-]{1,63}$`);
  }
  return text;
}

function parseStrictBoolean(raw: unknown, label: string, defaultValue: boolean): boolean {
  if (raw === undefined) return defaultValue;
  if (typeof raw !== 'boolean') {
    throw new BadRequestException(`${label} must be a boolean`);
  }
  return raw;
}

function parseIntRange(raw: unknown, label: string, min: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < min || raw > max) {
    throw new BadRequestException(`${label} must be an integer between ${min} and ${max}`);
  }
  return raw;
}

function validateIanaTimezone(raw: unknown): string {
  const tz = sanitizeRequiredText(raw, 'timezone', 64, false);
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
  } catch (__nfErr) { __kfNfLogger.warn(`[dispatch-qr.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
    throw new BadRequestException(`timezone "${tz}" is not a valid IANA timezone`);
  }
  return tz;
}

function isValidCalendarDateString(s: string): boolean {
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

function validateServiceDate(raw: unknown, label = 'serviceDate'): string {
  const s = sanitizeRequiredText(raw, label, 10, false);
  if (!isValidCalendarDateString(s)) {
    throw new BadRequestException(`${label} must be a valid YYYY-MM-DD calendar date (2000..2100)`);
  }
  return s;
}

function parseClockMinutesStrict(s: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function parseClockMinutes(raw: unknown, label: string): { text: string; minutes: number } {
  const s = sanitizeRequiredText(raw, label, 5, false);
  const minutes = parseClockMinutesStrict(s);
  if (minutes === null) {
    throw new BadRequestException(`${label} must be 24-hour HH:MM`);
  }
  return { text: s, minutes };
}

function validateSlotWindow(slotStart: unknown, slotEnd: unknown): {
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

function slotsOverlap(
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

function isValidStrictIsoTimestamp(s: string): boolean {
  if (!STRICT_ISO_TZ_RE.test(s)) return false;
  const ms = Date.parse(s);
  if (!Number.isFinite(ms)) return false;
  const year = new Date(ms).getUTCFullYear();
  return year >= 2000 && year <= 2100;
}

function validateIsoTimestamp(raw: unknown, label: string): string {
  const s = sanitizeRequiredText(raw, label, 40, false);
  if (!isValidStrictIsoTimestamp(s)) {
    throw new BadRequestException(
      `${label} must be a valid ISO-8601 timestamp with timezone (2000..2100)`,
    );
  }
  return new Date(Date.parse(s)).toISOString();
}

function validateProofPhotoUrl(raw: unknown): string {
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

function validateSha256Hex(raw: unknown): string {
  const cleaned = sanitizeRequiredText(raw, 'proofPhoto.sha256Hex', 64, false).toLowerCase();
  if (!SHA256_RE.test(cleaned)) {
    throw new BadRequestException(
      'proofPhoto.sha256Hex must be a 64-character lowercase hex SHA-256 digest',
    );
  }
  return cleaned;
}

function validateCrmAttribution(raw: unknown): QrCrmAttribution {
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

function makeId(prefix: string): string {
  return `${prefix}_${randomBytes(8).toString('hex')}`;
}

function emptyStore(): DispatchQrStore {
  return {
    version: 1,
    locations: [],
    crew: [],
    campaigns: [],
    jobs: [],
    nextJobSequence: 1,
  };
}

function isNonEmptyStr(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function parseStore(metaData: unknown, expectedBusinessId: string): DispatchQrStore {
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

@Injectable()
export class DispatchQrService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private async mutateStore<T>(
    businessId: string,
    mutator: (store: DispatchQrStore, nowDate: Date, nowIso: string) => T,
  ): Promise<T> {
    const cleanBusinessId = sanitizeRequiredText(businessId, 'businessId', 120, false);
    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business ${cleanBusinessId} not found`);
      }
      const store = parseStore(business.metaData, cleanBusinessId);
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      const nowDate = new Date();
      const nowIso = nowDate.toISOString();
      const result = mutator(store, nowDate, nowIso);
      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            dispatchQrBoard: store as unknown as Prisma.InputJsonValue,
          } as Prisma.InputJsonValue,
        },
      });
      return result;
    });
  }

  private async readStore(businessId: string): Promise<DispatchQrStore> {
    const cleanBusinessId = sanitizeRequiredText(businessId, 'businessId', 120, false);
    const business = await this.prisma.client.business.findUnique({
      where: { id: cleanBusinessId },
      select: { metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business ${cleanBusinessId} not found`);
    }
    return parseStore(business.metaData, cleanBusinessId);
  }

  private assertLocationCapacityAvailable(
    store: DispatchQrStore,
    params: {
      location: DispatchLocation;
      serviceDate: string;
      excludeJobId?: string;
    },
  ): void {
    const activeLocationJobs = store.jobs.filter(
      (j) =>
        j.id !== params.excludeJobId &&
        j.locationId === params.location.id &&
        j.serviceDate === params.serviceDate &&
        ACTIVE_CAPACITY_STATUSES.has(j.status),
    );
    if (activeLocationJobs.length >= params.location.dailyCapacityCap) {
      throw new ConflictException(
        `Location "${params.location.name}" has reached its daily capacity cap (${params.location.dailyCapacityCap}) for ${params.serviceDate}`,
      );
    }
  }

  private assertCrewAvailable(
    store: DispatchQrStore,
    params: {
      location: DispatchLocation;
      serviceDate: string;
      slotStart: string;
      slotEnd: string;
      crewMemberId: string | null;
      excludeJobId?: string;
    },
  ): void {
    if (params.crewMemberId === null) return;
    const crewMember = store.crew.find((c) => c.id === params.crewMemberId);
    if (!crewMember) {
      throw new NotFoundException(`Crew member ${params.crewMemberId} not found`);
    }
    if (!crewMember.active) {
      throw new BadRequestException(`Crew member "${crewMember.name}" is inactive`);
    }
    if (!crewMember.locationIds.includes(params.location.id)) {
      throw new BadRequestException(
        `Crew member "${crewMember.name}" is not eligible for location "${params.location.name}"`,
      );
    }

    const crewDayJobs = store.jobs.filter(
      (j) =>
        j.id !== params.excludeJobId &&
        j.crewMemberId === crewMember.id &&
        j.serviceDate === params.serviceDate &&
        ACTIVE_CAPACITY_STATUSES.has(j.status),
    );
    if (crewDayJobs.length >= crewMember.maxJobsPerDay) {
      throw new ConflictException(
        `Crew member "${crewMember.name}" has reached maxJobsPerDay (${crewMember.maxJobsPerDay}) on ${params.serviceDate}`,
      );
    }
    for (const existing of crewDayJobs) {
      if (slotsOverlap(params.slotStart, params.slotEnd, existing.slotStart, existing.slotEnd)) {
        throw new ConflictException(
          `Crew member "${crewMember.name}" already has an overlapping job (${existing.jobNumber}: ${existing.slotStart}-${existing.slotEnd}) on ${params.serviceDate}`,
        );
      }
    }
  }

  private assertCampaignDailyCapAvailable(
    store: DispatchQrStore,
    params: {
      campaign: QrBookingCampaign;
      location: DispatchLocation;
      serviceDate: string;
      excludeJobId?: string;
    },
  ): void {
    const effectiveCampaignCap =
      params.campaign.dailyCapOverride !== null
        ? Math.min(params.campaign.dailyCapOverride, params.location.dailyCapacityCap)
        : params.location.dailyCapacityCap;
    const campaignDayCount = store.jobs.filter(
      (j) =>
        j.id !== params.excludeJobId &&
        j.qrCampaignId === params.campaign.id &&
        j.serviceDate === params.serviceDate &&
        ACTIVE_CAPACITY_STATUSES.has(j.status),
    ).length;
    if (campaignDayCount >= effectiveCampaignCap) {
      throw new ConflictException(
        `QR campaign "${params.campaign.code}" has reached its daily booking cap (${effectiveCampaignCap}) for ${params.serviceDate}`,
      );
    }
  }

  private allocateJobNumber(store: DispatchQrStore, serviceDate: string): string {
    const year = serviceDate.slice(0, 4);
    const seq = store.nextJobSequence;
    store.nextJobSequence += 1;
    return `DSP-${year}-${String(seq).padStart(6, '0')}`;
  }

  async upsertLocation(
    businessId: string,
    input: UpsertLocationInput,
  ): Promise<DispatchLocation> {
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('location payload must be a plain JSON object');
    }
    const existingId =
      input.id === undefined || input.id === null
        ? null
        : sanitizeRequiredText(input.id, 'id', 64, false);
    const name = sanitizeRequiredText(input.name, 'name', 120);
    const address = sanitizeRequiredText(input.address, 'address', 240);
    const timezone = validateIanaTimezone(input.timezone);
    const dailyCapacityCap = parseIntRange(input.dailyCapacityCap, 'dailyCapacityCap', 1, 500);
    const slotDurationMinutes = parseIntRange(
      input.slotDurationMinutes,
      'slotDurationMinutes',
      15,
      480,
    );
    const active = parseStrictBoolean(input.active, 'active', true);

    return this.mutateStore(businessId, (store, _nowDate, now) => {
      if (existingId !== null) {
        const existing = store.locations.find((l) => l.id === existingId);
        if (!existing) {
          throw new NotFoundException(`Dispatch location ${existingId} not found`);
        }
        existing.name = name;
        existing.address = address;
        existing.timezone = timezone;
        existing.dailyCapacityCap = dailyCapacityCap;
        existing.slotDurationMinutes = slotDurationMinutes;
        existing.active = active;
        existing.updatedAt = now;
        // Clamp any campaigns at this location whose override exceeds the new cap
        for (const camp of store.campaigns) {
          if (
            camp.locationId === existing.id &&
            camp.dailyCapOverride !== null &&
            camp.dailyCapOverride > dailyCapacityCap
          ) {
            camp.dailyCapOverride = dailyCapacityCap;
            camp.updatedAt = now;
          }
        }
        return { ...existing };
      }
      if (store.locations.length >= MAX_LOCATIONS) {
        throw new BadRequestException(`Maximum of ${MAX_LOCATIONS} dispatch locations reached`);
      }
      const created: DispatchLocation = {
        id: makeId('loc'),
        name,
        address,
        timezone,
        dailyCapacityCap,
        slotDurationMinutes,
        active,
        createdAt: now,
        updatedAt: now,
      };
      store.locations.push(created);
      return { ...created };
    });
  }

  async upsertCrewMember(
    businessId: string,
    input: UpsertCrewMemberInput,
  ): Promise<DispatchCrewMember> {
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('crewMember payload must be a plain JSON object');
    }
    const existingId =
      input.id === undefined || input.id === null
        ? null
        : sanitizeRequiredText(input.id, 'id', 64, false);
    const name = sanitizeRequiredText(input.name, 'name', 120);
    if (!ALLOWED_CREW_ROLES.has(input.role)) {
      throw new BadRequestException('Invalid crew role');
    }
    if (!Array.isArray(input.locationIds) || input.locationIds.length === 0) {
      throw new BadRequestException('locationIds must contain at least one location ID');
    }
    if (input.locationIds.length > MAX_LOCATIONS) {
      throw new BadRequestException(`locationIds cannot exceed ${MAX_LOCATIONS} entries`);
    }
    const dedupedLocationIds = Array.from(
      new Set(input.locationIds.map((id) => sanitizeRequiredText(id, 'locationId', 64, false))),
    );
    const maxJobsPerDay = parseIntRange(input.maxJobsPerDay, 'maxJobsPerDay', 1, 50);
    const active = parseStrictBoolean(input.active, 'active', true);

    return this.mutateStore(businessId, (store, _nowDate, now) => {
      const validIds = new Set(store.locations.map((l) => l.id));
      for (const lid of dedupedLocationIds) {
        if (!validIds.has(lid)) {
          throw new BadRequestException(`Unknown dispatch location ${lid}`);
        }
      }
      if (existingId !== null) {
        const existing = store.crew.find((c) => c.id === existingId);
        if (!existing) {
          throw new NotFoundException(`Crew member ${existingId} not found`);
        }
        existing.name = name;
        existing.role = input.role;
        existing.locationIds = dedupedLocationIds;
        existing.maxJobsPerDay = maxJobsPerDay;
        existing.active = active;
        existing.updatedAt = now;
        return { ...existing, locationIds: [...existing.locationIds] };
      }
      if (store.crew.length >= MAX_CREW) {
        throw new BadRequestException(`Maximum of ${MAX_CREW} crew members reached`);
      }
      const created: DispatchCrewMember = {
        id: makeId('crew'),
        name,
        role: input.role,
        locationIds: dedupedLocationIds,
        maxJobsPerDay,
        active,
        createdAt: now,
        updatedAt: now,
      };
      store.crew.push(created);
      return { ...created, locationIds: [...created.locationIds] };
    });
  }

  async createQrCampaign(
    businessId: string,
    input: CreateQrCampaignInput,
  ): Promise<QrBookingCampaign> {
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('qrCampaign payload must be a plain JSON object');
    }
    const locationId = sanitizeRequiredText(input.locationId, 'locationId', 64, false);
    const code = sanitizeToken(input.code, 'code', 64);
    const label = sanitizeRequiredText(input.label, 'label', 140);
    const serviceType = sanitizeRequiredText(input.serviceType, 'serviceType', 80);
    const crmAttribution = validateCrmAttribution(input.crmAttribution);
    const active = parseStrictBoolean(input.active, 'active', true);
    const expiresAt =
      input.expiresAt === undefined || input.expiresAt === null || input.expiresAt === ''
        ? null
        : validateIsoTimestamp(input.expiresAt, 'expiresAt');
    const dailyCapOverride =
      input.dailyCapOverride === undefined || input.dailyCapOverride === null
        ? null
        : parseIntRange(input.dailyCapOverride, 'dailyCapOverride', 1, 500);

    return this.mutateStore(businessId, (store, _nowDate, now) => {
      if (store.campaigns.length >= MAX_CAMPAIGNS) {
        throw new BadRequestException(`Maximum of ${MAX_CAMPAIGNS} QR campaigns reached`);
      }
      const location = store.locations.find((l) => l.id === locationId);
      if (!location || !location.active) {
        throw new BadRequestException(`Active location ${locationId} not found`);
      }
      if (dailyCapOverride !== null && dailyCapOverride > location.dailyCapacityCap) {
        throw new BadRequestException(
          `dailyCapOverride (${dailyCapOverride}) cannot exceed location dailyCapacityCap (${location.dailyCapacityCap})`,
        );
      }
      if (store.campaigns.some((c) => c.code === code)) {
        throw new ConflictException(`QR campaign code "${code}" already exists`);
      }
      const campaign: QrBookingCampaign = {
        id: makeId('qrc'),
        locationId: location.id,
        code,
        label,
        serviceType,
        dailyCapOverride,
        crmAttribution,
        active,
        expiresAt,
        createdAt: now,
        updatedAt: now,
      };
      store.campaigns.push(campaign);
      return structuredClone(campaign);
    });
  }

  async createDispatchJob(
    businessId: string,
    input: CreateDispatchJobInput,
  ): Promise<DispatchJob> {
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('dispatchJob payload must be a plain JSON object');
    }
    const cleanBusinessId = sanitizeRequiredText(businessId, 'businessId', 120, false);
    const locationId = sanitizeRequiredText(input.locationId, 'locationId', 64, false);
    const crewMemberId = sanitizeOptionalText(input.crewMemberId, 'crewMemberId', 64, false);
    const serviceDate = validateServiceDate(input.serviceDate);
    const window = validateSlotWindow(input.slotStart, input.slotEnd);
    const customerName = sanitizeRequiredText(input.customerName, 'customerName', 160);
    const contactId = sanitizeOptionalText(input.contactId, 'contactId', 64, false);
    const serviceType = sanitizeRequiredText(input.serviceType, 'serviceType', 80);

    return this.mutateStore(cleanBusinessId, (store, _nowDate, now) => {
      if (store.jobs.length >= MAX_JOBS) {
        throw new BadRequestException(`Maximum of ${MAX_JOBS} dispatch jobs reached`);
      }
      const location = store.locations.find((l) => l.id === locationId);
      if (!location || !location.active) {
        throw new NotFoundException(`Active dispatch location ${locationId} not found`);
      }
      this.assertLocationCapacityAvailable(store, { location, serviceDate });
      this.assertCrewAvailable(store, {
        location,
        serviceDate,
        slotStart: window.slotStart,
        slotEnd: window.slotEnd,
        crewMemberId,
      });

      const job: DispatchJob = {
        id: makeId('job'),
        jobNumber: this.allocateJobNumber(store, serviceDate),
        businessId: cleanBusinessId,
        locationId: location.id,
        crewMemberId,
        serviceDate,
        slotStart: window.slotStart,
        slotEnd: window.slotEnd,
        customerName,
        contactId,
        serviceType,
        source: 'INTERNAL',
        qrCampaignId: null,
        crmAttribution: null,
        status: crewMemberId ? 'DISPATCHED' : 'SCHEDULED',
        proofPhotos: [],
        completionNotes: null,
        incompleteReason: null,
        rescheduledToJobId: null,
        rescheduledFromJobId: null,
        rescheduleCount: 0,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      };
      store.jobs.push(job);
      return structuredClone(job);
    });
  }

  async submitQrBooking(
    businessId: string,
    input: SubmitQrBookingInput,
  ): Promise<DispatchJob> {
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('qrBooking payload must be a plain JSON object');
    }
    const cleanBusinessId = sanitizeRequiredText(businessId, 'businessId', 120, false);
    const campaignCode = sanitizeToken(input.campaignCode, 'campaignCode', 64);
    const serviceDate = validateServiceDate(input.serviceDate);
    const window = validateSlotWindow(input.slotStart, input.slotEnd);
    const customerName = sanitizeRequiredText(input.customerName, 'customerName', 160);
    const contactId = sanitizeOptionalText(input.contactId, 'contactId', 64, false);
    const crewMemberId = sanitizeOptionalText(input.crewMemberId, 'crewMemberId', 64, false);

    return this.mutateStore(cleanBusinessId, (store, nowDate, nowIso) => {
      if (store.jobs.length >= MAX_JOBS) {
        throw new BadRequestException(`Maximum of ${MAX_JOBS} dispatch jobs reached`);
      }
      const campaign = store.campaigns.find((c) => c.code === campaignCode);
      if (!campaign) {
        throw new NotFoundException(`QR booking campaign "${campaignCode}" not found`);
      }
      if (!campaign.active) {
        throw new ForbiddenException(`QR booking campaign "${campaignCode}" is inactive`);
      }
      if (campaign.expiresAt !== null) {
        const expMs = Date.parse(campaign.expiresAt);
        if (!Number.isFinite(expMs) || expMs <= nowDate.getTime()) {
          throw new ForbiddenException(`QR booking campaign "${campaignCode}" has expired`);
        }
      }
      const location = store.locations.find((l) => l.id === campaign.locationId);
      if (!location || !location.active) {
        throw new ForbiddenException('Campaign location is inactive or unavailable');
      }

      this.assertCampaignDailyCapAvailable(store, {
        campaign,
        location,
        serviceDate,
      });
      this.assertLocationCapacityAvailable(store, { location, serviceDate });
      this.assertCrewAvailable(store, {
        location,
        serviceDate,
        slotStart: window.slotStart,
        slotEnd: window.slotEnd,
        crewMemberId,
      });

      const job: DispatchJob = {
        id: makeId('job'),
        jobNumber: this.allocateJobNumber(store, serviceDate),
        businessId: cleanBusinessId,
        locationId: location.id,
        crewMemberId,
        serviceDate,
        slotStart: window.slotStart,
        slotEnd: window.slotEnd,
        customerName,
        contactId,
        serviceType: campaign.serviceType,
        source: 'QR_BOOKING',
        qrCampaignId: campaign.id,
        crmAttribution: structuredClone(campaign.crmAttribution),
        status: crewMemberId ? 'DISPATCHED' : 'SCHEDULED',
        proofPhotos: [],
        completionNotes: null,
        incompleteReason: null,
        rescheduledToJobId: null,
        rescheduledFromJobId: null,
        rescheduleCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
        completedAt: null,
      };
      store.jobs.push(job);
      return structuredClone(job);
    });
  }

  async assignCrew(
    businessId: string,
    jobId: string,
    crewMemberId: string,
  ): Promise<DispatchJob> {
    const cleanJobId = sanitizeRequiredText(jobId, 'jobId', 64, false);
    const cleanCrewId = sanitizeRequiredText(crewMemberId, 'crewMemberId', 64, false);

    return this.mutateStore(businessId, (store, _nowDate, now) => {
      const job = store.jobs.find((j) => j.id === cleanJobId);
      if (!job) {
        throw new NotFoundException(`Dispatch job ${cleanJobId} not found`);
      }
      if (job.status !== 'SCHEDULED' && job.status !== 'DISPATCHED') {
        throw new ConflictException(`Cannot assign crew to job in status ${job.status}`);
      }
      const location = store.locations.find((l) => l.id === job.locationId);
      if (!location || !location.active) {
        throw new BadRequestException('Job location is inactive');
      }
      // Existing job is already booked at this location; only check crew eligibility, maxJobsPerDay & overlaps
      this.assertCrewAvailable(store, {
        location,
        serviceDate: job.serviceDate,
        slotStart: job.slotStart,
        slotEnd: job.slotEnd,
        crewMemberId: cleanCrewId,
        excludeJobId: job.id,
      });
      job.crewMemberId = cleanCrewId;
      job.status = 'DISPATCHED';
      job.updatedAt = now;
      return structuredClone(job);
    });
  }

  async recordProofAndComplete(
    businessId: string,
    jobId: string,
    actorUserId: string,
    input: CompleteDispatchJobInput,
  ): Promise<DispatchJob> {
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('completeJob payload must be a plain JSON object');
    }
    const cleanJobId = sanitizeRequiredText(jobId, 'jobId', 64, false);
    const cleanActorId = sanitizeRequiredText(actorUserId, 'actorUserId', 128, false);
    const completionNotes = sanitizeRequiredText(
      input.completionNotes,
      'completionNotes',
      2000,
      true,
    );

    if (!Array.isArray(input.proofPhotos) || input.proofPhotos.length === 0) {
      throw new BadRequestException('At least one proof-of-completion photo is required');
    }
    if (input.proofPhotos.length > MAX_PROOF_PHOTOS_PER_JOB) {
      throw new BadRequestException(
        `A maximum of ${MAX_PROOF_PHOTOS_PER_JOB} proof photos is allowed per job`,
      );
    }

    const parsedPhotos = input.proofPhotos.map((p: ProofPhotoInput) => {
      if (!isPlainRecord(p)) {
        throw new BadRequestException('Each proofPhoto entry must be an object');
      }
      return {
        url: validateProofPhotoUrl(p.url),
        caption: sanitizeRequiredText(p.caption, 'proofPhoto.caption', 240),
        sha256Hex: validateSha256Hex(p.sha256Hex),
      };
    });

    return this.mutateStore(businessId, (store, _nowDate, now) => {
      const job = store.jobs.find((j) => j.id === cleanJobId);
      if (!job) {
        throw new NotFoundException(`Dispatch job ${cleanJobId} not found`);
      }
      if (!COMPLETABLE_STATUSES.has(job.status)) {
        throw new ConflictException(`Cannot complete dispatch job from status ${job.status}`);
      }
      if (!job.crewMemberId) {
        throw new BadRequestException('A crew member must be assigned before completing a job');
      }
      job.proofPhotos = parsedPhotos.map((p) => ({
        id: makeId('prf'),
        url: p.url,
        caption: p.caption,
        sha256Hex: p.sha256Hex,
        capturedAt: now,
        capturedByUserId: cleanActorId,
      }));
      job.completionNotes = completionNotes;
      job.status = 'COMPLETED';
      job.completedAt = now;
      job.updatedAt = now;
      return structuredClone(job);
    });
  }

  async markIncompleteAndReschedule(
    businessId: string,
    jobId: string,
    input: MarkIncompleteAndRescheduleInput,
  ): Promise<{ originalJob: DispatchJob; rescheduledJob: DispatchJob | null }> {
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('incompleteReschedule payload must be a plain JSON object');
    }
    const cleanBusinessId = sanitizeRequiredText(businessId, 'businessId', 120, false);
    const cleanJobId = sanitizeRequiredText(jobId, 'jobId', 64, false);
    const incompleteReason = sanitizeRequiredText(
      input.incompleteReason,
      'incompleteReason',
      1000,
      true,
    );

    let rescheduleSpec: {
      newServiceDate: string;
      window: { slotStart: string; slotEnd: string };
      crewChange: 'INHERIT' | 'UNASSIGN' | 'ASSIGN';
      newCrewMemberId: string | null;
    } | null = null;

    if (input.rescheduleSlot !== undefined && input.rescheduleSlot !== null) {
      if (!isPlainRecord(input.rescheduleSlot)) {
        throw new BadRequestException('rescheduleSlot must be a JSON object');
      }
      const rawCrew = input.rescheduleSlot.newCrewMemberId;
      let crewChange: 'INHERIT' | 'UNASSIGN' | 'ASSIGN' = 'INHERIT';
      let newCrewMemberId: string | null = null;
      if (rawCrew === null) {
        crewChange = 'UNASSIGN';
        newCrewMemberId = null;
      } else if (rawCrew !== undefined) {
        crewChange = 'ASSIGN';
        newCrewMemberId = sanitizeRequiredText(rawCrew, 'newCrewMemberId', 64, false);
      }
      rescheduleSpec = {
        newServiceDate: validateServiceDate(input.rescheduleSlot.newServiceDate, 'newServiceDate'),
        window: validateSlotWindow(
          input.rescheduleSlot.newSlotStart,
          input.rescheduleSlot.newSlotEnd,
        ),
        crewChange,
        newCrewMemberId,
      };
    }

    return this.mutateStore(cleanBusinessId, (store, _nowDate, now) => {
      const job = store.jobs.find((j) => j.id === cleanJobId);
      if (!job) {
        throw new NotFoundException(`Dispatch job ${cleanJobId} not found`);
      }
      if (!RESCHEDULABLE_STATUSES.has(job.status)) {
        throw new ConflictException(
          `Cannot mark job incomplete/reschedule from status ${job.status}`,
        );
      }

      if (!rescheduleSpec) {
        job.status = 'INCOMPLETE_NEEDS_RESCHEDULE';
        job.incompleteReason = incompleteReason;
        job.updatedAt = now;
        return { originalJob: structuredClone(job), rescheduledJob: null };
      }

      if (job.rescheduleCount >= MAX_RESCHEDULE_ATTEMPTS) {
        throw new BadRequestException(
          `Job ${job.jobNumber} has reached the maximum reschedule depth (${MAX_RESCHEDULE_ATTEMPTS}) — escalate to supervisor`,
        );
      }
      if (store.jobs.length >= MAX_JOBS) {
        throw new BadRequestException(`Maximum of ${MAX_JOBS} dispatch jobs reached`);
      }

      const location = store.locations.find((l) => l.id === job.locationId);
      if (!location || !location.active) {
        throw new BadRequestException('Job location is inactive');
      }

      const targetCrewId =
        rescheduleSpec.crewChange === 'INHERIT'
          ? job.crewMemberId
          : rescheduleSpec.crewChange === 'UNASSIGN'
            ? null
            : rescheduleSpec.newCrewMemberId;

      if (
        rescheduleSpec.newServiceDate === job.serviceDate &&
        rescheduleSpec.window.slotStart === job.slotStart &&
        rescheduleSpec.window.slotEnd === job.slotEnd &&
        targetCrewId === job.crewMemberId
      ) {
        throw new BadRequestException(
          'Reschedule target must change date, time window, or assigned crew',
        );
      }

      if (job.qrCampaignId !== null) {
        const campaign = store.campaigns.find((c) => c.id === job.qrCampaignId);
        if (campaign) {
          this.assertCampaignDailyCapAvailable(store, {
            campaign,
            location,
            serviceDate: rescheduleSpec.newServiceDate,
            excludeJobId: job.id,
          });
        }
      }

      this.assertLocationCapacityAvailable(store, {
        location,
        serviceDate: rescheduleSpec.newServiceDate,
        excludeJobId: job.id,
      });
      this.assertCrewAvailable(store, {
        location,
        serviceDate: rescheduleSpec.newServiceDate,
        slotStart: rescheduleSpec.window.slotStart,
        slotEnd: rescheduleSpec.window.slotEnd,
        crewMemberId: targetCrewId,
        excludeJobId: job.id,
      });

      const successor: DispatchJob = {
        id: makeId('job'),
        jobNumber: this.allocateJobNumber(store, rescheduleSpec.newServiceDate),
        businessId: cleanBusinessId,
        locationId: job.locationId,
        crewMemberId: targetCrewId,
        serviceDate: rescheduleSpec.newServiceDate,
        slotStart: rescheduleSpec.window.slotStart,
        slotEnd: rescheduleSpec.window.slotEnd,
        customerName: job.customerName,
        contactId: job.contactId,
        serviceType: job.serviceType,
        source: job.source,
        qrCampaignId: job.qrCampaignId,
        crmAttribution: job.crmAttribution ? structuredClone(job.crmAttribution) : null,
        status: targetCrewId ? 'DISPATCHED' : 'SCHEDULED',
        proofPhotos: [],
        completionNotes: null,
        incompleteReason: null,
        rescheduledToJobId: null,
        rescheduledFromJobId: job.id,
        rescheduleCount: job.rescheduleCount + 1,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      };

      job.status = 'RESCHEDULED';
      job.incompleteReason = incompleteReason;
      job.rescheduledToJobId = successor.id;
      job.updatedAt = now;

      store.jobs.push(successor);
      return {
        originalJob: structuredClone(job),
        rescheduledJob: structuredClone(successor),
      };
    });
  }

  async getDispatchBoard(
    businessId: string,
    serviceDate: string,
    locationId?: string | null,
  ): Promise<DispatchBoardSummary> {
    const cleanBusinessId = sanitizeRequiredText(businessId, 'businessId', 120, false);
    const cleanDate = validateServiceDate(serviceDate);
    const cleanLocId = sanitizeOptionalText(locationId, 'locationId', 64, false);
    const store = await this.readStore(cleanBusinessId);

    const allDayJobs = store.jobs.filter((j) => j.serviceDate === cleanDate);
    const dayJobs = allDayJobs
      .filter((j) => cleanLocId === null || j.locationId === cleanLocId)
      .sort((a, b) => a.slotStart.localeCompare(b.slotStart) || a.id.localeCompare(b.id));

    const filteredLocations = (
      cleanLocId ? store.locations.filter((l) => l.id === cleanLocId) : store.locations
    ).filter(
      (loc) => loc.active || dayJobs.some((j) => j.locationId === loc.id),
    );

    const locations = filteredLocations.map((loc) => {
      const bookedCount = dayJobs.filter(
        (j) => j.locationId === loc.id && ACTIVE_CAPACITY_STATUSES.has(j.status),
      ).length;
      const remainingCapacity = Math.max(0, loc.dailyCapacityCap - bookedCount);
      const utilizationPct = Math.round((bookedCount / loc.dailyCapacityCap) * 100);
      return {
        locationId: loc.id,
        locationName: loc.name,
        dailyCapacityCap: loc.dailyCapacityCap,
        bookedCount,
        remainingCapacity,
        utilizationPct,
      };
    });

    // Crew daily workload is global across ALL locations on cleanDate (matching maxJobsPerDay enforcement)
    const crewWorkload = store.crew
      .filter(
        (c) =>
          (cleanLocId === null || c.locationIds.includes(cleanLocId)) &&
          (c.active || allDayJobs.some((j) => j.crewMemberId === c.id)),
      )
      .map((c) => {
        const assignedCount = allDayJobs.filter(
          (j) => j.crewMemberId === c.id && ACTIVE_CAPACITY_STATUSES.has(j.status),
        ).length;
        return {
          crewMemberId: c.id,
          name: c.name,
          role: c.role,
          assignedCount,
          maxJobsPerDay: c.maxJobsPerDay,
          atCapacity: assignedCount >= c.maxJobsPerDay,
        };
      });

    const incompleteQueue = store.jobs
      .filter(
        (j) =>
          j.status === 'INCOMPLETE_NEEDS_RESCHEDULE' &&
          (cleanLocId === null || j.locationId === cleanLocId),
      )
      .sort(
        (a, b) =>
          a.serviceDate.localeCompare(b.serviceDate) ||
          a.slotStart.localeCompare(b.slotStart),
      );

    const bySourceChannel: Record<QrSourceChannel, number> = {
      QR_POSTER: 0,
      QR_BROCHURE: 0,
      QR_VEHICLE: 0,
      QR_CLINIC_DESK: 0,
      QR_EVENT: 0,
    };
    const byCampaignCodeMap = Object.create(null) as Record<string, number>;
    const campaignById = new Map(store.campaigns.map((c) => [c.id, c]));
    let totalQrBookings = 0;

    for (const job of dayJobs) {
      if (job.source === 'QR_BOOKING' && ACTIVE_CAPACITY_STATUSES.has(job.status)) {
        totalQrBookings += 1;
        if (job.crmAttribution) {
          bySourceChannel[job.crmAttribution.sourceChannel] += 1;
        }
        if (job.qrCampaignId) {
          const camp = campaignById.get(job.qrCampaignId);
          if (camp) {
            const prev = Object.hasOwn(byCampaignCodeMap, camp.code)
              ? byCampaignCodeMap[camp.code]
              : 0;
            byCampaignCodeMap[camp.code] = prev + 1;
          }
        }
      }
    }

    const byCampaignCode: Record<string, number> = {};
    for (const key of Object.keys(byCampaignCodeMap)) {
      byCampaignCode[key] = byCampaignCodeMap[key];
    }

    return {
      businessId: cleanBusinessId,
      serviceDate: cleanDate,
      locations,
      crewWorkload,
      jobs: structuredClone(dayJobs),
      incompleteQueue: structuredClone(incompleteQueue),
      qrAttributionSummary: {
        totalQrBookings,
        bySourceChannel,
        byCampaignCode,
      },
    };
  }
}
