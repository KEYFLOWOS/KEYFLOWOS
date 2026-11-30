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
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const RESOLUTION_RE =
  /\b(resolved|approved|agreed|voted|authorized|authorised|ratified|passed|decided)\b/i;
const AUTHORITY_TRIGGER_RE =
  /(\$[\d,]+(?:\.\d+)?|\b(?:dividend|equity|loan|shareholder|director|board|lease|capital|acquisition|borrowing|pledge)\b)/gi;
const ACTION_RE =
  /\b(action:|will\s+[a-z]+|follow\s+up|deliver|send\s+|assign|schedule|prepare|submit|complete|finalize)\b/i;
const DUE_HINT_RE =
  /\b(by\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|end\s+of\s+(?:day|week|month|quarter)|eod|eow|q[1-4]|\d{4}-\d{2}-\d{2})|within\s+\d+\s+(?:hours?|days?|weeks?))\b/i;
const RISK_RE =
  /\b(risk|blocked|blocker|delay|delayed|overdue|shortfall|compliance|breach|recall|expired|incident|sla|outage|churn|litigation)\b/i;
const HIGH_SEVERITY_RISK_RE =
  /\b(breach|recall|overdue|sla|litigation|outage|critical|compliance|shortfall)\b/i;

// Inline free-text PHI patterns for HEALTHCARE_STRICT meeting transcripts
const INLINE_EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const INLINE_PHONE_RE =
  /\b(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b/g;
const INLINE_MRN_RE = /\b(?:MRN|PATIENT[\s_-]?ID|NHI|SSN)[\s:#-]*[A-Za-z0-9-]{4,}\b/gi;
const INLINE_DOB_RE =
  /\b(?:DOB|date\s+of\s+birth)[\s:]*\d{1,4}[-/]\d{1,2}[-/]\d{1,4}\b/gi;

const MAX_SESSIONS_PER_BUSINESS = 200;
const MAX_SEGMENTS_PER_MEETING = 2000;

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
  if (!isPlainRecord(rawStore) || !Array.isArray(rawStore.sessions)) {
    throw new ServiceUnavailableException(
      'Stored meetingSecretaryStore is corrupted; refusing fail-open fallback',
    );
  }
  return {
    version: 1,
    sessions: rawStore.sessions as MeetingSessionRecord[],
  };
}

function scrubInlinePhiText(text: string): string {
  return text
    .replace(INLINE_EMAIL_RE, '[REDACTED_EMAIL]')
    .replace(INLINE_PHONE_RE, '[REDACTED_PHONE]')
    .replace(INLINE_MRN_RE, '[REDACTED_MEDICAL_ID]')
    .replace(INLINE_DOB_RE, '[REDACTED_DOB]');
}

function deepScrubInlinePhi<T>(value: T): T {
  if (typeof value === 'string') {
    return scrubInlinePhiText(value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((v) => deepScrubInlinePhi(v)) as unknown as T;
  }
  if (isPlainRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = deepScrubInlinePhi(v);
    }
    return out as T;
  }
  return value;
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

@Injectable()
export class MeetingSecretaryService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(HealthcarePrivacyService)
    private readonly healthcarePrivacy: HealthcarePrivacyService,
  ) {}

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
    const store = parseStore(business.metaData);
    return store.sessions.map((s) => ({
      id: s.id,
      title: s.title,
      captureSource: s.captureSource,
      meetingType: s.meetingType,
      status: s.status,
      segmentCount: Array.isArray(s.segments) ? s.segments.length : 0,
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
    const store = parseStore(business.metaData);
    const session = store.sessions.find((s) => s.id === meetingId);
    if (!session) {
      throw new NotFoundException(`Meeting session "${meetingId}" not found`);
    }
    return session;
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
    if (title.length < 2 || title.length > 200) {
      throw new BadRequestException('title must be between 2 and 200 characters');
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

    const cleanedParticipants: MeetingParticipant[] = input.participants.map(
      (raw, idx) => {
        if (!isPlainRecord(raw)) {
          throw new BadRequestException(`participants[${idx}] must be an object`);
        }
        const name = typeof raw.name === 'string' ? raw.name.trim() : '';
        const email =
          typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
        const role = raw.role as MeetingParticipantRole;
        if (name.length < 1 || name.length > 120) {
          throw new BadRequestException(`participants[${idx}].name is invalid`);
        }
        if (!EMAIL_RE.test(email)) {
          throw new BadRequestException(`participants[${idx}].email is invalid`);
        }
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

      return record;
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
      if (!speakerName || speakerName.length > 120) {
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
      if (!text || text.length > 4000) {
        throw new BadRequestException(
          `segments[${idx}].text must be 1..4000 characters`,
        );
      }
      return {
        chunkSeq: seg.chunkSeq,
        speakerName,
        speakerRole: seg.speakerRole,
        startOffsetSec: seg.startOffsetSec,
        endOffsetSec: seg.endOffsetSec,
        text,
      };
    });

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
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
      for (const incoming of cleaned) {
        bySeq.set(incoming.chunkSeq, incoming);
      }
      if (bySeq.size > MAX_SEGMENTS_PER_MEETING) {
        throw new BadRequestException(
          `Meeting exceeds maximum segment limit (${MAX_SEGMENTS_PER_MEETING})`,
        );
      }

      const mergedSegments = Array.from(bySeq.values()).sort(
        (a, b) => a.chunkSeq - b.chunkSeq,
      );

      const updated: MeetingSessionRecord = {
        ...session,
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

      return updated;
    });
  }

  private assertNotKillSwitched(
    privacyPolicy: Awaited<ReturnType<HealthcarePrivacyService['getPolicy']>>,
  ): void {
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

  private buildDeterministicDigest(
    session: MeetingSessionRecord,
    actorId: string,
    nowIso: string,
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
      if (RESOLUTION_RE.test(seg.text)) {
        const triggerMatches = Array.from(seg.text.matchAll(AUTHORITY_TRIGGER_RE)).map(
          (m) => m[0],
        );
        const uniqueTriggers = Array.from(new Set(triggerMatches));
        const requiresAuthority = uniqueTriggers.length > 0;
        resolutions.push({
          id: `res_${seg.chunkSeq}`,
          epistemicTag: 'OBSERVED_TRANSCRIPT',
          proposedBy: seg.speakerName,
          resolutionText: seg.text,
          requiresAuthorityMatrixReview: requiresAuthority,
          authorityTriggers: uniqueTriggers,
          externalSafe: !requiresAuthority && session.meetingType !== 'BOARD',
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
          externalSafe: !RISK_RE.test(seg.text),
          sourceSegmentSeqs: [seg.chunkSeq],
        });
      }

      if (RISK_RE.test(seg.text)) {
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
        tradeoffs: 'Delays aggressive upside initiatives by 1–2 weeks in exchange for zero SLA/compliance regressions.',
        expectedKpiImpact: 'Protects on-time delivery SLA, cash runway, and board audit readiness.',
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
        tradeoffs: 'Requires tight weekly follow-up across operations and finance owners.',
        expectedKpiImpact: 'Maintains momentum on approved Q1/Q4 objectives while capping downside exposure.',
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
        expectedKpiImpact: 'Faster revenue/capacity realization from approved decisions.',
        nextConcreteStep: 'Convert approved action items into tracked project milestones immediately.',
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

    return {
      digestedAt: nowIso,
      digestedBy: actorId,
      minutes,
      resolutions,
      actionItems,
      risks,
      strategicPathways,
    };
  }

  async digestMeeting(
    businessId: string,
    actorId: string,
    meetingId: string,
  ): Promise<MeetingSessionRecord> {
    const privacyPolicy = await this.healthcarePrivacy.getPolicy(businessId);
    this.assertNotKillSwitched(privacyPolicy);

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const store = parseStore(business.metaData);
      const idx = store.sessions.findIndex((s) => s.id === meetingId);
      if (idx === -1) {
        throw new NotFoundException(`Meeting session "${meetingId}" not found`);
      }
      const session = store.sessions[idx];
      if (session.status === 'FINALIZED') {
        throw new ConflictException(
          'Cannot re-digest a FINALIZED meeting',
        );
      }
      if (session.segments.length === 0) {
        throw new BadRequestException(
          'Cannot digest meeting before at least one transcript segment is captured',
        );
      }

      const nowIso = new Date().toISOString();
      const digest = this.buildDeterministicDigest(session, actorId, nowIso);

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

      return updated;
    });
  }

  async buildStakeholderBriefings(
    businessId: string,
    meetingId: string,
  ): Promise<StakeholderBriefingsBundle> {
    const [session, privacyPolicy] = await Promise.all([
      this.getMeeting(businessId, meetingId),
      this.healthcarePrivacy.getPolicy(businessId),
    ]);

    if (!session.digest) {
      throw new BadRequestException(
        'Meeting must be digested before generating stakeholder briefings',
      );
    }

    const mustScrubPhi =
      privacyPolicy.privacyTier === 'HEALTHCARE_STRICT' ||
      privacyPolicy.stripPhiFromExecutiveAggregates;

    const groups = new Map<BriefingAudienceRole, MeetingParticipant[]>();
    for (const participant of session.participants) {
      const audience = audienceForRole(participant.role);
      const list = groups.get(audience) ?? [];
      list.push(participant);
      groups.set(audience, list);
    }

    const briefings: StakeholderBriefing[] = [];
    for (const [audienceRole, recipients] of groups.entries()) {
      const isClient = audienceRole === 'CLIENT_EXTERNAL';
      const isTeam = audienceRole === 'TEAM_MEMBER';

      let briefing: StakeholderBriefing = {
        audienceRole,
        recipients: recipients.map((r) => ({
          name: r.name,
          email: r.email,
          role: r.role,
        })),
        phiScrubbed: mustScrubPhi,
        internalMattersRedacted: isClient || isTeam,
        executiveSummary: isClient
          ? `Summary for ${session.title}: ${session.digest.resolutions.filter((r) => r.externalSafe).length} shared decision(s) and ${session.digest.actionItems.filter((a) => a.externalSafe).length} follow-up item(s).`
          : session.digest.minutes.executiveSummary,
        resolutions: isClient
          ? session.digest.resolutions.filter((r) => r.externalSafe)
          : isTeam
            ? session.digest.resolutions.filter((r) => !r.requiresAuthorityMatrixReview)
            : session.digest.resolutions,
        actionItems: isClient
          ? session.digest.actionItems.filter((a) => a.externalSafe)
          : session.digest.actionItems,
        risks: isClient ? [] : session.digest.risks,
        strategicPathways: isClient || isTeam ? [] : session.digest.strategicPathways,
      };

      if (mustScrubPhi) {
        const scrubbedRecipients = briefing.recipients;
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
          recipients: scrubbedRecipients,
          phiScrubbed: true,
        };
      }

      briefings.push(briefing);
    }

    return {
      meetingId: session.id,
      businessId,
      meetingTitle: session.title,
      privacyTier: privacyPolicy.privacyTier,
      generatedAt: new Date().toISOString(),
      briefings,
    };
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
    const allowExternal = input.allowExternalRecipients === true;

    const privacyPolicy = await this.healthcarePrivacy.getPolicy(businessId);
    this.assertNotKillSwitched(privacyPolicy);

    const briefingsBundle = await this.buildStakeholderBriefings(
      businessId,
      meetingId,
    );

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const store = parseStore(business.metaData);
      const idx = store.sessions.findIndex((s) => s.id === meetingId);
      if (idx === -1) {
        throw new NotFoundException(`Meeting session "${meetingId}" not found`);
      }
      const session = store.sessions[idx];
      if (session.status === 'FINALIZED') {
        throw new ConflictException('Meeting is already FINALIZED');
      }
      if (!session.digest) {
        throw new BadRequestException(
          'Meeting must be digested before finalization and distribution',
        );
      }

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

      return updated;
    });
  }
}
