import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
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

function stripControlChars(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if ((code >= 0x20 && code !== 0x7f) || code === 0x09) {
      out += raw[i];
    }
  }
  return out;
}

function sanitizeRequiredText(raw: unknown, label: string, maxLen: number): string {
  if (typeof raw !== 'string') {
    throw new BadRequestException(`${label} must be a non-empty string`);
  }
  const cleaned = stripControlChars(raw).trim();
  if (cleaned.length === 0) {
    throw new BadRequestException(`${label} cannot be blank`);
  }
  if (cleaned.length > maxLen) {
    throw new BadRequestException(`${label} exceeds maximum length of ${maxLen}`);
  }
  return cleaned;
}

function sanitizeOptionalText(raw: unknown, label: string, maxLen: number): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  return sanitizeRequiredText(raw, label, maxLen);
}

function sanitizeToken(raw: unknown, label: string, maxLen = 64): string {
  const text = sanitizeRequiredText(raw, label, maxLen).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{1,63}$/.test(text)) {
    throw new BadRequestException(
      `${label} must match ^[A-Z0-9][A-Z0-9_-]{1,63}$`,
    );
  }
  return text;
}

function parseIntRange(raw: unknown, label: string, min: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < min || raw > max) {
    throw new BadRequestException(`${label} must be an integer between ${min} and ${max}`);
  }
  return raw;
}

function validateServiceDate(raw: unknown, label = 'serviceDate'): string {
  const s = sanitizeRequiredText(raw, label, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) {
    throw new BadRequestException(`${label} must be YYYY-MM-DD`);
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    throw new BadRequestException(`${label} is out of valid calendar bounds`);
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new BadRequestException(`${label} is not a real calendar date`);
  }
  return s;
}

function parseClockMinutes(raw: unknown, label: string): { text: string; minutes: number } {
  const s = sanitizeRequiredText(raw, label, 5);
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s);
  if (!m) {
    throw new BadRequestException(`${label} must be 24-hour HH:MM`);
  }
  return { text: s, minutes: Number(m[1]) * 60 + Number(m[2]) };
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
  const aS = parseClockMinutes(aStart, 'aStart').minutes;
  const aE = parseClockMinutes(aEnd, 'aEnd').minutes;
  const bS = parseClockMinutes(bStart, 'bStart').minutes;
  const bE = parseClockMinutes(bEnd, 'bEnd').minutes;
  return aS < bE && bS < aE;
}

function validateIsoTimestamp(raw: unknown, label: string): string {
  const s = sanitizeRequiredText(raw, label, 40);
  const ms = Date.parse(s);
  if (!Number.isFinite(ms)) {
    throw new BadRequestException(`${label} must be a valid ISO-8601 timestamp`);
  }
  const year = new Date(ms).getUTCFullYear();
  if (year < 2000 || year > 2100) {
    throw new BadRequestException(`${label} year must be between 2000 and 2100`);
  }
  return new Date(ms).toISOString();
}

function validateProofPhotoUrl(raw: unknown): string {
  const cleaned = sanitizeRequiredText(raw, 'proofPhoto.url', 1024);
  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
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
    bareHost.endsWith('.local') ||
    bareHost.endsWith('.internal') ||
    !bareHost.includes('.')
  ) {
    throw new BadRequestException('proofPhoto.url host must be a public FQDN');
  }
  return parsed.toString();
}

function validateSha256Hex(raw: unknown): string {
  const cleaned = sanitizeRequiredText(raw, 'proofPhoto.sha256Hex', 64).toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(cleaned)) {
    throw new BadRequestException('proofPhoto.sha256Hex must be a 64-character lowercase hex SHA-256 digest');
  }
  return cleaned;
}

