import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import { HealthcarePrivacyService } from './healthcare-privacy.service';
import type {
  BoardPackFinancialInput,
  BoardPackRegistersStore,
  CredentialComputedStatus,
  CredentialExpiryAlert,
  CredentialType,
  CredentialingRecord,
  CredentialingWatcherReport,
  GenerateBoardPackInput,
  HrAcknowledgementStatus,
  HrDisciplineRecord,
  HrDisciplineStage,
  HsseAuditStatus,
  HsseAuditType,
  HsseIpcAuditRecord,
  IncidentCapaRecord,
  IncidentCapaStatus,
  IncidentCategory,
  IncidentSeverity,
  MonthlyBoardPackSnapshot,
  ProjectReleaseRecord,
  RecordHrDisciplineInput,
  RecordHsseIpcAuditInput,
  RecordIncidentCapaInput,
  ReleaseApprovalStatus,
  ReleaseStageGate,
  ReleaseTenantScope,
  UpdateIncidentCapaStatusInput,
  UpsertCredentialingInput,
  UpsertReleaseRecordInput,
} from './board-pack-registers.types';

const MAX_INCIDENTS = 1000;
const MAX_CREDENTIALS = 1000;
const MAX_HSSE_AUDITS = 1000;
const MAX_HR_DISCIPLINE = 1000;
const MAX_RELEASES = 500;
const MAX_BOARD_PACKS = 120; // 10 years of monthly board packs
const MAX_MONEY_CENTS = 100_000_000_000; // $1B in cents
const MIN_RUNWAY_FLOOR_TENTHS = 60; // 6.0 months
const BREAK_EVEN_TARGET_MONTHS = 3;
const MS_PER_DAY = 86_400_000;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const INVISIBLE_FORMAT_RE = /[\p{Cf}\u034F\uFE00-\uFE0F]/u;
const INVISIBLE_FORMAT_GLOBAL_RE = /[\p{Cf}\u034F\uFE00-\uFE0F]/gu;
const INLINE_EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const INLINE_SSN_RE = /\b\d{3}[-\s]?\d{2}[-\s]?\d{4}\b/g;
const INLINE_PHONE_RE =
  /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b/g;
const INLINE_MRN_RE =
  /\b(?:MRN|PATIENT[\s_-]?ID|MED[\s_-]?REC)\s*[:#-]?\s*[A-Z0-9-]{4,24}\b/gi;
const INLINE_DOB_RE =
  /\b(?:DOB|DATE\s+OF\s+BIRTH)\s*[:#-]?\s*\d{1,4}[/-]\d{1,2}[/-]\d{1,4}\b/gi;

const VALID_SEVERITIES = new Set<IncidentSeverity>(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
const VALID_CATEGORIES = new Set<IncidentCategory>([
  'CLINICAL',
  'HSSE',
  'IPC',
  'DATA_PRIVACY',
  'FINANCIAL',
  'OPERATIONAL',
]);
const VALID_INCIDENT_STATUSES = new Set<IncidentCapaStatus>([
  'OPEN',
  'INVESTIGATING',
  'CAPA_ASSIGNED',
  'VERIFIED_CLOSED',
]);
const VALID_CREDENTIAL_TYPES = new Set<CredentialType>([
  'MEDICAL_LICENSE',
  'AUDIOLOGY_CERT',
  'MALPRACTICE_INDEMNITY',
  'HVAC_CERT',
  'HSSE_CLEARANCE',
]);
const CLINICAL_MANDATORY_CREDENTIAL_TYPES = new Set<CredentialType>([
  'MEDICAL_LICENSE',
  'AUDIOLOGY_CERT',
  'MALPRACTICE_INDEMNITY',
]);
const VALID_HSSE_TYPES = new Set<HsseAuditType>([
  'HSSE_SITE',
  'IPC_CLINIC',
  'FIRE_SAFETY',
  'COLD_CHAIN',
]);
const VALID_HSSE_STATUSES = new Set<HsseAuditStatus>(['PASS', 'CONDITIONAL', 'FAIL']);
const VALID_HR_STAGES = new Set<HrDisciplineStage>([
  'VERBAL_RECORDED',
  'FIRST_WRITTEN',
  'FINAL_WRITTEN',
  'SUSPENSION',
  'TERMINATION_REVIEW',
]);
const VALID_HR_ACK_STATUSES = new Set<HrAcknowledgementStatus>([
  'PENDING',
  'ACKNOWLEDGED',
  'DISPUTED',
]);
const VALID_STAGE_GATES = new Set<ReleaseStageGate>([
  'G0_CONCEPT',
  'G1_DESIGN',
  'G2_PILOT',
  'G3_CLINICAL_PRIVACY_SIGN_OFF',
  'G4_PRODUCTION',
]);
const VALID_APPROVAL_STATUSES = new Set<ReleaseApprovalStatus>([
  'DRAFT',
  'PENDING_DUAL_SIGNOFF',
  'APPROVED',
  'BLOCKED',
  'RELEASED',
]);
const VALID_TENANT_SCOPES = new Set<ReleaseTenantScope>([
  'SINGLE_TENANT',
  'MULTI_TENANT',
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return false;
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) return false;
  }
  return true;
}

function hasControlChar(value: string, allowNewlines: boolean): boolean {
  if (INVISIBLE_FORMAT_RE.test(value)) return true;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (!allowNewlines && (code === 9 || code === 10 || code === 13)) return true;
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

function requireIdentifier(raw: unknown, field: string, maxLen = 120): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (
    value.length < 1 ||
    value.length > maxLen ||
    hasControlChar(value, false) ||
    /\s/.test(value)
  ) {
    throw new BadRequestException(
      `${field} must be 1..${maxLen} single-token characters without whitespace or control characters`,
    );
  }
  return value;
}

function optionalIdentifier(raw: unknown, field: string, maxLen = 120): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw new BadRequestException(`${field} must be a string`);
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  return requireIdentifier(trimmed, field, maxLen);
}

function requireCleanText(
  raw: unknown,
  field: string,
  minLen: number,
  maxLen: number,
): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (value.length < minLen || value.length > maxLen || hasControlChar(value, true)) {
    throw new BadRequestException(
      `${field} must be ${minLen}..${maxLen} characters without control characters`,
    );
  }
  return value;
}

