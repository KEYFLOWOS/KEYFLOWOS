import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import {
  MODULE_SCOPE_KEY,
  ModuleScopeGuard,
} from '../../core/auth/module-scope.guard';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { HealthcarePrivacyService } from './healthcare-privacy.service';
import { RelationshipCrmService } from './relationship-crm.service';
import { RelationshipCrmController } from './relationship-crm.controller';

function makeMockEmitter() {
  return { emit: vi.fn() } as never;
}

function makeMockPrisma(initialMeta: unknown = {}) {
  const state = {
    metaData: initialMeta,
    lockedIds: [] as string[],
  };

  const tx = {
    $queryRaw: vi.fn(async (...args: unknown[]) => {
      const id = args.find((a) => typeof a === 'string') as string | undefined;
      state.lockedIds.push(id ?? 'biz-1');
      return [{ id: id ?? 'biz-1', metaData: state.metaData }];
    }),
    business: {
      findFirst: vi.fn(async () => ({ id: 'biz-1', metaData: state.metaData })),
      findUnique: vi.fn(async () => ({ id: 'biz-1', metaData: state.metaData })),
      update: vi.fn(async (args: { data: { metaData: unknown } }) => {
        state.metaData = args.data.metaData;
        return { id: 'biz-1', metaData: state.metaData };
      }),
    },
  };

  const client = {
    business: {
      findUnique: vi.fn(async () => ({ id: 'biz-1', metaData: state.metaData })),
    },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };

  return { prisma: { client } as never, state };
}

