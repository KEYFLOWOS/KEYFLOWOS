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
const APPROVAL_DISCOUNT_THRESHOLD_PERCENT = 25;
const MAX_CREDIT_LIMIT_CENTS = 10_000_000_000; // $100M in cents
const MAX_SUBTOTAL_CENTS = 10_000_000_000;

const VALID_RELATIONSHIP_TYPES = new Set<CaregiverRelationshipType>([
  'SPOUSE',
  'ADULT_CHILD',
  'CAREGIVER',
  'LEGAL_GUARDIAN',
  'POWER_OF_ATTORNEY',
  'BILLING_SPONSOR',
]);
const VALID_LINK_STATUSES = new Set(['ACTIVE', 'REVOKED']);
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
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasControlChar(value: string, allowNewlines: boolean): boolean {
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

function parseStore(rawMeta: unknown): RelationshipCrmStore {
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
    !Array.isArray(raw.referrals)
  ) {
    throw new ServiceUnavailableException(
      'Stored relationshipCrmStore is corrupted; refusing fail-open fallback',
    );
  }

  for (const link of raw.caregiverLinks) {
    if (
      !isPlainRecord(link) ||
      typeof link.id !== 'string' ||
      typeof link.primaryContactId !== 'string' ||
      typeof link.relatedContactId !== 'string' ||
      typeof link.relationshipType !== 'string' ||
      !VALID_RELATIONSHIP_TYPES.has(link.relationshipType as CaregiverRelationshipType) ||
      typeof link.status !== 'string' ||
      !VALID_LINK_STATUSES.has(link.status)
    ) {
      throw new ServiceUnavailableException(
        'Stored relationshipCrmStore.caregiverLinks contains a corrupted record',
      );
    }
  }

  for (const profile of raw.b2bProfiles) {
    if (
      !isPlainRecord(profile) ||
      typeof profile.contactId !== 'string' ||
      typeof profile.tier !== 'string' ||
      !VALID_B2B_TIERS.has(profile.tier as B2bAccountTier) ||
      typeof profile.discountPercent !== 'number' ||
      !Number.isFinite(profile.discountPercent) ||
      profile.discountPercent < 0 ||
      profile.discountPercent > MAX_DISCOUNT_PERCENT ||
      typeof profile.creditLimitCents !== 'number' ||
      !Number.isSafeInteger(profile.creditLimitCents) ||
      profile.creditLimitCents < 0
    ) {
      throw new ServiceUnavailableException(
        'Stored relationshipCrmStore.b2bProfiles contains a corrupted record',
      );
    }
  }

  for (const ref of raw.referrals) {
    if (
      !isPlainRecord(ref) ||
      typeof ref.id !== 'string' ||
      typeof ref.subjectContactId !== 'string' ||
      typeof ref.targetBusinessId !== 'string' ||
      typeof ref.status !== 'string' ||
      !VALID_REFERRAL_STATUSES.has(ref.status as InterEntityReferralStatus)
    ) {
      throw new ServiceUnavailableException(
        'Stored relationshipCrmStore.referrals contains a corrupted record',
      );
    }
  }

  return {
    version: 1,
    caregiverLinks: raw.caregiverLinks as CaregiverLinkRecord[],
    b2bProfiles: raw.b2bProfiles as B2bAccountProfileRecord[],
    referrals: raw.referrals as InterEntityReferralRecord[],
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
      throw new ServiceUnavailableException(
        `Inter-entity referrals halted by active privacy/clinical kill-switch: ${policy.killSwitch.reason ?? 'emergency hold'}`,
      );
    }
  }

  async listCaregiverLinks(
    businessId: string,
    primaryContactId?: string,
  ): Promise<CaregiverLinkRecord[]> {
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business "${businessId}" not found`);
    }
    const store = parseStore(business.metaData);
    const filtered = primaryContactId
      ? store.caregiverLinks.filter((l) => l.primaryContactId === primaryContactId)
      : store.caregiverLinks;
    return [...filtered].sort((a, b) => compareAscii(a.id, b.id));
  }

  async linkCaregiverRelationship(
    businessId: string,
    actorId: string,
    input: LinkCaregiverInput,
    nowMs?: number,
  ): Promise<CaregiverLinkRecord> {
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
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const privacyPolicy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        businessId,
        business.metaData,
      );
      const store = parseStore(business.metaData);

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
        input.canReceiveClinicalUpdates &&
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
              'Active non-revoked caregiver_communication consent is required under HEALTHCARE_STRICT before granting clinical updates',
          });
        }
      }

      const nowIso = new Date(resolvedNow).toISOString();
      const record: CaregiverLinkRecord = {
        id: `cgl_${randomUUID()}`,
        businessId,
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
        where: { id: businessId },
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
  ): Promise<CaregiverLinkRecord> {
    const cleanActor = requireIdentifier(actorId, 'actorId');
    const cleanReason = requireCleanText(reason, 'reason', 3, 500);

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const store = parseStore(business.metaData);
      const idx = store.caregiverLinks.findIndex((l) => l.id === linkId);
      if (idx === -1) {
        throw new NotFoundException(`Caregiver link "${linkId}" not found`);
      }
      const current = store.caregiverLinks[idx];
      if (current.status === 'REVOKED') {
        throw new ConflictException(`Caregiver link "${linkId}" is already REVOKED`);
      }

      const nowIso = new Date().toISOString();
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
        where: { id: businessId },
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

      return updated;
    });
  }

  async upsertB2bAccountProfile(
    businessId: string,
    actorId: string,
    input: UpsertB2bAccountProfileInput,
  ): Promise<B2bAccountProfileRecord> {
    const cleanActor = requireIdentifier(actorId, 'actorId');
    if (!isPlainRecord(input)) {
      throw new BadRequestException('B2B profile payload must be a JSON object');
    }

    const contactId = requireIdentifier(input.contactId, 'contactId');
    if (typeof input.tier !== 'string' || !VALID_B2B_TIERS.has(input.tier)) {
      throw new BadRequestException('tier is invalid');
    }
    if (
      typeof input.discountPercent !== 'number' ||
      !Number.isFinite(input.discountPercent) ||
      input.discountPercent < 0 ||
      input.discountPercent > MAX_DISCOUNT_PERCENT
    ) {
      throw new BadRequestException(
        `discountPercent must be a finite number between 0 and ${MAX_DISCOUNT_PERCENT}`,
      );
    }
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
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const store = parseStore(business.metaData);
      const existingIdx = store.b2bProfiles.findIndex(
        (p) => p.contactId === contactId,
      );
      if (existingIdx === -1 && store.b2bProfiles.length >= MAX_B2B_PROFILES) {
        throw new BadRequestException(
          `Maximum stored B2B account profiles (${MAX_B2B_PROFILES}) reached`,
        );
      }

      const nowIso = new Date().toISOString();
      const record: B2bAccountProfileRecord = {
        contactId,
        businessId,
        tier: input.tier,
        discountPercent: input.discountPercent,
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
        where: { id: businessId },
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
      where: { id: businessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business "${businessId}" not found`);
    }
    const store = parseStore(business.metaData);
    const profile = store.b2bProfiles.find((p) => p.contactId === cleanContactId);

    const tier: B2bAccountTier = profile?.tier ?? 'RETAIL';
    const discountPercent = profile?.discountPercent ?? 0;
    const creditLimitCents = profile?.creditLimitCents ?? 0;
    const paymentTermsDays = profile?.paymentTermsDays ?? 0;

    // Integer-cent arithmetic (no float currency drift)
    const discountCents = Math.round((subtotalCents * discountPercent) / 100);
    const netTotalCents = subtotalCents - discountCents;
    const exceedsCreditLimit =
      profile !== undefined &&
      creditLimitCents > 0 &&
      netTotalCents > creditLimitCents;

    const approvalReasons: string[] = [];
    if (exceedsCreditLimit) {
      approvalReasons.push(
        `Net order total (${netTotalCents}c) exceeds account credit limit (${creditLimitCents}c)`,
      );
    }
    if (discountPercent >= APPROVAL_DISCOUNT_THRESHOLD_PERCENT) {
      approvalReasons.push(
        `Wholesale discount (${discountPercent}%) meets/exceeds ${APPROVAL_DISCOUNT_THRESHOLD_PERCENT}% approval threshold`,
      );
    }

    return {
      businessId,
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
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business "${businessId}" not found`);
    }
    const privacyPolicy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
      businessId,
      business.metaData,
    );
    const store = parseStore(business.metaData);
    const sorted = [...store.referrals].sort((a, b) => compareAscii(a.id, b.id));
    if (
      privacyPolicy.privacyTier === 'HEALTHCARE_STRICT' ||
      privacyPolicy.stripPhiFromExecutiveAggregates
    ) {
      return this.healthcarePrivacy.scrubPhiForExecutiveSurface(
        sorted,
      ) as InterEntityReferralRecord[];
    }
    return sorted;
  }

  async createInterEntityReferral(
    businessId: string,
    actorId: string,
    input: CreateInterEntityReferralInput,
    nowMs?: number,
  ): Promise<InterEntityReferralRecord> {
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
    if (targetBusinessId === businessId) {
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
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      // Atomic in-transaction kill-switch + inter_entity_referral consent gate (zero TOCTOU)
      const privacyPolicy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        businessId,
        business.metaData,
      );
      this.assertReferralNotKillSwitched(privacyPolicy);

      const store = parseStore(business.metaData);
      if (store.referrals.length >= MAX_REFERRALS) {
        throw new BadRequestException(
          `Maximum stored inter-entity referrals (${MAX_REFERRALS}) reached`,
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
        sourceBusinessId: businessId,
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
        where: { id: businessId },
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

      return record;
    });
  }

  async updateReferralStatus(
    businessId: string,
    actorId: string,
    referralId: string,
    nextStatus: InterEntityReferralStatus,
    notes?: string,
  ): Promise<InterEntityReferralRecord> {
    const cleanActor = requireIdentifier(actorId, 'actorId');
    if (
      typeof nextStatus !== 'string' ||
      !VALID_REFERRAL_STATUSES.has(nextStatus)
    ) {
      throw new BadRequestException('nextStatus is invalid');
    }
    const cleanNotes = optionalCleanText(notes, 'notes', 1000);

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const privacyPolicy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        businessId,
        business.metaData,
      );
      this.assertReferralNotKillSwitched(privacyPolicy);

      const store = parseStore(business.metaData);
      const idx = store.referrals.findIndex((r) => r.id === referralId);
      if (idx === -1) {
        throw new NotFoundException(`Referral "${referralId}" not found`);
      }
      const current = store.referrals[idx];
      if (current.status === 'COMPLETED' || current.status === 'DECLINED') {
        throw new ConflictException(
          `Referral "${referralId}" is already in terminal status "${current.status}"`,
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

      const nowIso = new Date().toISOString();
      const updated: InterEntityReferralRecord = {
        ...current,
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
        where: { id: businessId },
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

      return updated;
    });
  }
}
