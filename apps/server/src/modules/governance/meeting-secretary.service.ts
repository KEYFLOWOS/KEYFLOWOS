import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import { HealthcarePrivacyService } from './healthcare-privacy.service';
import type { HealthcarePrivacyPolicy } from './healthcare-privacy.types';
import type {
  BriefingAudienceRole,
  CompanySecretaryMinutes,
  FinalizeMeetingInput,
  MeetingActionItem,
  MeetingCaptureSource,
  MeetingDigest,
  MeetingDistributionRecord,
  MeetingParticipant,
  MeetingParticipantRole,
  MeetingResolutionItem,
  MeetingRiskAssessment,
  MeetingSecretaryStore,
  MeetingSessionRecord,
  MeetingSessionStatus,
  MeetingTranscriptSegment,
  MeetingType,
  StakeholderBriefing,
  StakeholderBriefingsBundle,
  StartMeetingSessionInput,
  StrategicPathwayOption,
} from './meeting-secretary.types';
import {
  EMAIL_RE,
  GOOGLE_MEET_CODE_RE,
  MAX_SEGMENTS_PER_MEETING,
  MAX_SESSIONS_PER_BUSINESS,
  VALID_CAPTURE_SOURCES,
  VALID_CHANNELS,
  VALID_MEETING_TYPES,
  VALID_PARTICIPANT_ROLES,
  deepScrubInlinePhi,
  hasControlChar,
  isPlainRecord,
  maskEmailForReadSurface,
  parseStore,
  scrubInlinePhiText,
  segmentsEqual,
} from './meeting-secretary.domain';
import { MeetingDigestBriefingDelegate } from './meeting-digest-and-briefing.delegate';

