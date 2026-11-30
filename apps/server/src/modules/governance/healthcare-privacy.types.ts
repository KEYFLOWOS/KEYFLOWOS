export type PrivacyTier = 'STANDARD' | 'HEALTHCARE_STRICT';

export type ConsentScope =
  | 'clinical_care'
  | 'caregiver_communication'
  | 'inter_entity_referral'
  | 'marketing_outreach'
  | 'ai_assisted_summary'
  | 'meeting_recording';

export type GovernedPrivacyFlow =
  | 'clinical_ai'
  | 'autonomous_outreach'
  | 'external_referral'
  | 'meeting_ingestion';

export interface ConsentLedgerEntry {
  id: string;
  subjectId: string;
  scope: ConsentScope;
  status: 'GRANTED' | 'REVOKED';
  grantedBy: string;
  grantedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revokedBy: string | null;
  revocationReason: string | null;
  witnessRef: string | null;
}

export interface EmergencyKillSwitchState {
  active: boolean;
  activatedAt: string | null;
  activatedBy: string | null;
  reason: string | null;
  haltedFlows: GovernedPrivacyFlow[];
}

export interface HealthcarePrivacyPolicy {
  version: 1;
  privacyTier: PrivacyTier;
  stripPhiFromExecutiveAggregates: boolean;
  blockAutonomousClinicalDiagnosis: boolean;
  blockAutonomousPrescribing: boolean;
  requireConsentForReferral: boolean;
  killSwitch: EmergencyKillSwitchState;
  consents: ConsentLedgerEntry[];
}

export type ClinicalSafetyRefusalCode =
  | 'KILL_SWITCH_ACTIVE'
  | 'PROMPT_INJECTION_BLOCKED'
  | 'AUTONOMOUS_DIAGNOSIS_REFUSED'
  | 'AUTONOMOUS_PRESCRIBING_REFUSED';

export interface ClinicalSafetyEvaluation {
  allowed: boolean;
  privacyTier: PrivacyTier;
  refusalCode: ClinicalSafetyRefusalCode | null;
  safeEscalationMessage: string | null;
}

export interface GroundedRagDocument {
  id: string;
  businessId: string;
  content: string;
  containsPhi?: boolean;
  subjectId?: string | null;
}

export interface GroundedRagFilterResult {
  allowedDocuments: GroundedRagDocument[];
  droppedCrossTenantCount: number;
  droppedPhiWithoutConsentCount: number;
  droppedPromptInjectionCount: number;
}

export function createDefaultHealthcarePrivacyPolicy(): HealthcarePrivacyPolicy {
  return {
    version: 1,
    privacyTier: 'STANDARD',
    stripPhiFromExecutiveAggregates: false,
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
  };
}
