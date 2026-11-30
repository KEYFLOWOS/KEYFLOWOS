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

const VALID_CAPTURE_SOURCES = new Set<MeetingCaptureSource>([
  'IN_APP_RECORDING',
  'GOOGLE_MEET_AUTO_INGEST',
]);
const VALID_MEETING_TYPES = new Set<MeetingType>([
  'BOARD',
  'EXECUTIVE',
  'OPERATIONS',
  'CLINICAL_OPS',
  'CLIENT',
  'INVESTOR',
]);
const VALID_STATUSES = new Set<MeetingSessionStatus>([
  'RECORDING',
  'DIGESTED',
  'FINALIZED',
]);
const VALID_PARTICIPANT_ROLES = new Set<MeetingParticipantRole>([
  'FOUNDER',
  'DIRECTOR',
  'EXECUTIVE',
  'MANAGER',
  'STAFF',
  'CLIENT',
  'EXTERNAL_ADVISOR',
]);
const VALID_CHANNELS = new Set(['EMAIL', 'IN_APP', 'WHATSAPP']);
const GOOGLE_MEET_CODE_RE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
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
const INVISIBLE_UNICODE_RE = /[\p{Cf}\u034F\uFE00-\uFE0F]/gu;

// Bounded linear-time email validator (caller enforces length <= 254 first)
const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;

const RESOLUTION_RE =
  /\b(resolved|approved|agreed|voted|authorized|authorised|ratified|passed|decided)\b/i;
const AUTHORITY_TRIGGER_RE =
  /((?:[$£€]|(?:TTD|USD|EUR|GBP)\s*)[\d,]+(?:\.\d+)?(?:\s*[kKmMbB])?|\b(?:dividend|equity|loan|shareholder|director|board|lease|capital|acquisition|borrowing|pledge|merger|layoff|termination|settlement|valuation|salary|bonus|indemnity|guarantee|insolvency)\b)/gi;
const ACTION_RE =
  /\b(?:action\s*:|(?:will\s+[a-z]+|follow\s+up|deliver|send|assign|schedule|prepare|submit|complete|finalize)\b)/i;
const DUE_HINT_RE =
  /\b(by\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|end\s+of\s+(?:day|week|month|quarter)|eod|eow|q[1-4]|\d{4}-\d{2}-\d{2})|within\s+\d+\s+(?:hours?|days?|weeks?))\b/i;
const RISK_RE =
  /\b(risk|blocked|blocker|delay|delayed|overdue|shortfall|compliance|breach|recall|expired|incident|sla|outage|churn|litigation)\b/i;
const HIGH_SEVERITY_RISK_RE =
  /\b(breach|recall|overdue|sla|litigation|outage|critical|compliance|shortfall)\b/i;