@Injectable()
export class MeetingSecretaryService {
  private readonly digestBriefingDelegate: MeetingDigestBriefingDelegate;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(HealthcarePrivacyService)
    private readonly healthcarePrivacy: HealthcarePrivacyService,
  ) {
    this.digestBriefingDelegate = new MeetingDigestBriefingDelegate(this.healthcarePrivacy);
  }

  private mustScrubPhi(privacyPolicy: HealthcarePrivacyPolicy): boolean {
    return (
      privacyPolicy.privacyTier === 'HEALTHCARE_STRICT' ||
      privacyPolicy.stripPhiFromExecutiveAggregates
    );
  }

  private assertNotKillSwitched(privacyPolicy: HealthcarePrivacyPolicy): void {
    const halted =
      privacyPolicy.killSwitch.active &&
      (privacyPolicy.killSwitch.haltedFlows.length === 0 ||
        privacyPolicy.killSwitch.haltedFlows.includes('meeting_ingestion'));
    if (halted) {
      throw new ServiceUnavailableException(
        `Meeting Secretary halted by active privacy/clinical kill-switch: ${privacyPolicy.killSwitch.reason ?? 'emergency hold'}`,
      );
    }
  }

  private sanitizeSessionForPrivacyTier(
    session: MeetingSessionRecord,
    privacyPolicy: HealthcarePrivacyPolicy,
  ): MeetingSessionRecord {
    if (!this.mustScrubPhi(privacyPolicy)) return session;

    const scrubbedDigest = session.digest
      ? (this.healthcarePrivacy.scrubPhiForExecutiveSurface(
          deepScrubInlinePhi(session.digest),
        ) as MeetingDigest)
      : null;

    return {
      ...session,
      title: scrubInlinePhiText(session.title),
      participants: session.participants.map((p) => ({
        ...p,
        name: scrubInlinePhiText(p.name),
        email: maskEmailForReadSurface(p.email),
      })),
      segments: session.segments.map((seg) => ({
        ...seg,
        speakerName: scrubInlinePhiText(seg.speakerName),
        text: scrubInlinePhiText(seg.text),
      })),
      digest: scrubbedDigest,
      distributionLog: session.distributionLog.map((entry) => ({
        ...entry,
        recipientName: scrubInlinePhiText(entry.recipientName),
        recipientEmail: maskEmailForReadSurface(entry.recipientEmail),
      })),
    };
  }

  async listMeetings(businessId: string): Promise<
    Array<{
      id: string;
      title: string;
      captureSource: MeetingCaptureSource;
      meetingType: MeetingType;
      status: MeetingSessionRecord['status'];
      segmentCount: number;
      createdAt: string;
      updatedAt: string;
    }>
  > {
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
    const scrub = this.mustScrubPhi(privacyPolicy);

    return store.sessions.map((s) => ({
      id: s.id,
      title: scrub ? scrubInlinePhiText(s.title) : s.title,
      captureSource: s.captureSource,
      meetingType: s.meetingType,
      status: s.status,
      segmentCount: s.segments.length,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    }));
  }

  async getMeeting(
    businessId: string,
    meetingId: string,
  ): Promise<MeetingSessionRecord> {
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
    const session = store.sessions.find((s) => s.id === meetingId);
    if (!session) {
      throw new NotFoundException(`Meeting session "${meetingId}" not found`);
    }
    return this.sanitizeSessionForPrivacyTier(session, privacyPolicy);
  }

  async startRecordingSession(
    businessId: string,
    actorId: string,
    input: StartMeetingSessionInput,
  ): Promise<MeetingSessionRecord> {
    if (!isPlainRecord(input)) {
      throw new BadRequestException('Meeting session payload must be a JSON object');
    }

    const title = typeof input.title === 'string' ? input.title.trim() : '';
    if (title.length < 2 || title.length > 200 || hasControlChar(title)) {
      throw new BadRequestException(
        'title must be 2..200 characters without control characters',
      );
    }

    if (
      typeof input.captureSource !== 'string' ||
      !VALID_CAPTURE_SOURCES.has(input.captureSource)
    ) {
      throw new BadRequestException(
        'captureSource must be "IN_APP_RECORDING" or "GOOGLE_MEET_AUTO_INGEST"',
      );
    }

    if (
      typeof input.meetingType !== 'string' ||
      !VALID_MEETING_TYPES.has(input.meetingType)
    ) {
      throw new BadRequestException('meetingType is invalid');
    }

    if (input.recordingConsentConfirmed !== true) {
      throw new BadRequestException(
        'Explicit recordingConsentConfirmed=true is required before capturing or ingesting meeting audio/transcripts',
      );
    }

    let googleMeetCode: string | null = null;
    if (input.captureSource === 'GOOGLE_MEET_AUTO_INGEST') {
      const normalized =
        typeof input.googleMeetCode === 'string'
          ? input.googleMeetCode.trim().toLowerCase()
          : '';
      if (!GOOGLE_MEET_CODE_RE.test(normalized)) {
        throw new BadRequestException(
          'GOOGLE_MEET_AUTO_INGEST requires a valid googleMeetCode (xxx-xxxx-xxx)',
        );
      }
      googleMeetCode = normalized;
    }

    if (!Array.isArray(input.participants) || input.participants.length === 0) {
      throw new BadRequestException('At least one meeting participant is required');
    }
    if (input.participants.length > 100) {
      throw new BadRequestException('Maximum 100 participants per meeting session');
    }

    const seenEmails = new Set<string>();
    const cleanedParticipants: MeetingParticipant[] = input.participants.map(
      (raw, idx) => {
        if (!isPlainRecord(raw)) {
          throw new BadRequestException(`participants[${idx}] must be an object`);
        }
        const name = typeof raw.name === 'string' ? raw.name.trim() : '';
        const email =
          typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
        const role = raw.role as MeetingParticipantRole;
        if (name.length < 1 || name.length > 120 || hasControlChar(name)) {
          throw new BadRequestException(`participants[${idx}].name is invalid`);
        }
        if (
          email.length === 0 ||
          email.length > 254 ||
          hasControlChar(email) ||
          !EMAIL_RE.test(email)
        ) {
          throw new BadRequestException(`participants[${idx}].email is invalid`);
        }
        if (seenEmails.has(email)) {
          throw new BadRequestException(
            `Duplicate participant email at participants[${idx}]`,
          );
        }
        seenEmails.add(email);
        if (typeof role !== 'string' || !VALID_PARTICIPANT_ROLES.has(role)) {
          throw new BadRequestException(`participants[${idx}].role is invalid`);
        }
        return { name, email, role };
      },
    );

    const nowIso = new Date().toISOString();
    const record: MeetingSessionRecord = {
      id: `mtg_${randomUUID()}`,
      businessId,
      title,
      captureSource: input.captureSource,
      meetingType: input.meetingType,
      googleMeetCode,
      recordingConsentConfirmed: true,
      recordingConsentConfirmedBy: actorId,
      recordingConsentConfirmedAt: nowIso,
      status: 'RECORDING',
      participants: cleanedParticipants,
      segments: [],
      digest: null,
      distributionLog: [],
      createdAt: nowIso,
      createdBy: actorId,
      updatedAt: nowIso,
    };

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      // Enforce CMO/CIO meeting_ingestion kill-switch atomically under lock
      const privacyPolicy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        businessId,
        business.metaData,
      );
      this.assertNotKillSwitched(privacyPolicy);

      const store = parseStore(business.metaData);
      if (store.sessions.length >= MAX_SESSIONS_PER_BUSINESS) {
        throw new BadRequestException(
          `Maximum stored meeting sessions (${MAX_SESSIONS_PER_BUSINESS}) reached`,
        );
      }
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      const nextStore: MeetingSecretaryStore = {
        version: 1,
        sessions: [...store.sessions, record],
      };

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            meetingSecretaryStore: nextStore,
          } as never,
        },
      });

      return this.sanitizeSessionForPrivacyTier(record, privacyPolicy);
    });
  }

  async appendTranscriptSegments(
    businessId: string,
    _actorId: string,
    meetingId: string,
    segments: MeetingTranscriptSegment[],
  ): Promise<MeetingSessionRecord> {
    if (!Array.isArray(segments) || segments.length === 0) {
      throw new BadRequestException('segments must be a non-empty array');
    }
    if (segments.length > 500) {
      throw new BadRequestException('Maximum 500 segments per append batch');
    }

    const batchBySeq = new Map<number, MeetingTranscriptSegment>();
    const cleaned: MeetingTranscriptSegment[] = segments.map((seg, idx) => {
      if (!isPlainRecord(seg)) {
        throw new BadRequestException(`segments[${idx}] must be an object`);
      }
      if (
        typeof seg.chunkSeq !== 'number' ||
        !Number.isInteger(seg.chunkSeq) ||
        seg.chunkSeq < 1
      ) {
        throw new BadRequestException(
          `segments[${idx}].chunkSeq must be a positive integer`,
        );
      }
      const speakerName =
        typeof seg.speakerName === 'string' ? seg.speakerName.trim() : '';
      if (
        !speakerName ||
        speakerName.length > 120 ||
        hasControlChar(speakerName)
      ) {
        throw new BadRequestException(`segments[${idx}].speakerName is invalid`);
      }
      if (
        seg.speakerRole !== undefined &&
        (typeof seg.speakerRole !== 'string' ||
          !VALID_PARTICIPANT_ROLES.has(seg.speakerRole))
      ) {
        throw new BadRequestException(`segments[${idx}].speakerRole is invalid`);
      }
      if (
        typeof seg.startOffsetSec !== 'number' ||
        typeof seg.endOffsetSec !== 'number' ||
        !Number.isFinite(seg.startOffsetSec) ||
        !Number.isFinite(seg.endOffsetSec) ||
        seg.startOffsetSec < 0 ||
        seg.endOffsetSec < seg.startOffsetSec
      ) {
        throw new BadRequestException(
          `segments[${idx}] offsets must be finite non-negative with endOffsetSec >= startOffsetSec`,
        );
      }
      const text = typeof seg.text === 'string' ? seg.text.trim() : '';
      if (!text || text.length > 4000 || hasControlChar(text)) {
        throw new BadRequestException(
          `segments[${idx}].text must be 1..4000 characters without control characters`,
        );
      }
      const normalized: MeetingTranscriptSegment = {
        chunkSeq: seg.chunkSeq,
        speakerName,
        speakerRole: seg.speakerRole,
        startOffsetSec: seg.startOffsetSec,
        endOffsetSec: seg.endOffsetSec,
        text,
      };
      const priorInBatch = batchBySeq.get(normalized.chunkSeq);
      if (priorInBatch && !segmentsEqual(priorInBatch, normalized)) {
        throw new ConflictException(
          `Conflicting duplicate chunkSeq ${normalized.chunkSeq} within append batch`,
        );
      }
      batchBySeq.set(normalized.chunkSeq, normalized);
      return normalized;
    });

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      // Enforce CMO/CIO meeting_ingestion kill-switch atomically under lock
      const privacyPolicy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        businessId,
        business.metaData,
      );
      this.assertNotKillSwitched(privacyPolicy);

      const store = parseStore(business.metaData);
      const idx = store.sessions.findIndex((s) => s.id === meetingId);
      if (idx === -1) {
        throw new NotFoundException(`Meeting session "${meetingId}" not found`);
      }
      const session = store.sessions[idx];
      if (session.status === 'FINALIZED') {
        throw new ConflictException(
          'Cannot append transcript segments to a FINALIZED meeting',
        );
      }

      const bySeq = new Map<number, MeetingTranscriptSegment>();
      for (const existing of session.segments) {
        bySeq.set(existing.chunkSeq, existing);
      }

      let addedNewSegment = false;
      for (const incoming of cleaned) {
        const existing = bySeq.get(incoming.chunkSeq);
        if (existing) {
          if (!segmentsEqual(existing, incoming)) {
            throw new ConflictException(
              `Conflicting transcript segment for existing chunkSeq ${incoming.chunkSeq}`,
            );
          }
          // Identical replay -> true idempotent no-op
          continue;
        }
        bySeq.set(incoming.chunkSeq, incoming);
        addedNewSegment = true;
      }

      if (bySeq.size > MAX_SEGMENTS_PER_MEETING) {
        throw new BadRequestException(
          `Meeting exceeds maximum segment limit (${MAX_SEGMENTS_PER_MEETING})`,
        );
      }

      if (!addedNewSegment) {
        return this.sanitizeSessionForPrivacyTier(session, privacyPolicy);
      }

      const mergedSegments = Array.from(bySeq.values()).sort(
        (a, b) => a.chunkSeq - b.chunkSeq,
      );

      // Invalidate any prior digest when new transcript segments arrive (prevents finalizing stale digest)
      const updated: MeetingSessionRecord = {
        ...session,
        status: 'RECORDING',
        digest: null,
        segments: mergedSegments,
        updatedAt: new Date().toISOString(),
      };

      const nextSessions = [...store.sessions];
      nextSessions[idx] = updated;
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            meetingSecretaryStore: {
              version: 1,
              sessions: nextSessions,
            },
          } as never,
        },
      });

      return this.sanitizeSessionForPrivacyTier(updated, privacyPolicy);
    });
  }


  async digestMeeting(
    businessId: string,
    actorId: string,
    meetingId: string,
  ): Promise<MeetingSessionRecord> {
    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const privacyPolicy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        businessId,
        business.metaData,
      );
      this.assertNotKillSwitched(privacyPolicy);

      const store = parseStore(business.metaData);
      const idx = store.sessions.findIndex((s) => s.id === meetingId);
      if (idx === -1) {
        throw new NotFoundException(`Meeting session "${meetingId}" not found`);
      }
      const session = store.sessions[idx];
      if (session.status === 'FINALIZED') {
        throw new ConflictException('Cannot re-digest a FINALIZED meeting');
      }
      if (session.segments.length === 0) {
        throw new BadRequestException(
          'Cannot digest meeting before at least one transcript segment is captured',
        );
      }

      const nowIso = new Date().toISOString();
      const digest = this.digestBriefingDelegate.buildDeterministicDigest(
        session,
        actorId,
        nowIso,
        privacyPolicy,
      );

      const updated: MeetingSessionRecord = {
        ...session,
        status: 'DIGESTED',
        digest,
        updatedAt: nowIso,
      };

      const nextSessions = [...store.sessions];
      nextSessions[idx] = updated;
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            meetingSecretaryStore: {
              version: 1,
              sessions: nextSessions,
            },
          } as never,
        },
      });

      return this.sanitizeSessionForPrivacyTier(updated, privacyPolicy);
    });
  }


  async buildStakeholderBriefings(
    businessId: string,
    meetingId: string,
  ): Promise<StakeholderBriefingsBundle> {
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
    this.assertNotKillSwitched(privacyPolicy);

    const store = parseStore(business.metaData);
    const session = store.sessions.find((s) => s.id === meetingId);
    if (!session) {
      throw new NotFoundException(`Meeting session "${meetingId}" not found`);
    }

    return this.digestBriefingDelegate.buildBriefingsFromState(businessId, session, privacyPolicy, true);
  }

  async finalizeAndDistribute(
    businessId: string,
    actorId: string,
    meetingId: string,
    input: FinalizeMeetingInput,
  ): Promise<MeetingSessionRecord> {
    if (!isPlainRecord(input)) {
      throw new BadRequestException('Finalize payload must be a JSON object');
    }
    if (typeof input.channel !== 'string' || !VALID_CHANNELS.has(input.channel)) {
      throw new BadRequestException('channel must be EMAIL, IN_APP, or WHATSAPP');
    }
    if (
      input.allowExternalRecipients !== undefined &&
      typeof input.allowExternalRecipients !== 'boolean'
    ) {
      throw new BadRequestException('allowExternalRecipients must be a boolean');
    }
    const allowExternal = input.allowExternalRecipients === true;

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      // Evaluate privacy policy, kill-switch, and briefings atomically under row lock (zero TOCTOU)
      const privacyPolicy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        businessId,
        business.metaData,
      );
      this.assertNotKillSwitched(privacyPolicy);

      const store = parseStore(business.metaData);
      const idx = store.sessions.findIndex((s) => s.id === meetingId);
      if (idx === -1) {
        throw new NotFoundException(`Meeting session "${meetingId}" not found`);
      }
      const session = store.sessions[idx];
      if (session.status === 'FINALIZED') {
        throw new ConflictException('Meeting is already FINALIZED');
      }
      if (session.status !== 'DIGESTED' || !session.digest) {
        throw new BadRequestException(
          'Meeting must be freshly digested before finalization and distribution',
        );
      }

      const briefingsBundle = this.digestBriefingDelegate.buildBriefingsFromState(
        businessId,
        session,
        privacyPolicy,
        false,
      );

      const nowIso = new Date().toISOString();
      const distributionLog: MeetingDistributionRecord[] = [];
      for (const briefing of briefingsBundle.briefings) {
        if (briefing.audienceRole === 'CLIENT_EXTERNAL' && !allowExternal) {
          continue;
        }
        for (const r of briefing.recipients) {
          distributionLog.push({
            recipientName: r.name,
            recipientEmail: r.email,
            audienceRole: briefing.audienceRole,
            channel: input.channel,
            dispatchedAt: nowIso,
            dispatchedBy: actorId,
            phiScrubbed: briefing.phiScrubbed,
            internalMattersRedacted: briefing.internalMattersRedacted,
          });
        }
      }

      if (distributionLog.length === 0) {
        throw new BadRequestException(
          'No eligible recipients for distribution (set allowExternalRecipients=true to distribute to external/client participants)',
        );
      }

      const updated: MeetingSessionRecord = {
        ...session,
        status: 'FINALIZED',
        distributionLog,
        finalizedAt: nowIso,
        finalizedBy: actorId,
        updatedAt: nowIso,
      };

      const nextSessions = [...store.sessions];
      nextSessions[idx] = updated;
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            meetingSecretaryStore: {
              version: 1,
              sessions: nextSessions,
            },
          } as never,
        },
      });

      return this.sanitizeSessionForPrivacyTier(updated, privacyPolicy);
    });
  }
}

