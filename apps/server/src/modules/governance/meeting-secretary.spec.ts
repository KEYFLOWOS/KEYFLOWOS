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

describe('S3-E11 MeetingSecretaryService & MeetingSecretaryController', () => {
  it('requires explicit recording consent, validates Google Meet codes, and rejects duplicate participant emails', async () => {
    const { prisma, state } = makeMockPrisma({});
    const privacy = new HealthcarePrivacyService(prisma, makeMockEmitter());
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

    // Duplicate participant email (case-insensitive) -> rejected
    await expect(
      service.startRecordingSession('biz-1', 'user-1', {
        title: 'Duplicate Email Check',
        captureSource: 'IN_APP_RECORDING',
        meetingType: 'OPERATIONS',
        recordingConsentConfirmed: true,
        participants: [
          { name: 'A', email: 'dup@continental.tt', role: 'DIRECTOR' },
          { name: 'B', email: 'DUP@continental.tt', role: 'CLIENT' },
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

  it('ingests chunked segments idempotently, rejects conflicting chunkSeq, invalidates stale digest on append, and digests minutes/resolutions/actions/risks/pathways', async () => {
    const { prisma } = makeMockPrisma({});
    const privacy = new HealthcarePrivacyService(prisma, makeMockEmitter());
    const service = new MeetingSecretaryService(prisma, privacy);

    const session = await service.startRecordingSession('biz-1', 'user-1', {
      title: 'Q4 Procurement & Expansion Board Meeting',
      captureSource: 'IN_APP_RECORDING',
      meetingType: 'BOARD',
      recordingConsentConfirmed: true,
      participants: [
        { name: 'Founder A', email: 'fa@company.tt', role: 'FOUNDER' },
        { name: 'Ops Manager', email: 'ops@company.tt', role: 'MANAGER' },
        { name: 'Staff Member', email: 'staff@company.tt', role: 'STAFF' },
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
        text: 'Action: Review the customs broker schedule by Friday.',
      },
    ];

    // Append twice to verify resilient idempotency by identical chunkSeq
    await service.appendTranscriptSegments('biz-1', 'user-1', session.id, segments);
    const afterRetry = await service.appendTranscriptSegments(
      'biz-1',
      'user-1',
      session.id,
      segments,
    );
    expect(afterRetry.segments.length).toBe(3);

    // Conflicting chunkSeq overwrite -> ConflictException
    await expect(
      service.appendTranscriptSegments('biz-1', 'user-1', session.id, [
        {
          chunkSeq: 1,
          speakerName: 'Founder A',
          speakerRole: 'FOUNDER',
          startOffsetSec: 0,
          endOffsetSec: 45,
          text: 'Tampered resolution text',
        },
      ]),
    ).rejects.toBeInstanceOf(ConflictException);

    const digested = await service.digestMeeting('biz-1', 'user-1', session.id);
    expect(digested.status).toBe('DIGESTED');
    expect(digested.digest).toBeDefined();

    // Minutes grounded in observed transcript
    expect(digested.digest!.minutes.epistemicTag).toBe('OBSERVED_TRANSCRIPT');
    expect(digested.digest!.minutes.attendeesPresent).toContain('Founder A');
    expect(digested.digest!.minutes.attendeesPresent).toContain('Ops Manager');

    // Formal resolution extracted & flagged for Authority Matrix review
    expect(digested.digest!.resolutions.length).toBeGreaterThanOrEqual(1);
    expect(digested.digest!.resolutions[0].requiresAuthorityMatrixReview).toBe(true);
    expect(digested.digest!.resolutions[0].sourceSegmentSeqs).toContain(1);

    // Risk assessment derived with HIGH severity
    expect(digested.digest!.risks.length).toBeGreaterThanOrEqual(1);
    expect(digested.digest!.risks[0].epistemicTag).toBe('DERIVED_ASSESSMENT');
    expect(digested.digest!.risks[0].severity).toBe('HIGH');

    // Action item extracted via fixed "Action:" regex
    expect(digested.digest!.actionItems.length).toBeGreaterThanOrEqual(1);
    expect(digested.digest!.actionItems[0].ownerName).toBe('Ops Manager');

    // Strategic pathways synthesized
    expect(digested.digest!.strategicPathways.length).toBeGreaterThanOrEqual(2);
    expect(
      digested.digest!.strategicPathways.every(
        (p) => p.epistemicTag === 'RECOMMENDED_PATHWAY',
      ),
    ).toBe(true);

    // Appending a new segment after DIGESTED resets status to RECORDING and clears stale digest!
    const afterLateChunk = await service.appendTranscriptSegments(
      'biz-1',
      'user-1',
      session.id,
      [
        {
          chunkSeq: 4,
          speakerName: 'Ops Manager',
          speakerRole: 'MANAGER',
          startOffsetSec: 131,
          endOffsetSec: 150,
          text: 'Ops will follow up with the warehouse manager.',
        },
      ],
    );
    expect(afterLateChunk.status).toBe('RECORDING');
    expect(afterLateChunk.digest).toBeNull();

    // Cannot finalize stale RECORDING meeting before re-digesting
    await expect(
      service.finalizeAndDistribute('biz-1', 'user-admin', session.id, {
        channel: 'EMAIL',
        allowExternalRecipients: false,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Re-digest -> role-scoped briefings properly isolate BOARD/OPS/TEAM/CLIENT
    await service.digestMeeting('biz-1', 'user-1', session.id);
    const briefings = await service.buildStakeholderBriefings('biz-1', session.id);
    const clientBrief = briefings.briefings.find(
      (b) => b.audienceRole === 'CLIENT_EXTERNAL',
    )!;
    const teamBrief = briefings.briefings.find(
      (b) => b.audienceRole === 'TEAM_MEMBER',
    )!;
    const opsBrief = briefings.briefings.find(
      (b) => b.audienceRole === 'OPERATIONS_LEAD',
    )!;
    expect(JSON.stringify(clientBrief)).not.toContain('75,000');
    expect(JSON.stringify(clientBrief)).not.toContain('dividend');
    expect(JSON.stringify(clientBrief)).not.toContain('customs delay');
    expect(teamBrief.resolutions).toEqual([]);
    expect(teamBrief.strategicPathways).toEqual([]);
    expect(opsBrief.resolutions).toEqual([]); // reserved board resolution excluded from ops lead
  });

  it('scrubs inline PHI (including NFKC/zero-width/SSN/DOB/formatted phones) across ALL read/write surfaces under HEALTHCARE_STRICT and isolates CLIENT_EXTERNAL', async () => {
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
    const privacy = new HealthcarePrivacyService(prisma, makeMockEmitter());
    const service = new MeetingSecretaryService(prisma, privacy);

    const session = await service.startRecordingSession('biz-1', 'user-1', {
      title: 'Clinical Sync for jane.doe@example.com',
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
        text: 'Resolved: Approved new onboarding protocol for homecare referrals. Risk: Internal nurse staffing shortfall. Patient email jane\u200B.doe@example.com phone (868) 555-0199 MRN-994821 SSN 123-45-6789 DOB=1985-04-12.',
      },
    ]);

    const digested = await service.digestMeeting('biz-1', 'user-1', session.id);
    const fetched = await service.getMeeting('biz-1', session.id);
    const listed = await service.listMeetings('biz-1');
    const briefings = await service.buildStakeholderBriefings('biz-1', session.id);

    const clientBrief = briefings.briefings.find(
      (b) => b.audienceRole === 'CLIENT_EXTERNAL',
    );
    const boardBrief = briefings.briefings.find(
      (b) => b.audienceRole === 'BOARD_EXECUTIVE',
    );

    expect(clientBrief).toBeDefined();
    expect(boardBrief).toBeDefined();

    // Client briefing must NEVER expose internal risks, even when combined in same segment as "Resolved:"
    expect(clientBrief!.risks).toEqual([]);
    expect(clientBrief!.resolutions).toEqual([]);
    expect(clientBrief!.strategicPathways).toEqual([]);
    expect(clientBrief!.internalMattersRedacted).toBe(true);
    expect(JSON.stringify(clientBrief)).not.toContain('staffing shortfall');

    // HEALTHCARE_STRICT must scrub ALL PHI across briefings, getMeeting, listMeetings, and digestMeeting
    for (const surface of [briefings, fetched, listed, digested]) {
      const serialized = JSON.stringify(surface);
      expect(serialized).not.toContain('jane.doe@example.com');
      expect(serialized).not.toContain('868) 555-0199');
      expect(serialized).not.toContain('MRN-994821');
      expect(serialized).not.toContain('123-45-6789');
      expect(serialized).not.toContain('1985-04-12');
    }
    expect(boardBrief!.phiScrubbed).toBe(true);
  });

  it('enforces CMO/CIO meeting_ingestion kill-switch on ALL write/briefing paths, gates external distribution, and locks finalized minutes immutably', async () => {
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
    const privacy = new HealthcarePrivacyService(prisma, makeMockEmitter());
    const service = new MeetingSecretaryService(prisma, privacy);

    // Kill-switch active -> startRecordingSession itself is halted fail-closed!
    await expect(
      service.startRecordingSession('biz-1', 'user-1', {
        title: 'Clinical Safety Review',
        captureSource: 'IN_APP_RECORDING',
        meetingType: 'CLINICAL_OPS',
        recordingConsentConfirmed: true,
        participants: [
          { name: 'CMO', email: 'cmo@med.tt', role: 'DIRECTOR' },
          { name: 'External Partner', email: 'ext@partner.tt', role: 'CLIENT' },
        ],
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    // Lift kill-switch -> start session
    (state.metaData as { healthcarePrivacy: { killSwitch: { active: boolean } } }).healthcarePrivacy.killSwitch.active =
      false;
    const session = await service.startRecordingSession('biz-1', 'user-1', {
      title: 'Clinical Safety Review',
      captureSource: 'IN_APP_RECORDING',
      meetingType: 'CLINICAL_OPS',
      recordingConsentConfirmed: true,
      participants: [
        { name: 'CMO', email: 'cmo@med.tt', role: 'DIRECTOR' },
        { name: 'External Partner', email: 'ext@partner.tt', role: 'CLIENT' },
      ],
    });

    // Re-activate kill-switch -> appendTranscriptSegments halted fail-closed!
    (state.metaData as { healthcarePrivacy: { killSwitch: { active: boolean } } }).healthcarePrivacy.killSwitch.active =
      true;
    await expect(
      service.appendTranscriptSegments('biz-1', 'user-1', session.id, [
        {
          chunkSeq: 1,
          speakerName: 'CMO',
          startOffsetSec: 0,
          endOffsetSec: 20,
          text: 'Resolved: Hold automated outreach pending review.',
        },
      ]),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    // Lift kill-switch -> append, re-activate -> digest halted!
    (state.metaData as { healthcarePrivacy: { killSwitch: { active: boolean } } }).healthcarePrivacy.killSwitch.active =
      false;
    await service.appendTranscriptSegments('biz-1', 'user-1', session.id, [
      {
        chunkSeq: 1,
        speakerName: 'CMO',
        startOffsetSec: 0,
        endOffsetSec: 20,
        text: 'Resolved: Hold automated outreach pending review.',
      },
    ]);

    (state.metaData as { healthcarePrivacy: { killSwitch: { active: boolean } } }).healthcarePrivacy.killSwitch.active =
      true;
    await expect(
      service.digestMeeting('biz-1', 'user-1', session.id),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    // Lift -> digest; re-activate -> briefings & finalize halted!
    (state.metaData as { healthcarePrivacy: { killSwitch: { active: boolean } } }).healthcarePrivacy.killSwitch.active =
      false;
    await service.digestMeeting('biz-1', 'user-1', session.id);

    (state.metaData as { healthcarePrivacy: { killSwitch: { active: boolean } } }).healthcarePrivacy.killSwitch.active =
      true;
    await expect(
      service.buildStakeholderBriefings('biz-1', session.id),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(
      service.finalizeAndDistribute('biz-1', 'user-admin', session.id, {
        channel: 'EMAIL',
        allowExternalRecipients: false,
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    // Lift -> finalize with allowExternalRecipients=false excludes CLIENT_EXTERNAL
    (state.metaData as { healthcarePrivacy: { killSwitch: { active: boolean } } }).healthcarePrivacy.killSwitch.active =
      false;
    await expect(
      service.finalizeAndDistribute('biz-1', 'user-admin', session.id, {
        channel: 'EMAIL',
        allowExternalRecipients: 'true' as unknown as boolean,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    const finalized = await service.finalizeAndDistribute(
      'biz-1',
      'user-admin',
      session.id,
      {
        channel: 'EMAIL',
        allowExternalRecipients: false,
      },
    );
    expect(finalized.status).toBe('FINALIZED');
    expect(finalized.distributionLog.length).toBe(1);
    expect(finalized.distributionLog[0].audienceRole).toBe('BOARD_EXECUTIVE');

    // Immutable once finalized -> append, digest, AND finalize ALL throw ConflictException!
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
    await expect(
      service.digestMeeting('biz-1', 'user-1', session.id),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.finalizeAndDistribute('biz-1', 'user-admin', session.id, {
        channel: 'EMAIL',
        allowExternalRecipients: false,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('fails closed on corrupted Business.metaData or store version and guards all MeetingSecretaryController endpoints', async () => {
    const { prisma } = makeMockPrisma({
      meetingSecretaryStore: 'corrupted-not-an-object',
    });
    const privacy = new HealthcarePrivacyService(prisma, makeMockEmitter());
    const service = new MeetingSecretaryService(prisma, privacy);

    await expect(service.listMeetings('biz-1')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );

    const { prisma: badVerPrisma } = makeMockPrisma({
      meetingSecretaryStore: { version: 99, sessions: [] },
    });
    const badVerService = new MeetingSecretaryService(
      badVerPrisma,
      new HealthcarePrivacyService(badVerPrisma, makeMockEmitter()),
    );
    await expect(badVerService.listMeetings('biz-1')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );

    const guards = Reflect.getMetadata(GUARDS_METADATA, MeetingSecretaryController);
    expect(guards).toEqual([
      AuthGuard,
      BusinessGuard,
      ModuleScopeGuard,
      RateLimitGuard,
    ]);

    const proto = MeetingSecretaryController.prototype as unknown as Record<
      string,
      unknown
    >;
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
