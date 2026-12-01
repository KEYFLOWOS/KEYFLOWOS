import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import { HealthcarePrivacyService } from './healthcare-privacy.service';
import type {
  ConsentScope,
  HealthcarePrivacyPolicy,
} from './healthcare-privacy.types';
import type {
  B2bAccountProfileRecord,
  B2bAccountTier,
  B2bPricingEvaluation,
  CaregiverLinkRecord,
  CaregiverLinkStatus,
  CaregiverRelationshipType,
  CreateInterEntityReferralInput,
  InterEntityReferralRecord,
  InterEntityReferralStatus,
  LinkCaregiverInput,
  RelationshipCrmStore,
  UpsertB2bAccountProfileInput,
} from './relationship-crm.types';

const MAX_CAREGIVER_LINKS = 1000;
const MAX_B2B_PROFILES = 1000;
const MAX_REFERRALS = 1000;
const MAX_DISCOUNT_PERCENT = 50;
const MAX_DISCOUNT_BPS = MAX_DISCOUNT_PERCENT * 100; // 5000 bps = 50.00%
const APPROVAL_DISCOUNT_THRESHOLD_BPS = 2500; // 25.00%
const APPROVAL_DISCOUNT_THRESHOLD_PERCENT = 25;
const MAX_CREDIT_LIMIT_CENTS = 10_000_000_000; // $100M in cents
const MAX_SUBTOTAL_CENTS = 10_000_000_000;

