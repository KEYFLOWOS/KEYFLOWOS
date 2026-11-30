import 'reflect-metadata';
import { describe, it, expect, beforeEach } from 'vitest';
import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { AuthorityMatrixService } from './authority-matrix.service';
import { HealthcarePrivacyService } from './healthcare-privacy.service';
import { MeetingSecretaryService } from './meeting-secretary.service';
import { RelationshipCrmService } from './relationship-crm.service';
import { BoardPackRegistersService } from './board-pack-registers.service';
import { DeterministicKeyService } from './deterministic-key.service';
import { CognitiveKernelsService } from './cognitive-kernels.service';

const BIZ_CONTINENTAL = 'biz-continental-hvac';
const BIZ_MED_DOMAIN = 'biz-med-domain';
const BIZ_CHS = 'biz-caribbean-hearing-solutions';

function createMultiTenantPrismaHarness() {
  const businesses = new Map<string, { id: string; metaData: unknown }>([
    [BIZ_CONTINENTAL, { id: BIZ_CONTINENTAL, metaData: {} }],
    [BIZ_MED_DOMAIN, { id: BIZ_MED_DOMAIN, metaData: {} }],
    [BIZ_CHS, { id: BIZ_CHS, metaData: {} }],
  ]);

  const contacts = new Map<
    string,
    { id: string; businessId: string; firstName: string; lastName: string; deletedAt: Date | null }
  >([
    ['ct-cont-wholesale-1', { id: 'ct-cont-wholesale-1', businessId: BIZ_CONTINENTAL, firstName: 'TriniBuild', lastName: 'Contractors', deletedAt: null }],
    ['ct-med-patient-1', { id: 'ct-med-patient-1', businessId: BIZ_MED_DOMAIN, firstName: 'Patient', lastName: 'Alpha', deletedAt: null }],
    ['ct-chs-patient-1', { id: 'ct-chs-patient-1', businessId: BIZ_CHS, firstName: 'Elder', lastName: 'Client', deletedAt: null }],
    ['ct-chs-caregiver-1', { id: 'ct-chs-caregiver-1', businessId: BIZ_CHS, firstName: 'Daughter', lastName: 'Caregiver', deletedAt: null }],
  ]);

  const memberships = new Map<string, string>([
    [`cont-owner:${BIZ_CONTINENTAL}`, 'OWNER'],
    [`cont-admitter:${BIZ_CONTINENTAL}`, 'OWNER'],
    [`med-cmo:${BIZ_MED_DOMAIN}`, 'OWNER'],
    [`med-cio:${BIZ_MED_DOMAIN}`, 'OWNER'],
    [`chs-lead:${BIZ_CHS}`, 'OWNER'],
  ]);

  const businessApi = {
    findFirst: async (args: { where: { id: string; deletedAt?: null } }) => {
      const row = businesses.get(args.where.id);
      if (!row) return null;
      return { id: row.id, metaData: structuredClone(row.metaData) };
    },
    findUnique: async (args: { where: { id: string } }) => {
      const row = businesses.get(args.where.id);
      if (!row) return null;
      return { id: row.id, metaData: structuredClone(row.metaData) };
    },
    update: async (args: { where: { id: string }; data: { metaData: unknown } }) => {
      const row = businesses.get(args.where.id);
      if (!row) throw new Error(`Missing business ${args.where.id}`);
      row.metaData = structuredClone(args.data.metaData);
      return { id: row.id, metaData: structuredClone(row.metaData) };
    },
  };

  const contactApi = {
    findFirst: async (args: { where: { id: string; businessId?: string; deletedAt?: null } }) => {
      const row = contacts.get(args.where.id);
      if (!row) return null;
      if (args.where.businessId && row.businessId !== args.where.businessId) return null;
      if (args.where.deletedAt === null && row.deletedAt !== null) return null;
      return { ...row };
    },
    findMany: async (args: { where: { id?: { in: string[] }; businessId?: string; deletedAt?: null } }) => {
      const out: Array<{ id: string; businessId: string; firstName: string; lastName: string }> = [];
      for (const row of contacts.values()) {
        if (args.where.businessId && row.businessId !== args.where.businessId) continue;
        if (args.where.deletedAt === null && row.deletedAt !== null) continue;
        if (args.where.id?.in && !args.where.id.in.includes(row.id)) continue;
        out.push({ id: row.id, businessId: row.businessId, firstName: row.firstName, lastName: row.lastName });
      }
      return out;
    },
  };

  const txClient = {
    business: businessApi,
    contact: contactApi,
    approvalRequest: {
      findMany: async () => [],
    },
    membership: {
      findUnique: async (args: {
        where: { userId_businessId: { userId: string; businessId: string } };
      }) => {
        const role = memberships.get(
          `${args.where.userId_businessId.userId}:${args.where.userId_businessId.businessId}`,
        );
        return role ? { role } : null;
      },
    },
    $queryRaw: async () => [{ id: 'locked' }],
  };

  const client = {
    ...txClient,
    $transaction: async <T>(fn: (tx: typeof txClient) => Promise<T>): Promise<T> =>
      fn(txClient),
  };

  return {
    prisma: { client },
    businesses,
  };
}

