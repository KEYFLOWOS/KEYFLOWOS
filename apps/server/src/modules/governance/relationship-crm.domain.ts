import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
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

export const MAX_CAREGIVER_LINKS = 1000;
export const MAX_B2B_PROFILES = 1000;
export const MAX_REFERRALS = 1000;
export const MAX_DISCOUNT_PERCENT = 50;
export const MAX_DISCOUNT_BPS = MAX_DISCOUNT_PERCENT * 100; // 5000 bps = 50.00%
export const APPROVAL_DISCOUNT_THRESHOLD_BPS = 2500; // 25.00%
export const APPROVAL_DISCOUNT_THRESHOLD_PERCENT = 25;
export const MAX_CREDIT_LIMIT_CENTS = 10_000_000_000; // $100M in cents
export const MAX_SUBTOTAL_CENTS = 10_000_000_000;

export const FORBIDDEN_RECORD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export const INVISIBLE_FORMAT_RE = /[\p{Cf}\u034F\uFE00-\uFE0F]/u;
export const INVISIBLE_FORMAT_GLOBAL_RE = /[\p{Cf}\u034F\uFE00-\uFE0F]/gu;
export const INLINE_EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
export const INLINE_SSN_RE = /\b\d{3}[-\s]?\d{2}[-\s]?\d{4}\b/g;
export const INLINE_PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b/g;
export const INLINE_MRN_RE = /\b(?:MRN|PATIENT[\s_-]?ID|MED[\s_-]?REC)\s*[:#-]?\s*[A-Z0-9-]{4,24}\b/gi;
export const INLINE_DOB_RE = /\b(?:DOB|DATE\s+OF\s+BIRTH)\s*[:#-]?\s*\d{1,4}[/-]\d{1,2}[/-]\d{1,4}\b/gi;

export const VALID_RELATIONSHIP_TYPES = new Set<CaregiverRelationshipType>([
  'SPOUSE',
  'ADULT_CHILD',
  'CAREGIVER',
  'LEGAL_GUARDIAN',
  'POWER_OF_ATTORNEY',
  'BILLING_SPONSOR',
]);
export const VALID_LINK_STATUSES = new Set<CaregiverLinkStatus>(['ACTIVE', 'REVOKED']);
export const VALID_B2B_TIERS = new Set<B2bAccountTier>([
  'RETAIL',
  'CONTRACTOR',
  'WHOLESALE',
  'ENTERPRISE',
  'VIP_PARTNER',
]);
export const VALID_PAYMENT_TERMS_DAYS = new Set([0, 7, 15, 30, 45, 60, 90]);
export const VALID_REFERRAL_STATUSES = new Set<InterEntityReferralStatus>([
  'REFERRED',
  'ACCEPTED',
  'DECLINED',
  'COMPLETED',
]);

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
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

export function hasControlChar(value: string, allowNewlines: boolean): boolean {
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

export function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function scrubInlinePhiText(raw: string | null): string | null {
  if (raw === null) return null;
  const normalized = raw.normalize('NFKC').replace(INVISIBLE_FORMAT_GLOBAL_RE, '');
  return normalized
    .replace(INLINE_EMAIL_RE, '[REDACTED_EMAIL]')
    .replace(INLINE_MRN_RE, '[REDACTED_MRN]')
    .replace(INLINE_DOB_RE, '[REDACTED_DOB]')
    .replace(INLINE_SSN_RE, '[REDACTED_SSN]')
    .replace(INLINE_PHONE_RE, '[REDACTED_PHONE]');
}

export function scrubReferralForPrivacy(
  record: InterEntityReferralRecord,
): InterEntityReferralRecord {
  return {
    ...record,
    referralReason: scrubInlinePhiText(record.referralReason) ?? '',
    clinicalSummary: record.clinicalSummary !== null ? '[REDACTED_PHI]' : null,
    statusNotes: scrubInlinePhiText(record.statusNotes),
  };
}

export function scrubCaregiverLinkForPrivacy(
  record: CaregiverLinkRecord,
): CaregiverLinkRecord {
  return {
    ...record,
    revocationReason: scrubInlinePhiText(record.revocationReason),
  };
}

export function parseDiscountToBps(raw: unknown): { discountPercent: number; discountBps: number } {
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

export function requireIdentifier(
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

export function optionalIdentifier(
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

export function requireCleanText(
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

export function optionalCleanText(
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

export function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

export function isNullableString(v: unknown): v is string | null {
  return v === null || typeof v === 'string';
}

export function parseStore(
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

export function findActiveConsentId(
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

export function shouldScrubPrivacy(policy: HealthcarePrivacyPolicy): boolean {
  return (
    policy.privacyTier === 'HEALTHCARE_STRICT' ||
    policy.stripPhiFromExecutiveAggregates
  );
}

