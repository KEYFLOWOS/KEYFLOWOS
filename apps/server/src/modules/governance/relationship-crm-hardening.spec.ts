import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HealthcarePrivacyService } from './healthcare-privacy.service';
import { RelationshipCrmService } from './relationship-crm.service';
import { RelationshipCrmController } from './relationship-crm.controller';
import { MeetingSecretaryService } from './meeting-secretary.service';
import { MeetingSecretaryController } from './meeting-secretary.controller';
import { sanitizeBusiness } from '../../core/security/sanitize-business';
import { PROFILE_PATCH_RESERVED_META_KEYS } from '../identity/identity.service';

function makeMockEmitter() {
  return { emit: vi.fn() } as never;
}

function makeMockPrisma(initialMeta: unknown = {}, businessId = 'biz-1') {
  const state = {
    metaData: initialMeta,
    lockedIds: [] as string[],
  };

  const tx = {
    $queryRaw: vi.fn(async (...args: unknown[]) => {
      const id = args.find((a) => typeof a === 'string') as string | undefined;
      state.lockedIds.push(id ?? businessId);
      return [{ id: id ?? businessId, metaData: state.metaData }];
    }),
    business: {
      findFirst: vi.fn(async () => ({ id: businessId, metaData: state.metaData })),
      findUnique: vi.fn(async () => ({ id: businessId, metaData: state.metaData })),
      update: vi.fn(async (args: { data: { metaData: unknown } }) => {
        state.metaData = args.data.metaData;
        return { id: businessId, metaData: state.metaData };
      }),
    },
  };

  const client = {
    business: {
      findUnique: vi.fn(async () => ({ id: businessId, metaData: state.metaData })),
    },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };

  return { prisma: { client } as never, state };
}

function makeStrictPolicy(consents: unknown[] = [], killSwitchActive = false) {
  return {
    version: 1,
    privacyTier: 'HEALTHCARE_STRICT',
    stripPhiFromExecutiveAggregates: true,
    blockAutonomousClinicalDiagnosis: true,
    blockAutonomousPrescribing: true,
    requireConsentForReferral: true,
    killSwitch: {
      active: killSwitchActive,
      activatedAt: killSwitchActive ? '2026-11-30T00:00:00.000Z' : null,
      activatedBy: killSwitchActive ? 'cmo-1' : null,
      reason: killSwitchActive ? 'Audit hold' : null,
      haltedFlows: killSwitchActive ? ['external_referral'] : [],
    },
    consents,
  };
}

