export type IncidentSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type IncidentCategory =
  | 'CLINICAL'
  | 'HSSE'
  | 'IPC'
  | 'DATA_PRIVACY'
  | 'FINANCIAL'
  | 'OPERATIONAL';
export type IncidentCapaStatus =
  | 'OPEN'
  | 'INVESTIGATING'
  | 'CAPA_ASSIGNED'
  | 'VERIFIED_CLOSED';

export interface IncidentCapaRecord {
  id: string;
  businessId: string;
  title: string;
  severity: IncidentSeverity;
  category: IncidentCategory;
  status: IncidentCapaStatus;
  rootCause: string | null;
  correctiveAction: string | null;
  preventiveAction: string | null;
  ownerId: string;
  dueDate: string; // YYYY-MM-DD
  dutyOfCandourNotified: boolean;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy?: string;
  closedAt: string | null;
}

export type CredentialType =
  | 'MEDICAL_LICENSE'
  | 'AUDIOLOGY_CERT'
  | 'MALPRACTICE_INDEMNITY'
  | 'HVAC_CERT'
  | 'HSSE_CLEARANCE';

export type CredentialComputedStatus =
  | 'ACTIVE'
  | 'EXPIRING_SOON'
  | 'EXPIRED'
  | 'SUSPENDED';