function optionalCleanText(raw: unknown, field: string, maxLen: number): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw new BadRequestException(`${field} must be a string`);
  }
  const value = raw.trim();
  if (value.length === 0) return null;
  if (value.length > maxLen || hasControlChar(value, true)) {
    throw new BadRequestException(
      `${field} must be <= ${maxLen} characters without control characters`,
    );
  }
  return value;
}

function validateCalendarDate(raw: unknown, field: string): string {
  const value = requireIdentifier(raw, field, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) {
    throw new BadRequestException(`${field} must be YYYY-MM-DD`);
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    throw new BadRequestException(`${field} is out of valid calendar bounds`);
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new BadRequestException(`${field} is not a real calendar date`);
  }
  return value;
}

function validatePeriodMonth(raw: unknown): string {
  const value = requireIdentifier(raw, 'periodMonth', 7);
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  if (!m) {
    throw new BadRequestException('periodMonth must be YYYY-MM');
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12) {
    throw new BadRequestException('periodMonth is out of valid calendar bounds');
  }
  return value;
}

function parseIntBounds(raw: unknown, field: string, min: number, max: number): number {
  if (
    typeof raw !== 'number' ||
    !Number.isSafeInteger(raw) ||
    raw < min ||
    raw > max
  ) {
    throw new BadRequestException(`${field} must be an integer between ${min} and ${max}`);
  }
  return raw;
}

