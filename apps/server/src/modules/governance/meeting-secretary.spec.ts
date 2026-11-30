import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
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
import { MeetingSecretaryService } from './meeting-secretary.service';
import { MeetingSecretaryController } from './meeting-secretary.controller';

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

describe('S3-E11 MeetingSecretaryService & MeetingSecretaryController', () => {
  it('requires explicit recording consent and validates Google Meet codes on session start', async () => {
    const { prisma, state } = makeMockPrisma({});
    const privacy = new HealthcarePrivacyService(prisma);
    const service = new MeetingSecretaryService(prisma, privacy);

    // Missing recording consent -> fail closed
    await expect(
      service.startRecordingSession('biz-1', 'user-1', {
        title: 'Q4 Board Review',
        captureSource: 'IN_APP_RECORDING',
        meetingType: 'BOARD',
        recordingConsentConfirmed: false,
        participants: [
          { name: 'Sachin', email: 'sachin@continental.tt', role: 'FOUNDER' },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Google Meet source without valid xxx-xxxx-xxx code -> fail closed
    await expect(
      service.startRecordingSession('biz-1', 'user-1', {
        title: 'Weekly Ops Sync',
        captureSource: 'GOOGLE_MEET_AUTO_INGEST',
        meetingType: 'OPERATIONS',
        googleMeetCode: 'not-a-meet-code',
        recordingConsentConfirmed: true,
        participants: [
          { name: 'Ops Lead', email: 'ops@continental.tt', role: 'MANAGER' },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Valid Google Meet session -> created under lockBusinessMeta
    const session = await service.startRecordingSession('biz-1', 'user-1', {
      title: 'Continental HVAC Q4 Board & Ops Review',
      captureSource: 'GOOGLE_MEET_AUTO_INGEST',
      meetingType: 'BOARD',
      googleMeetCode: 'abc-defg-hij',
      recordingConsentConfirmed: true,
      participants: [
        { name: 'Sachin', email: 'sachin@continental.tt', role: 'FOUNDER' },
        { name: 'Rohan', email: 'rohan@continental.tt', role: 'MANAGER' },
        { name: 'Client Rep', email: 'buyer@hotelgroup.tt', role: 'CLIENT' },
      ],
    });

    expect(session.status).toBe('RECORDING');
    expect(session.captureSource).toBe('GOOGLE_MEET_AUTO_INGEST');
    expect(session.googleMeetCode).toBe('abc-defg-hij');
    expect(state.lockedIds.length).toBeGreaterThan(0);
  });

  it('ingests chunked diarized segments idempotently and digests minutes, resolutions, actions, risks, and strategic pathways with citations', async () => {
    const { prisma } = makeMockPrisma({});
    const privacy = new HealthcarePrivacyService(prisma);
    const service = new MeetingSecretaryService(prisma, privacy);

    const session = await service.startRecordingSession('biz-1', 'user-1', {
      title: 'Q4 Procurement & Expansion Board Meeting',
      captureSource: 'IN_APP_RECORDING',
      meetingType: 'BOARD',
      recordingConsentConfirmed: true,
      participants: [
        { name: 'Founder A', email: 'fa@company.tt', role: 'FOUNDER' },
        { name: 'Ops Manager', email: 'ops@company.tt', role: 'MANAGER' },
        { name: 'Client Lead', email: 'client@partner.tt', role: 'CLIENT' },
      ],
    });

    const segments = [
      {
        chunkSeq: 1,
        speakerName: 'Founder A',
        speakerRole: 'FOUNDER' as const,
        startOffsetSec: 0,
        endOffsetSec: 45,
        text: 'Resolved: We approved a $75,000 capital equipment purchase order and shareholder dividend reserve for Q1.',
      },
      {
        chunkSeq: 2,
        speakerName: 'Ops Manager',
        speakerRole: 'MANAGER' as const,
        startOffsetSec: 46,
        endOffsetSec: 95,
        text: 'Risk: Import customs delay on chiller units is overdue by 14 days and could breach our 30-day SLA.',
      },
      {
        chunkSeq: 3,
        speakerName: 'Ops Manager',
        speakerRole: 'MANAGER' as const,
        startOffsetSec: 96,
        endOffsetSec: 130,
        text: 'Action: Ops Manager will send the revised shipment schedule and follow up with customs broker by Friday.',
      },
    ];

    // Append twice to verify resilient idempotency by chunkSeq
    await service.appendTranscriptSegments('biz-1', 'user-1', session.id, segments);
    const afterRetry = await service.appendTranscriptSegments(
      'biz-1',
      'user-1',
      session.id,
      segments,
    );
    expect(afterRetry.segments.length).toBe(3);

    const digested = await service.digestMeeting('biz-1', 'user-1', session.id);
    expect(digested.status).toBe('DIGESTED');
    expect(digested.digest).toBeDefined();

    // Minutes grounded in observed transcript
    expect(digested.digest!.minutes.epistemicTag).toBe('OBSERVED_TRANSCRIPT');
    expect(digested.digest!.minutes.attendeesPresent).toContain('Founder A');
    expect(digested.digest!.minutes.attendeesPresent).toContain('Ops Manager');

    // Formal resolution extracted & flagged for Authority Matrix review (monetary + reserved matter)
    expect(digested.digest!.resolutions.length).toBeGreaterThanOrEqual(1);
    expect(digested.digest!.resolutions[0].requiresAuthorityMatrixReview).toBe(true);
    expect(digested.digest!.resolutions[0].sourceSegmentSeqs).toContain(1);

    // Risk assessment derived with HIGH severity
    expect(digested.digest!.risks.length).toBeGreaterThanOrEqual(1);
    expect(digested.digest!.risks[0].epistemicTag).toBe('DERIVED_ASSESSMENT');
    expect(digested.digest!.risks[0].severity).toBe('HIGH');

    // Action item extracted
    expect(digested.digest!.actionItems.length).toBeGreaterThanOrEqual(1);
    expect(digested.digest!.actionItems[0].ownerName).toBe('Ops Manager');

    // Strategic pathways synthesized
    expect(digested.digest!.strategicPathways.length).toBeGreaterThanOrEqual(2);
    expect(
      digested.digest!.strategicPathways.every(
        (p) => p.epistemicTag === 'RECOMMENDED_PATHWAY',
      ),
    ).toBe(true);
  });

  it('produces role-scoped briefings that redact internal risks/board matters from clients AND scrubs PHI under HEALTHCARE_STRICT', async () => {
    const { prisma } = makeMockPrisma({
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
    const privacy = new HealthcarePrivacyService(prisma);
    const service = new MeetingSecretaryService(prisma, privacy);

    const session = await service.startRecordingSession('biz-1', 'user-1', {
      title: 'Med Domain Clinical Operations Sync',
      captureSource: 'IN_APP_RECORDING',
      meetingType: 'CLINICAL_OPS',
      recordingConsentConfirmed: true,
      participants: [
        { name: 'Medical Director', email: 'cmo@meddomain.tt', role: 'DIRECTOR' },
        { name: 'Partner Clinic', email: 'intake@partner.tt', role: 'CLIENT' },
      ],
    });

    await service.appendTranscriptSegments('biz-1', 'user-1', session.id, [
      {
        chunkSeq: 1,
        speakerName: 'Medical Director',
        speakerRole: 'DIRECTOR',
        startOffsetSec: 0,
        endOffsetSec: 50,
        text: 'Resolved: Approved new onboarding protocol for homecare referrals. Risk: Internal nurse staffing shortfall. Patient email jane.doe@example.com phone 868-555-0199 MRN-994821.',
      },
    ]);

    await service.digestMeeting('biz-1', 'user-1', session.id);
    const briefings = await service.buildStakeholderBriefings('biz-1', session.id);

    const clientBrief = briefings.briefings.find(
      (b) => b.audienceRole === 'CLIENT_EXTERNAL',
    );
    const boardBrief = briefings.briefings.find(
      (b) => b.audienceRole === 'BOARD_EXECUTIVE',
    );

    expect(clientBrief).toBeDefined();
    expect(boardBrief).toBeDefined();

    // Client briefing must NEVER expose internal risks or internal strategic pathways
    expect(clientBrief!.risks).toEqual([]);
    expect(clientBrief!.strategicPathways).toEqual([]);
    expect(clientBrief!.internalMattersRedacted).toBe(true);

    // HEALTHCARE_STRICT must scrub PHI (email, phone, MRN) from ALL briefings
    const serialized = JSON.stringify(briefings);
    expect(serialized).not.toContain('jane.doe@example.com');
    expect(serialized).not.toContain('868-555-0199');
    expect(serialized).not.toContain('MRN-994821');
    expect(boardBrief!.phiScrubbed).toBe(true);
  });

  it('halts digestion fail-closed when CMO/CIO kill-switch is active and locks finalized minutes immutably', async () => {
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
          reason: 'Emergency compliance audit',
          haltedFlows: ['meeting_ingestion'],
        },
        consents: [],
      },
    });
    const privacy = new HealthcarePrivacyService(prisma);
    const service = new MeetingSecretaryService(prisma, privacy);

    const session = await service.startRecordingSession('biz-1', 'user-1', {
      title: 'Clinical Safety Review',
      captureSource: 'IN_APP_RECORDING',
      meetingType: 'CLINICAL_OPS',
      recordingConsentConfirmed: true,
      participants: [{ name: 'CMO', email: 'cmo@med.tt', role: 'DIRECTOR' }],
    });

    await service.appendTranscriptSegments('biz-1', 'user-1', session.id, [
      {
        chunkSeq: 1,
        speakerName: 'CMO',
        startOffsetSec: 0,
        endOffsetSec: 20,
        text: 'Resolved: Hold automated outreach pending review.',
      },
    ]);

    // Kill-switch active -> fail closed!
    await expect(
      service.digestMeeting('biz-1', 'user-1', session.id),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    // Deactivate kill-switch -> digest & finalize
    (state.metaData as Record<string, any>).healthcarePrivacy.killSwitch.active =
      false;
    await service.digestMeeting('biz-1', 'user-1', session.id);

    const finalized = await service.finalizeAndDistribute('biz-1', 'user-admin', session.id, {
      channel: 'EMAIL',
      allowExternalRecipients: false,
    });
    expect(finalized.status).toBe('FINALIZED');
    expect(finalized.distributionLog.length).toBe(1);

    // Immutable once finalized -> appending segments or re-finalizing throws ConflictException
    await expect(
      service.appendTranscriptSegments('biz-1', 'user-1', session.id, [
        {
          chunkSeq: 2,
          speakerName: 'CMO',
          startOffsetSec: 21,
          endOffsetSec: 30,
          text: 'Tamper attempt',
        },
      ]),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('fails closed on corrupted Business.metaData and guards all MeetingSecretaryController endpoints', async () => {
    const { prisma } = makeMockPrisma({
      meetingSecretaryStore: 'corrupted-not-an-object',
    });
    const privacy = new HealthcarePrivacyService(prisma);
    const service = new MeetingSecretaryService(prisma, privacy);

    await expect(service.listMeetings('biz-1')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );

    const guards = Reflect.getMetadata(GUARDS_METADATA, MeetingSecretaryController);
    expect(guards).toEqual([
      AuthGuard,
      BusinessGuard,
      ModuleScopeGuard,
      RateLimitGuard,
    ]);

    const proto = MeetingSecretaryController.prototype as unknown as Record<string, unknown>;
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.listMeetings as object)).toEqual({
      module: 'settings',
      minLevel: 'read',
    });
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.getMeeting as object)).toEqual({
      module: 'settings',
      minLevel: 'read',
    });
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.getBriefings as object)).toEqual({
      module: 'settings',
      minLevel: 'read',
    });
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.startSession as object)).toEqual({
      module: 'settings',
      minLevel: 'write',
    });
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.appendSegments as object)).toEqual({
      module: 'settings',
      minLevel: 'write',
    });
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.digestMeeting as object)).toEqual({
      module: 'settings',
      minLevel: 'write',
    });
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.finalizeMeeting as object)).toEqual({
      module: 'settings',
      minLevel: 'admin',
    });

    const controller = new MeetingSecretaryController({} as MeetingSecretaryService);
    await expect(
      controller.startSession('biz-1', {}, undefined as never),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