export interface CredentialingRecord {
  id: string;
  businessId: string;
  staffId: string;
  staffName: string;
  role: string;
  credentialType: CredentialType;
  licenseNumber: string;
  issuer: string;
  issuedDate: string; // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  suspended: boolean;
  verifiedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CredentialExpiryAlert {
  recordId: string;
  staffId: string;
  role: string;
  credentialType: CredentialType;
  expiryDate: string;
  daysRemaining: number;
  status: CredentialComputedStatus;
  blocksClinicalDispatch: boolean;
}

export interface CredentialingWatcherReport {
  businessId: string;
  evaluatedAt: string;
  horizonDays: number;
  totalCredentials: number;
  activeCount: number;
  expiringSoonCount: number;
  expiredCount: number;
  suspendedCount: number;
  clinicalDispatchBlocked: boolean;
  alerts: CredentialExpiryAlert[];
}

export type HsseAuditType = 'HSSE_SITE' | 'IPC_CLINIC' | 'FIRE_SAFETY' | 'COLD_CHAIN';
export type HsseAuditStatus = 'PASS' | 'CONDITIONAL' | 'FAIL';

export interface HsseIpcAuditRecord {
  id: string;
  businessId: string;
  auditType: HsseAuditType;
  locationName: string;
  auditDate: string; // YYYY-MM-DD
  scorePct: number; // integer 0..100
  criticalFindingsCount: number;
  auditorId: string;
  status: HsseAuditStatus;
  remediationDueDate: string | null;
  createdAt: string;
}

export type HrDisciplineStage =
  | 'VERBAL_RECORDED'
  | 'FIRST_WRITTEN'
  | 'FINAL_WRITTEN'
  | 'SUSPENSION'
  | 'TERMINATION_REVIEW';

export type HrAcknowledgementStatus = 'PENDING' | 'ACKNOWLEDGED' | 'DISPUTED';

export interface HrDisciplineRecord {
  id: string;
  businessId: string;
  staffId: string;
  stage: HrDisciplineStage;
  reasonCategory: string;
  summary: string;
  issuedBy: string;
  issuedDate: string; // YYYY-MM-DD
  acknowledgementStatus: HrAcknowledgementStatus;
  reviewDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ReleaseStageGate =
  | 'G0_CONCEPT'
  | 'G1_DESIGN'
  | 'G2_PILOT'
  | 'G3_CLINICAL_PRIVACY_SIGN_OFF'
  | 'G4_PRODUCTION';

export type ReleaseApprovalStatus =
  | 'DRAFT'
  | 'PENDING_DUAL_SIGNOFF'
  | 'APPROVED'
  | 'BLOCKED'
  | 'RELEASED';

export type ReleaseTenantScope = 'SINGLE_TENANT' | 'MULTI_TENANT';

/**
 * 15-field Stage-Gated Project Release Record (Engine 6).
 */
export interface ProjectReleaseRecord {
  releaseId: string; // 1
  projectName: string; // 2
  versionTag: string; // 3
  stageGate: ReleaseStageGate; // 4
  ownerId: string; // 5
  clinicalSafetySignOffBy: string | null; // 6
  privacyImpactAssessmentRef: string | null; // 7
  securityProofRef: string; // 8
  rollbackPlanSummary: string; // 9
  affectedTenantsScope: ReleaseTenantScope; // 10
  dataMigrationRequired: boolean; // 11
  trainingCompleted: boolean; // 12
  incidentResponseContactId: string; // 13
  targetReleaseDate: string; // 14 (YYYY-MM-DD)
  approvalStatus: ReleaseApprovalStatus; // 15
  businessId: string;
  updatedAt: string;
  updatedBy: string;
}

export interface BoardPackFinancialInput {
  revenueCents: number;
  cogsCents: number;
  operatingExpensesCents: number;
  vatCollectedCents: number;
  vatPaidCents: number;
  cashBalanceCents: number;
  monthlyBurnCents: number;
  arOpenCents: number;
  apOpenCents: number;
  inventoryVarianceCents: number;
  consecutiveBreakEvenMonths: number;
}

export interface GenerateBoardPackInput {
  periodMonth: string; // YYYY-MM
  financials: BoardPackFinancialInput;
  executiveNotes?: string | null;
}

export interface MonthlyBoardPackSnapshot {
  id: string;
  businessId: string;
  periodMonth: string;
  generatedAt: string;
  generatedBy: string;
  deIdentified: true;
  zeroPhiVerified: true;
  financialSummary: {
    revenueCents: number;
    cogsCents: number;
    grossProfitCents: number;
    operatingExpensesCents: number;
    netIncomeCents: number;
    vatCollectedCents: number;
    vatPaidCents: number;
    netVatPayableCents: number;
    cashBalanceCents: number;
    monthlyBurnCents: number;
    runwayMonthsTenths: number | null; // e.g., 40 = 4.0 months; null if burn === 0
    runwayFloorBreached: boolean; // true if < 6.0 months (< 60 tenths)
    arOpenCents: number;
    apOpenCents: number;
    inventoryVarianceCents: number;
    consecutiveBreakEvenMonths: number;
    breakEvenMonthsRemaining: number; // target 3 consecutive months
  };
  registerSummary: {
    openIncidentsTotal: number;
    openIncidentsBySeverity: Record<IncidentSeverity, number>;
    expiredCredentialsCount: number;
    expiringCredentialsCount: number;
    suspendedCredentialsCount: number;
    clinicalDispatchBlocked: boolean;
    hsseAuditsCount: number;
    hssePassRatePct: number;
    hrOpenWarningsCount: number;
    releasesTotal: number;
    releasesApprovedOrReleased: number;
  };
  executiveNotes: string | null;
}

export interface BoardPackRegistersStore {
  version: 1;
  incidents: IncidentCapaRecord[];
  credentials: CredentialingRecord[];
  hsseAudits: HsseIpcAuditRecord[];
  hrDiscipline: HrDisciplineRecord[];
  releases: ProjectReleaseRecord[];
  boardPacks: MonthlyBoardPackSnapshot[];
}

export interface RecordIncidentCapaInput {
  title: string;
  severity: IncidentSeverity;
  category: IncidentCategory;
  ownerId: string;
  dueDate: string;
  dutyOfCandourNotified?: boolean;
  rootCause?: string | null;
  correctiveAction?: string | null;
  preventiveAction?: string | null;
}

export interface UpdateIncidentCapaStatusInput {
  status: IncidentCapaStatus;
  rootCause?: string | null;
  correctiveAction?: string | null;
  preventiveAction?: string | null;
}

export interface UpsertCredentialingInput {
  id?: string;
  staffId: string;
  staffName: string;
  role: string;
  credentialType: CredentialType;
  licenseNumber: string;
  issuer: string;
  issuedDate: string;
  expiryDate: string;
  suspended?: boolean;
}

export interface RecordHsseIpcAuditInput {
  auditType: HsseAuditType;
  locationName: string;
  auditDate: string;
  scorePct: number;
  criticalFindingsCount: number;
  status: HsseAuditStatus;
  remediationDueDate?: string | null;
}

export interface RecordHrDisciplineInput {
  staffId: string;
  stage: HrDisciplineStage;
  reasonCategory: string;
  summary: string;
  issuedDate: string;
  acknowledgementStatus?: HrAcknowledgementStatus;
  reviewDate?: string | null;
}

export interface UpsertReleaseRecordInput {
  releaseId: string;
  projectName: string;
  versionTag: string;
  stageGate: ReleaseStageGate;
  ownerId: string;
  clinicalSafetySignOffBy: string | null;
  privacyImpactAssessmentRef: string | null;
  securityProofRef: string;
  rollbackPlanSummary: string;
  affectedTenantsScope: ReleaseTenantScope;
  dataMigrationRequired: boolean;
  trainingCompleted: boolean;
  incidentResponseContactId: string;
  targetReleaseDate: string;
  approvalStatus: ReleaseApprovalStatus;
}