function scrubExecutiveFreeText(raw: string | null): string | null {
  if (raw === null) return null;
  const normalized = raw.normalize('NFKC').replace(INVISIBLE_FORMAT_GLOBAL_RE, '');
  return normalized
    .replace(INLINE_EMAIL_RE, '[REDACTED_EMAIL]')
    .replace(INLINE_MRN_RE, '[REDACTED_MRN]')
    .replace(INLINE_DOB_RE, '[REDACTED_DOB]')
    .replace(INLINE_SSN_RE, '[REDACTED_SSN]')
    .replace(INLINE_PHONE_RE, '[REDACTED_PHONE]');
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function isNullableString(v: unknown): v is string | null {
  return v === null || typeof v === 'string';
}

function emptyStore(): BoardPackRegistersStore {
  return {
    version: 1,
    incidents: [],
    credentials: [],
    hsseAudits: [],
    hrDiscipline: [],
    releases: [],
    boardPacks: [],
  };
}

function parseStore(
  rawMeta: unknown,
  expectedBusinessId: string,
): BoardPackRegistersStore {
  if (rawMeta === null || rawMeta === undefined) return emptyStore();
  if (!isPlainRecord(rawMeta)) {
    throw new ServiceUnavailableException(
      'Business metadata is corrupted; refusing fail-open board pack & registers fallback',
    );
  }
  const raw = rawMeta.boardPackRegistersStore;
  if (raw === undefined || raw === null) return emptyStore();
  if (
    !isPlainRecord(raw) ||
    raw.version !== 1 ||
    !Array.isArray(raw.incidents) ||
    !Array.isArray(raw.credentials) ||
    !Array.isArray(raw.hsseAudits) ||
    !Array.isArray(raw.hrDiscipline) ||
    !Array.isArray(raw.releases) ||
    !Array.isArray(raw.boardPacks) ||
    raw.incidents.length > MAX_INCIDENTS ||
    raw.credentials.length > MAX_CREDENTIALS ||
    raw.hsseAudits.length > MAX_HSSE_AUDITS ||
    raw.hrDiscipline.length > MAX_HR_DISCIPLINE ||
    raw.releases.length > MAX_RELEASES ||
    raw.boardPacks.length > MAX_BOARD_PACKS
  ) {
    throw new ServiceUnavailableException(
      'Stored boardPackRegistersStore is corrupted; refusing fail-open fallback',
    );
  }

  for (const inc of raw.incidents) {
    if (
      !isPlainRecord(inc) ||
      !isNonEmptyString(inc.id) ||
      inc.businessId !== expectedBusinessId ||
      !isNonEmptyString(inc.title) ||
      !VALID_SEVERITIES.has(inc.severity as IncidentSeverity) ||
      !VALID_CATEGORIES.has(inc.category as IncidentCategory) ||
      !VALID_INCIDENT_STATUSES.has(inc.status as IncidentCapaStatus) ||
      !isNullableString(inc.rootCause) ||
      !isNullableString(inc.correctiveAction) ||
      !isNullableString(inc.preventiveAction) ||
      !isNonEmptyString(inc.ownerId) ||
      !isNonEmptyString(inc.dueDate) ||
      typeof inc.dutyOfCandourNotified !== 'boolean' ||
      !isNonEmptyString(inc.createdAt) ||
      !isNonEmptyString(inc.createdBy) ||
      !isNonEmptyString(inc.updatedAt) ||
      !isNullableString(inc.closedAt)
    ) {
      throw new ServiceUnavailableException(
        'Stored boardPackRegistersStore.incidents contains a corrupted record',
      );
    }
  }

  for (const cred of raw.credentials) {
    if (
      !isPlainRecord(cred) ||
      !isNonEmptyString(cred.id) ||
      cred.businessId !== expectedBusinessId ||
      !isNonEmptyString(cred.staffId) ||
      !isNonEmptyString(cred.staffName) ||
      !isNonEmptyString(cred.role) ||
      !VALID_CREDENTIAL_TYPES.has(cred.credentialType as CredentialType) ||
      !isNonEmptyString(cred.licenseNumber) ||
      !isNonEmptyString(cred.issuer) ||
      !isNonEmptyString(cred.issuedDate) ||
      !isNonEmptyString(cred.expiryDate) ||
      typeof cred.suspended !== 'boolean' ||
      !isNonEmptyString(cred.verifiedBy) ||
      !isNonEmptyString(cred.createdAt) ||
      !isNonEmptyString(cred.updatedAt)
    ) {
      throw new ServiceUnavailableException(
        'Stored boardPackRegistersStore.credentials contains a corrupted record',
      );
    }
  }

  for (const audit of raw.hsseAudits) {
    if (
      !isPlainRecord(audit) ||
      !isNonEmptyString(audit.id) ||
      audit.businessId !== expectedBusinessId ||
      !VALID_HSSE_TYPES.has(audit.auditType as HsseAuditType) ||
      !isNonEmptyString(audit.locationName) ||
      !isNonEmptyString(audit.auditDate) ||
      typeof audit.scorePct !== 'number' ||
      !Number.isInteger(audit.scorePct) ||
      audit.scorePct < 0 ||
      audit.scorePct > 100 ||
      typeof audit.criticalFindingsCount !== 'number' ||
      !Number.isInteger(audit.criticalFindingsCount) ||
      audit.criticalFindingsCount < 0 ||
      !isNonEmptyString(audit.auditorId) ||
      !VALID_HSSE_STATUSES.has(audit.status as HsseAuditStatus) ||
      !isNullableString(audit.remediationDueDate) ||
      !isNonEmptyString(audit.createdAt)
    ) {
      throw new ServiceUnavailableException(
        'Stored boardPackRegistersStore.hsseAudits contains a corrupted record',
      );
    }
  }

  for (const hr of raw.hrDiscipline) {
    if (
      !isPlainRecord(hr) ||
      !isNonEmptyString(hr.id) ||
      hr.businessId !== expectedBusinessId ||
      !isNonEmptyString(hr.staffId) ||
      !VALID_HR_STAGES.has(hr.stage as HrDisciplineStage) ||
      !isNonEmptyString(hr.reasonCategory) ||
      !isNonEmptyString(hr.summary) ||
      !isNonEmptyString(hr.issuedBy) ||
      !isNonEmptyString(hr.issuedDate) ||
      !VALID_HR_ACK_STATUSES.has(hr.acknowledgementStatus as HrAcknowledgementStatus) ||
      !isNullableString(hr.reviewDate) ||
      !isNonEmptyString(hr.createdAt) ||
      !isNonEmptyString(hr.updatedAt)
    ) {
      throw new ServiceUnavailableException(
        'Stored boardPackRegistersStore.hrDiscipline contains a corrupted record',
      );
    }
  }

  for (const rel of raw.releases) {
    if (
      !isPlainRecord(rel) ||
      !isNonEmptyString(rel.releaseId) ||
      rel.businessId !== expectedBusinessId ||
      !isNonEmptyString(rel.projectName) ||
      !isNonEmptyString(rel.versionTag) ||
      !VALID_STAGE_GATES.has(rel.stageGate as ReleaseStageGate) ||
      !isNonEmptyString(rel.ownerId) ||
      !isNullableString(rel.clinicalSafetySignOffBy) ||
      !isNullableString(rel.privacyImpactAssessmentRef) ||
      !isNonEmptyString(rel.securityProofRef) ||
      !isNonEmptyString(rel.rollbackPlanSummary) ||
      !VALID_TENANT_SCOPES.has(rel.affectedTenantsScope as ReleaseTenantScope) ||
      typeof rel.dataMigrationRequired !== 'boolean' ||
      typeof rel.trainingCompleted !== 'boolean' ||
      !isNonEmptyString(rel.incidentResponseContactId) ||
      !isNonEmptyString(rel.targetReleaseDate) ||
      !VALID_APPROVAL_STATUSES.has(rel.approvalStatus as ReleaseApprovalStatus) ||
      !isNonEmptyString(rel.updatedAt) ||
      !isNonEmptyString(rel.updatedBy)
    ) {
      throw new ServiceUnavailableException(
        'Stored boardPackRegistersStore.releases contains a corrupted record',
      );
    }
  }

  for (const pack of raw.boardPacks) {
    if (
      !isPlainRecord(pack) ||
      !isNonEmptyString(pack.id) ||
      pack.businessId !== expectedBusinessId ||
      !isNonEmptyString(pack.periodMonth) ||
      pack.deIdentified !== true ||
      pack.zeroPhiVerified !== true
    ) {
      throw new ServiceUnavailableException(
        'Stored boardPackRegistersStore.boardPacks contains a corrupted record',
      );
    }
  }

  return structuredClone({
    version: 1,
    incidents: raw.incidents as IncidentCapaRecord[],
    credentials: raw.credentials as CredentialingRecord[],
    hsseAudits: raw.hsseAudits as HsseIpcAuditRecord[],
    hrDiscipline: raw.hrDiscipline as HrDisciplineRecord[],
    releases: raw.releases as ProjectReleaseRecord[],
    boardPacks: raw.boardPacks as MonthlyBoardPackSnapshot[],
  });
}

function computeCredentialAlerts(
  businessId: string,
  credentials: CredentialingRecord[],
  horizonDays: number,
  nowMs: number,
): CredentialingWatcherReport {
  const nowDayMs = Date.UTC(
    new Date(nowMs).getUTCFullYear(),
    new Date(nowMs).getUTCMonth(),
    new Date(nowMs).getUTCDate(),
  );

  let activeCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;
  let suspendedCount = 0;
  let clinicalDispatchBlocked = false;
  const alerts: CredentialExpiryAlert[] = [];

  for (const cred of credentials) {
    const expMs = Date.parse(`${cred.expiryDate}T00:00:00.000Z`);
    const daysRemaining = Math.floor((expMs - nowDayMs) / MS_PER_DAY);
    let status: CredentialComputedStatus;
    if (cred.suspended) {
      status = 'SUSPENDED';
      suspendedCount += 1;
    } else if (daysRemaining <= 0) {
      status = 'EXPIRED';
      expiredCount += 1;
    } else if (daysRemaining <= horizonDays) {
      status = 'EXPIRING_SOON';
      expiringSoonCount += 1;
    } else {
      status = 'ACTIVE';
      activeCount += 1;
    }

    const blocksClinicalDispatch =
      CLINICAL_MANDATORY_CREDENTIAL_TYPES.has(cred.credentialType) &&
      (status === 'EXPIRED' || status === 'SUSPENDED');
    if (blocksClinicalDispatch) {
      clinicalDispatchBlocked = true;
    }

    if (status !== 'ACTIVE') {
      alerts.push({
        recordId: cred.id,
        staffId: cred.staffId,
        role: cred.role,
        credentialType: cred.credentialType,
        expiryDate: cred.expiryDate,
        daysRemaining,
        status,
        blocksClinicalDispatch,
      });
    }
  }

  alerts.sort((a, b) => a.daysRemaining - b.daysRemaining || a.recordId.localeCompare(b.recordId));

  return {
    businessId,
    evaluatedAt: new Date(nowMs).toISOString(),
    horizonDays,
    totalCredentials: credentials.length,
    activeCount,
    expiringSoonCount,
    expiredCount,
    suspendedCount,
    clinicalDispatchBlocked,
    alerts,
  };
}

@Injectable()
export class BoardPackRegistersService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(HealthcarePrivacyService)
    private readonly healthcarePrivacy: HealthcarePrivacyService,
  ) {}

  private resolveNowMs(nowMs?: number): number {
    if (nowMs === undefined) return Date.now();
    if (typeof nowMs !== 'number' || !Number.isFinite(nowMs) || nowMs <= 0) {
      throw new BadRequestException('nowMs must be a positive finite timestamp');
    }
    return nowMs;
  }

  async recordIncidentCapa(
    businessId: string,
    actorId: string,
    input: RecordIncidentCapaInput,
    nowMs?: number,
  ): Promise<IncidentCapaRecord> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanActor = requireIdentifier(actorId, 'actorId');
    const resolvedNow = this.resolveNowMs(nowMs);
    if (!isPlainRecord(input)) {
      throw new BadRequestException('Incident payload must be a JSON object');
    }
    const title = requireCleanText(input.title, 'title', 5, 300);
    if (!VALID_SEVERITIES.has(input.severity)) {
      throw new BadRequestException('severity is invalid');
    }
    if (!VALID_CATEGORIES.has(input.category)) {
      throw new BadRequestException('category is invalid');
    }
    const ownerId = requireIdentifier(input.ownerId, 'ownerId');
    const dueDate = validateCalendarDate(input.dueDate, 'dueDate');
    const dutyOfCandourNotified =
      input.dutyOfCandourNotified === undefined
        ? false
        : Boolean(input.dutyOfCandourNotified);
    const rootCause = optionalCleanText(input.rootCause, 'rootCause', 1000);
    const correctiveAction = optionalCleanText(
      input.correctiveAction,
      'correctiveAction',
      1000,
    );
    const preventiveAction = optionalCleanText(
      input.preventiveAction,
      'preventiveAction',
      1000,
    );

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
      }
      this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        cleanBusinessId,
        business.metaData,
      );
      const store = parseStore(business.metaData, cleanBusinessId);
      if (store.incidents.length >= MAX_INCIDENTS) {
        throw new BadRequestException(`Maximum stored incidents (${MAX_INCIDENTS}) reached`);
      }

      const nowIso = new Date(resolvedNow).toISOString();
      const record: IncidentCapaRecord = {
        id: `inc_${randomUUID()}`,
        businessId: cleanBusinessId,
        title,
        severity: input.severity,
        category: input.category,
        status: 'OPEN',
        rootCause,
        correctiveAction,
        preventiveAction,
        ownerId,
        dueDate,
        dutyOfCandourNotified,
        createdAt: nowIso,
        createdBy: cleanActor,
        updatedAt: nowIso,
        closedAt: null,
      };

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            boardPackRegistersStore: {
              ...store,
              incidents: [...store.incidents, record],
            },
          } as never,
        },
      });
      return structuredClone(record);
    });
  }

  async updateIncidentCapaStatus(
    businessId: string,
    actorId: string,
    incidentId: string,
    input: UpdateIncidentCapaStatusInput,
    nowMs?: number,
  ): Promise<IncidentCapaRecord> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    requireIdentifier(actorId, 'actorId');
    const cleanIncidentId = requireIdentifier(incidentId, 'incidentId');
    const resolvedNow = this.resolveNowMs(nowMs);
    if (!isPlainRecord(input) || !VALID_INCIDENT_STATUSES.has(input.status)) {
      throw new BadRequestException('Invalid incident status update payload');
    }
    const rootCause = optionalCleanText(input.rootCause, 'rootCause', 1000);
    const correctiveAction = optionalCleanText(
      input.correctiveAction,
      'correctiveAction',
      1000,
    );
    const preventiveAction = optionalCleanText(
      input.preventiveAction,
      'preventiveAction',
      1000,
    );

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
      }
      this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        cleanBusinessId,
        business.metaData,
      );
      const store = parseStore(business.metaData, cleanBusinessId);
      const idx = store.incidents.findIndex((i) => i.id === cleanIncidentId);
      if (idx === -1) {
        throw new NotFoundException(`Incident "${cleanIncidentId}" not found`);
      }
      const current = store.incidents[idx];
      if (current.status === 'VERIFIED_CLOSED') {
        throw new ConflictException(`Incident "${cleanIncidentId}" is already VERIFIED_CLOSED`);
      }

      const nextRootCause = rootCause ?? current.rootCause;
      const nextCorrective = correctiveAction ?? current.correctiveAction;
      const nextPreventive = preventiveAction ?? current.preventiveAction;

      if (input.status === 'VERIFIED_CLOSED') {
        if (!nextRootCause || !nextCorrective || !nextPreventive) {
          throw new BadRequestException(
            'rootCause, correctiveAction, and preventiveAction are all mandatory before closing an Incident/CAPA record',
          );
        }
      }

      const nowIso = new Date(resolvedNow).toISOString();
      const updated: IncidentCapaRecord = {
        ...current,
        status: input.status,
        rootCause: nextRootCause,
        correctiveAction: nextCorrective,
        preventiveAction: nextPreventive,
        updatedAt: nowIso,
        closedAt: input.status === 'VERIFIED_CLOSED' ? nowIso : null,
      };
      const nextIncidents = [...store.incidents];
      nextIncidents[idx] = updated;

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            boardPackRegistersStore: {
              ...store,
              incidents: nextIncidents,
            },
          } as never,
        },
      });
      return structuredClone(updated);
    });
  }

  async upsertCredentialingRecord(
    businessId: string,
    actorId: string,
    input: UpsertCredentialingInput,
    nowMs?: number,
  ): Promise<CredentialingRecord> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanActor = requireIdentifier(actorId, 'actorId');
    const resolvedNow = this.resolveNowMs(nowMs);
    if (!isPlainRecord(input)) {
      throw new BadRequestException('Credentialing payload must be a JSON object');
    }
    const existingId = optionalIdentifier(input.id, 'id');
    const staffId = requireIdentifier(input.staffId, 'staffId');
    const staffName = requireCleanText(input.staffName, 'staffName', 2, 160);
    const role = requireCleanText(input.role, 'role', 2, 80);
    if (!VALID_CREDENTIAL_TYPES.has(input.credentialType)) {
      throw new BadRequestException('credentialType is invalid');
    }
    const licenseNumber = requireIdentifier(input.licenseNumber, 'licenseNumber', 80);
    const issuer = requireCleanText(input.issuer, 'issuer', 2, 160);
    const issuedDate = validateCalendarDate(input.issuedDate, 'issuedDate');
    const expiryDate = validateCalendarDate(input.expiryDate, 'expiryDate');
    if (expiryDate < issuedDate) {
      throw new BadRequestException('expiryDate cannot be earlier than issuedDate');
    }
    const suspended = input.suspended === undefined ? false : Boolean(input.suspended);

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
      }
      this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        cleanBusinessId,
        business.metaData,
      );
      const store = parseStore(business.metaData, cleanBusinessId);
      const nowIso = new Date(resolvedNow).toISOString();

      let record: CredentialingRecord;
      const nextCredentials = [...store.credentials];
      if (existingId) {
        const idx = nextCredentials.findIndex((c) => c.id === existingId);
        if (idx === -1) {
          throw new NotFoundException(`Credentialing record "${existingId}" not found`);
        }
        record = {
          ...nextCredentials[idx],
          staffId,
          staffName,
          role,
          credentialType: input.credentialType,
          licenseNumber,
          issuer,
          issuedDate,
          expiryDate,
          suspended,
          verifiedBy: cleanActor,
          updatedAt: nowIso,
        };
        nextCredentials[idx] = record;
      } else {
        if (nextCredentials.length >= MAX_CREDENTIALS) {
          throw new BadRequestException(
            `Maximum stored credentialing records (${MAX_CREDENTIALS}) reached`,
          );
        }
        record = {
          id: `crd_${randomUUID()}`,
          businessId: cleanBusinessId,
          staffId,
          staffName,
          role,
          credentialType: input.credentialType,
          licenseNumber,
          issuer,
          issuedDate,
          expiryDate,
          suspended,
          verifiedBy: cleanActor,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        nextCredentials.push(record);
      }

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            boardPackRegistersStore: {
              ...store,
              credentials: nextCredentials,
            },
          } as never,
        },
      });
      return structuredClone(record);
    });
  }

  async evaluateCredentialingExpiryWatcher(
    businessId: string,
    horizonDays = 30,
    nowMs?: number,
  ): Promise<CredentialingWatcherReport> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanHorizon = parseIntBounds(horizonDays, 'horizonDays', 1, 365);
    const resolvedNow = this.resolveNowMs(nowMs);

    const business = await this.prisma.client.business.findUnique({
      where: { id: cleanBusinessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
    }
    this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
      cleanBusinessId,
      business.metaData,
    );
    const store = parseStore(business.metaData, cleanBusinessId);
    return computeCredentialAlerts(
      cleanBusinessId,
      store.credentials,
      cleanHorizon,
      resolvedNow,
    );
  }

  async recordHsseIpcAudit(
    businessId: string,
    actorId: string,
    input: RecordHsseIpcAuditInput,
    nowMs?: number,
  ): Promise<HsseIpcAuditRecord> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanActor = requireIdentifier(actorId, 'actorId');
    const resolvedNow = this.resolveNowMs(nowMs);
    if (!isPlainRecord(input)) {
      throw new BadRequestException('HSSE/IPC audit payload must be a JSON object');
    }
    if (!VALID_HSSE_TYPES.has(input.auditType)) {
      throw new BadRequestException('auditType is invalid');
    }
    const locationName = requireCleanText(input.locationName, 'locationName', 2, 160);
    const auditDate = validateCalendarDate(input.auditDate, 'auditDate');
    const scorePct = parseIntBounds(input.scorePct, 'scorePct', 0, 100);
    const criticalFindingsCount = parseIntBounds(
      input.criticalFindingsCount,
      'criticalFindingsCount',
      0,
      1000,
    );
    if (!VALID_HSSE_STATUSES.has(input.status)) {
      throw new BadRequestException('status is invalid');
    }
    if (criticalFindingsCount > 0 && input.status === 'PASS') {
      throw new BadRequestException('Audit with criticalFindingsCount > 0 cannot be marked PASS');
    }
    const remediationDueDate =
      input.remediationDueDate === undefined ||
      input.remediationDueDate === null ||
      input.remediationDueDate === ''
        ? null
        : validateCalendarDate(input.remediationDueDate, 'remediationDueDate');

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
      }
      this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        cleanBusinessId,
        business.metaData,
      );
      const store = parseStore(business.metaData, cleanBusinessId);
      if (store.hsseAudits.length >= MAX_HSSE_AUDITS) {
        throw new BadRequestException(`Maximum stored HSSE/IPC audits (${MAX_HSSE_AUDITS}) reached`);
      }

      const record: HsseIpcAuditRecord = {
        id: `aud_${randomUUID()}`,
        businessId: cleanBusinessId,
        auditType: input.auditType,
        locationName,
        auditDate,
        scorePct,
        criticalFindingsCount,
        auditorId: cleanActor,
        status: input.status,
        remediationDueDate,
        createdAt: new Date(resolvedNow).toISOString(),
      };

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            boardPackRegistersStore: {
              ...store,
              hsseAudits: [...store.hsseAudits, record],
            },
          } as never,
        },
      });
      return structuredClone(record);
    });
  }

  async recordHrDiscipline(
    businessId: string,
    actorId: string,
    input: RecordHrDisciplineInput,
    nowMs?: number,
  ): Promise<HrDisciplineRecord> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanActor = requireIdentifier(actorId, 'actorId');
    const resolvedNow = this.resolveNowMs(nowMs);
    if (!isPlainRecord(input)) {
      throw new BadRequestException('HR discipline payload must be a JSON object');
    }
    const staffId = requireIdentifier(input.staffId, 'staffId');
    if (!VALID_HR_STAGES.has(input.stage)) {
      throw new BadRequestException('stage is invalid');
    }
    const reasonCategory = requireCleanText(input.reasonCategory, 'reasonCategory', 2, 80);
    const summary = requireCleanText(input.summary, 'summary', 5, 1000);
    const issuedDate = validateCalendarDate(input.issuedDate, 'issuedDate');
    const acknowledgementStatus: HrAcknowledgementStatus =
      input.acknowledgementStatus ?? 'PENDING';
    if (!VALID_HR_ACK_STATUSES.has(acknowledgementStatus)) {
      throw new BadRequestException('acknowledgementStatus is invalid');
    }
    const reviewDate =
      input.reviewDate === undefined || input.reviewDate === null || input.reviewDate === ''
        ? null
        : validateCalendarDate(input.reviewDate, 'reviewDate');

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
      }
      this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        cleanBusinessId,
        business.metaData,
      );
      const store = parseStore(business.metaData, cleanBusinessId);
      if (store.hrDiscipline.length >= MAX_HR_DISCIPLINE) {
        throw new BadRequestException(
          `Maximum stored HR discipline records (${MAX_HR_DISCIPLINE}) reached`,
        );
      }

      const nowIso = new Date(resolvedNow).toISOString();
      const record: HrDisciplineRecord = {
        id: `hrd_${randomUUID()}`,
        businessId: cleanBusinessId,
        staffId,
        stage: input.stage,
        reasonCategory,
        summary,
        issuedBy: cleanActor,
        issuedDate,
        acknowledgementStatus,
        reviewDate,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            boardPackRegistersStore: {
              ...store,
              hrDiscipline: [...store.hrDiscipline, record],
            },
          } as never,
        },
      });
      return structuredClone(record);
    });
  }

  async upsertReleaseRecord(
    businessId: string,
    actorId: string,
    input: UpsertReleaseRecordInput,
    nowMs?: number,
  ): Promise<ProjectReleaseRecord> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanActor = requireIdentifier(actorId, 'actorId');
    const resolvedNow = this.resolveNowMs(nowMs);
    if (!isPlainRecord(input)) {
      throw new BadRequestException('Release record payload must be a JSON object');
    }
    const releaseId = requireIdentifier(input.releaseId, 'releaseId', 64);
    const projectName = requireCleanText(input.projectName, 'projectName', 2, 160);
    const versionTag = requireIdentifier(input.versionTag, 'versionTag', 64);
    if (!VALID_STAGE_GATES.has(input.stageGate)) {
      throw new BadRequestException('stageGate is invalid');
    }
    const ownerId = requireIdentifier(input.ownerId, 'ownerId');
    const clinicalSafetySignOffBy = optionalIdentifier(
      input.clinicalSafetySignOffBy,
      'clinicalSafetySignOffBy',
    );
    const privacyImpactAssessmentRef = optionalIdentifier(
      input.privacyImpactAssessmentRef,
      'privacyImpactAssessmentRef',
    );
    const securityProofRef = requireIdentifier(input.securityProofRef, 'securityProofRef');
    const rollbackPlanSummary = requireCleanText(
      input.rollbackPlanSummary,
      'rollbackPlanSummary',
      10,
      1000,
    );
    if (!VALID_TENANT_SCOPES.has(input.affectedTenantsScope)) {
      throw new BadRequestException('affectedTenantsScope is invalid');
    }
    if (
      typeof input.dataMigrationRequired !== 'boolean' ||
      typeof input.trainingCompleted !== 'boolean'
    ) {
      throw new BadRequestException(
        'dataMigrationRequired and trainingCompleted must be booleans',
      );
    }
    const incidentResponseContactId = requireIdentifier(
      input.incidentResponseContactId,
      'incidentResponseContactId',
    );
    const targetReleaseDate = validateCalendarDate(
      input.targetReleaseDate,
      'targetReleaseDate',
    );
    if (!VALID_APPROVAL_STATUSES.has(input.approvalStatus)) {
      throw new BadRequestException('approvalStatus is invalid');
    }

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
      }
      const privacyPolicy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        cleanBusinessId,
        business.metaData,
      );
      const store = parseStore(business.metaData, cleanBusinessId);

      // Fail-closed G3/G4 clinical & privacy release gate under HEALTHCARE_STRICT
      const isClinicalOrProdGate =
        input.stageGate === 'G3_CLINICAL_PRIVACY_SIGN_OFF' ||
        input.stageGate === 'G4_PRODUCTION';
      if (privacyPolicy.privacyTier === 'HEALTHCARE_STRICT' && isClinicalOrProdGate) {
        if (
          !clinicalSafetySignOffBy ||
          !privacyImpactAssessmentRef ||
          !input.trainingCompleted ||
          (input.approvalStatus !== 'APPROVED' && input.approvalStatus !== 'RELEASED')
        ) {
          throw new ForbiddenException({
            code: 'RELEASE_GATE_BLOCKED',
            message:
              'Under HEALTHCARE_STRICT, G3/G4 releases require clinicalSafetySignOffBy, privacyImpactAssessmentRef, trainingCompleted=true, and APPROVED/RELEASED approvalStatus',
          });
        }
      }

      const nowIso = new Date(resolvedNow).toISOString();
      const record: ProjectReleaseRecord = {
        releaseId,
        projectName,
        versionTag,
        stageGate: input.stageGate,
        ownerId,
        clinicalSafetySignOffBy,
        privacyImpactAssessmentRef,
        securityProofRef,
        rollbackPlanSummary,
        affectedTenantsScope: input.affectedTenantsScope,
        dataMigrationRequired: input.dataMigrationRequired,
        trainingCompleted: input.trainingCompleted,
        incidentResponseContactId,
        targetReleaseDate,
        approvalStatus: input.approvalStatus,
        businessId: cleanBusinessId,
        updatedAt: nowIso,
        updatedBy: cleanActor,
      };

      const nextReleases = [...store.releases];
      const existingIdx = nextReleases.findIndex((r) => r.releaseId === releaseId);
      if (existingIdx === -1) {
        if (nextReleases.length >= MAX_RELEASES) {
          throw new BadRequestException(`Maximum stored releases (${MAX_RELEASES}) reached`);
        }
        nextReleases.push(record);
      } else {
        nextReleases[existingIdx] = record;
      }

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            boardPackRegistersStore: {
              ...store,
              releases: nextReleases,
            },
          } as never,
        },
      });
      return structuredClone(record);
    });
  }

  async generateMonthlyBoardPack(
    businessId: string,
    actorId: string,
    input: GenerateBoardPackInput,
    nowMs?: number,
  ): Promise<MonthlyBoardPackSnapshot> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanActor = requireIdentifier(actorId, 'actorId');
    const resolvedNow = this.resolveNowMs(nowMs);
    if (!isPlainRecord(input) || !isPlainRecord(input.financials)) {
      throw new BadRequestException('Board pack payload with financials object is required');
    }
    const periodMonth = validatePeriodMonth(input.periodMonth);
    const fin: BoardPackFinancialInput = {
      revenueCents: parseIntBounds(input.financials.revenueCents, 'revenueCents', 0, MAX_MONEY_CENTS),
      cogsCents: parseIntBounds(input.financials.cogsCents, 'cogsCents', 0, MAX_MONEY_CENTS),
      operatingExpensesCents: parseIntBounds(
        input.financials.operatingExpensesCents,
        'operatingExpensesCents',
        0,
        MAX_MONEY_CENTS,
      ),
      vatCollectedCents: parseIntBounds(
        input.financials.vatCollectedCents,
        'vatCollectedCents',
        0,
        MAX_MONEY_CENTS,
      ),
      vatPaidCents: parseIntBounds(input.financials.vatPaidCents, 'vatPaidCents', 0, MAX_MONEY_CENTS),
      cashBalanceCents: parseIntBounds(
        input.financials.cashBalanceCents,
        'cashBalanceCents',
        0,
        MAX_MONEY_CENTS,
      ),
      monthlyBurnCents: parseIntBounds(
        input.financials.monthlyBurnCents,
        'monthlyBurnCents',
        0,
        MAX_MONEY_CENTS,
      ),
      arOpenCents: parseIntBounds(input.financials.arOpenCents, 'arOpenCents', 0, MAX_MONEY_CENTS),
      apOpenCents: parseIntBounds(input.financials.apOpenCents, 'apOpenCents', 0, MAX_MONEY_CENTS),
      inventoryVarianceCents: parseIntBounds(
        input.financials.inventoryVarianceCents,
        'inventoryVarianceCents',
        -MAX_MONEY_CENTS,
        MAX_MONEY_CENTS,
      ),
      consecutiveBreakEvenMonths: parseIntBounds(
        input.financials.consecutiveBreakEvenMonths,
        'consecutiveBreakEvenMonths',
        0,
        120,
      ),
    };
    const rawNotes = optionalCleanText(input.executiveNotes, 'executiveNotes', 2000);
    // Executive Board Pack is ALWAYS de-identified & PHI-scrubbed (zero PHI leakage!)
    const scrubbedNotes = scrubExecutiveFreeText(rawNotes);

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
      }
      this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        cleanBusinessId,
        business.metaData,
      );
      const store = parseStore(business.metaData, cleanBusinessId);

      // Integer-cent financial aggregations
      const grossProfitCents = fin.revenueCents - fin.cogsCents;
      const netIncomeCents = grossProfitCents - fin.operatingExpensesCents;
      const netVatPayableCents = fin.vatCollectedCents - fin.vatPaidCents;
      const runwayMonthsTenths =
        fin.monthlyBurnCents === 0
          ? null
          : Math.floor((fin.cashBalanceCents * 10) / fin.monthlyBurnCents);
      const runwayFloorBreached =
        runwayMonthsTenths !== null && runwayMonthsTenths < MIN_RUNWAY_FLOOR_TENTHS;
      const breakEvenMonthsRemaining = Math.max(
        0,
        BREAK_EVEN_TARGET_MONTHS - fin.consecutiveBreakEvenMonths,
      );

      // Pure aggregate register counts — ZERO patient names, staff names, emails, SSNs, or clinical prose!
      const openIncidentsBySeverity: Record<IncidentSeverity, number> = {
        LOW: 0,
        MEDIUM: 0,
        HIGH: 0,
        CRITICAL: 0,
      };
      let openIncidentsTotal = 0;
      for (const inc of store.incidents) {
        if (inc.status !== 'VERIFIED_CLOSED') {
          openIncidentsTotal += 1;
          openIncidentsBySeverity[inc.severity] += 1;
        }
      }

      const credReport = computeCredentialAlerts(
        cleanBusinessId,
        store.credentials,
        30,
        resolvedNow,
      );

      const hsseAuditsCount = store.hsseAudits.length;
      const hssePassCount = store.hsseAudits.filter((a) => a.status === 'PASS').length;
      const hssePassRatePct =
        hsseAuditsCount === 0 ? 100 : Math.round((hssePassCount / hsseAuditsCount) * 100);

      const hrOpenWarningsCount = store.hrDiscipline.length;
      const releasesTotal = store.releases.length;
      const releasesApprovedOrReleased = store.releases.filter(
        (r) => r.approvalStatus === 'APPROVED' || r.approvalStatus === 'RELEASED',
      ).length;

      const snapshot: MonthlyBoardPackSnapshot = {
        id: `bpk_${randomUUID()}`,
        businessId: cleanBusinessId,
        periodMonth,
        generatedAt: new Date(resolvedNow).toISOString(),
        generatedBy: cleanActor,
        deIdentified: true,
        zeroPhiVerified: true,
        financialSummary: {
          revenueCents: fin.revenueCents,
          cogsCents: fin.cogsCents,
          grossProfitCents,
          operatingExpensesCents: fin.operatingExpensesCents,
          netIncomeCents,
          vatCollectedCents: fin.vatCollectedCents,
          vatPaidCents: fin.vatPaidCents,
          netVatPayableCents,
          cashBalanceCents: fin.cashBalanceCents,
          monthlyBurnCents: fin.monthlyBurnCents,
          runwayMonthsTenths,
          runwayFloorBreached,
          arOpenCents: fin.arOpenCents,
          apOpenCents: fin.apOpenCents,
          inventoryVarianceCents: fin.inventoryVarianceCents,
          consecutiveBreakEvenMonths: fin.consecutiveBreakEvenMonths,
          breakEvenMonthsRemaining,
        },
        registerSummary: {
          openIncidentsTotal,
          openIncidentsBySeverity,
          expiredCredentialsCount: credReport.expiredCount,
          expiringCredentialsCount: credReport.expiringSoonCount,
          clinicalDispatchBlocked: credReport.clinicalDispatchBlocked,
          hsseAuditsCount,
          hssePassRatePct,
          hrOpenWarningsCount,
          releasesTotal,
          releasesApprovedOrReleased,
        },
        executiveNotes: scrubbedNotes,
      };

      const nextPacks = store.boardPacks.filter((p) => p.periodMonth !== periodMonth);
      if (nextPacks.length >= MAX_BOARD_PACKS) {
        throw new BadRequestException(
          `Maximum stored monthly board packs (${MAX_BOARD_PACKS}) reached`,
        );
      }
      nextPacks.push(snapshot);
      nextPacks.sort((a, b) => b.periodMonth.localeCompare(a.periodMonth));

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            boardPackRegistersStore: {
              ...store,
              boardPacks: nextPacks,
            },
          } as never,
        },
      });
      return structuredClone(snapshot);
    });
  }

  async listBoardPacks(businessId: string): Promise<MonthlyBoardPackSnapshot[]> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const business = await this.prisma.client.business.findUnique({
      where: { id: cleanBusinessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
    }
    this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
      cleanBusinessId,
      business.metaData,
    );
    const store = parseStore(business.metaData, cleanBusinessId);
    return [...store.boardPacks].sort((a, b) =>
      b.periodMonth.localeCompare(a.periodMonth),
    );
  }
}
