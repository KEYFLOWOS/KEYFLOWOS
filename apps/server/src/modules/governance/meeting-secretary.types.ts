/**
 * ── S3-E11 Meeting Secretary Types ─────────────────────────────────────
 * Canonical types for In-App Resilient Recording & Google Meet
 * Auto-Ingestion -> Diarized Digestion -> Company-Secretary Minutes,
 * Formal Resolutions, Role-Scoped Briefings & Strategic Pathways.
 * ───────────────────────────────────────────────────────────────────────
 */

export type MeetingCaptureSource =
  | 'IN_APP_RECORDING'
  | 'GOOGLE_MEET_AUTO_INGEST';

export type MeetingType =
  | 'BOARD'
  | 'EXECUTIVE'
  | 'OPERATIONS'
  | 'CLINICAL_OPS'
  | 'CLIENT'
  | 'INVESTOR';

export type MeetingSessionStatus =
  | 'RECORDING'
  | 'DIGESTED'
  | 'FINALIZED';

export type MeetingParticipantRole =
  | 'FOUNDER'
  | 'DIRECTOR'
  | 'EXECUTIVE'
  | 'MANAGER'
  | 'STAFF'
  | 'CLIENT'
  | 'EXTERNAL_ADVISOR';

export type BriefingAudienceRole =
  | 'BOARD_EXECUTIVE'
  | 'OPERATIONS_LEAD'
  | 'TEAM_MEMBER'
  | 'CLIENT_EXTERNAL';

export type EpistemicTag =
  | 'OBSERVED_TRANSCRIPT'
  | 'DERIVED_ASSESSMENT'
  | 'RECOMMENDED_PATHWAY';

export interface MeetingParticipant {
  name: string;
  email: string;
  role: MeetingParticipantRole;
}

export interface MeetingTranscriptSegment {
  chunkSeq: number;
  speakerName: string;
  speakerRole?: MeetingParticipantRole;
  startOffsetSec: number;
  endOffsetSec: number;
  text: string;
}

export interface CompanySecretaryMinutes {
  epistemicTag: 'OBSERVED_TRANSCRIPT';
  meetingTitle: string;
  meetingType: MeetingType;
  captureSource: MeetingCaptureSource;
  googleMeetCode: string | null;
  attendeesDeclared: string[];
  attendeesPresent: string[];
  totalDurationSeconds: number;
  executiveSummary: string;
  discussionPoints: Array<{
    topicIndex: number;
    speakerName: string;
    summary: string;
    sourceSegmentSeqs: number[];
  }>;
}

export interface MeetingResolutionItem {
  id: string;
  epistemicTag: 'OBSERVED_TRANSCRIPT';
  proposedBy: string;
  resolutionText: string;
  requiresAuthorityMatrixReview: boolean;
  authorityTriggers: string[];
  externalSafe: boolean;
  sourceSegmentSeqs: number[];
}

export interface MeetingActionItem {
  id: string;
  epistemicTag: 'OBSERVED_TRANSCRIPT';
  ownerName: string;
  description: string;
  dueHint: string | null;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  externalSafe: boolean;
  sourceSegmentSeqs: number[];
}

export interface MeetingRiskAssessment {
  id: string;
  epistemicTag: 'DERIVED_ASSESSMENT';
  category: 'FINANCIAL' | 'OPERATIONAL' | 'COMPLIANCE' | 'TIMELINE';
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  summary: string;
  recommendedMitigation: string;
  sourceSegmentSeqs: number[];
}

export interface StrategicPathwayOption {
  id: string;
  epistemicTag: 'RECOMMENDED_PATHWAY';
  code: 'CONSERVATIVE_STABILIZE' | 'BALANCED_EXECUTION' | 'ACCELERATED_GROWTH';
  title: string;
  rationale: string;
  tradeoffs: string;
  expectedKpiImpact: string;
  nextConcreteStep: string;
  supportingSegmentSeqs: number[];
}

export interface MeetingDigest {
  digestedAt: string;
  digestedBy: string;
  minutes: CompanySecretaryMinutes;
  resolutions: MeetingResolutionItem[];
  actionItems: MeetingActionItem[];
  risks: MeetingRiskAssessment[];
  strategicPathways: StrategicPathwayOption[];
}

export interface MeetingDistributionRecord {
  recipientName: string;
  recipientEmail: string;
  audienceRole: BriefingAudienceRole;
  channel: 'EMAIL' | 'IN_APP' | 'WHATSAPP';
  dispatchedAt: string;
  dispatchedBy: string;
  phiScrubbed: boolean;
  internalMattersRedacted: boolean;
}

export interface MeetingSessionRecord {
  id: string;
  businessId: string;
  title: string;
  captureSource: MeetingCaptureSource;
  meetingType: MeetingType;
  googleMeetCode: string | null;
  recordingConsentConfirmed: true;
  recordingConsentConfirmedBy: string;
  recordingConsentConfirmedAt: string;
  status: MeetingSessionStatus;
  participants: MeetingParticipant[];
  segments: MeetingTranscriptSegment[];
  digest: MeetingDigest | null;
  distributionLog: MeetingDistributionRecord[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  finalizedAt?: string;
  finalizedBy?: string;
}

export interface MeetingSecretaryStore {
  version: 1;
  sessions: MeetingSessionRecord[];
}

export interface StartMeetingSessionInput {
  title: string;
  captureSource: MeetingCaptureSource;
  meetingType: MeetingType;
  googleMeetCode?: string;
  recordingConsentConfirmed: boolean;
  participants: MeetingParticipant[];
}

export interface StakeholderBriefing {
  audienceRole: BriefingAudienceRole;
  recipients: Array<{ name: string; email: string; role: MeetingParticipantRole }>;
  phiScrubbed: boolean;
  internalMattersRedacted: boolean;
  executiveSummary: string;
  resolutions: MeetingResolutionItem[];
  actionItems: MeetingActionItem[];
  risks: MeetingRiskAssessment[];
  strategicPathways: StrategicPathwayOption[];
}

export interface StakeholderBriefingsBundle {
  meetingId: string;
  businessId: string;
  meetingTitle: string;
  privacyTier: 'STANDARD' | 'HEALTHCARE_STRICT';
  generatedAt: string;
  briefings: StakeholderBriefing[];
}

export interface FinalizeMeetingInput {
  channel: 'EMAIL' | 'IN_APP' | 'WHATSAPP';
  allowExternalRecipients?: boolean;
}
