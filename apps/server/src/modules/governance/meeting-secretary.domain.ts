import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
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

export const VALID_CAPTURE_SOURCES = new Set<MeetingCaptureSource>([
  'IN_APP_RECORDING',
  'GOOGLE_MEET_AUTO_INGEST',
]);
export const VALID_MEETING_TYPES = new Set<MeetingType>([
  'BOARD',
  'EXECUTIVE',
  'OPERATIONS',
  'CLINICAL_OPS',
  'CLIENT',
  'INVESTOR',
]);
export const VALID_STATUSES = new Set<MeetingSessionStatus>([
  'RECORDING',
  'DIGESTED',
  'FINALIZED',
]);
export const VALID_PARTICIPANT_ROLES = new Set<MeetingParticipantRole>([
  'FOUNDER',
  'DIRECTOR',
  'EXECUTIVE',
  'MANAGER',
  'STAFF',
  'CLIENT',
  'EXTERNAL_ADVISOR',
]);
export const VALID_CHANNELS = new Set(['EMAIL', 'IN_APP', 'WHATSAPP']);
export const GOOGLE_MEET_CODE_RE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
export function hasControlChar(value: string): boolean {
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
export const INVISIBLE_UNICODE_RE = /[\p{Cf}\u034F\uFE00-\uFE0F]/gu;

// Bounded linear-time email validator (caller enforces length <= 254 first)
export const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;

export const RESOLUTION_RE =
  /\b(resolved|approved|agreed|voted|authorized|authorised|ratified|passed|decided)\b/i;
export const AUTHORITY_TRIGGER_RE =
  /((?:[$£€]|(?:TTD|USD|EUR|GBP)\s*)[\d,]+(?:\.\d+)?(?:\s*[kKmMbB])?|\b(?:dividend|equity|loan|shareholder|director|board|lease|capital|acquisition|borrowing|pledge|merger|layoff|termination|settlement|valuation|salary|bonus|indemnity|guarantee|insolvency)\b)/gi;
export const ACTION_RE =
  /\b(?:action\s*:|(?:will\s+[a-z]+|follow\s+up|deliver|send|assign|schedule|prepare|submit|complete|finalize)\b)/i;
export const DUE_HINT_RE =
  /\b(by\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|end\s+of\s+(?:day|week|month|quarter)|eod|eow|q[1-4]|\d{4}-\d{2}-\d{2})|within\s+\d+\s+(?:hours?|days?|weeks?))\b/i;
export const RISK_RE =
  /\b(risk|blocked|blocker|delay|delayed|overdue|shortfall|compliance|breach|recall|expired|incident|sla|outage|churn|litigation)\b/i;
export const HIGH_SEVERITY_RISK_RE =
  /\b(breach|recall|overdue|sla|litigation|outage|critical|compliance|shortfall)\b/i;

// Hardened inline free-text PHI patterns (applied after NFKC + invisible strip)
export const INLINE_EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
export const INLINE_SSN_RE = /\b\d{3}[-\s]\d{2}[-\s]\d{4}\b/g;
export const INLINE_PHONE_RE =
  /(?:(?:\+\d{1,3}[\s./-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s./-]\d{3,4}[\s./-]\d{3,4}(?!\d))/g;
export const INLINE_MRN_RE =
  /\b(?:MRN|Medical\s+Record(?:\s*(?:Number|#))?|Patient\s*(?:ID|#)|Chart\s*#|NHI|SSN|TRN)[\s:#=-]*[A-Za-z0-9](?:[A-Za-z0-9\s-]{2,20}[A-Za-z0-9])\b/gi;
export const INLINE_DOB_RE =
  /\b(?:D\.?O\.?B\.?|date\s+of\s+birth|born)[\s:=.-]*(?:\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+\d{2,4}|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{2,4})\b/gi;

export const MAX_SESSIONS_PER_BUSINESS = 200;
export const MAX_SEGMENTS_PER_MEETING = 2000;
export const MAX_SCRUB_DEPTH = 20;

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseStore(rawMeta: unknown): MeetingSecretaryStore {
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

export function scrubInlinePhiText(text: string): string {
  const normalized = text.normalize('NFKC').replace(INVISIBLE_UNICODE_RE, '');
  return normalized
    .replace(INLINE_EMAIL_RE, '[REDACTED_EMAIL]')
    .replace(INLINE_MRN_RE, '[REDACTED_MEDICAL_ID]')
    .replace(INLINE_DOB_RE, '[REDACTED_DOB]')
    .replace(INLINE_SSN_RE, '[REDACTED_SSN]')
    .replace(INLINE_PHONE_RE, '[REDACTED_PHONE]');
}

export function deepScrubInlinePhi<T>(value: T, depth = 0): T {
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

export function maskEmailForReadSurface(email: string): string {
  const at = email.indexOf('@');
  if (at <= 0) return '[REDACTED_EMAIL]';
  const domain = email.slice(at + 1);
  return `${email[0]}***@${domain}`;
}

export function audienceForRole(role: MeetingParticipantRole): BriefingAudienceRole {
  if (role === 'FOUNDER' || role === 'DIRECTOR' || role === 'EXECUTIVE') {
    return 'BOARD_EXECUTIVE';
  }
  if (role === 'MANAGER') return 'OPERATIONS_LEAD';
  if (role === 'STAFF') return 'TEAM_MEMBER';
  return 'CLIENT_EXTERNAL';
}

export function classifyRiskCategory(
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

export function segmentsEqual(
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

export function mustScrubMeetingPhi(privacyPolicy: HealthcarePrivacyPolicy): boolean {
  return (
    privacyPolicy.privacyTier === 'HEALTHCARE_STRICT' ||
    privacyPolicy.stripPhiFromExecutiveAggregates
  );
}