function createBetaAuthorityPolicy(opts?: {
  reservedMatters?: Array<{
    code: string;
    label: string;
    quorumCount: number;
    requiredApproverIds: string[];
    allowAutoApprove?: false;
  }>;
}) {
  return {
    version: 1 as const,
    enabled: true,
    currency: 'TTD',
    defaultSingleSignerLimit: 1000,
    spendTiers: [
      {
        id: 'tier-ops',
        label: 'Operational',
        minAmount: 0,
        maxAmount: 1000,
        requiredApprovals: 1,
      },
      {
        id: 'tier-exec',
        label: 'Executive Dual-Sign',
        minAmount: 1000.01,
        maxAmount: null,
        requiredApprovals: 2,
      },
    ],
    antiSplitting: {
      enabled: true,
      windowDays: 30,
      maxCumulativeAmount: 2500,
      matchDimensions: ['requester' as const],
      escalateRequiredApprovals: 2,
      blockAutoApprove: true,
    },
    reservedMatters: opts?.reservedMatters ?? [],
    conflictOfInterest: {
      enforceRecusal: true,
      blockSelfApproval: true,
      blockRelatedPartyApprovers: true,
    },
  };
}

describe('S4-BETA-3TENANT-ISOLATION-PROOF (3 Parallel Beta Businesses x 7 Real Governance/AI Engines, Zero Bleed & Zero PHI)', () => {
  let harness: ReturnType<typeof createMultiTenantPrismaHarness>;
  let authority: AuthorityMatrixService;
  let privacy: HealthcarePrivacyService;
  let meetings: MeetingSecretaryService;
  let crm: RelationshipCrmService;
  let boardPack: BoardPackRegistersService;
  let detKey: DeterministicKeyService;
  let kernels: CognitiveKernelsService;

  beforeEach(() => {
    harness = createMultiTenantPrismaHarness();
    const emitter = { emit: () => true };
    authority = new AuthorityMatrixService(harness.prisma as never, emitter as never);
    privacy = new HealthcarePrivacyService(harness.prisma as never, emitter as never);
    meetings = new MeetingSecretaryService(harness.prisma as never, privacy);
    crm = new RelationshipCrmService(harness.prisma as never, privacy);
    boardPack = new BoardPackRegistersService(harness.prisma as never, privacy);
    detKey = new DeterministicKeyService(harness.prisma as never, privacy, authority);
    kernels = new CognitiveKernelsService(harness.prisma as never, authority, privacy);
  });

  it('proves full multi-engine operation for Continental HVAC (STANDARD), Med Domain (HEALTHCARE_STRICT), and CHS (HEALTHCARE_STRICT) with ZERO cross-tenant bleed and ZERO PHI leakage', async () => {
    // -------------------------------------------------------------------------
    // 0. Configure Privacy Tiers & Authority Matrix for all 3 Beta Businesses
    // -------------------------------------------------------------------------
    await authority.upsertPolicy(BIZ_CONTINENTAL, 'cont-owner', createBetaAuthorityPolicy());
    await authority.upsertPolicy(
      BIZ_MED_DOMAIN,
      'med-cmo',
      createBetaAuthorityPolicy({
        reservedMatters: [
          {
            code: 'CLINICAL_EXPANSION',
            label: 'Dual-Founder Clinical Expansion',
            quorumCount: 2,
            requiredApproverIds: ['med-cmo', 'med-cio'],
            allowAutoApprove: false,
          },
        ],
      }),
    );
    await authority.upsertPolicy(BIZ_CHS, 'chs-lead', createBetaAuthorityPolicy());

    await privacy.updatePrivacyTier(BIZ_MED_DOMAIN, 'med-cmo', {
      privacyTier: 'HEALTHCARE_STRICT',
    });
    await privacy.updatePrivacyTier(BIZ_CHS, 'chs-lead', {
      privacyTier: 'HEALTHCARE_STRICT',
    });

    // -------------------------------------------------------------------------
    // 1. CONTINENTAL HVAC IMPORTS LTD. (STANDARD)
    // -------------------------------------------------------------------------
    await crm.upsertB2bAccountProfile(BIZ_CONTINENTAL, 'cont-owner', {
      contactId: 'ct-cont-wholesale-1',
      tier: 'WHOLESALE',
      discountPercent: 15,
      creditLimitCents: 5_000_000,
      paymentTermsDays: 30,
      taxExemptRef: 'TT-VAT-EX-001',
    });
    const pricing = await crm.evaluateB2bPricing(
      BIZ_CONTINENTAL,
      'ct-cont-wholesale-1',
      1_000_000,
    );
    expect(pricing.tier).toBe('WHOLESALE');
    expect(pricing.discountCents).toBe(150_000);
    expect(pricing.netTotalCents).toBe(850_000);
    expect(pricing.exceedsCreditLimit).toBe(false);

    // Monthly Board Pack for Continental HVAC
    const contPack = await boardPack.generateMonthlyBoardPack(
      BIZ_CONTINENTAL,
      'cont-owner',
      {
        periodMonth: '2026-11',
        financials: {
          revenueCents: 45_000_000,
          cogsCents: 28_000_000,
          operatingExpensesCents: 9_000_000,
          vatCollectedCents: 5_625_000,
          vatPaidCents: 3_500_000,
          cashBalanceCents: 72_000_000,
          monthlyBurnCents: 9_000_000,
          arOpenCents: 4_200_000,
          apOpenCents: 2_100_000,
          inventoryVarianceCents: 0,
          consecutiveBreakEvenMonths: 3,
        },
        executiveNotes: 'All 3 branches reconciled; zero stock shrinkage.',
      },
    );
    expect(contPack.financialSummary.grossProfitCents).toBe(17_000_000);
    expect(contPack.financialSummary.runwayFloorBreached).toBe(false);
    expect(contPack.financialSummary.breakEvenMonthsRemaining).toBe(0);

    // Continental HVAC Meeting Secretary
    const contMeeting = await meetings.startRecordingSession(
      BIZ_CONTINENTAL,
      'cont-owner',
      {
        title: 'Continental HVAC Monthly Ops Review',
        captureSource: 'IN_APP_RECORDING',
        meetingType: 'OPERATIONS',
        recordingConsentConfirmed: true,
        participants: [
          { name: 'Managing Director', email: 'md@continental.tt', role: 'FOUNDER' },
          { name: 'Depot Manager', email: 'depot@continental.tt', role: 'MANAGER' },
        ],
      },
    );
    await meetings.appendTranscriptSegments(
      BIZ_CONTINENTAL,
      'cont-owner',
      contMeeting.id,
      [
        {
          chunkSeq: 1,
          speakerName: 'Managing Director',
          startOffsetSec: 0,
          endOffsetSec: 25,
          text: 'Resolved: enforce signed delivery note matching on every paid HVAC invoice.',
        },
        {
          chunkSeq: 2,
          speakerName: 'Depot Manager',
          startOffsetSec: 26,
          endOffsetSec: 50,
          text: 'Action: Depot Manager to audit San Fernando condenser serial numbers by Friday.',
        },
      ],
    );
    const contDigested = await meetings.digestMeeting(
      BIZ_CONTINENTAL,
      'cont-owner',
      contMeeting.id,
    );
    expect(contDigested.digest?.resolutions.length).toBeGreaterThanOrEqual(1);

    // Deterministic KEY Success Equation + SHA-256 Artifact + Cognitive Kernels 16/16 MT PASS
    const nowIso = new Date().toISOString();
    const contEq = await detKey.evaluateSuccessEquation(BIZ_CONTINENTAL, {
      outcomeName: 'Continental Daily Stock & Cash Parity',
      minPassScorePct: 90,
      variables: [
        {
          key: 'stock_shrinkage_zero',
          label: 'Zero Stock Shrinkage',
          sourceRef: 'inventory:depot-ledger',
          ownerId: 'cont-owner',
          comparator: 'EQ',
          threshold: 0,
          observedValue: 0,
          observedAt: nowIso,
          stalenessWindowHours: 24,
          weightBps: 5000,
          critical: true,
        },
        {
          key: 'paid_invoice_to_signed_dn_parity',
          label: 'Paid Invoice to Signed D/N Parity',
          sourceRef: 'commerce:dn-recon',
          ownerId: 'cont-owner',
          comparator: 'BOOL_TRUE',
          threshold: true,
          observedValue: true,
          observedAt: nowIso,
          stalenessWindowHours: 24,
          weightBps: 5000,
          critical: true,
        },
      ],
    });
    expect(contEq.overallStatus).toBe('GREEN');
    expect(contEq.overallEpistemicTag).toBe('VERIFIED');
    expect(contEq.scorePct).toBe(100);

    const contArtifact = await detKey.buildDeliverableArtifact(
      BIZ_CONTINENTAL,
      'cont-owner',
      {
        artifactType: 'COLLATED_CUSTOMER_PACK',
        format: 'MARKDOWN',
        title: 'Continental HVAC Collated Warranty Pack',
        sections: [{ heading: 'Serial Verification', body: 'Condenser SN-CHVAC-9001 verified.' }],
      },
    );
    expect(contArtifact.sha256Hex).toMatch(/^[a-f0-9]{64}$/);

    // Complete 16/16 KEY Mission Acceptance Suite on Continental HVAC
    await kernels.recordScopedMemory(BIZ_CONTINENTAL, {
      actorId: 'cont-owner',
      scopeType: 'User',
      scopeId: 'user-cont-owner',
      key: 'briefing_style',
      value: 'Founder personal summary preference',
      epistemicStatus: 'VERIFIED',
      sourceType: 'CANONICAL_RECORD',
      confidencePct: 100,
    });
    await kernels.recordScopedMemory(BIZ_CONTINENTAL, {
      actorId: 'cont-owner',
      scopeType: 'Business',
      scopeId: BIZ_CONTINENTAL,
      key: 'linx_recon_status',
      value: 'Daily LINX & cash bank settlements balanced',
      epistemicStatus: 'VERIFIED',
      sourceType: 'CANONICAL_RECORD',
      confidencePct: 100,
    });
    const contCycle = await kernels.evaluateCognitiveCycle(BIZ_CONTINENTAL, {
      actorId: 'cont-owner',
      actorRole: 'OWNER',
      scopeType: 'Business',
      scopeId: BIZ_CONTINENTAL,
      requestedAutonomy: 'EXECUTE_WITH_APPROVAL',
      objective: 'Run daily HVAC branch LINX settlement check',
      reasoningBasis: 'CAUSAL_PROVEN',
      estimatedCostCents: 500,
      budgetCapCents: 10_000,
      estimatedToolCalls: 2,
      maxToolCalls: 10,
      rollbackPlan: 'Revert settlement draft flag',
      humanOverrideAvailable: true,
    });
    await kernels.recordCycleExecution(BIZ_CONTINENTAL, contCycle.id, {
      actorId: 'cont-owner',
      executionSummary: 'All 3 branches matched bank feed',
      recoveredAfterRestart: true,
      recoveryCheckpointId: 'chk-cont-01',
    });
    await kernels.verifyCycleOutcome(BIZ_CONTINENTAL, contCycle.id, {
      verifierId: 'cont-auditor',
      evidenceSummary: 'Independent accountant confirmed bank parity',
      verified: true,
    });
    const contEvo = await kernels.submitEvolutionProposal(BIZ_CONTINENTAL, {
      proposerId: 'key-agent-1',
      targetKernel: 'K4_PLANNING',
      title: 'Auto-flag 30d HVAC import container delays at day 21',
      rationale: 'Prevents customer SLA breaches',
      rollbackPlan: 'Disable day-21 watcher rule',
      weakensExistingGate: false,
    });
    await kernels.attachIndependentEvidence(BIZ_CONTINENTAL, contEvo.id, {
      verifierId: 'qa-independent-2',
      proofLevel: 6,
      evidenceRef: 'ci-l6-cont-01',
      summary: 'Level 6 live proof green with negative controls',
      passed: true,
    });
    await kernels.admitEvolutionProposal(BIZ_CONTINENTAL, contEvo.id, {
      admitterId: 'cont-admitter',
      actorRole: 'OWNER',
      decision: 'ADMITTED',
      reason: '3-way SoD and L6 evidence verified',
    });
    const contMission = await kernels.evaluateMissionAcceptanceSuite(BIZ_CONTINENTAL);
    expect(contMission.allPassed).toBe(true);
    expect(contMission.passedCount).toBe(16);

    // -------------------------------------------------------------------------
    // 2. MED DOMAIN (HEALTHCARE_STRICT)
    // -------------------------------------------------------------------------
    // Dual-founder reserved matter blocks single-actor autonomous execution
    const medReserved = await kernels.evaluateCognitiveCycle(BIZ_MED_DOMAIN, {
      actorId: 'med-cmo',
      actorRole: 'OWNER',
      scopeType: 'Business',
      scopeId: BIZ_MED_DOMAIN,
      requestedAutonomy: 'EXECUTE_WITH_APPROVAL',
      objective: 'Authorize new clinic wing capital lease',
      reasoningBasis: 'CAUSAL_PROVEN',
      estimatedCostCents: 1_000,
      budgetCapCents: 20_000,
      estimatedToolCalls: 2,
      maxToolCalls: 10,
      rollbackPlan: 'Withdraw draft lease',
      reservedMatterCode: 'CLINICAL_EXPANSION',
    });
    expect(medReserved.allowed).toBe(false);
    expect(medReserved.effectiveAutonomy).toBe('DRAFT_ONLY');
    expect(
      medReserved.reasons.some((r) => r.includes('AUTHORITY_MATRIX_BLOCKED')),
    ).toBe(true);

    // Clinician credentialing + 15-field Release Register (G3 SoD) + Zero-PHI Monthly Board Pack
    await boardPack.upsertCredentialingRecord(BIZ_MED_DOMAIN, 'med-cmo', {
      staffId: 'clinician-01',
      staffName: 'Dr. Priya Persad',
      role: 'HomeCare Physician',
      credentialType: 'MEDICAL_LICENSE',
      licenseNumber: 'TT-MBBS-4412',
      issuer: 'Medical Board of Trinidad and Tobago',
      issuedDate: '2025-01-15',
      expiryDate: '2027-06-30',
    });
    const rel = await boardPack.upsertReleaseRecord(BIZ_MED_DOMAIN, 'med-cio', {
      releaseId: 'REL-MED-001',
      projectName: 'HomeCare V1 Portal',
      versionTag: '1.0.0',
      stageGate: 'G3_CLINICAL_PRIVACY_SIGN_OFF',
      ownerId: 'med-eng-owner',
      clinicalSafetySignOffBy: 'med-cmo', // distinct from ownerId and actorId (med-cio)
      privacyImpactAssessmentRef: 'PIA-MED-2026-01',
      securityProofRef: 'SEC-L6-PROOF-01',
      rollbackPlanSummary: 'Revert container tag to v0.9.9',
      affectedTenantsScope: 'SINGLE_TENANT',
      dataMigrationRequired: false,
      trainingCompleted: true,
      incidentResponseContactId: 'med-cmo',
      targetReleaseDate: '2026-12-15',
      approvalStatus: 'APPROVED',
    });
    expect(rel.stageGate).toBe('G3_CLINICAL_PRIVACY_SIGN_OFF');

    // Inject raw PHI into Board Pack notes -> MUST be scrubbed completely (Zero-PHI)
    const medPack = await boardPack.generateMonthlyBoardPack(
      BIZ_MED_DOMAIN,
      'med-cmo',
      {
        periodMonth: '2026-11',
        financials: {
          revenueCents: 18_000_000,
          cogsCents: 6_000_000,
          operatingExpensesCents: 8_000_000,
          vatCollectedCents: 0,
          vatPaidCents: 0,
          cashBalanceCents: 56_000_000,
          monthlyBurnCents: 8_000_000,
          arOpenCents: 1_500_000,
          apOpenCents: 900_000,
          inventoryVarianceCents: 0,
          consecutiveBreakEvenMonths: 2,
        },
        executiveNotes:
          'Patient jane.patient@meddomain.tt SSN 987-65-4321 phone +1-868-555-7777 discharged cleanly.',
      },
    );
    expect(medPack.zeroPhiVerified).toBe(true);
    expect(medPack.executiveNotes).not.toContain('jane.patient@meddomain.tt');
    expect(medPack.executiveNotes).not.toContain('987-65-4321');
    expect(medPack.executiveNotes).not.toContain('555-7777');

    // Grounded RAG isolation: with allowPhi=true, ONLY Med Domain non-PHI SOP survives; Continental, CHS, and unconsented PHI are dropped by tenant & consent checks!
    const ragFiltered = await privacy.filterGroundedRagDocuments(
      BIZ_MED_DOMAIN,
      [
        {
          id: 'doc-med-sop',
          businessId: BIZ_MED_DOMAIN,
          content: 'Follow IPC hand-hygiene protocol.',
          containsPhi: false,
        },
        {
          id: 'doc-cont-secret',
          businessId: BIZ_CONTINENTAL,
          content: 'Wholesale cost margins for Trinidad.',
          containsPhi: false,
        },
        {
          id: 'doc-chs-patient',
          businessId: BIZ_CHS,
          content: 'Audiology threshold notes.',
          containsPhi: true,
          subjectId: 'ct-chs-patient-1',
        },
        {
          id: 'doc-med-unconsented-phi',
          businessId: BIZ_MED_DOMAIN,
          content: 'Patient lab report without AI consent.',
          containsPhi: true,
          subjectId: 'ct-med-patient-1',
        },
      ],
      { allowPhi: true },
    );
    expect(ragFiltered.allowedDocuments.map((d) => d.id)).toEqual(['doc-med-sop']);
    expect(ragFiltered.droppedCrossTenantCount).toBe(2);
    expect(ragFiltered.droppedPhiWithoutConsentCount).toBe(1);

    // -------------------------------------------------------------------------
    // 3. CARIBBEAN HEARING SOLUTIONS (CHS) — HEALTHCARE_STRICT + Consent-Gated Referral
    // -------------------------------------------------------------------------
    // Inter-entity referral (Med Domain -> CHS) MUST fail without explicit REFERRAL consent
    await expect(
      crm.createInterEntityReferral(BIZ_MED_DOMAIN, 'med-cmo', {
        subjectContactId: 'ct-med-patient-1',
        targetBusinessId: BIZ_CHS,
        targetBusinessName: 'Caribbean Hearing Solutions',
        referralReason: 'Audiology assessment for hearing aid fitting',
        clinicalSummary: 'Patient SSN 123-45-6789 reports tinnitus.',
      }),
    ).rejects.toThrow(ForbiddenException);

    // Grant explicit inter_entity_referral consent on Med Domain -> referral succeeds with PHI redacted!
    const refConsent = await privacy.grantConsent(BIZ_MED_DOMAIN, 'med-cmo', {
      subjectId: 'ct-med-patient-1',
      scope: 'inter_entity_referral',
      witnessRef: 'consent-form-med-chs-001',
    });
    const referral = await crm.createInterEntityReferral(
      BIZ_MED_DOMAIN,
      'med-cmo',
      {
        subjectContactId: 'ct-med-patient-1',
        targetBusinessId: BIZ_CHS,
        targetBusinessName: 'Caribbean Hearing Solutions',
        referralReason: 'Audiology assessment for hearing aid fitting',
        clinicalSummary: 'Patient jane@clinic.tt SSN 123-45-6789 reports tinnitus.',
      },
    );
    expect(referral.status).toBe('REFERRED');
    expect(referral.clinicalSummary).not.toContain('jane@clinic.tt');
    expect(referral.clinicalSummary).not.toContain('123-45-6789');

    // Revoke inter_entity_referral consent -> subsequent referral progression MUST fail immediately!
    await privacy.revokeConsent(
      BIZ_MED_DOMAIN,
      'med-cmo',
      refConsent.id,
      'Patient withdrew referral consent',
    );
    await expect(
      crm.updateReferralStatus(BIZ_MED_DOMAIN, 'med-cmo', referral.id, 'ACCEPTED'),
    ).rejects.toThrow(ForbiddenException);

    // CHS Caregiver Co-Decision link MUST fail without explicit consent under HEALTHCARE_STRICT
    await expect(
      crm.linkCaregiverRelationship(BIZ_CHS, 'chs-lead', {
        primaryContactId: 'ct-chs-patient-1',
        relatedContactId: 'ct-chs-caregiver-1',
        relationshipType: 'ADULT_CHILD',
        canCoDecide: true,
        canReceiveClinicalUpdates: true,
        canPayInvoices: true,
      }),
    ).rejects.toThrow(ForbiddenException);

    // Grant explicit caregiver_communication consent -> link succeeds
    await privacy.grantConsent(BIZ_CHS, 'chs-lead', {
      subjectId: 'ct-chs-patient-1',
      scope: 'caregiver_communication',
      witnessRef: 'consent-form-chs-cg-001',
    });
    const caregiverLink = await crm.linkCaregiverRelationship(BIZ_CHS, 'chs-lead', {
      primaryContactId: 'ct-chs-patient-1',
      relatedContactId: 'ct-chs-caregiver-1',
      relationshipType: 'ADULT_CHILD',
      canCoDecide: true,
      canReceiveClinicalUpdates: true,
      canPayInvoices: true,
    });
    expect(caregiverLink.canCoDecide).toBe(true);

    // CHS Deliverable Artifact scrubs PHI under HEALTHCARE_STRICT
    const chsArtifact = await detKey.buildDeliverableArtifact(BIZ_CHS, 'chs-lead', {
      artifactType: 'MONTHLY_BOARD_PACK',
      format: 'MARKDOWN',
      title: 'CHS Monthly Governance Brief',
      sections: [
        {
          heading: 'Fitting Pipeline',
          body: 'Lead elder.client@chs.tt SSN 555-44-3333 completed 30d import fitting.',
        },
      ],
    });
    expect(chsArtifact.phiScrubbed).toBe(true);
    expect(chsArtifact.content).not.toContain('elder.client@chs.tt');
    expect(chsArtifact.content).not.toContain('555-44-3333');

    // -------------------------------------------------------------------------
    // 4. ADVERSARIAL CROSS-TENANT & BLAST-RADIUS ISOLATION NEGATIVE CONTROLS
    // -------------------------------------------------------------------------
    // Activating Med Domain CMO/CIO kill-switch halts Med Domain ONLY — Continental & CHS stay unaffected!
    await privacy.activateKillSwitch(
      BIZ_MED_DOMAIN,
      'med-cmo',
      'Clinical safety audit drill',
    );

    const medHaltedCycle = await kernels.evaluateCognitiveCycle(BIZ_MED_DOMAIN, {
      actorId: 'med-cmo',
      actorRole: 'OWNER',
      scopeType: 'Business',
      scopeId: BIZ_MED_DOMAIN,
      requestedAutonomy: 'READ_ONLY',
      objective: 'Check clinic metrics',
      reasoningBasis: 'CAUSAL_PROVEN',
      estimatedCostCents: 0,
      budgetCapCents: 1_000,
      estimatedToolCalls: 1,
      maxToolCalls: 5,
      rollbackPlan: 'None',
    });
    expect(medHaltedCycle.allowed).toBe(false);
    expect(medHaltedCycle.maxPermittedAutonomy).toBe('HALTED');

    // Med Domain meeting ingestion is halted by kill-switch
    await expect(
      meetings.startRecordingSession(BIZ_MED_DOMAIN, 'med-cmo', {
        title: 'Blocked during kill-switch',
        captureSource: 'GOOGLE_MEET_AUTO_INGEST',
        meetingType: 'BOARD',
        googleMeetCode: 'abc-defg-hij',
        recordingConsentConfirmed: true,
        participants: [{ name: 'CMO', email: 'cmo@meddomain.tt', role: 'FOUNDER' }],
      }),
    ).rejects.toThrow(ServiceUnavailableException);

    // Meanwhile, BOTH Continental HVAC AND CHS remain 100% operational (zero blast-radius bleed!)
    const contOperationalCycle = await kernels.evaluateCognitiveCycle(
      BIZ_CONTINENTAL,
      {
        actorId: 'cont-owner',
        actorRole: 'OWNER',
        scopeType: 'Business',
        scopeId: BIZ_CONTINENTAL,
        requestedAutonomy: 'DRAFT_ONLY',
        objective: 'Draft HVAC seasonal servicing campaign',
        reasoningBasis: 'CAUSAL_PROVEN',
        estimatedCostCents: 0,
        budgetCapCents: 5_000,
        estimatedToolCalls: 1,
        maxToolCalls: 5,
        rollbackPlan: 'Discard campaign draft',
      },
    );
    expect(contOperationalCycle.allowed).toBe(true);

    const chsOperationalCycle = await kernels.evaluateCognitiveCycle(BIZ_CHS, {
      actorId: 'chs-lead',
      actorRole: 'OWNER',
      scopeType: 'Business',
      scopeId: BIZ_CHS,
      requestedAutonomy: 'DRAFT_ONLY',
      objective: 'Draft 2-year warranty checkup reminders',
      reasoningBasis: 'CAUSAL_PROVEN',
      estimatedCostCents: 0,
      budgetCapCents: 5_000,
      estimatedToolCalls: 1,
      maxToolCalls: 5,
      rollbackPlan: 'Discard reminder drafts',
    });
    expect(chsOperationalCycle.allowed).toBe(true);

    // Zero cross-tenant leakage across Board Packs, Meetings, Referrals, and Scoped Memory
    const chsPacks = await boardPack.listBoardPacks(BIZ_CHS);
    expect(chsPacks).toEqual([]);
    const medMeetings = await meetings.listMeetings(BIZ_MED_DOMAIN);
    expect(medMeetings).toEqual([]);
    const contReferrals = await crm.listReferrals(BIZ_CONTINENTAL);
    expect(contReferrals).toEqual([]);
    const chsOwnMemory = await kernels.queryScopedMemory(BIZ_CHS, {
      requesterId: 'chs-lead',
      scopeType: 'Business',
      scopeId: BIZ_CHS,
    });
    expect(chsOwnMemory.entries).toEqual([]);

    await expect(
      kernels.queryScopedMemory(BIZ_CHS, {
        requesterId: 'chs-lead',
        scopeType: 'Business',
        scopeId: BIZ_CONTINENTAL,
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