// Hardened inline free-text PHI patterns (applied after NFKC + invisible strip)
const INLINE_EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const INLINE_SSN_RE = /\b\d{3}[-\s]\d{2}[-\s]\d{4}\b/g;
const INLINE_PHONE_RE =
  /(?:(?:\+\d{1,3}[\s./-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s./-]\d{3,4}[\s./-]\d{3,4}(?!\d))/g;
const INLINE_MRN_RE =
  /\b(?:MRN|Medical\s+Record(?:\s*(?:Number|#))?|Patient\s*(?:ID|#)|Chart\s*#|NHI|SSN|TRN)[\s:#=-]*[A-Za-z0-9](?:[A-Za-z0-9\s-]{2,20}[A-Za-z0-9])\b/gi;
const INLINE_DOB_RE =
  /\b(?:D\.?O\.?B\.?|date\s+of\s+birth|born)[\s:=.-]*(?:\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{2,4}|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{2,4})\b/gi;

const MAX_SESSIONS_PER_BUSINESS = 200;
const MAX_SEGMENTS_PER_MEETING = 2000;
const MAX_SCRUB_DEPTH = 20;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseStore(rawMeta: unknown): MeetingSecretaryStore {
  if (rawMeta === null || rawMeta === undefined) {
    return { version: 1, sessions: [] };
  }
  if (!isPlainRecord(rawMeta)) {
    throw new ServiceUnavailableException(
      'Business metadata is corrupted; refusing fail-open meeting secretary fallback',
    );
  }
  const rawStore = rawMeta.meetingSecretaryStore;
  if (rawStore === undefined || rawStore === null) {
    return { version: 1, sessions: [] };
  }
  if (
    !isPlainRecord(rawStore) ||
    rawStore.version !== 1 ||
    !Array.isArray(rawStore.sessions)
  ) {
    throw new ServiceUnavailableException(
      'Stored meetingSecretaryStore is corrupted; refusing fail-open fallback',
    );
  }

  for (const item of rawStore.sessions) {
    if (
      !isPlainRecord(item) ||
      typeof item.id !== 'string' ||
      item.id.length === 0 ||
      typeof item.title !== 'string' ||
      typeof item.status !== 'string' ||
      !VALID_STATUSES.has(item.status as MeetingSessionStatus) ||
      !Array.isArray(item.participants) ||
      !Array.isArray(item.segments) ||
      !Array.isArray(item.distributionLog)
    ) {
      throw new ServiceUnavailableException(
        'Stored meetingSecretaryStore contains a corrupted session record; refusing fail-open fallback',
      );
    }
  }

  return {
    version: 1,
    sessions: rawStore.sessions as MeetingSessionRecord[],
  };
}

function scrubInlinePhiText(text: string): string {
  const normalized = text.normalize('NFKC').replace(INVISIBLE_UNICODE_RE, '');
  return normalized
    .replace(INLINE_EMAIL_RE, '[REDACTED_EMAIL]')
    .replace(INLINE_MRN_RE, '[REDACTED_MEDICAL_ID]')
    .replace(INLINE_DOB_RE, '[REDACTED_DOB]')
    .replace(INLINE_SSN_RE, '[REDACTED_SSN]')
    .replace(INLINE_PHONE_RE, '[REDACTED_PHONE]');
}

function deepScrubInlinePhi<T>(value: T, depth = 0): T {
  if (depth > MAX_SCRUB_DEPTH) {
    return '[REDACTED_DEPTH_LIMIT]' as unknown as T;
  }
  if (typeof value === 'string') {
    return scrubInlinePhiText(value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((v) => deepScrubInlinePhi(v, depth + 1)) as unknown as T;
  }
  if (isPlainRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = deepScrubInlinePhi(v, depth + 1);
    }
    return out as T;
  }
  return value;
}

function maskEmailForReadSurface(email: string): string {
  const at = email.indexOf('@');
  if (at <= 0) return '[REDACTED_EMAIL]';
  const domain = email.slice(at + 1);
  return `${email[0]}***@${domain}`;
}

function audienceForRole(role: MeetingParticipantRole): BriefingAudienceRole {
  if (role === 'FOUNDER' || role === 'DIRECTOR' || role === 'EXECUTIVE') {
    return 'BOARD_EXECUTIVE';
  }
  if (role === 'MANAGER') return 'OPERATIONS_LEAD';
  if (role === 'STAFF') return 'TEAM_MEMBER';
  return 'CLIENT_EXTERNAL';
}

function classifyRiskCategory(
  text: string,
): MeetingRiskAssessment['category'] {
  if (/\b(compliance|breach|recall|litigation|audit|privacy|hipaa)\b/i.test(text)) {
    return 'COMPLIANCE';
  }
  if (/\b(shortfall|cash|margin|cost|budget|dividend|loan|debt|revenue)\b/i.test(text)) {
    return 'FINANCIAL';
  }
  if (/\b(delay|delayed|overdue|deadline|sla|schedule|customs|shipment)\b/i.test(text)) {
    return 'TIMELINE';
  }
  return 'OPERATIONAL';
}

function segmentsEqual(
  a: MeetingTranscriptSegment,
  b: MeetingTranscriptSegment,
): boolean {
  return (
    a.chunkSeq === b.chunkSeq &&
    a.speakerName === b.speakerName &&
    (a.speakerRole ?? undefined) === (b.speakerRole ?? undefined) &&
    a.startOffsetSec === b.startOffsetSec &&
    a.endOffsetSec === b.endOffsetSec &&
    a.text === b.text
  );
}

@Injectable()
export class MeetingSecretaryService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(HealthcarePrivacyService)
    private readonly healthcarePrivacy: HealthcarePrivacyService,
  ) {}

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

  private buildDeterministicDigest(
    session: MeetingSessionRecord,
    actorId: string,
    nowIso: string,
    privacyPolicy: HealthcarePrivacyPolicy,
  ): MeetingDigest {
    const attendeesDeclared = session.participants.map((p) => p.name);
    const attendeesPresent = Array.from(
      new Set(session.segments.map((s) => s.speakerName)),
    );
    const totalDurationSeconds = session.segments.reduce(
      (max, seg) => Math.max(max, seg.endOffsetSec),
      0,
    );

    const discussionPoints = session.segments.map((seg, i) => ({
      topicIndex: i + 1,
      speakerName: seg.speakerName,
      summary: seg.text,
      sourceSegmentSeqs: [seg.chunkSeq],
    }));

    const resolutions: MeetingResolutionItem[] = [];
    const actionItems: MeetingActionItem[] = [];
    const risks: MeetingRiskAssessment[] = [];

    for (const seg of session.segments) {
      const triggerMap = new Map<string, string>();
      for (const m of seg.text.matchAll(AUTHORITY_TRIGGER_RE)) {
        const key = m[0].toLowerCase();
        if (!triggerMap.has(key)) triggerMap.set(key, m[0]);
      }
      const uniqueTriggers = Array.from(triggerMap.values());
      const hasAuthorityTrigger = uniqueTriggers.length > 0;
      const hasRisk = RISK_RE.test(seg.text);
      const isExternalSafe =
        session.meetingType === 'CLIENT' && !hasAuthorityTrigger && !hasRisk;

      if (RESOLUTION_RE.test(seg.text)) {
        resolutions.push({
          id: `res_${seg.chunkSeq}`,
          epistemicTag: 'OBSERVED_TRANSCRIPT',
          proposedBy: seg.speakerName,
          resolutionText: seg.text,
          requiresAuthorityMatrixReview: hasAuthorityTrigger,
          authorityTriggers: uniqueTriggers,
          externalSafe: isExternalSafe,
          sourceSegmentSeqs: [seg.chunkSeq],
        });
      }

      if (ACTION_RE.test(seg.text)) {
        const dueMatch = DUE_HINT_RE.exec(seg.text);
        actionItems.push({
          id: `act_${seg.chunkSeq}`,
          epistemicTag: 'OBSERVED_TRANSCRIPT',
          ownerName: seg.speakerName,
          description: seg.text,
          dueHint: dueMatch ? dueMatch[0] : null,
          priority:
            HIGH_SEVERITY_RISK_RE.test(seg.text) || dueMatch !== null
              ? 'HIGH'
              : 'MEDIUM',
          externalSafe: isExternalSafe,
          sourceSegmentSeqs: [seg.chunkSeq],
        });
      }

      if (hasRisk) {
        const category = classifyRiskCategory(seg.text);
        const severity: MeetingRiskAssessment['severity'] =
          HIGH_SEVERITY_RISK_RE.test(seg.text) ? 'HIGH' : 'MEDIUM';
        risks.push({
          id: `rsk_${seg.chunkSeq}`,
          epistemicTag: 'DERIVED_ASSESSMENT',
          category,
          severity,
          summary: seg.text,
          recommendedMitigation:
            category === 'TIMELINE'
              ? 'Escalate vendor/logistics SLA owner immediately and publish contingency ETA to impacted stakeholders.'
              : category === 'COMPLIANCE'
                ? 'Route to Compliance/Governance register with mandatory CAPA owner and freeze affected automation until cleared.'
                : category === 'FINANCIAL'
                  ? 'Run cash-flow sensitivity check and verify spend against Authority Matrix rolling caps before disbursement.'
                  : 'Assign single-threaded operations owner with 48-hour checkpoint review.',
          sourceSegmentSeqs: [seg.chunkSeq],
        });
      }
    }

    const allSeqs = session.segments.map((s) => s.chunkSeq);
    const highRiskCount = risks.filter((r) => r.severity === 'HIGH').length;
    const authorityResCount = resolutions.filter(
      (r) => r.requiresAuthorityMatrixReview,
    ).length;

    const strategicPathways: StrategicPathwayOption[] = [
      {
        id: 'path_stabilize',
        epistemicTag: 'RECOMMENDED_PATHWAY',
        code: 'CONSERVATIVE_STABILIZE',
        title: 'Stabilize SLA & Governance Gates First',
        rationale:
          highRiskCount > 0
            ? `Addresses ${highRiskCount} high-severity risk(s) and ${authorityResCount} authority-gated resolution(s) before committing new operational load.`
            : 'Locks down formal resolution sign-offs and action-item ownership before expanding scope.',
        tradeoffs:
          'Delays aggressive upside initiatives by 1–2 weeks in exchange for zero SLA/compliance regressions.',
        expectedKpiImpact:
          'Protects on-time delivery SLA, cash runway, and board audit readiness.',
        nextConcreteStep:
          authorityResCount > 0
            ? 'Submit flagged resolutions through Authority Matrix approval quorum before executing disbursements.'
            : 'Confirm owners and target dates on every open action item within 24 hours.',
        supportingSegmentSeqs: allSeqs,
      },
      {
        id: 'path_balanced',
        epistemicTag: 'RECOMMENDED_PATHWAY',
        code: 'BALANCED_EXECUTION',
        title: 'Dual-Track Risk Mitigation & Resolution Execution',
        rationale:
          'Runs immediate operational mitigation on detected blockers in parallel with preparing execution checklists for approved resolutions.',
        tradeoffs:
          'Requires tight weekly follow-up across operations and finance owners.',
        expectedKpiImpact:
          'Maintains momentum on approved strategic objectives while capping downside exposure.',
        nextConcreteStep:
          'Distribute role-scoped stakeholder briefings and schedule a 7-day verification checkpoint in Temporal Flow.',
        supportingSegmentSeqs: allSeqs,
      },
    ];

    if (resolutions.length > 0 && highRiskCount === 0) {
      strategicPathways.push({
        id: 'path_accelerate',
        epistemicTag: 'RECOMMENDED_PATHWAY',
        code: 'ACCELERATED_GROWTH',
        title: 'Accelerate Approved Initiatives',
        rationale:
          'Zero high-severity blockers detected; approved resolutions can move directly into execution sprint.',
        tradeoffs: 'Higher execution pace requires real-time KPI monitoring.',
        expectedKpiImpact:
          'Faster revenue/capacity realization from approved decisions.',
        nextConcreteStep:
          'Convert approved action items into tracked project milestones immediately.',
        supportingSegmentSeqs: allSeqs,
      });
    }

    const minutes: CompanySecretaryMinutes = {
      epistemicTag: 'OBSERVED_TRANSCRIPT',
      meetingTitle: session.title,
      meetingType: session.meetingType,
      captureSource: session.captureSource,
      googleMeetCode: session.googleMeetCode,
      attendeesDeclared,
      attendeesPresent,
      totalDurationSeconds,
      executiveSummary: `${session.title}: ${session.segments.length} transcript segment(s) recorded (${totalDurationSeconds}s); ${resolutions.length} resolution(s), ${actionItems.length} action item(s), and ${risks.length} risk(s) derived.`,
      discussionPoints,
    };

    const rawDigest: MeetingDigest = {
      digestedAt: nowIso,
      digestedBy: actorId,
      minutes,
      resolutions,
      actionItems,
      risks,
      strategicPathways,
    };

    if (this.mustScrubPhi(privacyPolicy)) {
      return this.healthcarePrivacy.scrubPhiForExecutiveSurface(
        deepScrubInlinePhi(rawDigest),
      ) as MeetingDigest;
    }

    return rawDigest;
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
      const digest = this.buildDeterministicDigest(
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

  private buildBriefingsFromState(
    businessId: string,
    session: MeetingSessionRecord,
    privacyPolicy: HealthcarePrivacyPolicy,
    maskRecipientEmails: boolean,
  ): StakeholderBriefingsBundle {
    if (session.status === 'RECORDING' || !session.digest) {
      throw new BadRequestException(
        'Meeting must be freshly digested before generating stakeholder briefings',
      );
    }

    const scrubPhi = this.mustScrubPhi(privacyPolicy);
    const isConfidentialMeeting =
      session.meetingType === 'BOARD' ||
      session.meetingType === 'EXECUTIVE' ||
      session.meetingType === 'INVESTOR';

    const groups = new Map<BriefingAudienceRole, MeetingParticipant[]>();
    for (const participant of session.participants) {
      const audience = audienceForRole(participant.role);
      const list = groups.get(audience) ?? [];
      list.push(participant);
      groups.set(audience, list);
    }

    const safeTitle = scrubPhi ? scrubInlinePhiText(session.title) : session.title;
    const briefings: StakeholderBriefing[] = [];

    for (const [audienceRole, recipients] of groups.entries()) {
      const isClient = audienceRole === 'CLIENT_EXTERNAL';
      const isTeam = audienceRole === 'TEAM_MEMBER';
      const isOps = audienceRole === 'OPERATIONS_LEAD';

      let filteredResolutions: MeetingResolutionItem[];
      let filteredActions: MeetingActionItem[];
      let filteredRisks: MeetingRiskAssessment[];
      let filteredPathways: StrategicPathwayOption[];
      let internalMattersRedacted: boolean;
      let executiveSummary: string;

      if (isClient) {
        filteredResolutions = session.digest.resolutions.filter(
          (r) => r.externalSafe,
        );
        filteredActions = session.digest.actionItems.filter(
          (a) => a.externalSafe,
        );
        filteredRisks = [];
        filteredPathways = [];
        internalMattersRedacted = true;
        executiveSummary = `Summary for ${safeTitle}: ${filteredResolutions.length} shared decision(s) and ${filteredActions.length} follow-up item(s).`;
      } else if (isTeam) {
        filteredResolutions = isConfidentialMeeting
          ? []
          : session.digest.resolutions.filter(
              (r) => !r.requiresAuthorityMatrixReview,
            );
        filteredActions = session.digest.actionItems.filter((a) => {
          const triggerHit = AUTHORITY_TRIGGER_RE.test(a.description);
          AUTHORITY_TRIGGER_RE.lastIndex = 0;
          return !triggerHit && !(isConfidentialMeeting && !a.externalSafe);
        });
        filteredRisks = session.digest.risks.filter(
          (r) => r.category !== 'COMPLIANCE' && r.category !== 'FINANCIAL',
        );
        filteredPathways = [];
        internalMattersRedacted = true;
        executiveSummary = `Team briefing for ${safeTitle}: ${filteredResolutions.length} operational decision(s) and ${filteredActions.length} team action item(s).`;
      } else if (isOps) {
        filteredResolutions = session.digest.resolutions.filter(
          (r) => !r.requiresAuthorityMatrixReview,
        );
        filteredActions = session.digest.actionItems;
        filteredRisks = session.digest.risks.filter(
          (r) => r.category !== 'FINANCIAL',
        );
        filteredPathways = session.digest.strategicPathways;
        internalMattersRedacted =
          filteredResolutions.length < session.digest.resolutions.length ||
          filteredRisks.length < session.digest.risks.length;
        executiveSummary = `Operations briefing for ${safeTitle}: ${filteredResolutions.length} operational resolution(s), ${filteredActions.length} action item(s), and ${filteredRisks.length} operational/compliance risk(s).`;
      } else {
        filteredResolutions = session.digest.resolutions;
        filteredActions = session.digest.actionItems;
        filteredRisks = session.digest.risks;
        filteredPathways = session.digest.strategicPathways;
        internalMattersRedacted = false;
        executiveSummary = session.digest.minutes.executiveSummary;
      }

      const formattedRecipients = recipients.map((r) => ({
        name: scrubPhi ? scrubInlinePhiText(r.name) : r.name,
        email:
          scrubPhi && maskRecipientEmails
            ? maskEmailForReadSurface(r.email)
            : r.email,
        role: r.role,
      }));

      let briefing: StakeholderBriefing = {
        audienceRole,
        recipients: formattedRecipients,
        phiScrubbed: scrubPhi,
        internalMattersRedacted,
        executiveSummary,
        resolutions: filteredResolutions,
        actionItems: filteredActions,
        risks: filteredRisks,
        strategicPathways: filteredPathways,
      };

      if (scrubPhi) {
        const scrubbedPayload = this.healthcarePrivacy.scrubPhiForExecutiveSurface(
          deepScrubInlinePhi({
            executiveSummary: briefing.executiveSummary,
            resolutions: briefing.resolutions,
            actionItems: briefing.actionItems,
            risks: briefing.risks,
            strategicPathways: briefing.strategicPathways,
          }),
        ) as Pick<
          StakeholderBriefing,
          | 'executiveSummary'
          | 'resolutions'
          | 'actionItems'
          | 'risks'
          | 'strategicPathways'
        >;
        briefing = {
          ...briefing,
          ...scrubbedPayload,
          recipients: formattedRecipients,
          phiScrubbed: true,
        };
      }

      briefings.push(briefing);
    }

    return {
      meetingId: session.id,
      businessId,
      meetingTitle: safeTitle,
      privacyTier: privacyPolicy.privacyTier,
      generatedAt: new Date().toISOString(),
      briefings,
    };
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

    return this.buildBriefingsFromState(businessId, session, privacyPolicy, true);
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

      const briefingsBundle = this.buildBriefingsFromState(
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