describe('S2-E8 RelationshipCrmService R1 Security & Correctness Hardening', () => {
  const NOW = Date.parse('2026-11-30T12:00:00.000Z');

  it('blocks canCoDecide=true without active caregiver_communication consent under HEALTHCARE_STRICT and dynamically strips authority when consent is revoked', async () => {
    const { prisma, state } = makeMockPrisma(
      {
        siblingKey: 'preserved',
        healthcarePrivacy: makeStrictPolicy([]),
      },
      'biz-chs',
    );
    const privacy = new HealthcarePrivacyService(prisma, makeMockEmitter());
    const service = new RelationshipCrmService(prisma, privacy);

    // canCoDecide=true with canReceiveClinicalUpdates=false MUST still require caregiver_communication consent
    await expect(
      service.linkCaregiverRelationship(
        'biz-chs',
        'user-1',
        {
          primaryContactId: 'pat_1',
          relatedContactId: 'spouse_1',
          relationshipType: 'SPOUSE',
          canCoDecide: true,
          canReceiveClinicalUpdates: false,
          canPayInvoices: true,
        },
        NOW,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Grant active consent -> link succeeds
    const consent = {
      id: 'con_cg_1',
      subjectId: 'pat_1',
      scope: 'caregiver_communication',
      status: 'GRANTED',
      grantedBy: 'user-1',
      grantedAt: '2026-11-01T00:00:00.000Z',
      expiresAt: '2027-11-01T00:00:00.000Z',
      revokedAt: null as string | null,
      revokedBy: null,
      revocationReason: null,
      witnessRef: null,
    };
    (state.metaData as { healthcarePrivacy: { consents: Array<Record<string, unknown>> } }).healthcarePrivacy.consents.push(consent);

    const created = await service.linkCaregiverRelationship(
      'biz-chs',
      'user-1',
      {
        primaryContactId: 'pat_1',
        relatedContactId: 'spouse_1',
        relationshipType: 'SPOUSE',
        canCoDecide: true,
        canReceiveClinicalUpdates: true,
        canPayInvoices: true,
      },
      NOW,
    );
    expect(created.consentVerifiedId).toBe('con_cg_1');

    // Revoke consent in HealthcarePrivacy -> listCaregiverLinks dynamically strips clinical/co-decision authority!
    (state.metaData as { healthcarePrivacy: { consents: Array<{ revokedAt: string | null }> } }).healthcarePrivacy.consents[0].revokedAt =
      '2026-11-30T11:00:00.000Z';
    const listed = await service.listCaregiverLinks('biz-chs', 'pat_1', 'ACTIVE', NOW);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.canCoDecide).toBe(false);
    expect(listed[0]?.canReceiveClinicalUpdates).toBe(false);
    expect(listed[0]?.consentVerifiedId).toBeNull();
    expect((state.metaData as Record<string, unknown>).siblingKey).toBe('preserved');
  });

  it('redacts clinicalSummary and scrubs inline PHI on referrals, rejects duplicate active referrals, and re-verifies consent on status advancement', async () => {
    const consent = {
      id: 'con_ref_1',
      subjectId: 'pat_42',
      scope: 'inter_entity_referral',
      status: 'GRANTED',
      grantedBy: 'user-1',
      grantedAt: '2026-11-01T00:00:00.000Z',
      expiresAt: '2027-11-01T00:00:00.000Z',
      revokedAt: null as string | null,
      revokedBy: null,
      revocationReason: null,
      witnessRef: null,
    };
    const { prisma, state } = makeMockPrisma(
      { healthcarePrivacy: makeStrictPolicy([consent]) },
      'biz-med',
    );
    const privacy = new HealthcarePrivacyService(prisma, makeMockEmitter());
    const service = new RelationshipCrmService(prisma, privacy);

    const created = await service.createInterEntityReferral(
      'biz-med',
      'user-1',
      {
        subjectContactId: 'pat_42',
        targetBusinessId: 'biz-chs',
        targetBusinessName: 'Caribbean Hearing Solutions',
        referralReason: 'Audiology follow-up for patient@example.com SSN 123-45-6789',
        clinicalSummary: 'Bilateral sensorineural hearing loss 45dB at 4kHz; MRN: CHS-99123',
      },
      NOW,
    );

    // Returned referral under HEALTHCARE_STRICT must redact clinicalSummary and scrub inline email/SSN
    expect(created.clinicalSummary).toBe('[REDACTED_PHI]');
    expect(created.referralReason).not.toContain('patient@example.com');
    expect(created.referralReason).not.toContain('123-45-6789');

    const listed = await service.listReferrals('biz-med');
    expect(listed[0]?.clinicalSummary).toBe('[REDACTED_PHI]');
    expect(listed[0]?.referralReason).not.toContain('patient@example.com');

    // Duplicate active referral for same subject+target rejected with ConflictException
    await expect(
      service.createInterEntityReferral(
        'biz-med',
        'user-1',
        {
          subjectContactId: 'pat_42',
          targetBusinessId: 'biz-chs',
          targetBusinessName: 'Caribbean Hearing Solutions',
          referralReason: 'Duplicate referral submission',
        },
        NOW,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    // Revoke consent mid-flight -> advancing to ACCEPTED MUST fail with ForbiddenException!
    (state.metaData as { healthcarePrivacy: { consents: Array<{ revokedAt: string | null }> } }).healthcarePrivacy.consents[0].revokedAt =
      '2026-11-30T11:30:00.000Z';
    await expect(
      service.updateReferralStatus('biz-med', 'user-1', created.id, 'ACCEPTED', 'Ready', NOW),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // DECLINED remains allowed so withdrawn referrals can be closed out
    const declined = await service.updateReferralStatus(
      'biz-med',
      'user-1',
      created.id,
      'DECLINED',
      'Closed due to patient consent withdrawal; contact 868-555-0199',
      NOW,
    );
    expect(declined.status).toBe('DECLINED');
    expect(declined.statusNotes).not.toContain('868-555-0199');
  });

  it('uses exact basis-point integer arithmetic (no float drift), rejects >2-decimal discounts, and enforces creditLimitCents=0 on Net-N terms', async () => {
    const { prisma } = makeMockPrisma({}, 'biz-hvac');
    const privacy = new HealthcarePrivacyService(prisma, makeMockEmitter());
    const service = new RelationshipCrmService(prisma, privacy);

    // Float smuggling 24.999999% rejected
    await expect(
      service.upsertB2bAccountProfile('biz-hvac', 'user-1', {
        contactId: 'acct_float',
        tier: 'WHOLESALE',
        discountPercent: 24.999999,
        creditLimitCents: 1_000_000,
        paymentTermsDays: 30,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // 1.15% of 1000 cents = exact 11.5 -> rounds to 12 (not IEEE-754 11)
    await service.upsertB2bAccountProfile('biz-hvac', 'user-1', {
      contactId: 'acct_exact',
      tier: 'CONTRACTOR',
      discountPercent: 1.15,
      creditLimitCents: 1_000_000,
      paymentTermsDays: 30,
    });
    const exactQuote = await service.evaluateB2bPricing('biz-hvac', 'acct_exact', 1000);
    expect(exactQuote.discountCents).toBe(12);
    expect(exactQuote.netTotalCents).toBe(988);

    // Net-30 account with suspended $0 creditLimitCents MUST trigger exceedsCreditLimit=true
    await service.upsertB2bAccountProfile('biz-hvac', 'user-1', {
      contactId: 'acct_zero_credit',
      tier: 'WHOLESALE',
      discountPercent: 25,
      creditLimitCents: 0,
      paymentTermsDays: 30,
    });
    const suspendedQuote = await service.evaluateB2bPricing('biz-hvac', 'acct_zero_credit', 50_000);
    expect(suspendedQuote.exceedsCreditLimit).toBe(true);
    expect(suspendedQuote.requiresApproval).toBe(true);

    // Zero subtotal should NOT trigger discount approval
    const zeroQuote = await service.evaluateB2bPricing('biz-hvac', 'acct_zero_credit', 0);
    expect(zeroQuote.requiresApproval).toBe(false);
  });

  it('fails closed on cross-tenant/corrupted JSONB records and rejects non-string controller notes/reason with 400', async () => {
    const { prisma } = makeMockPrisma(
      {
        relationshipCrmStore: {
          version: 1,
          caregiverLinks: [],
          b2bProfiles: [
            {
              contactId: 'c1',
              businessId: 'biz-OTHER-TENANT',
              tier: 'WHOLESALE',
              discountPercent: 10,
              creditLimitCents: 1000,
              paymentTermsDays: 30,
              taxExemptRef: null,
              updatedAt: '2026-11-30T00:00:00.000Z',
              updatedBy: 'u1',
            },
          ],
          referrals: [],
        },
      },
      'biz-1',
    );
    const privacy = new HealthcarePrivacyService(prisma, makeMockEmitter());
    const service = new RelationshipCrmService(prisma, privacy);

    await expect(service.evaluateB2bPricing('biz-1', 'c1', 1000)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );

    const controller = new RelationshipCrmController(service);
    await expect(
      controller.updateReferralStatus(
        'biz-1',
        'ref_1',
        { status: 'ACCEPTED', notes: { malicious: 1 } },
        { user: { id: 'u1' } } as never,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      controller.revokeCaregiver(
        'biz-1',
        'cgl_1',
        { reason: 12345 },
        { user: { id: 'u1' } } as never,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('Wave M158 R2 security hardening — Business.metaData projection & PATCH boundary', () => {
  it('sanitizeBusiness omits meetingSecretaryStore, relationshipCrmStore, healthcarePrivacy, and authorityMatrix without mutating input', () => {
    const input = {
      id: 'biz-med',
      name: 'Med Domain',
      metaData: {
        theme: 'clinical-light',
        authorityMatrix: { enabled: true, thresholds: [] },
        healthcarePrivacy: { privacyTier: 'HEALTHCARE_STRICT', consents: [{ id: 'con_1' }] },
        meetingSecretaryStore: {
          sessions: [{ id: 'mtg_1', segments: [{ text: 'Confidential board PHI' }] }],
        },
        relationshipCrmStore: {
          referrals: [{ id: 'ref_1', clinicalSummary: 'Raw audiogram PHI' }],
        },
      },
    };

    const sanitized = sanitizeBusiness(input);
    const meta = sanitized.metaData as Record<string, unknown>;

    expect(Object.prototype.hasOwnProperty.call(meta, 'meetingSecretaryStore')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(meta, 'relationshipCrmStore')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(meta, 'healthcarePrivacy')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(meta, 'authorityMatrix')).toBe(false);
    expect(meta.theme).toBe('clinical-light');

    // Original input object remains unmutated
    expect(input.metaData.meetingSecretaryStore.sessions).toHaveLength(1);
    expect(input.metaData.relationshipCrmStore.referrals).toHaveLength(1);
    expect(input.metaData.healthcarePrivacy.consents).toHaveLength(1);
    expect(input.metaData.authorityMatrix.enabled).toBe(true);
  });

  it('PROFILE_PATCH_RESERVED_META_KEYS reserves all governance & privacy store keys against PATCH /identity/businesses/:businessId', () => {
    expect(PROFILE_PATCH_RESERVED_META_KEYS).toContain('meetingSecretaryStore');
    expect(PROFILE_PATCH_RESERVED_META_KEYS).toContain('relationshipCrmStore');
    expect(PROFILE_PATCH_RESERVED_META_KEYS).toContain('healthcarePrivacy');
    expect(PROFILE_PATCH_RESERVED_META_KEYS).toContain('authorityMatrix');
  });

  it('MeetingSecretaryController rejects prototype-pollution payload keys with BadRequestException', async () => {
    const { prisma } = makeMockPrisma({}, 'biz-1');
    const privacy = new HealthcarePrivacyService(prisma, makeMockEmitter());
    const service = new MeetingSecretaryService(prisma, privacy);
    const controller = new MeetingSecretaryController(service);

    const polluted = JSON.parse('{"constructor":{"polluted":true},"title":"Board"}') as Record<
      string,
      unknown
    >;
    await expect(
      controller.startSession('biz-1', polluted, { user: { id: 'u1' } } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