function validateCrmAttribution(raw: unknown): QrCrmAttribution {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new BadRequestException('crmAttribution must be an object');
  }
  const rec = raw as Record<string, unknown>;
  const channel = rec.sourceChannel as QrSourceChannel;
  if (!ALLOWED_QR_CHANNELS.has(channel)) {
    throw new BadRequestException('crmAttribution.sourceChannel is invalid');
  }
  const utmSource = sanitizeRequiredText(rec.utmSource, 'crmAttribution.utmSource', 120);
  const utmCampaign = sanitizeRequiredText(rec.utmCampaign, 'crmAttribution.utmCampaign', 120);
  const referralPartner = sanitizeOptionalText(
    rec.referralPartner,
    'crmAttribution.referralPartner',
    160,
  );
  return referralPartner !== null
    ? { sourceChannel: channel, utmSource, utmCampaign, referralPartner }
    : { sourceChannel: channel, utmSource, utmCampaign };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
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

function parseStore(metaData: unknown): DispatchQrStore {
  if (!isPlainRecord(metaData)) return emptyStore();
  const raw = metaData[STORE_KEY];
  if (!isPlainRecord(raw)) return emptyStore();

  const locations: DispatchLocation[] = [];
  if (Array.isArray(raw.locations)) {
    for (const item of raw.locations) {
      if (
        isPlainRecord(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.address === 'string' &&
        typeof item.timezone === 'string' &&
        typeof item.dailyCapacityCap === 'number' &&
        Number.isInteger(item.dailyCapacityCap) &&
        item.dailyCapacityCap >= 1 &&
        typeof item.slotDurationMinutes === 'number' &&
        Number.isInteger(item.slotDurationMinutes) &&
        item.slotDurationMinutes >= 15 &&
        typeof item.active === 'boolean' &&
        typeof item.createdAt === 'string' &&
        typeof item.updatedAt === 'string'
      ) {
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
    }
  }

  const crew: DispatchCrewMember[] = [];
  if (Array.isArray(raw.crew)) {
    for (const item of raw.crew) {
      if (
        isPlainRecord(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        ALLOWED_CREW_ROLES.has(item.role as CrewRole) &&
        Array.isArray(item.locationIds) &&
        item.locationIds.every((lid) => typeof lid === 'string') &&
        typeof item.maxJobsPerDay === 'number' &&
        Number.isInteger(item.maxJobsPerDay) &&
        item.maxJobsPerDay >= 1 &&
        typeof item.active === 'boolean' &&
        typeof item.createdAt === 'string' &&
        typeof item.updatedAt === 'string'
      ) {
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
    }
  }

  const campaigns: QrBookingCampaign[] = [];
  if (Array.isArray(raw.campaigns)) {
    for (const item of raw.campaigns) {
      if (
        isPlainRecord(item) &&
        typeof item.id === 'string' &&
        typeof item.locationId === 'string' &&
        typeof item.code === 'string' &&
        typeof item.label === 'string' &&
        typeof item.serviceType === 'string' &&
        (item.dailyCapOverride === null ||
          (typeof item.dailyCapOverride === 'number' && Number.isInteger(item.dailyCapOverride))) &&
        isPlainRecord(item.crmAttribution) &&
        ALLOWED_QR_CHANNELS.has(item.crmAttribution.sourceChannel as QrSourceChannel) &&
        typeof item.crmAttribution.utmSource === 'string' &&
        typeof item.crmAttribution.utmCampaign === 'string' &&
        typeof item.active === 'boolean' &&
        (item.expiresAt === null || typeof item.expiresAt === 'string') &&
        typeof item.createdAt === 'string' &&
        typeof item.updatedAt === 'string'
      ) {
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
    }
  }

  const jobs: DispatchJob[] = [];
  if (Array.isArray(raw.jobs)) {
    for (const item of raw.jobs) {
      if (
        isPlainRecord(item) &&
        typeof item.id === 'string' &&
        typeof item.jobNumber === 'string' &&
        typeof item.businessId === 'string' &&
        typeof item.locationId === 'string' &&
        (item.crewMemberId === null || typeof item.crewMemberId === 'string') &&
        typeof item.serviceDate === 'string' &&
        typeof item.slotStart === 'string' &&
        typeof item.slotEnd === 'string' &&
        typeof item.customerName === 'string' &&
        (item.contactId === null || typeof item.contactId === 'string') &&
        typeof item.serviceType === 'string' &&
        (item.source === 'INTERNAL' || item.source === 'QR_BOOKING') &&
        (item.qrCampaignId === null || typeof item.qrCampaignId === 'string') &&
        ALLOWED_JOB_STATUSES.has(item.status as DispatchJobStatus) &&
        Array.isArray(item.proofPhotos) &&
        typeof item.rescheduleCount === 'number' &&
        Number.isInteger(item.rescheduleCount) &&
        typeof item.createdAt === 'string' &&
        typeof item.updatedAt === 'string'
      ) {
        const photos: ProofPhotoEvidence[] = [];
        for (const p of item.proofPhotos) {
          if (
            isPlainRecord(p) &&
            typeof p.id === 'string' &&
            typeof p.url === 'string' &&
            typeof p.caption === 'string' &&
            typeof p.sha256Hex === 'string' &&
            typeof p.capturedAt === 'string' &&
            typeof p.capturedByUserId === 'string'
          ) {
            photos.push({
              id: p.id,
              url: p.url,
              caption: p.caption,
              sha256Hex: p.sha256Hex,
              capturedAt: p.capturedAt,
              capturedByUserId: p.capturedByUserId,
            });
          }
        }
        let attr: QrCrmAttribution | null = null;
        if (
          isPlainRecord(item.crmAttribution) &&
          ALLOWED_QR_CHANNELS.has(item.crmAttribution.sourceChannel as QrSourceChannel) &&
          typeof item.crmAttribution.utmSource === 'string' &&
          typeof item.crmAttribution.utmCampaign === 'string'
        ) {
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
          businessId: item.businessId,
          locationId: item.locationId,
          crewMemberId: item.crewMemberId,
          serviceDate: item.serviceDate,
          slotStart: item.slotStart,
          slotEnd: item.slotEnd,
          customerName: item.customerName,
          contactId: item.contactId,
          serviceType: item.serviceType,
          source: item.source,
          qrCampaignId: item.qrCampaignId,
          crmAttribution: attr,
          status: item.status as DispatchJobStatus,
          proofPhotos: photos,
          completionNotes: typeof item.completionNotes === 'string' ? item.completionNotes : null,
          incompleteReason: typeof item.incompleteReason === 'string' ? item.incompleteReason : null,
          rescheduledToJobId:
            typeof item.rescheduledToJobId === 'string' ? item.rescheduledToJobId : null,
          rescheduledFromJobId:
            typeof item.rescheduledFromJobId === 'string' ? item.rescheduledFromJobId : null,
          rescheduleCount: item.rescheduleCount,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
          completedAt: typeof item.completedAt === 'string' ? item.completedAt : null,
        });
      }
    }
  }

  const nextJobSequence =
    typeof raw.nextJobSequence === 'number' &&
    Number.isInteger(raw.nextJobSequence) &&
    raw.nextJobSequence >= 1
      ? raw.nextJobSequence
      : jobs.length + 1;

  return { version: 1, locations, crew, campaigns, jobs, nextJobSequence };
}

@Injectable()
export class DispatchQrService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private async mutateStore<T>(
    businessId: string,
    mutator: (store: DispatchQrStore) => T,
  ): Promise<T> {
    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business ${businessId} not found`);
      }
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      const store = parseStore(existingMeta);
      const result = mutator(store);
      await tx.business.update({
        where: { id: businessId },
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
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business ${businessId} not found`);
    }
    return parseStore(business.metaData);
  }

  private assertLocationCapacityAndCrewAvailable(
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

    if (params.crewMemberId !== null) {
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
    const name = sanitizeRequiredText(input.name, 'name', 120);
    const address = sanitizeRequiredText(input.address, 'address', 240);
    const timezone = sanitizeRequiredText(input.timezone, 'timezone', 64);
    const dailyCapacityCap = parseIntRange(input.dailyCapacityCap, 'dailyCapacityCap', 1, 500);
    const slotDurationMinutes = parseIntRange(
      input.slotDurationMinutes,
      'slotDurationMinutes',
      15,
      480,
    );
    const active = input.active === undefined ? true : Boolean(input.active);
    const now = new Date().toISOString();

    return this.mutateStore(businessId, (store) => {
      if (input.id) {
        const existing = store.locations.find((l) => l.id === input.id);
        if (!existing) {
          throw new NotFoundException(`Dispatch location ${input.id} not found`);
        }
        existing.name = name;
        existing.address = address;
        existing.timezone = timezone;
        existing.dailyCapacityCap = dailyCapacityCap;
        existing.slotDurationMinutes = slotDurationMinutes;
        existing.active = active;
        existing.updatedAt = now;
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
    const name = sanitizeRequiredText(input.name, 'name', 120);
    if (!ALLOWED_CREW_ROLES.has(input.role)) {
      throw new BadRequestException('Invalid crew role');
    }
    if (!Array.isArray(input.locationIds) || input.locationIds.length === 0) {
      throw new BadRequestException('locationIds must contain at least one location ID');
    }
    const dedupedLocationIds = Array.from(
      new Set(input.locationIds.map((id) => sanitizeRequiredText(id, 'locationId', 64))),
    );
    const maxJobsPerDay = parseIntRange(input.maxJobsPerDay, 'maxJobsPerDay', 1, 50);
    const active = input.active === undefined ? true : Boolean(input.active);
    const now = new Date().toISOString();

    return this.mutateStore(businessId, (store) => {
      const validIds = new Set(store.locations.map((l) => l.id));
      for (const lid of dedupedLocationIds) {
        if (!validIds.has(lid)) {
          throw new BadRequestException(`Unknown dispatch location ${lid}`);
        }
      }
      if (input.id) {
        const existing = store.crew.find((c) => c.id === input.id);
        if (!existing) {
          throw new NotFoundException(`Crew member ${input.id} not found`);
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
    const locationId = sanitizeRequiredText(input.locationId, 'locationId', 64);
    const code = sanitizeToken(input.code, 'code', 64);
    const label = sanitizeRequiredText(input.label, 'label', 140);
    const serviceType = sanitizeRequiredText(input.serviceType, 'serviceType', 80);
    const crmAttribution = validateCrmAttribution(input.crmAttribution);
    const active = input.active === undefined ? true : Boolean(input.active);
    const expiresAt =
      input.expiresAt === undefined || input.expiresAt === null || input.expiresAt === ''
        ? null
        : validateIsoTimestamp(input.expiresAt, 'expiresAt');
    const dailyCapOverride =
      input.dailyCapOverride === undefined || input.dailyCapOverride === null
        ? null
        : parseIntRange(input.dailyCapOverride, 'dailyCapOverride', 1, 500);
    const now = new Date().toISOString();

    return this.mutateStore(businessId, (store) => {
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
    const locationId = sanitizeRequiredText(input.locationId, 'locationId', 64);
    const crewMemberId = sanitizeOptionalText(input.crewMemberId, 'crewMemberId', 64);
    const serviceDate = validateServiceDate(input.serviceDate);
    const window = validateSlotWindow(input.slotStart, input.slotEnd);
    const customerName = sanitizeRequiredText(input.customerName, 'customerName', 160);
    const contactId = sanitizeOptionalText(input.contactId, 'contactId', 64);
    const serviceType = sanitizeRequiredText(input.serviceType, 'serviceType', 80);
    const now = new Date().toISOString();

    return this.mutateStore(businessId, (store) => {
      if (store.jobs.length >= MAX_JOBS) {
        throw new BadRequestException(`Maximum of ${MAX_JOBS} dispatch jobs reached`);
      }
      const location = store.locations.find((l) => l.id === locationId);
      if (!location || !location.active) {
        throw new NotFoundException(`Active dispatch location ${locationId} not found`);
      }
      this.assertLocationCapacityAndCrewAvailable(store, {
        location,
        serviceDate,
        slotStart: window.slotStart,
        slotEnd: window.slotEnd,
        crewMemberId,
      });

      const job: DispatchJob = {
        id: makeId('job'),
        jobNumber: this.allocateJobNumber(store, serviceDate),
        businessId,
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
    const campaignCode = sanitizeToken(input.campaignCode, 'campaignCode', 64);
    const serviceDate = validateServiceDate(input.serviceDate);
    const window = validateSlotWindow(input.slotStart, input.slotEnd);
    const customerName = sanitizeRequiredText(input.customerName, 'customerName', 160);
    const contactId = sanitizeOptionalText(input.contactId, 'contactId', 64);
    const crewMemberId = sanitizeOptionalText(input.crewMemberId, 'crewMemberId', 64);
    const nowDate = new Date();
    const nowIso = nowDate.toISOString();

    return this.mutateStore(businessId, (store) => {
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
      if (campaign.expiresAt !== null && Date.parse(campaign.expiresAt) <= nowDate.getTime()) {
        throw new ForbiddenException(`QR booking campaign "${campaignCode}" has expired`);
      }
      const location = store.locations.find((l) => l.id === campaign.locationId);
      if (!location || !location.active) {
        throw new ForbiddenException('Campaign location is inactive or unavailable');
      }

      const effectiveCampaignCap =
        campaign.dailyCapOverride !== null
          ? Math.min(campaign.dailyCapOverride, location.dailyCapacityCap)
          : location.dailyCapacityCap;
      const campaignDayCount = store.jobs.filter(
        (j) =>
          j.qrCampaignId === campaign.id &&
          j.serviceDate === serviceDate &&
          ACTIVE_CAPACITY_STATUSES.has(j.status),
      ).length;
      if (campaignDayCount >= effectiveCampaignCap) {
        throw new ConflictException(
          `QR campaign "${campaign.code}" has reached its daily booking cap (${effectiveCampaignCap}) for ${serviceDate}`,
        );
      }

      this.assertLocationCapacityAndCrewAvailable(store, {
        location,
        serviceDate,
        slotStart: window.slotStart,
        slotEnd: window.slotEnd,
        crewMemberId,
      });

      const job: DispatchJob = {
        id: makeId('job'),
        jobNumber: this.allocateJobNumber(store, serviceDate),
        businessId,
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
    const cleanJobId = sanitizeRequiredText(jobId, 'jobId', 64);
    const cleanCrewId = sanitizeRequiredText(crewMemberId, 'crewMemberId', 64);
    const now = new Date().toISOString();

    return this.mutateStore(businessId, (store) => {
      const job = store.jobs.find((j) => j.id === cleanJobId);
      if (!job) {
        throw new NotFoundException(`Dispatch job ${cleanJobId} not found`);
      }
      if (job.status !== 'SCHEDULED' && job.status !== 'DISPATCHED') {
        throw new ConflictException(
          `Cannot assign crew to job in status ${job.status}`,
        );
      }
      const location = store.locations.find((l) => l.id === job.locationId);
      if (!location || !location.active) {
        throw new BadRequestException('Job location is inactive');
      }
      this.assertLocationCapacityAndCrewAvailable(store, {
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
    const cleanJobId = sanitizeRequiredText(jobId, 'jobId', 64);
    const cleanActorId = sanitizeRequiredText(actorUserId, 'actorUserId', 128);
    const completionNotes = sanitizeRequiredText(input.completionNotes, 'completionNotes', 2000);

    if (!Array.isArray(input.proofPhotos) || input.proofPhotos.length === 0) {
      throw new BadRequestException('At least one proof-of-completion photo is required');
    }
    if (input.proofPhotos.length > MAX_PROOF_PHOTOS_PER_JOB) {
      throw new BadRequestException(
        `A maximum of ${MAX_PROOF_PHOTOS_PER_JOB} proof photos is allowed per job`,
      );
    }

    const now = new Date().toISOString();
    const validatedPhotos: ProofPhotoEvidence[] = input.proofPhotos.map((p: ProofPhotoInput) => {
      if (!isPlainRecord(p)) {
        throw new BadRequestException('Each proofPhoto entry must be an object');
      }
      return {
        id: makeId('prf'),
        url: validateProofPhotoUrl(p.url),
        caption: sanitizeRequiredText(p.caption, 'proofPhoto.caption', 240),
        sha256Hex: validateSha256Hex(p.sha256Hex),
        capturedAt: now,
        capturedByUserId: cleanActorId,
      };
    });

    return this.mutateStore(businessId, (store) => {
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
      job.proofPhotos = validatedPhotos;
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
    const cleanJobId = sanitizeRequiredText(jobId, 'jobId', 64);
    const incompleteReason = sanitizeRequiredText(input.incompleteReason, 'incompleteReason', 1000);
    const now = new Date().toISOString();

    const rescheduleSpec = input.rescheduleSlot
      ? {
          newServiceDate: validateServiceDate(input.rescheduleSlot.newServiceDate, 'newServiceDate'),
          window: validateSlotWindow(
            input.rescheduleSlot.newSlotStart,
            input.rescheduleSlot.newSlotEnd,
          ),
          newCrewMemberId: sanitizeOptionalText(
            input.rescheduleSlot.newCrewMemberId,
            'newCrewMemberId',
            64,
          ),
        }
      : null;

    return this.mutateStore(businessId, (store) => {
      const job = store.jobs.find((j) => j.id === cleanJobId);
      if (!job) {
        throw new NotFoundException(`Dispatch job ${cleanJobId} not found`);
      }
      if (!RESCHEDULABLE_STATUSES.has(job.status)) {
        throw new ConflictException(`Cannot mark job incomplete/reschedule from status ${job.status}`);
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
        rescheduleSpec.newCrewMemberId !== null
          ? rescheduleSpec.newCrewMemberId
          : job.crewMemberId;

      this.assertLocationCapacityAndCrewAvailable(store, {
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
        businessId,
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
    const cleanDate = validateServiceDate(serviceDate);
    const cleanLocId = sanitizeOptionalText(locationId, 'locationId', 64);
    const store = await this.readStore(businessId);

    const filteredLocations = cleanLocId
      ? store.locations.filter((l) => l.id === cleanLocId)
      : store.locations;

    const dayJobs = store.jobs
      .filter(
        (j) =>
          j.serviceDate === cleanDate &&
          (cleanLocId === null || j.locationId === cleanLocId),
      )
      .sort((a, b) => a.slotStart.localeCompare(b.slotStart) || a.id.localeCompare(b.id));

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

    const crewWorkload = store.crew
      .filter((c) => cleanLocId === null || c.locationIds.includes(cleanLocId))
      .map((c) => {
        const assignedCount = dayJobs.filter(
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
      .sort((a, b) => a.serviceDate.localeCompare(b.serviceDate) || a.slotStart.localeCompare(b.slotStart));

    const bySourceChannel: Record<QrSourceChannel, number> = {
      QR_POSTER: 0,
      QR_BROCHURE: 0,
      QR_VEHICLE: 0,
      QR_CLINIC_DESK: 0,
      QR_EVENT: 0,
    };
    const byCampaignCode: Record<string, number> = {};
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
            byCampaignCode[camp.code] = (byCampaignCode[camp.code] ?? 0) + 1;
          }
        }
      }
    }

    return {
      businessId,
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