const FORBIDDEN_RECORD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const INVISIBLE_FORMAT_RE = /[\p{Cf}\u034F\uFE00-\uFE0F]/u;
const INVISIBLE_FORMAT_GLOBAL_RE = /[\p{Cf}\u034F\uFE00-\uFE0F]/gu;
const INLINE_EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const INLINE_SSN_RE = /\b\d{3}[-\s]?\d{2}[-\s]?\d{4}\b/g;
const INLINE_PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b/g;
const INLINE_MRN_RE = /\b(?:MRN|PATIENT[\s_-]?ID|MED[\s_-]?REC)\s*[:#-]?\s*[A-Z0-9-]{4,24}\b/gi;
const INLINE_DOB_RE = /\b(?:DOB|DATE\s+OF\s+BIRTH)\s*[:#-]?\s*\d{1,4}[/-]\d{1,2}[/-]\d{1,4}\b/gi;

const VALID_RELATIONSHIP_TYPES = new Set<CaregiverRelationshipType>([
  'SPOUSE',
  'ADULT_CHILD',
  'CAREGIVER',
  'LEGAL_GUARDIAN',
  'POWER_OF_ATTORNEY',
  'BILLING_SPONSOR',
]);
const VALID_LINK_STATUSES = new Set<CaregiverLinkStatus>(['ACTIVE', 'REVOKED']);
const VALID_B2B_TIERS = new Set<B2bAccountTier>([
  'RETAIL',
  'CONTRACTOR',
  'WHOLESALE',
  'ENTERPRISE',
  'VIP_PARTNER',
]);
const VALID_PAYMENT_TERMS_DAYS = new Set([0, 7, 15, 30, 45, 60, 90]);
const VALID_REFERRAL_STATUSES = new Set<InterEntityReferralStatus>([
  'REFERRED',
  'ACCEPTED',
  'DECLINED',
  'COMPLETED',
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return false;
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (FORBIDDEN_RECORD_KEYS.has(key)) {
      return false;
    }
  }
  return true;
}

function hasControlChar(value: string, allowNewlines: boolean): boolean {
  if (INVISIBLE_FORMAT_RE.test(value)) {
    return true;
  }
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

function scrubInlinePhiText(raw: string | null): string | null {
  if (raw === null) return null;
  const normalized = raw.normalize('NFKC').replace(INVISIBLE_FORMAT_GLOBAL_RE, '');
  return normalized
    .replace(INLINE_EMAIL_RE, '[REDACTED_EMAIL]')
    .replace(INLINE_MRN_RE, '[REDACTED_MRN]')
    .replace(INLINE_DOB_RE, '[REDACTED_DOB]')
    .replace(INLINE_SSN_RE, '[REDACTED_SSN]')
    .replace(INLINE_PHONE_RE, '[REDACTED_PHONE]');
}

function scrubReferralForPrivacy(
  record: InterEntityReferralRecord,
): InterEntityReferralRecord {
  return {
    ...record,
    referralReason: scrubInlinePhiText(record.referralReason) ?? '',
    clinicalSummary: record.clinicalSummary !== null ? '[REDACTED_PHI]' : null,
    statusNotes: scrubInlinePhiText(record.statusNotes),
  };
}

function scrubCaregiverLinkForPrivacy(
  record: CaregiverLinkRecord,
): CaregiverLinkRecord {
  return {
    ...record,
    revocationReason: scrubInlinePhiText(record.revocationReason),
  };
}

function parseDiscountToBps(raw: unknown): { discountPercent: number; discountBps: number } {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    throw new BadRequestException(
      `discountPercent must be a finite number between 0 and ${MAX_DISCOUNT_PERCENT} (max 2 decimal places)`,
    );
  }
  const normalized = raw === 0 ? 0 : raw;
  const scaled = normalized * 100;
  const discountBps = Math.round(scaled);
  if (
    Math.abs(scaled - discountBps) > 1e-6 ||
    discountBps < 0 ||
    discountBps > MAX_DISCOUNT_BPS
  ) {
    throw new BadRequestException(
      `discountPercent must be between 0 and ${MAX_DISCOUNT_PERCENT} with at most 2 decimal places`,
    );
  }
  return { discountPercent: discountBps / 100, discountBps };
}

function requireIdentifier(
  raw: unknown,
  field: string,
  minLen = 1,
  maxLen = 120,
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

function optionalIdentifier(
  raw: unknown,
  field: string,
  maxLen = 120,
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

function requireCleanText(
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

function optionalCleanText(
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
  if (value.length > maxLen || hasControlChar(value, true)) {
    throw new BadRequestException(
      `${field} must be <= ${maxLen} characters without control characters`,
    );
  }
  return value;
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function isNullableString(v: unknown): v is string | null {
  return v === null || typeof v === 'string';
}

function parseStore(
  rawMeta: unknown,
  expectedBusinessId: string,
): RelationshipCrmStore {
  if (rawMeta === null || rawMeta === undefined) {
    return { version: 1, caregiverLinks: [], b2bProfiles: [], referrals: [] };
  }
  if (!isPlainRecord(rawMeta)) {
    throw new ServiceUnavailableException(
      'Business metadata is corrupted; refusing fail-open relationship CRM fallback',
    );
  }
  const raw = rawMeta.relationshipCrmStore;
  if (raw === undefined || raw === null) {
    return { version: 1, caregiverLinks: [], b2bProfiles: [], referrals: [] };
  }
  if (
    !isPlainRecord(raw) ||
    raw.version !== 1 ||
    !Array.isArray(raw.caregiverLinks) ||
    !Array.isArray(raw.b2bProfiles) ||
    !Array.isArray(raw.referrals) ||
    raw.caregiverLinks.length > MAX_CAREGIVER_LINKS ||
    raw.b2bProfiles.length > MAX_B2B_PROFILES ||
    raw.referrals.length > MAX_REFERRALS
  ) {
    throw new ServiceUnavailableException(
      'Stored relationshipCrmStore is corrupted; refusing fail-open fallback',
    );
  }

  const caregiverLinks: CaregiverLinkRecord[] = [];
  for (const link of raw.caregiverLinks) {
    if (
      !isPlainRecord(link) ||
      !isNonEmptyString(link.id) ||
      link.businessId !== expectedBusinessId ||
      !isNonEmptyString(link.primaryContactId) ||
      !isNonEmptyString(link.relatedContactId) ||
      link.primaryContactId === link.relatedContactId ||
      typeof link.relationshipType !== 'string' ||
      !VALID_RELATIONSHIP_TYPES.has(link.relationshipType as CaregiverRelationshipType) ||
      typeof link.canCoDecide !== 'boolean' ||
      typeof link.canReceiveClinicalUpdates !== 'boolean' ||
      typeof link.canPayInvoices !== 'boolean' ||
      !isNullableString(link.consentVerifiedId) ||
      typeof link.status !== 'string' ||
      !VALID_LINK_STATUSES.has(link.status as CaregiverLinkStatus) ||
      !isNullableString(link.revocationReason) ||
      !isNullableString(link.revokedAt) ||
      !isNullableString(link.revokedBy) ||
      !isNonEmptyString(link.createdAt) ||
      !isNonEmptyString(link.createdBy) ||
      !isNonEmptyString(link.updatedAt)
    ) {
      throw new ServiceUnavailableException(
        'Stored relationshipCrmStore.caregiverLinks contains a corrupted record',
      );
    }
    caregiverLinks.push({
      id: link.id,
      businessId: expectedBusinessId,
      primaryContactId: link.primaryContactId,
      relatedContactId: link.relatedContactId,
      relationshipType: link.relationshipType as CaregiverRelationshipType,
      canCoDecide: link.canCoDecide,
      canReceiveClinicalUpdates: link.canReceiveClinicalUpdates,
      canPayInvoices: link.canPayInvoices,
      consentVerifiedId: link.consentVerifiedId,
      status: link.status as CaregiverLinkStatus,
      revocationReason: link.revocationReason,
      revokedAt: link.revokedAt,
      revokedBy: link.revokedBy,
      createdAt: link.createdAt,
      createdBy: link.createdBy,
      updatedAt: link.updatedAt,
    });
  }

  const b2bProfiles: B2bAccountProfileRecord[] = [];
  for (const profile of raw.b2bProfiles) {
    if (
      !isPlainRecord(profile) ||
      !isNonEmptyString(profile.contactId) ||
      profile.businessId !== expectedBusinessId ||
      typeof profile.tier !== 'string' ||
      !VALID_B2B_TIERS.has(profile.tier as B2bAccountTier) ||
      typeof profile.discountPercent !== 'number' ||
      !Number.isFinite(profile.discountPercent) ||
      profile.discountPercent < 0 ||
      profile.discountPercent > MAX_DISCOUNT_PERCENT ||
      Math.abs(profile.discountPercent * 100 - Math.round(profile.discountPercent * 100)) > 1e-6 ||
      typeof profile.creditLimitCents !== 'number' ||
      !Number.isSafeInteger(profile.creditLimitCents) ||
      profile.creditLimitCents < 0 ||
      profile.creditLimitCents > MAX_CREDIT_LIMIT_CENTS ||
      typeof profile.paymentTermsDays !== 'number' ||
      !VALID_PAYMENT_TERMS_DAYS.has(profile.paymentTermsDays) ||
      !isNullableString(profile.taxExemptRef) ||
      !isNonEmptyString(profile.updatedAt) ||
      !isNonEmptyString(profile.updatedBy)
    ) {
      throw new ServiceUnavailableException(
        'Stored relationshipCrmStore.b2bProfiles contains a corrupted record',
      );
    }
    b2bProfiles.push({
      contactId: profile.contactId,
      businessId: expectedBusinessId,
      tier: profile.tier as B2bAccountTier,
      discountPercent: Math.round(profile.discountPercent * 100) / 100,
      creditLimitCents: profile.creditLimitCents,
      paymentTermsDays: profile.paymentTermsDays,
      taxExemptRef: profile.taxExemptRef,
      updatedAt: profile.updatedAt,
      updatedBy: profile.updatedBy,
    });
  }

  const referrals: InterEntityReferralRecord[] = [];
  for (const ref of raw.referrals) {
    if (
      !isPlainRecord(ref) ||
      !isNonEmptyString(ref.id) ||
      ref.sourceBusinessId !== expectedBusinessId ||
      !isNonEmptyString(ref.subjectContactId) ||
      !isNonEmptyString(ref.targetBusinessId) ||
      ref.targetBusinessId === expectedBusinessId ||
      !isNonEmptyString(ref.targetBusinessName) ||
      !isNonEmptyString(ref.referralReason) ||
      !isNullableString(ref.clinicalSummary) ||
      !isNullableString(ref.consentVerifiedId) ||
      typeof ref.status !== 'string' ||
      !VALID_REFERRAL_STATUSES.has(ref.status as InterEntityReferralStatus) ||
      !isNullableString(ref.statusNotes) ||
      !isNonEmptyString(ref.createdAt) ||
      !isNonEmptyString(ref.createdBy) ||
      !isNonEmptyString(ref.updatedAt) ||
      !isNonEmptyString(ref.updatedBy)
    ) {
      throw new ServiceUnavailableException(
        'Stored relationshipCrmStore.referrals contains a corrupted record',
      );
    }
    referrals.push({
      id: ref.id,
      sourceBusinessId: expectedBusinessId,
      subjectContactId: ref.subjectContactId,
      targetBusinessId: ref.targetBusinessId,
      targetBusinessName: ref.targetBusinessName,
      referralReason: ref.referralReason,
      clinicalSummary: ref.clinicalSummary,
      consentVerifiedId: ref.consentVerifiedId,
      status: ref.status as InterEntityReferralStatus,
      statusNotes: ref.statusNotes,
      createdAt: ref.createdAt,
      createdBy: ref.createdBy,
      updatedAt: ref.updatedAt,
      updatedBy: ref.updatedBy,
    });
  }

  return {
    version: 1,
    caregiverLinks,
    b2bProfiles,
    referrals,
  };
}

function findActiveConsentId(
  policy: HealthcarePrivacyPolicy,
  subjectId: string,
  scope: ConsentScope,
  nowMs: number,
): string | null {
  for (const entry of policy.consents) {
    if (entry.subjectId !== subjectId || entry.scope !== scope) continue;
    if (entry.status !== 'GRANTED' || entry.revokedAt !== null) continue;
    if (entry.expiresAt !== null) {
      const expMs = Date.parse(entry.expiresAt);
      if (!Number.isFinite(expMs) || expMs <= nowMs) continue;
    }
    return entry.id;
  }
  return null;
}

function shouldScrubPrivacy(policy: HealthcarePrivacyPolicy): boolean {
  return (
    policy.privacyTier === 'HEALTHCARE_STRICT' ||
    policy.stripPhiFromExecutiveAggregates
  );
}

@Injectable()
export class RelationshipCrmService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(HealthcarePrivacyService)
    private readonly healthcarePrivacy: HealthcarePrivacyService,
  ) {}

  private resolveNowMs(nowMs?: number): number {
    if (nowMs === undefined) return Date.now();
    if (typeof nowMs !== 'number' || !Number.isFinite(nowMs) || nowMs <= 0) {
      throw new BadRequestException('nowMs must be a positive finite timestamp');
    }
    return nowMs;
  }

  private assertReferralNotKillSwitched(policy: HealthcarePrivacyPolicy): void {
    const halted =
      policy.killSwitch.active &&
      (policy.killSwitch.haltedFlows.length === 0 ||
        policy.killSwitch.haltedFlows.includes('external_referral'));
    if (halted) {
      throw new ServiceUnavailableException({
        code: 'CLINICAL_KILL_SWITCH_ACTIVE',
        message: `Inter-entity referrals halted by active privacy/clinical kill-switch: ${policy.killSwitch.reason ?? 'emergency hold'}`,
      });
    }
  }

  async listCaregiverLinks(
    businessId: string,
    primaryContactId?: string,
    status?: CaregiverLinkStatus,
    nowMs?: number,
  ): Promise<CaregiverLinkRecord[]> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanPrimaryContactId = optionalIdentifier(
      primaryContactId,
      'primaryContactId',
    );
    if (status !== undefined && !VALID_LINK_STATUSES.has(status)) {
      throw new BadRequestException('status must be ACTIVE or REVOKED');
    }
    const resolvedNow = this.resolveNowMs(nowMs);

    const business = await this.prisma.client.business.findUnique({
      where: { id: cleanBusinessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
    }
    const privacyPolicy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
      cleanBusinessId,
      business.metaData,
    );
    const store = parseStore(business.metaData, cleanBusinessId);
    const filtered = store.caregiverLinks.filter((l) => {
      if (cleanPrimaryContactId !== null && l.primaryContactId !== cleanPrimaryContactId) {
        return false;
      }
      if (status !== undefined && l.status !== status) {
        return false;
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => compareAscii(a.id, b.id));
    const strict = privacyPolicy.privacyTier === 'HEALTHCARE_STRICT';
    const scrub = shouldScrubPrivacy(privacyPolicy);

    return sorted.map((link) => {
      let effective = link;
      if (strict && link.status === 'ACTIVE' && (link.canReceiveClinicalUpdates || link.canCoDecide)) {
        const activeConsentId = findActiveConsentId(
          privacyPolicy,
          link.primaryContactId,
          'caregiver_communication',
          resolvedNow,
        );
        if (!activeConsentId) {
          effective = {
            ...link,
            canCoDecide: false,
            canReceiveClinicalUpdates: false,
            consentVerifiedId: null,
          };
        } else if (link.consentVerifiedId !== activeConsentId) {
          effective = { ...link, consentVerifiedId: activeConsentId };
        }
      }
      return scrub ? scrubCaregiverLinkForPrivacy(effective) : { ...effective };
    });
  }

  async linkCaregiverRelationship(
    businessId: string,
    actorId: string,
    input: LinkCaregiverInput,
    nowMs?: number,
  ): Promise<CaregiverLinkRecord> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanActor = requireIdentifier(actorId, 'actorId');
    const resolvedNow = this.resolveNowMs(nowMs);
    if (!isPlainRecord(input)) {
      throw new BadRequestException('Caregiver link payload must be a JSON object');
    }

    const primaryContactId = requireIdentifier(
      input.primaryContactId,
      'primaryContactId',
    );
    const relatedContactId = requireIdentifier(
      input.relatedContactId,
      'relatedContactId',
    );
    if (primaryContactId === relatedContactId) {
      throw new BadRequestException(
        'primaryContactId and relatedContactId cannot be the same contact',
      );
    }
    if (
      typeof input.relationshipType !== 'string' ||
      !VALID_RELATIONSHIP_TYPES.has(input.relationshipType)
    ) {
      throw new BadRequestException('relationshipType is invalid');
    }
    if (
      typeof input.canCoDecide !== 'boolean' ||
      typeof input.canReceiveClinicalUpdates !== 'boolean' ||
      typeof input.canPayInvoices !== 'boolean'
    ) {
      throw new BadRequestException(
        'canCoDecide, canReceiveClinicalUpdates, and canPayInvoices must be booleans',
      );
    }

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
      }
      const privacyPolicy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        cleanBusinessId,
        business.metaData,
      );
      const store = parseStore(business.metaData, cleanBusinessId);

      if (store.caregiverLinks.length >= MAX_CAREGIVER_LINKS) {
        throw new BadRequestException(
          `Maximum stored caregiver links (${MAX_CAREGIVER_LINKS}) reached`,
        );
      }

      const duplicate = store.caregiverLinks.some(
        (l) =>
          l.status === 'ACTIVE' &&
          l.primaryContactId === primaryContactId &&
          l.relatedContactId === relatedContactId,
      );
      if (duplicate) {
        throw new ConflictException(
          'An active caregiver relationship already exists between these contacts',
        );
      }

      let consentVerifiedId: string | null = null;
      if (
        (input.canReceiveClinicalUpdates || input.canCoDecide) &&
        privacyPolicy.privacyTier === 'HEALTHCARE_STRICT'
      ) {
        consentVerifiedId = findActiveConsentId(
          privacyPolicy,
          primaryContactId,
          'caregiver_communication',
          resolvedNow,
        );
        if (!consentVerifiedId) {
          throw new ForbiddenException({
            code: 'CONSENT_REQUIRED',
            message:
              'Active non-revoked caregiver_communication consent is required under HEALTHCARE_STRICT before granting co-decision or clinical update authority',
          });
        }
      }

      const nowIso = new Date(resolvedNow).toISOString();
      const record: CaregiverLinkRecord = {
        id: `cgl_${randomUUID()}`,
        businessId: cleanBusinessId,
        primaryContactId,
        relatedContactId,
        relationshipType: input.relationshipType,
        canCoDecide: input.canCoDecide,
        canReceiveClinicalUpdates: input.canReceiveClinicalUpdates,
        canPayInvoices: input.canPayInvoices,
        consentVerifiedId,
        status: 'ACTIVE',
        revocationReason: null,
        revokedAt: null,
        revokedBy: null,
        createdAt: nowIso,
        createdBy: cleanActor,
        updatedAt: nowIso,
      };

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            relationshipCrmStore: {
              ...store,
              caregiverLinks: [...store.caregiverLinks, record],
            },
          } as never,
        },
      });

      return record;
    });
  }

  async revokeCaregiverRelationship(
    businessId: string,
    actorId: string,
    linkId: string,
    reason: string,
    nowMs?: number,
  ): Promise<CaregiverLinkRecord> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanActor = requireIdentifier(actorId, 'actorId');
    const cleanLinkId = requireIdentifier(linkId, 'linkId');
    const cleanReason = requireCleanText(reason, 'reason', 3, 500);
    const resolvedNow = this.resolveNowMs(nowMs);

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
      }
      const privacyPolicy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        cleanBusinessId,
        business.metaData,
      );
      const store = parseStore(business.metaData, cleanBusinessId);
      const idx = store.caregiverLinks.findIndex((l) => l.id === cleanLinkId);
      if (idx === -1) {
        throw new NotFoundException(`Caregiver link "${cleanLinkId}" not found`);
      }
      const current = store.caregiverLinks[idx];
      if (current.status === 'REVOKED') {
        throw new ConflictException(`Caregiver link "${cleanLinkId}" is already REVOKED`);
      }

      const nowIso = new Date(resolvedNow).toISOString();
      const updated: CaregiverLinkRecord = {
        ...current,
        status: 'REVOKED',
        revocationReason: cleanReason,
        revokedAt: nowIso,
        revokedBy: cleanActor,
        updatedAt: nowIso,
      };

      const nextLinks = [...store.caregiverLinks];
      nextLinks[idx] = updated;
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            relationshipCrmStore: {
              ...store,
              caregiverLinks: nextLinks,
            },
          } as never,
        },
      });

      return shouldScrubPrivacy(privacyPolicy)
        ? scrubCaregiverLinkForPrivacy(updated)
        : updated;
    });
  }

  async upsertB2bAccountProfile(
    businessId: string,
    actorId: string,
    input: UpsertB2bAccountProfileInput,
    nowMs?: number,
  ): Promise<B2bAccountProfileRecord> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanActor = requireIdentifier(actorId, 'actorId');
    const resolvedNow = this.resolveNowMs(nowMs);
    if (!isPlainRecord(input)) {
      throw new BadRequestException('B2B profile payload must be a JSON object');
    }

    const contactId = requireIdentifier(input.contactId, 'contactId');
    if (typeof input.tier !== 'string' || !VALID_B2B_TIERS.has(input.tier)) {
      throw new BadRequestException('tier is invalid');
    }
    const { discountPercent } = parseDiscountToBps(input.discountPercent);
    if (
      typeof input.creditLimitCents !== 'number' ||
      !Number.isSafeInteger(input.creditLimitCents) ||
      input.creditLimitCents < 0 ||
      input.creditLimitCents > MAX_CREDIT_LIMIT_CENTS
    ) {
      throw new BadRequestException(
        `creditLimitCents must be an integer between 0 and ${MAX_CREDIT_LIMIT_CENTS}`,
      );
    }
    if (
      typeof input.paymentTermsDays !== 'number' ||
      !VALID_PAYMENT_TERMS_DAYS.has(input.paymentTermsDays)
    ) {
      throw new BadRequestException(
        'paymentTermsDays must be one of 0, 7, 15, 30, 45, 60, or 90',
      );
    }
    const taxExemptRef = optionalIdentifier(input.taxExemptRef, 'taxExemptRef', 80);

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
      }
      const store = parseStore(business.metaData, cleanBusinessId);
      const existingIdx = store.b2bProfiles.findIndex(
        (p) => p.contactId === contactId,
      );
      if (existingIdx === -1 && store.b2bProfiles.length >= MAX_B2B_PROFILES) {
        throw new BadRequestException(
          `Maximum stored B2B account profiles (${MAX_B2B_PROFILES}) reached`,
        );
      }

      const nowIso = new Date(resolvedNow).toISOString();
      const record: B2bAccountProfileRecord = {
        contactId,
        businessId: cleanBusinessId,
        tier: input.tier,
        discountPercent,
        creditLimitCents: input.creditLimitCents,
        paymentTermsDays: input.paymentTermsDays,
        taxExemptRef,
        updatedAt: nowIso,
        updatedBy: cleanActor,
      };

      const nextProfiles = [...store.b2bProfiles];
      if (existingIdx === -1) nextProfiles.push(record);
      else nextProfiles[existingIdx] = record;

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            relationshipCrmStore: {
              ...store,
              b2bProfiles: nextProfiles,
            },
          } as never,
        },
      });

      return record;
    });
  }

  async evaluateB2bPricing(
    businessId: string,
    contactId: string,
    subtotalCents: number,
  ): Promise<B2bPricingEvaluation> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanContactId = requireIdentifier(contactId, 'contactId');
    if (
      typeof subtotalCents !== 'number' ||
      !Number.isSafeInteger(subtotalCents) ||
      subtotalCents < 0 ||
      subtotalCents > MAX_SUBTOTAL_CENTS
    ) {
      throw new BadRequestException(
        `subtotalCents must be an integer between 0 and ${MAX_SUBTOTAL_CENTS}`,
      );
    }

    const business = await this.prisma.client.business.findUnique({
      where: { id: cleanBusinessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
    }
    const store = parseStore(business.metaData, cleanBusinessId);
    const profile = store.b2bProfiles.find((p) => p.contactId === cleanContactId);

    const tier: B2bAccountTier = profile?.tier ?? 'RETAIL';
    const { discountPercent, discountBps } = parseDiscountToBps(
      profile?.discountPercent ?? 0,
    );
    const creditLimitCents = profile?.creditLimitCents ?? 0;
    const paymentTermsDays = profile?.paymentTermsDays ?? 0;

    // Exact integer basis-point arithmetic (zero IEEE-754 float drift; max 1e10 * 5000 = 5e13 < MAX_SAFE_INTEGER)
    const discountCents = Math.floor((subtotalCents * discountBps + 5_000) / 10_000);
    const netTotalCents = subtotalCents - discountCents;
    const exceedsCreditLimit =
      profile !== undefined &&
      (creditLimitCents > 0 || paymentTermsDays > 0) &&
      netTotalCents > creditLimitCents;

    const approvalReasons: string[] = [];
    if (exceedsCreditLimit) {
      approvalReasons.push(
        `Net order total (${netTotalCents}c) exceeds account credit limit (${creditLimitCents}c)`,
      );
    }
    if (subtotalCents > 0 && discountBps >= APPROVAL_DISCOUNT_THRESHOLD_BPS) {
      approvalReasons.push(
        `Wholesale discount (${discountPercent}%) meets/exceeds ${APPROVAL_DISCOUNT_THRESHOLD_PERCENT}% approval threshold`,
      );
    }

    return {
      businessId: cleanBusinessId,
      contactId: cleanContactId,
      tier,
      subtotalCents,
      discountPercent,
      discountCents,
      netTotalCents,
      creditLimitCents,
      paymentTermsDays,
      exceedsCreditLimit,
      requiresApproval: approvalReasons.length > 0,
      approvalReasons,
    };
  }

  async listReferrals(businessId: string): Promise<InterEntityReferralRecord[]> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const business = await this.prisma.client.business.findUnique({
      where: { id: cleanBusinessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
    }
    const privacyPolicy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
      cleanBusinessId,
      business.metaData,
    );
    const store = parseStore(business.metaData, cleanBusinessId);
    const sorted = [...store.referrals].sort((a, b) => compareAscii(a.id, b.id));
    if (shouldScrubPrivacy(privacyPolicy)) {
      return sorted.map((r) => scrubReferralForPrivacy(r));
    }
    return sorted;
  }

  async createInterEntityReferral(
    businessId: string,
    actorId: string,
    input: CreateInterEntityReferralInput,
    nowMs?: number,
  ): Promise<InterEntityReferralRecord> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanActor = requireIdentifier(actorId, 'actorId');
    const resolvedNow = this.resolveNowMs(nowMs);
    if (!isPlainRecord(input)) {
      throw new BadRequestException('Referral payload must be a JSON object');
    }

    const subjectContactId = requireIdentifier(
      input.subjectContactId,
      'subjectContactId',
    );
    const targetBusinessId = requireIdentifier(
      input.targetBusinessId,
      'targetBusinessId',
    );
    if (targetBusinessId === cleanBusinessId) {
      throw new BadRequestException(
        'targetBusinessId cannot equal source businessId',
      );
    }
    const targetBusinessName = requireCleanText(
      input.targetBusinessName,
      'targetBusinessName',
      2,
      160,
    );
    const referralReason = requireCleanText(
      input.referralReason,
      'referralReason',
      5,
      1000,
    );
    const clinicalSummary = optionalCleanText(
      input.clinicalSummary,
      'clinicalSummary',
      2000,
    );

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
      }
      // Atomic in-transaction kill-switch + inter_entity_referral consent gate (zero TOCTOU)
      const privacyPolicy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        cleanBusinessId,
        business.metaData,
      );
      this.assertReferralNotKillSwitched(privacyPolicy);

      const store = parseStore(business.metaData, cleanBusinessId);
      if (store.referrals.length >= MAX_REFERRALS) {
        throw new BadRequestException(
          `Maximum stored inter-entity referrals (${MAX_REFERRALS}) reached`,
        );
      }

      const duplicateActive = store.referrals.some(
        (r) =>
          (r.status === 'REFERRED' || r.status === 'ACCEPTED') &&
          r.subjectContactId === subjectContactId &&
          r.targetBusinessId === targetBusinessId,
      );
      if (duplicateActive) {
        throw new ConflictException(
          'An active inter-entity referral already exists for this subject and target entity',
        );
      }

      let consentVerifiedId: string | null = null;
      if (
        privacyPolicy.privacyTier === 'HEALTHCARE_STRICT' ||
        privacyPolicy.requireConsentForReferral
      ) {
        consentVerifiedId = findActiveConsentId(
          privacyPolicy,
          subjectContactId,
          'inter_entity_referral',
          resolvedNow,
        );
        if (!consentVerifiedId) {
          throw new ForbiddenException({
            code: 'CONSENT_REQUIRED',
            message:
              'Active non-revoked inter_entity_referral consent is required before referring a subject across entities',
          });
        }
      }

      const nowIso = new Date(resolvedNow).toISOString();
      const record: InterEntityReferralRecord = {
        id: `ref_${randomUUID()}`,
        sourceBusinessId: cleanBusinessId,
        subjectContactId,
        targetBusinessId,
        targetBusinessName,
        referralReason,
        clinicalSummary,
        consentVerifiedId,
        status: 'REFERRED',
        statusNotes: null,
        createdAt: nowIso,
        createdBy: cleanActor,
        updatedAt: nowIso,
        updatedBy: cleanActor,
      };

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            relationshipCrmStore: {
              ...store,
              referrals: [...store.referrals, record],
            },
          } as never,
        },
      });

      return shouldScrubPrivacy(privacyPolicy)
        ? scrubReferralForPrivacy(record)
        : record;
    });
  }

  async updateReferralStatus(
    businessId: string,
    actorId: string,
    referralId: string,
    nextStatus: InterEntityReferralStatus,
    notes?: string,
    nowMs?: number,
  ): Promise<InterEntityReferralRecord> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanActor = requireIdentifier(actorId, 'actorId');
    const cleanReferralId = requireIdentifier(referralId, 'referralId');
    const resolvedNow = this.resolveNowMs(nowMs);
    if (
      typeof nextStatus !== 'string' ||
      !VALID_REFERRAL_STATUSES.has(nextStatus)
    ) {
      throw new BadRequestException('nextStatus is invalid');
    }
    const cleanNotes = optionalCleanText(notes, 'notes', 1000);

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
      }
      const privacyPolicy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        cleanBusinessId,
        business.metaData,
      );
      this.assertReferralNotKillSwitched(privacyPolicy);

      const store = parseStore(business.metaData, cleanBusinessId);
      const idx = store.referrals.findIndex((r) => r.id === cleanReferralId);
      if (idx === -1) {
        throw new NotFoundException(`Referral "${cleanReferralId}" not found`);
      }
      const current = store.referrals[idx];
      if (current.status === 'COMPLETED' || current.status === 'DECLINED') {
        throw new ConflictException(
          `Referral "${cleanReferralId}" is already in terminal status "${current.status}"`,
        );
      }

      const allowedNext: ReadonlySet<InterEntityReferralStatus> =
        current.status === 'REFERRED'
          ? new Set<InterEntityReferralStatus>(['ACCEPTED', 'DECLINED'])
          : new Set<InterEntityReferralStatus>(['COMPLETED', 'DECLINED']);

      if (!allowedNext.has(nextStatus)) {
        throw new BadRequestException(
          `Invalid referral transition "${current.status}" -> "${nextStatus}"`,
        );
      }

      let consentVerifiedId = current.consentVerifiedId;
      if (
        (nextStatus === 'ACCEPTED' || nextStatus === 'COMPLETED') &&
        (privacyPolicy.privacyTier === 'HEALTHCARE_STRICT' ||
          privacyPolicy.requireConsentForReferral)
      ) {
        const activeConsentId = findActiveConsentId(
          privacyPolicy,
          current.subjectContactId,
          'inter_entity_referral',
          resolvedNow,
        );
        if (!activeConsentId) {
          throw new ForbiddenException({
            code: 'CONSENT_REQUIRED',
            message:
              'Active non-revoked inter_entity_referral consent is required to advance this referral',
          });
        }
        consentVerifiedId = activeConsentId;
      }

      const nowIso = new Date(resolvedNow).toISOString();
      const updated: InterEntityReferralRecord = {
        ...current,
        consentVerifiedId,
        status: nextStatus,
        statusNotes: cleanNotes ?? current.statusNotes,
        updatedAt: nowIso,
        updatedBy: cleanActor,
      };

      const nextReferrals = [...store.referrals];
      nextReferrals[idx] = updated;
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            relationshipCrmStore: {
              ...store,
              referrals: nextReferrals,
            },
          } as never,
        },
      });

      return shouldScrubPrivacy(privacyPolicy)
        ? scrubReferralForPrivacy(updated)
        : updated;
    });
  }
}