describe('S2-E8 RelationshipCrmService & RelationshipCrmController', () => {
  const NOW = Date.parse('2026-11-30T12:00:00.000Z');

  it('links household/caregiver co-decision contacts, enforces caregiver_communication consent under HEALTHCARE_STRICT, and supports revocation', async () => {
    const { prisma, state } = makeMockPrisma({
      healthcarePrivacy: {
        version: 1,
        privacyTier: 'HEALTHCARE_STRICT',
        stripPhiFromExecutiveAggregates: true,
        blockAutonomousClinicalDiagnosis: true,
        blockAutonomousPrescribing: true,
        requireConsentForReferral: true,
        killSwitch: {
          active: false,
          activatedAt: null,
          activatedBy: null,
          reason: null,
          haltedFlows: [],
        },
        consents: [],
      },
    });
    const privacy = new HealthcarePrivacyService(prisma, makeMockEmitter());
    const service = new RelationshipCrmService(prisma, privacy);

    // Self-link -> refused
    await expect(
      service.linkCaregiverRelationship('biz-chs', 'user-1', {
        primaryContactId: 'pat_1',
        relatedContactId: 'pat_1',
        relationshipType: 'CAREGIVER',
        canCoDecide: true,
        canReceiveClinicalUpdates: false,
        canPayInvoices: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Under HEALTHCARE_STRICT, canReceiveClinicalUpdates=true without active caregiver_communication consent -> ForbiddenException!
    await expect(
      service.linkCaregiverRelationship(
        'biz-chs',
        'user-1',
        {
          primaryContactId: 'pat_1',
          relatedContactId: 'daughter_1',
          relationshipType: 'ADULT_CHILD',
          canCoDecide: true,
          canReceiveClinicalUpdates: true,
          canPayInvoices: true,
        },
        NOW,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Grant active caregiver_communication consent -> link succeeds under lockBusinessMeta
    (state.metaData as { healthcarePrivacy: { consents: Record<string, unknown>[] } }).healthcarePrivacy.consents.push({
      id: 'con_1',
      subjectId: 'pat_1',
      scope: 'caregiver_communication',
      status: 'GRANTED',
      grantedBy: 'user-1',
      grantedAt: '2026-11-01T00:00:00.000Z',
      expiresAt: '2027-11-01T00:00:00.000Z',
      revokedAt: null,
      revokedBy: null,
      revocationReason: null,
      witnessRef: null,
    });

    const link = await service.linkCaregiverRelationship(
      'biz-chs',
      'user-1',
      {
        primaryContactId: 'pat_1',
        relatedContactId: 'daughter_1',
        relationshipType: 'ADULT_CHILD',
        canCoDecide: true,
        canReceiveClinicalUpdates: true,
        canPayInvoices: true,
      },
      NOW,
    );
    expect(link.status).toBe('ACTIVE');
    expect(state.lockedIds.length).toBeGreaterThan(0);

    // Duplicate active link -> ConflictException
    await expect(
      service.linkCaregiverRelationship(
        'biz-chs',
        'user-1',
        {
          primaryContactId: 'pat_1',
          relatedContactId: 'daughter_1',
          relationshipType: 'CAREGIVER',
          canCoDecide: true,
          canReceiveClinicalUpdates: false,
          canPayInvoices: false,
        },
        NOW,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    // Revoke -> double revoke throws ConflictException
    const revoked = await service.revokeCaregiverRelationship(
      'biz-chs',
      'user-1',
      link.id,
      'Patient requested removal',
    );
    expect(revoked.status).toBe('REVOKED');
    await expect(
      service.revokeCaregiverRelationship('biz-chs', 'user-1', link.id, 'Again'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('persists Wholesale/B2B tier profiles and computes integer-cent pricing & credit-limit approval triggers', async () => {
    const { prisma } = makeMockPrisma({});
    const privacy = new HealthcarePrivacyService(prisma, makeMockEmitter());
    const service = new RelationshipCrmService(prisma, privacy);

    // Invalid discount (> 50%) or non-standard paymentTermsDays -> refused
    await expect(
      service.upsertB2bAccountProfile('biz-hvac', 'user-1', {
        contactId: 'acct_hotel',
        tier: 'WHOLESALE',
        discountPercent: 60,
        creditLimitCents: 5_000_000,
        paymentTermsDays: 30,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    const profile = await service.upsertB2bAccountProfile('biz-hvac', 'user-1', {
      contactId: 'acct_hotel',
      tier: 'WHOLESALE',
      discountPercent: 15,
      creditLimitCents: 500_000, // $5,000.00
      paymentTermsDays: 30,
      taxExemptRef: 'VAT-EXEMPT-991',
    });
    expect(profile.tier).toBe('WHOLESALE');

    // Within credit limit ($4,000 subtotal -> 15% discount = $600 -> $3,400 net)
    const okQuote = await service.evaluateB2bPricing('biz-hvac', 'acct_hotel', 400_000);
    expect(okQuote.discountCents).toBe(60_000);
    expect(okQuote.netTotalCents).toBe(340_000);
    expect(okQuote.exceedsCreditLimit).toBe(false);
    expect(okQuote.requiresApproval).toBe(false);

    // Exceeds credit limit ($10,000 subtotal -> $8,500 net > $5,000 limit)
    const overLimit = await service.evaluateB2bPricing('biz-hvac', 'acct_hotel', 1_000_000);
    expect(overLimit.netTotalCents).toBe(850_000);
    expect(overLimit.exceedsCreditLimit).toBe(true);
    expect(overLimit.requiresApproval).toBe(true);
  });

  it('enforces atomic inter_entity_referral consent and external_referral kill-switch for Med Domain <-> CHS referrals + monotonic status transitions', async () => {
    const { prisma, state } = makeMockPrisma({
      healthcarePrivacy: {
        version: 1,
        privacyTier: 'HEALTHCARE_STRICT',
        stripPhiFromExecutiveAggregates: true,
        blockAutonomousClinicalDiagnosis: true,
        blockAutonomousPrescribing: true,
        requireConsentForReferral: true,
        killSwitch: {
          active: true,
          activatedAt: '2026-11-30T00:00:00.000Z',
          activatedBy: 'cmo-1',
          reason: 'Referral audit hold',
          haltedFlows: ['external_referral'],
        },
        consents: [
          {
            id: 'con_ref_expired',
            subjectId: 'pat_9',
            scope: 'inter_entity_referral',
            status: 'GRANTED',
            grantedBy: 'user-1',
            grantedAt: '2025-01-01T00:00:00.000Z',
            expiresAt: '2026-01-01T00:00:00.000Z', // expired!
            revokedAt: null,
            revokedBy: null,
            revocationReason: null,
            witnessRef: null,
          },
        ],
      },
    });
    const privacy = new HealthcarePrivacyService(prisma, makeMockEmitter());
    const service = new RelationshipCrmService(prisma, privacy);

    // Kill-switch active -> ServiceUnavailableException
    await expect(
      service.createInterEntityReferral(
        'biz-med',
        'user-1',
        {
          subjectContactId: 'pat_9',
          targetBusinessId: 'biz-chs',
          targetBusinessName: 'Caribbean Hearing Solutions',
          referralReason: 'Audiology hearing screening referral',
        },
        NOW,
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    // Lift kill-switch -> expired consent still refused with ForbiddenException!
    (state.metaData as { healthcarePrivacy: { killSwitch: { active: boolean } } }).healthcarePrivacy.killSwitch.active =
      false;
    await expect(
      service.createInterEntityReferral(
        'biz-med',
        'user-1',
        {
          subjectContactId: 'pat_9',
          targetBusinessId: 'biz-chs',
          targetBusinessName: 'Caribbean Hearing Solutions',
          referralReason: 'Audiology hearing screening referral',
        },
        NOW,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Self-referral -> BadRequestException
    await expect(
      service.createInterEntityReferral(
        'biz-med',
        'user-1',
        {
          subjectContactId: 'pat_9',
          targetBusinessId: 'biz-med',
          targetBusinessName: 'Self',
          referralReason: 'Invalid self referral',
        },
        NOW,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Grant active non-expired inter_entity_referral consent -> referral succeeds
    (state.metaData as { healthcarePrivacy: { consents: Record<string, unknown>[] } }).healthcarePrivacy.consents.push({
      id: 'con_ref_valid',
      subjectId: 'pat_9',
      scope: 'inter_entity_referral',
      status: 'GRANTED',
      grantedBy: 'user-1',
      grantedAt: '2026-11-29T00:00:00.000Z',
      expiresAt: '2027-11-29T00:00:00.000Z',
      revokedAt: null,
      revokedBy: null,
      revocationReason: null,
      witnessRef: 'signed-form-88',
    });

    const ref = await service.createInterEntityReferral(
      'biz-med',
      'user-1',
      {
        subjectContactId: 'pat_9',
        targetBusinessId: 'biz-chs',
        targetBusinessName: 'Caribbean Hearing Solutions',
        referralReason: 'Audiology hearing screening referral',
      },
      NOW,
    );
    expect(ref.status).toBe('REFERRED');
    expect(ref.consentVerifiedId).toBe('con_ref_valid');

    // Monotonic transitions: REFERRED -> ACCEPTED -> COMPLETED; terminal state immutable!
    await expect(
      service.updateReferralStatus('biz-med', 'user-1', ref.id, 'COMPLETED'),
    ).rejects.toBeInstanceOf(BadRequestException);

    const accepted = await service.updateReferralStatus(
      'biz-med',
      'user-1',
      ref.id,
      'ACCEPTED',
    );
    expect(accepted.status).toBe('ACCEPTED');

    const completed = await service.updateReferralStatus(
      'biz-med',
      'user-1',
      ref.id,
      'COMPLETED',
      'Hearing screening booked and completed',
    );
    expect(completed.status).toBe('COMPLETED');

    await expect(
      service.updateReferralStatus('biz-med', 'user-1', ref.id, 'DECLINED'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('fails closed on corrupted Business.metaData and guards all RelationshipCrmController routes', async () => {
    const { prisma } = makeMockPrisma({
      relationshipCrmStore: { version: 99 },
    });
    const privacy = new HealthcarePrivacyService(prisma, makeMockEmitter());
    const service = new RelationshipCrmService(prisma, privacy);

    await expect(service.listCaregiverLinks('biz-1')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );

    const guards = Reflect.getMetadata(GUARDS_METADATA, RelationshipCrmController);
    expect(guards).toEqual([
      AuthGuard,
      BusinessGuard,
      ModuleScopeGuard,
      RateLimitGuard,
    ]);

    const proto = RelationshipCrmController.prototype as unknown as Record<
      string,
      unknown
    >;
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.listCaregiverLinks as object),
    ).toEqual({ module: 'crm', minLevel: 'read' });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.evaluateB2bPricing as object),
    ).toEqual({ module: 'crm', minLevel: 'read' });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.listReferrals as object),
    ).toEqual({ module: 'crm', minLevel: 'read' });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.linkCaregiver as object),
    ).toEqual({ module: 'crm', minLevel: 'write' });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.revokeCaregiver as object),
    ).toEqual({ module: 'crm', minLevel: 'write' });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.upsertB2bProfile as object),
    ).toEqual({ module: 'crm', minLevel: 'write' });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.createReferral as object),
    ).toEqual({ module: 'crm', minLevel: 'write' });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.updateReferralStatus as object),
    ).toEqual({ module: 'crm', minLevel: 'write' });

    const controller = new RelationshipCrmController({} as RelationshipCrmService);
    await expect(
      controller.linkCaregiver('biz-1', {}, undefined as never),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
