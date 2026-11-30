import { createHash, randomUUID } from 'node:crypto';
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
import { AuthorityMatrixService } from './authority-matrix.service';
import { HealthcarePrivacyService } from './healthcare-privacy.service';
import type { HealthcarePrivacyPolicy } from './healthcare-privacy.types';
import type {
  AdvanceObjectiveInput,
  BuildDeliverableArtifactInput,
  CapabilityActionEvaluation,
  CapabilityTier,
  CreateAndScoreMicroDrillInput,
  CreateObjectiveInput,
  DeliverableArtifactRecord,
  DeliverableArtifactType,
  DeliverableFormat,
  DeterministicKeyStore,
  EpistemicTag,
  EvaluateCapabilityActionInput,
  EvaluateSuccessEquationInput,
  EvaluatedSuccessVariable,
  MicroDrillRecord,
  ObjectiveFactRecord,
  ObjectiveMemoryRecord,
  ObjectiveStatus,
  OutcomeOverallStatus,
  RegisterScheduledWatcherInput,
  ScheduledWatcherRecord,
  SuccessComparator,
  SuccessEquationEvaluation,
  VariableEvaluationStatus,
  WatcherCadence,
  WatcherMode,
} from './deterministic-key.types';

const MAX_OBJECTIVES = 500;
const MAX_ARTIFACTS = 500;
const MAX_WATCHERS = 200;
const MAX_MICRO_DRILLS = 1000;
const MAX_VARIABLES_PER_EQUATION = 50;
const MAX_SECTIONS_PER_ARTIFACT = 40;
const MAX_ARTIFACT_CONTENT_BYTES = 65_536; // 64 KB cap per artifact to prevent metaData JSONB bloat
const MAX_QUESTIONS_PER_DRILL = 30;
const MAX_FACTS_PER_OBJECTIVE = 100;
const MAX_BLOCKERS_PER_OBJECTIVE = 50;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const INVISIBLE_FORMAT_RE = /[\p{Cf}\u034F\uFE00-\uFE0F\u2028\u2029\u00AD\u061C\u180E]/u;
const INVISIBLE_FORMAT_GLOBAL_RE =
  /[\p{Cf}\u034F\uFE00-\uFE0F\u2028\u2029\u00AD\u061C\u180E]/gu;
const STRICT_ISO_RE =
  /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const INLINE_EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const INLINE_SSN_RE = /\b\d{3}[-.\s]\d{2}[-.\s]\d{4}\b/g;
const INLINE_PHONE_RE =
  /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\b\d{3}[\s.-])\d{3,4}[\s.-]\d{3,4}\b|\b\d{10}\b/g;
const INLINE_MRN_RE =
  /\b(?:MRN|PATIENT[\s_-]?ID|MED[\s_-]?REC)\s*[:#-]?\s*[A-Z0-9-]{4,24}\b/gi;
const INLINE_DOB_RE =
  /\b(?:DOB|DATE\s+OF\s+BIRTH)\s*[:#-]?\s*(?:\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4})\b/gi;
const LABELED_PERSON_RE =
  /\b(?:patient|client|clinician|doctor|dr\.?)\s*[:#-]?\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2}\b/gi;
const SHA256_RE = /^[a-f0-9]{64}$/;

const VALID_BUSINESS_ROLES = new Set([
  'OWNER',
  'ADMIN',
  'MANAGER',
  'STAFF',
  'VIEWER',
  'SUPER_ADMIN',
]);

const VALID_EPISTEMIC_TAGS = new Set<EpistemicTag>([
  'VERIFIED',
  'UNVERIFIED',
  'NEEDS_YOUR_DECISION',
]);
const VALID_COMPARATORS = new Set<SuccessComparator>(['GTE', 'LTE', 'EQ', 'BOOL_TRUE']);
const VALID_OBJECTIVE_STATUSES = new Set<ObjectiveStatus>([
  'OPEN',
  'RESEARCHING',
  'VERIFIED',
  'AWAITING_APPROVAL',
  'EXECUTED',
  'SCHEDULED_FOLLOWUP',
  'CLOSED',
]);
const VALID_ARTIFACT_TYPES = new Set<DeliverableArtifactType>([
  'COLLATED_CUSTOMER_PACK',
  'MONTHLY_BOARD_PACK',
  'CAMPAIGN_BRIEF',
  'HSSE_PREQUAL_PACK',
  'HR_WARNING_LETTER',
  'MANAGEMENT_ACCOUNTS_BRIEF',
]);
const VALID_ARTIFACT_FORMATS = new Set<DeliverableFormat>([
  'MARKDOWN',
  'CSV',
  'JSON_MANIFEST',
]);
const VALID_WATCHER_CADENCES = new Set<WatcherCadence>([
  'DAILY',
  'WEEKLY',
  'SLA_DAY_21',
  'EOD_1730',
  'EXPIRY_30D',
]);
const VALID_WATCHER_MODES = new Set<WatcherMode>(['READ_ONLY', 'DRAFT_ONLY']);
const VALID_CAPABILITY_TIERS = new Set<CapabilityTier>([
  'READ',
  'DRAFT',
  'PROPOSE_WITH_ROLLBACK',
  'EXECUTE_WITH_APPROVAL',
]);

const ALLOWED_OBJECTIVE_TRANSITIONS: Record<ObjectiveStatus, ReadonlySet<ObjectiveStatus>> = {
  OPEN: new Set<ObjectiveStatus>(['OPEN', 'RESEARCHING', 'VERIFIED', 'CLOSED']),
  RESEARCHING: new Set<ObjectiveStatus>(['RESEARCHING', 'VERIFIED', 'CLOSED']),
  VERIFIED: new Set<ObjectiveStatus>(['VERIFIED', 'AWAITING_APPROVAL', 'CLOSED']),
  AWAITING_APPROVAL: new Set<ObjectiveStatus>(['AWAITING_APPROVAL', 'EXECUTED', 'CLOSED']),
  EXECUTED: new Set<ObjectiveStatus>(['SCHEDULED_FOLLOWUP', 'CLOSED']),
  SCHEDULED_FOLLOWUP: new Set<ObjectiveStatus>(['SCHEDULED_FOLLOWUP', 'CLOSED']),
  CLOSED: new Set<ObjectiveStatus>(),
};

function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function hasForbiddenKeysDeep(value: unknown, depth = 0): boolean {
  if (depth > 12) return true;
  if (Array.isArray(value)) {
    for (const item of value) {
      if (hasForbiddenKeysDeep(item, depth + 1)) return true;
    }
    return false;
  }
  if (value !== null && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return true;
    for (const key of Object.keys(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(key)) return true;
      if (hasForbiddenKeysDeep((value as Record<string, unknown>)[key], depth + 1)) {
        return true;
      }
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) return false;
  }
  return true;
}

function hasControlChar(value: string, allowNewlines: boolean): boolean {
  if (INVISIBLE_FORMAT_RE.test(value)) return true;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (allowNewlines && (code === 10 || code === 13)) continue;
    if (code <= 31 || code === 127 || (code >= 0x80 && code <= 0x9f)) return true;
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
  allowNewlines = true,
): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (value.length < minLen || value.length > maxLen || hasControlChar(value, allowNewlines)) {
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
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > maxLen || hasControlChar(trimmed, true)) {
    throw new BadRequestException(
      `${field} must be <= ${maxLen} characters without control characters`,
    );
  }
  return trimmed;
}

function parseStrictBoolean(raw: unknown, field: string, defaultValue?: boolean): boolean {
  if (raw === undefined && defaultValue !== undefined) return defaultValue;
  if (typeof raw !== 'boolean') {
    throw new BadRequestException(`${field} must be a boolean`);
  }
  return raw;
}

function parseIntRange(raw: unknown, field: string, min: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < min || raw > max) {
    throw new BadRequestException(`${field} must be an integer between ${min} and ${max}`);
  }
  return raw;
}

function isValidStrictIso(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const trimmed = v.trim();
  const m = STRICT_ISO_RE.exec(trimmed);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return false;
  }
  return Number.isFinite(Date.parse(trimmed));
}

function scrubInlinePhiLocal(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(INVISIBLE_FORMAT_GLOBAL_RE, '')
    .replace(INLINE_EMAIL_RE, '[REDACTED_EMAIL]')
    .replace(INLINE_MRN_RE, '[REDACTED_MRN]')
    .replace(INLINE_DOB_RE, '[REDACTED_DOB]')
    .replace(INLINE_SSN_RE, '[REDACTED_SSN]')
    .replace(INLINE_PHONE_RE, '[REDACTED_PHONE]')
    .replace(LABELED_PERSON_RE, '[REDACTED_PERSON]');
}

function shouldScrubPolicy(policy: HealthcarePrivacyPolicy): boolean {
  return (
    policy.privacyTier === 'HEALTHCARE_STRICT' ||
    policy.stripPhiFromExecutiveAggregates
  );
}

function isNonEmptyStr(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

const MAX_SCAN_DEPTH = 8;
const MAX_SCAN_LEAVES = 64;
const MAX_SCAN_LEAF_LEN = 4000;
const MAX_SCAN_TOTAL_CHARS = 16_384;

function collectStringLeavesFailClosed(
  value: unknown,
  out: string[],
  budget: { chars: number },
  depth = 0,
): void {
  if (depth > MAX_SCAN_DEPTH) {
    throw new BadRequestException(
      `payload nesting exceeds maximum safety scan depth of ${MAX_SCAN_DEPTH}`,
    );
  }
  const pushToken = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed.length === 0) return;
    if (trimmed.length > MAX_SCAN_LEAF_LEN) {
      throw new BadRequestException(
        `payload string exceeds maximum safety scan length of ${MAX_SCAN_LEAF_LEN}`,
      );
    }
    if (out.length >= MAX_SCAN_LEAVES) {
      throw new BadRequestException(
        `payload exceeds maximum safety scan leaf count of ${MAX_SCAN_LEAVES}`,
      );
    }
    budget.chars += trimmed.length;
    if (budget.chars > MAX_SCAN_TOTAL_CHARS) {
      throw new BadRequestException(
        `payload exceeds maximum total safety scan budget of ${MAX_SCAN_TOTAL_CHARS} characters`,
      );
    }
    out.push(trimmed);
  };

  if (typeof value === 'string') {
    pushToken(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectStringLeavesFailClosed(item, out, budget, depth + 1);
    }
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value as Record<string, unknown>)) {
      pushToken(key);
      collectStringLeavesFailClosed(
        (value as Record<string, unknown>)[key],
        out,
        budget,
        depth + 1,
      );
    }
  }
}

function emptyStore(): DeterministicKeyStore {
  return {
    version: 1,
    objectives: [],
    artifacts: [],
    watchers: [],
    microDrills: [],
  };
}

function parseStore(
  rawMeta: unknown,
  expectedBusinessId: string,
): DeterministicKeyStore {
  if (rawMeta === null || rawMeta === undefined) return emptyStore();
  if (!isPlainRecord(rawMeta)) {
    throw new ServiceUnavailableException(
      'Business metadata is corrupted; refusing fail-open deterministic KEY fallback',
    );
  }
  const raw = rawMeta.deterministicKeyStore;
  if (raw === undefined || raw === null) return emptyStore();
  if (
    !isPlainRecord(raw) ||
    hasForbiddenKeysDeep(raw) ||
    raw.version !== 1 ||
    !Array.isArray(raw.objectives) ||
    !Array.isArray(raw.artifacts) ||
    !Array.isArray(raw.watchers) ||
    !Array.isArray(raw.microDrills) ||
    raw.objectives.length > MAX_OBJECTIVES ||
    raw.artifacts.length > MAX_ARTIFACTS ||
    raw.watchers.length > MAX_WATCHERS ||
    raw.microDrills.length > MAX_MICRO_DRILLS
  ) {
    throw new ServiceUnavailableException(
      'Stored deterministicKeyStore is corrupted; refusing fail-open fallback',
    );
  }

  const seenObjIds = new Set<string>();
  const objectives: ObjectiveMemoryRecord[] = [];
  for (const o of raw.objectives) {
    if (
      !isPlainRecord(o) ||
      !isNonEmptyStr(o.id) ||
      seenObjIds.has(o.id) ||
      o.businessId !== expectedBusinessId ||
      !isNonEmptyStr(o.title) ||
      !isNonEmptyStr(o.ownerId) ||
      !VALID_OBJECTIVE_STATUSES.has(o.status as ObjectiveStatus) ||
      !isNonEmptyStr(o.nextStep) ||
      !Array.isArray(o.verifiedFacts) ||
      o.verifiedFacts.length > MAX_FACTS_PER_OBJECTIVE ||
      !Array.isArray(o.openBlockers) ||
      o.openBlockers.length > MAX_BLOCKERS_PER_OBJECTIVE ||
      !o.openBlockers.every((b) => isNonEmptyStr(b)) ||
      (o.approvedBy !== null && !isNonEmptyStr(o.approvedBy)) ||
      (o.status === 'EXECUTED' && !isNonEmptyStr(o.approvedBy)) ||
      !isValidStrictIso(o.createdAt) ||
      !isNonEmptyStr(o.createdBy) ||
      !isValidStrictIso(o.updatedAt) ||
      !isNonEmptyStr(o.updatedBy)
    ) {
      throw new ServiceUnavailableException(
        'Stored deterministicKeyStore.objectives contains a corrupted record',
      );
    }
    seenObjIds.add(o.id);
    const facts: ObjectiveFactRecord[] = [];
    for (const f of o.verifiedFacts) {
      if (
        !isPlainRecord(f) ||
        !isNonEmptyStr(f.statement) ||
        !VALID_EPISTEMIC_TAGS.has(f.epistemicTag as EpistemicTag) ||
        !isNonEmptyStr(f.provenanceRef) ||
        !isValidStrictIso(f.verifiedAt)
      ) {
        throw new ServiceUnavailableException(
          'Stored deterministicKeyStore.objectives.verifiedFacts contains a corrupted record',
        );
      }
      facts.push({
        statement: f.statement,
        epistemicTag: f.epistemicTag as EpistemicTag,
        provenanceRef: f.provenanceRef,
        verifiedAt: f.verifiedAt,
      });
    }
    objectives.push({
      id: o.id,
      businessId: expectedBusinessId,
      title: o.title,
      ownerId: o.ownerId,
      status: o.status as ObjectiveStatus,
      nextStep: o.nextStep,
      verifiedFacts: facts,
      openBlockers: [...(o.openBlockers as string[])],
      approvedBy: o.approvedBy,
      createdAt: o.createdAt,
      createdBy: o.createdBy,
      updatedAt: o.updatedAt,
      updatedBy: o.updatedBy,
    });
  }

  const seenArtIds = new Set<string>();
  const artifacts: DeliverableArtifactRecord[] = [];
  for (const a of raw.artifacts) {
    if (
      !isPlainRecord(a) ||
      !isNonEmptyStr(a.id) ||
      seenArtIds.has(a.id) ||
      a.businessId !== expectedBusinessId ||
      !VALID_ARTIFACT_TYPES.has(a.artifactType as DeliverableArtifactType) ||
      !VALID_ARTIFACT_FORMATS.has(a.format as DeliverableFormat) ||
      !isNonEmptyStr(a.title) ||
      typeof a.content !== 'string' ||
      Buffer.byteLength(a.content, 'utf8') > MAX_ARTIFACT_CONTENT_BYTES ||
      typeof a.sha256Hex !== 'string' ||
      !SHA256_RE.test(a.sha256Hex) ||
      typeof a.phiScrubbed !== 'boolean' ||
      !isValidStrictIso(a.createdAt) ||
      !isNonEmptyStr(a.createdBy)
    ) {
      throw new ServiceUnavailableException(
        'Stored deterministicKeyStore.artifacts contains a corrupted record',
      );
    }
    seenArtIds.add(a.id);
    artifacts.push({
      id: a.id,
      businessId: expectedBusinessId,
      artifactType: a.artifactType as DeliverableArtifactType,
      format: a.format as DeliverableFormat,
      title: a.title,
      content: a.content,
      sha256Hex: a.sha256Hex,
      phiScrubbed: a.phiScrubbed,
      createdAt: a.createdAt,
      createdBy: a.createdBy,
    });
  }

  const seenWatcherIds = new Set<string>();
  const watchers: ScheduledWatcherRecord[] = [];
  for (const w of raw.watchers) {
    if (
      !isPlainRecord(w) ||
      !isNonEmptyStr(w.id) ||
      seenWatcherIds.has(w.id) ||
      w.businessId !== expectedBusinessId ||
      !isNonEmptyStr(w.name) ||
      !VALID_WATCHER_CADENCES.has(w.cadence as WatcherCadence) ||
      !VALID_WATCHER_MODES.has(w.mode as WatcherMode) ||
      !isNonEmptyStr(w.targetQuery) ||
      typeof w.active !== 'boolean' ||
      !isValidStrictIso(w.createdAt) ||
      !isNonEmptyStr(w.createdBy)
    ) {
      throw new ServiceUnavailableException(
        'Stored deterministicKeyStore.watchers contains a corrupted record',
      );
    }
    seenWatcherIds.add(w.id);
    watchers.push({
      id: w.id,
      businessId: expectedBusinessId,
      name: w.name,
      cadence: w.cadence as WatcherCadence,
      mode: w.mode as WatcherMode,
      targetQuery: w.targetQuery,
      active: w.active,
      createdAt: w.createdAt,
      createdBy: w.createdBy,
    });
  }

  const seenDrillIds = new Set<string>();
  const microDrills: MicroDrillRecord[] = [];
  for (const d of raw.microDrills) {
    if (
      !isPlainRecord(d) ||
      !isNonEmptyStr(d.id) ||
      seenDrillIds.has(d.id) ||
      d.businessId !== expectedBusinessId ||
      !isNonEmptyStr(d.topic) ||
      !isNonEmptyStr(d.traineeId) ||
      typeof d.totalQuestions !== 'number' ||
      !Number.isInteger(d.totalQuestions) ||
      d.totalQuestions < 1 ||
      d.totalQuestions > MAX_QUESTIONS_PER_DRILL ||
      typeof d.correctCount !== 'number' ||
      !Number.isInteger(d.correctCount) ||
      d.correctCount < 0 ||
      d.correctCount > d.totalQuestions ||
      typeof d.scorePct !== 'number' ||
      !Number.isInteger(d.scorePct) ||
      d.scorePct !== Math.floor((d.correctCount * 100) / d.totalQuestions) ||
      typeof d.passThresholdPct !== 'number' ||
      !Number.isInteger(d.passThresholdPct) ||
      d.passThresholdPct < 1 ||
      d.passThresholdPct > 100 ||
      typeof d.passed !== 'boolean' ||
      d.passed !== (d.scorePct >= d.passThresholdPct) ||
      !Array.isArray(d.remediationTopics) ||
      d.remediationTopics.length > MAX_QUESTIONS_PER_DRILL ||
      !d.remediationTopics.every((t) => isNonEmptyStr(t)) ||
      !isValidStrictIso(d.scoredAt) ||
      !isNonEmptyStr(d.scoredBy)
    ) {
      throw new ServiceUnavailableException(
        'Stored deterministicKeyStore.microDrills contains a corrupted record',
      );
    }
    seenDrillIds.add(d.id);
    microDrills.push({
      id: d.id,
      businessId: expectedBusinessId,
      topic: d.topic,
      traineeId: d.traineeId,
      totalQuestions: d.totalQuestions,
      correctCount: d.correctCount,
      scorePct: d.scorePct,
      passThresholdPct: d.passThresholdPct,
      passed: d.passed,
      remediationTopics: [...(d.remediationTopics as string[])],
      scoredAt: d.scoredAt,
      scoredBy: d.scoredBy,
    });
  }

  return { version: 1, objectives, artifacts, watchers, microDrills };
}

function escapeCsvField(value: string): string {
  const normalized = value.normalize('NFKC');
  const lines = normalized.split(/\r\n|\r|\n/).map((line) => {
    return /^[\s\t]*[=+\-@|]/.test(line) ? `'${line}` : line;
  });
  const safe = lines.join('\n');
  return `"${safe.replace(/"/g, '""')}"`;
}

@Injectable()
export class DeterministicKeyService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(HealthcarePrivacyService)
    private readonly healthcarePrivacy: HealthcarePrivacyService,
    @Inject(AuthorityMatrixService)
    private readonly authorityMatrix: AuthorityMatrixService,
  ) {}

  private resolveNowMs(nowMs?: number): number {
    if (nowMs === undefined) return Date.now();
    if (typeof nowMs !== 'number' || !Number.isFinite(nowMs) || nowMs <= 0) {
      throw new BadRequestException('nowMs must be a positive finite timestamp');
    }
    return nowMs;
  }

  private scrubTextForPolicy(policy: HealthcarePrivacyPolicy, text: string): string {
    if (!shouldScrubPolicy(policy)) return text;
    const localScrubbed = scrubInlinePhiLocal(text);
    return this.healthcarePrivacy.scrubPhiForExecutiveSurface(localScrubbed) as string;
  }

  async evaluateSuccessEquation(
    businessId: string,
    input: EvaluateSuccessEquationInput,
    nowMs?: number,
  ): Promise<SuccessEquationEvaluation> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const resolvedNow = this.resolveNowMs(nowMs);
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('Success equation payload must be a JSON object');
    }
    const outcomeName = requireCleanText(input.outcomeName, 'outcomeName', 3, 200, false);
    const minPassScorePct = parseIntRange(input.minPassScorePct, 'minPassScorePct', 1, 100);
    if (
      !Array.isArray(input.variables) ||
      input.variables.length === 0 ||
      input.variables.length > MAX_VARIABLES_PER_EQUATION
    ) {
      throw new BadRequestException(
        `variables must contain 1..${MAX_VARIABLES_PER_EQUATION} entries`,
      );
    }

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

    const seenKeys = new Set<string>();
    let totalWeightBps = 0;
    let greenWeightBps = 0;
    let hasCriticalUnverified = false;
    let hasAnyUnverified = false;
    let hasCriticalBreach = false;
    let hasAnyBreach = false;
    let hasAnyDecision = false;
    const evaluated: EvaluatedSuccessVariable[] = [];

    for (const v of input.variables) {
      if (!isPlainRecord(v)) {
        throw new BadRequestException('Each variable entry must be an object');
      }
      const key = requireIdentifier(v.key, 'variable.key', 80);
      if (seenKeys.has(key)) {
        throw new BadRequestException(`Duplicate variable key "${key}"`);
      }
      seenKeys.add(key);

      const label = requireCleanText(v.label, 'variable.label', 2, 160, false);
      const sourceRef = requireIdentifier(v.sourceRef, 'variable.sourceRef', 120);
      const ownerId = requireIdentifier(v.ownerId, 'variable.ownerId', 120);
      if (!VALID_COMPARATORS.has(v.comparator)) {
        throw new BadRequestException(`Invalid comparator on variable "${key}"`);
      }

      // Unconditionally validate threshold type before checking MISSING/STALE
      if (v.comparator === 'BOOL_TRUE') {
        if (v.threshold !== true) {
          throw new BadRequestException(
            `variable[${key}] with BOOL_TRUE requires threshold === true`,
          );
        }
      } else if (typeof v.threshold !== 'number' || !Number.isFinite(v.threshold)) {
        throw new BadRequestException(
          `variable[${key}] with ${v.comparator} requires a finite numeric threshold`,
        );
      }

      if (v.observedAt !== null && v.observedAt !== undefined && !isValidStrictIso(v.observedAt)) {
        throw new BadRequestException(
          `variable[${key}].observedAt must be a strict ISO-8601 timestamp with timezone`,
        );
      }

      const stalenessWindowHours = parseIntRange(
        v.stalenessWindowHours,
        `variable[${key}].stalenessWindowHours`,
        1,
        8760,
      );
      const weightBps = parseIntRange(v.weightBps, `variable[${key}].weightBps`, 1, 10_000);
      const critical = parseStrictBoolean(v.critical, `variable[${key}].critical`);
      const requiresHumanDecision = parseStrictBoolean(
        v.requiresHumanDecision,
        `variable[${key}].requiresHumanDecision`,
        false,
      );
      totalWeightBps += weightBps;

      let status: VariableEvaluationStatus;
      let epistemicTag: EpistemicTag;
      let detail: string;

      if (
        v.observedValue === null ||
        v.observedValue === undefined ||
        v.observedAt === null ||
        v.observedAt === undefined
      ) {
        status = 'MISSING';
        epistemicTag = 'UNVERIFIED';
        detail = 'No live observation recorded';
        hasAnyUnverified = true;
        if (critical) hasCriticalUnverified = true;
      } else {
        // Validate observedValue type unconditionally once non-null
        if (v.comparator === 'BOOL_TRUE') {
          if (typeof v.observedValue !== 'boolean') {
            throw new BadRequestException(
              `variable[${key}] with BOOL_TRUE requires boolean observedValue`,
            );
          }
        } else if (typeof v.observedValue !== 'number' || !Number.isFinite(v.observedValue)) {
          throw new BadRequestException(
            `variable[${key}] with ${v.comparator} requires finite numeric observedValue`,
          );
        }

        const obsMs = Date.parse(v.observedAt);
        const ageMs = resolvedNow - obsMs;
        if (ageMs < 0 || ageMs > stalenessWindowHours * 3_600_000) {
          status = 'STALE';
          epistemicTag = 'UNVERIFIED';
          detail =
            ageMs < 0
              ? 'Observation timestamp is in the future (untrusted)'
              : `Observation exceeds ${stalenessWindowHours}h staleness window`;
          hasAnyUnverified = true;
          if (critical) hasCriticalUnverified = true;
        } else {
          let passed: boolean;
          if (v.comparator === 'BOOL_TRUE') {
            passed = v.observedValue === true;
          } else if (v.comparator === 'GTE') {
            passed = (v.observedValue as number) >= (v.threshold as number);
          } else if (v.comparator === 'LTE') {
            passed = (v.observedValue as number) <= (v.threshold as number);
          } else {
            passed = v.observedValue === v.threshold;
          }

          if (passed) {
            status = 'GREEN';
            epistemicTag = 'VERIFIED';
            detail = 'Live observation verified within threshold';
            greenWeightBps += weightBps;
          } else {
            status = 'BREACHED';
            epistemicTag = requiresHumanDecision ? 'NEEDS_YOUR_DECISION' : 'VERIFIED';
            detail = 'Live observation breached threshold';
            hasAnyBreach = true;
            if (requiresHumanDecision) hasAnyDecision = true;
            else if (critical) hasCriticalBreach = true;
          }
        }
      }

      evaluated.push({
        key,
        label,
        sourceRef,
        ownerId,
        status,
        epistemicTag,
        critical,
        weightBps,
        detail,
      });
    }

    if (totalWeightBps !== 10_000) {
      throw new BadRequestException(
        `Sum of variable weightBps must equal exactly 10000 (received ${totalWeightBps})`,
      );
    }
    // Fail-closed floor (79.5% = 79%, never rounds up to pass 80%)
    const scorePct = Math.floor((greenWeightBps * 100) / 10_000);

    let overallStatus: OutcomeOverallStatus;
    let overallEpistemicTag: EpistemicTag;
    if (hasAnyDecision) {
      overallStatus = 'NEEDS_DECISION';
      overallEpistemicTag = 'NEEDS_YOUR_DECISION';
    } else if (hasCriticalUnverified) {
      overallStatus = 'UNVERIFIED';
      overallEpistemicTag = 'UNVERIFIED';
    } else if (hasCriticalBreach) {
      overallStatus = 'BREACHED';
      overallEpistemicTag = 'VERIFIED';
    } else if (scorePct < minPassScorePct) {
      if (hasAnyUnverified && !hasAnyBreach) {
        overallStatus = 'UNVERIFIED';
        overallEpistemicTag = 'UNVERIFIED';
      } else {
        overallStatus = 'BREACHED';
        overallEpistemicTag = hasAnyUnverified ? 'UNVERIFIED' : 'VERIFIED';
      }
    } else {
      overallStatus = 'GREEN';
      overallEpistemicTag = 'VERIFIED';
    }

    return {
      businessId: cleanBusinessId,
      outcomeName,
      evaluatedAt: new Date(resolvedNow).toISOString(),
      scorePct,
      minPassScorePct,
      overallStatus,
      overallEpistemicTag,
      canProceedAutonomously: overallStatus === 'GREEN' && overallEpistemicTag === 'VERIFIED',
      variables: evaluated,
    };
  }

  async listObjectives(businessId: string): Promise<ObjectiveMemoryRecord[]> {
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
    return [...store.objectives].sort((a, b) => compareAscii(a.id, b.id));
  }

  async createObjective(
    businessId: string,
    actorId: string,
    input: CreateObjectiveInput,
    nowMs?: number,
  ): Promise<ObjectiveMemoryRecord> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanActor = requireIdentifier(actorId, 'actorId');
    const resolvedNow = this.resolveNowMs(nowMs);
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('Objective payload must be a JSON object');
    }
    const title = requireCleanText(input.title, 'title', 3, 200, false);
    const ownerId = requireIdentifier(input.ownerId, 'ownerId');
    const nextStep = requireCleanText(input.nextStep, 'nextStep', 3, 400);
    const openBlockers: string[] = [];
    if (input.openBlockers !== undefined) {
      if (
        !Array.isArray(input.openBlockers) ||
        input.openBlockers.length > MAX_BLOCKERS_PER_OBJECTIVE
      ) {
        throw new BadRequestException(
          `openBlockers must be an array of <= ${MAX_BLOCKERS_PER_OBJECTIVE} strings`,
        );
      }
      for (const b of input.openBlockers) {
        openBlockers.push(requireCleanText(b, 'openBlocker', 2, 300));
      }
    }

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
      }
      const policy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        cleanBusinessId,
        business.metaData,
      );
      const store = parseStore(business.metaData, cleanBusinessId);
      if (store.objectives.length >= MAX_OBJECTIVES) {
        throw new BadRequestException(`Maximum stored objectives (${MAX_OBJECTIVES}) reached`);
      }

      const nowIso = new Date(resolvedNow).toISOString();
      const record: ObjectiveMemoryRecord = {
        id: `obj_${randomUUID()}`,
        businessId: cleanBusinessId,
        title: this.scrubTextForPolicy(policy, title),
        ownerId,
        status: 'OPEN',
        nextStep: this.scrubTextForPolicy(policy, nextStep),
        verifiedFacts: [],
        openBlockers: openBlockers.map((b) => this.scrubTextForPolicy(policy, b)),
        approvedBy: null,
        createdAt: nowIso,
        createdBy: cleanActor,
        updatedAt: nowIso,
        updatedBy: cleanActor,
      };

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            deterministicKeyStore: {
              ...store,
              objectives: [...store.objectives, record],
            },
          } as never,
        },
      });
      return structuredClone(record);
    });
  }

  async advanceObjective(
    businessId: string,
    actorId: string,
    objectiveId: string,
    input: AdvanceObjectiveInput,
    nowMs?: number,
  ): Promise<ObjectiveMemoryRecord> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanActor = requireIdentifier(actorId, 'actorId');
    const cleanObjectiveId = requireIdentifier(objectiveId, 'objectiveId');
    const resolvedNow = this.resolveNowMs(nowMs);
    if (
      !isPlainRecord(input) ||
      hasForbiddenKeysDeep(input) ||
      !VALID_OBJECTIVE_STATUSES.has(input.status)
    ) {
      throw new BadRequestException('Invalid objective advance payload');
    }
    const nextStep = requireCleanText(input.nextStep, 'nextStep', 3, 400);
    const approvedBy = optionalIdentifier(input.approvedBy, 'approvedBy');

    if (approvedBy !== null && input.status !== 'EXECUTED') {
      throw new BadRequestException(
        'approvedBy may only be supplied when transitioning an objective to EXECUTED',
      );
    }

    const incomingFacts: ObjectiveFactRecord[] = [];
    if (input.newFacts !== undefined) {
      if (!Array.isArray(input.newFacts) || input.newFacts.length > 20) {
        throw new BadRequestException('newFacts must be an array of <= 20 items');
      }
      for (const f of input.newFacts) {
        if (
          !isPlainRecord(f) ||
          !VALID_EPISTEMIC_TAGS.has(f.epistemicTag as EpistemicTag) ||
          !isValidStrictIso(f.verifiedAt)
        ) {
          throw new BadRequestException(
            'Each newFact must have valid statement, epistemicTag, provenanceRef, and strict ISO verifiedAt',
          );
        }
        const factMs = Date.parse(f.verifiedAt);
        if (factMs > resolvedNow) {
          throw new BadRequestException('fact.verifiedAt cannot be in the future');
        }
        incomingFacts.push({
          statement: requireCleanText(f.statement, 'fact.statement', 3, 400),
          epistemicTag: f.epistemicTag as EpistemicTag,
          provenanceRef: requireIdentifier(f.provenanceRef, 'fact.provenanceRef', 160),
          verifiedAt: new Date(factMs).toISOString(),
        });
      }
    }

    let incomingBlockers: string[] | undefined;
    if (input.openBlockers !== undefined) {
      if (
        !Array.isArray(input.openBlockers) ||
        input.openBlockers.length > MAX_BLOCKERS_PER_OBJECTIVE
      ) {
        throw new BadRequestException(
          `openBlockers must be an array of <= ${MAX_BLOCKERS_PER_OBJECTIVE} strings`,
        );
      }
      incomingBlockers = input.openBlockers.map((b) =>
        requireCleanText(b, 'openBlocker', 2, 300),
      );
    }

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
      }
      const policy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        cleanBusinessId,
        business.metaData,
      );
      const store = parseStore(business.metaData, cleanBusinessId);
      const idx = store.objectives.findIndex((o) => o.id === cleanObjectiveId);
      if (idx === -1) {
        throw new NotFoundException(`Objective "${cleanObjectiveId}" not found`);
      }
      const current = store.objectives[idx];
      if (current.status === 'CLOSED') {
        throw new ConflictException(`Objective "${cleanObjectiveId}" is already CLOSED`);
      }
      if (!ALLOWED_OBJECTIVE_TRANSITIONS[current.status].has(input.status)) {
        throw new BadRequestException(
          `Invalid objective transition "${current.status}" -> "${input.status}"`,
        );
      }

      // Deduplicate identical (statement, provenanceRef, epistemicTag) facts on retry
      const factKeys = new Set(
        current.verifiedFacts.map((f) => `${f.epistemicTag}|${f.provenanceRef}|${f.statement}`),
      );
      const mergedFacts: ObjectiveFactRecord[] = [...current.verifiedFacts];
      for (const f of incomingFacts) {
        const scrubbedStatement = this.scrubTextForPolicy(policy, f.statement);
        const dedupKey = `${f.epistemicTag}|${f.provenanceRef}|${scrubbedStatement}`;
        if (!factKeys.has(dedupKey)) {
          factKeys.add(dedupKey);
          mergedFacts.push({ ...f, statement: scrubbedStatement });
        }
      }
      if (mergedFacts.length > MAX_FACTS_PER_OBJECTIVE) {
        throw new BadRequestException(
          `Maximum facts per objective (${MAX_FACTS_PER_OBJECTIVE}) exceeded`,
        );
      }

      if (
        input.status === 'VERIFIED' &&
        !mergedFacts.some((f) => f.epistemicTag === 'VERIFIED')
      ) {
        throw new BadRequestException(
          'Cannot mark objective VERIFIED without at least one VERIFIED fact with provenance',
        );
      }

      let finalApprovedBy = current.approvedBy;
      if (input.status === 'EXECUTED') {
        if (current.approvedBy !== null) {
          throw new ConflictException('Objective approval is write-once and already recorded');
        }
        if (!approvedBy) {
          throw new ForbiddenException(
            'Objective cannot transition to EXECUTED without recorded human approvedBy',
          );
        }
        // Segregation of Duties: approver must be distinct from creator and objective owner
        if (approvedBy === current.createdBy || approvedBy === current.ownerId) {
          throw new ForbiddenException(
            'Segregation of duties: approver must be distinct from objective creator and owner',
          );
        }
        finalApprovedBy = approvedBy;
      }

      const nowIso = new Date(resolvedNow).toISOString();
      const updated: ObjectiveMemoryRecord = {
        ...current,
        status: input.status,
        nextStep: this.scrubTextForPolicy(policy, nextStep),
        verifiedFacts: mergedFacts,
        openBlockers:
          incomingBlockers !== undefined
            ? incomingBlockers.map((b) => this.scrubTextForPolicy(policy, b))
            : current.openBlockers,
        approvedBy: finalApprovedBy,
        updatedAt: nowIso,
        updatedBy: cleanActor,
      };
      const nextObjectives = [...store.objectives];
      nextObjectives[idx] = updated;

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            deterministicKeyStore: {
              ...store,
              objectives: nextObjectives,
            },
          } as never,
        },
      });
      return structuredClone(updated);
    });
  }

  async buildDeliverableArtifact(
    businessId: string,
    actorId: string,
    input: BuildDeliverableArtifactInput,
    nowMs?: number,
  ): Promise<DeliverableArtifactRecord> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanActor = requireIdentifier(actorId, 'actorId');
    const resolvedNow = this.resolveNowMs(nowMs);
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('Artifact payload must be a JSON object');
    }
    if (!VALID_ARTIFACT_TYPES.has(input.artifactType)) {
      throw new BadRequestException('artifactType is invalid');
    }
    if (!VALID_ARTIFACT_FORMATS.has(input.format)) {
      throw new BadRequestException('format is invalid');
    }
    const rawTitle = requireCleanText(input.title, 'title', 3, 200, false);
    if (
      !Array.isArray(input.sections) ||
      input.sections.length === 0 ||
      input.sections.length > MAX_SECTIONS_PER_ARTIFACT
    ) {
      throw new BadRequestException(
        `sections must contain 1..${MAX_SECTIONS_PER_ARTIFACT} items`,
      );
    }
    const cleanSections = input.sections.map((s) => {
      if (!isPlainRecord(s)) {
        throw new BadRequestException('Each artifact section must be an object');
      }
      return {
        heading: requireCleanText(s.heading, 'section.heading', 2, 160, false),
        body: requireCleanText(s.body, 'section.body', 2, 4000, true),
      };
    });

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
      }
      const policy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        cleanBusinessId,
        business.metaData,
      );
      const store = parseStore(business.metaData, cleanBusinessId);
      if (store.artifacts.length >= MAX_ARTIFACTS) {
        throw new BadRequestException(`Maximum stored artifacts (${MAX_ARTIFACTS}) reached`);
      }

      const scrub = shouldScrubPolicy(policy);
      // Unified scrubbing BEFORE serialization so title, CSV cells, Markdown, and JSON never diverge
      const title = this.scrubTextForPolicy(policy, rawTitle);
      const sections = cleanSections.map((s) => ({
        heading: this.scrubTextForPolicy(policy, s.heading),
        body: this.scrubTextForPolicy(policy, s.body),
      }));

      let content: string;
      if (input.format === 'MARKDOWN') {
        content = [
          `# ${title}`,
          '',
          ...sections.flatMap((s) => [`## ${s.heading}`, s.body, '']),
        ].join('\n');
      } else if (input.format === 'CSV') {
        content = [
          'artifact_type,artifact_title,section_heading,section_body',
          ...sections.map(
            (s) =>
              `${escapeCsvField(input.artifactType)},${escapeCsvField(title)},${escapeCsvField(s.heading)},${escapeCsvField(s.body)}`,
          ),
        ].join('\n');
      } else {
        content = JSON.stringify(
          { artifactType: input.artifactType, title, sections },
          null,
          2,
        );
      }

      if (Buffer.byteLength(content, 'utf8') > MAX_ARTIFACT_CONTENT_BYTES) {
        throw new BadRequestException(
          `Rendered artifact exceeds maximum size of ${MAX_ARTIFACT_CONTENT_BYTES} bytes`,
        );
      }

      const sha256Hex = createHash('sha256').update(content, 'utf8').digest('hex');

      const record: DeliverableArtifactRecord = {
        id: `art_${randomUUID()}`,
        businessId: cleanBusinessId,
        artifactType: input.artifactType,
        format: input.format,
        title,
        content,
        sha256Hex,
        phiScrubbed: scrub,
        createdAt: new Date(resolvedNow).toISOString(),
        createdBy: cleanActor,
      };

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            deterministicKeyStore: {
              ...store,
              artifacts: [...store.artifacts, record],
            },
          } as never,
        },
      });
      return structuredClone(record);
    });
  }

  async registerScheduledWatcher(
    businessId: string,
    actorId: string,
    input: RegisterScheduledWatcherInput,
    nowMs?: number,
  ): Promise<ScheduledWatcherRecord> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanActor = requireIdentifier(actorId, 'actorId');
    const resolvedNow = this.resolveNowMs(nowMs);
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('Scheduled watcher payload must be a JSON object');
    }
    const rawName = requireCleanText(input.name, 'name', 3, 160, false);
    if (!VALID_WATCHER_CADENCES.has(input.cadence)) {
      throw new BadRequestException('cadence is invalid');
    }
    if (!VALID_WATCHER_MODES.has(input.mode)) {
      throw new ForbiddenException({
        code: 'WATCHER_MODE_FORBIDDEN',
        message: 'Scheduled watchers are restricted strictly to READ_ONLY or DRAFT_ONLY mode',
      });
    }
    const targetQuery = requireIdentifier(input.targetQuery, 'targetQuery', 160);
    const active = parseStrictBoolean(input.active, 'active', true);

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
      }
      const policy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        cleanBusinessId,
        business.metaData,
      );
      if (
        policy.killSwitch.active &&
        (policy.killSwitch.haltedFlows.length === 0 ||
          policy.killSwitch.haltedFlows.includes('autonomous_outreach') ||
          policy.killSwitch.haltedFlows.includes('clinical_ai'))
      ) {
        throw new ServiceUnavailableException({
          code: 'CLINICAL_KILL_SWITCH_ACTIVE',
          message: 'Scheduled watchers halted by active privacy/clinical kill-switch',
        });
      }

      const store = parseStore(business.metaData, cleanBusinessId);
      if (store.watchers.length >= MAX_WATCHERS) {
        throw new BadRequestException(`Maximum scheduled watchers (${MAX_WATCHERS}) reached`);
      }

      const record: ScheduledWatcherRecord = {
        id: `wtc_${randomUUID()}`,
        businessId: cleanBusinessId,
        name: this.scrubTextForPolicy(policy, rawName),
        cadence: input.cadence,
        mode: input.mode,
        targetQuery,
        active,
        createdAt: new Date(resolvedNow).toISOString(),
        createdBy: cleanActor,
      };

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            deterministicKeyStore: {
              ...store,
              watchers: [...store.watchers, record],
            },
          } as never,
        },
      });
      return structuredClone(record);
    });
  }

  async evaluateCapabilityAction(
    businessId: string,
    input: EvaluateCapabilityActionInput,
    nowMs?: number,
  ): Promise<CapabilityActionEvaluation> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    this.resolveNowMs(nowMs);
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('Capability evaluation payload must be a JSON object');
    }
    if (!VALID_CAPABILITY_TIERS.has(input.requestedTier)) {
      throw new BadRequestException('requestedTier is invalid');
    }
    const actionType = requireIdentifier(input.actionType, 'actionType', 120);
    const actorId = requireIdentifier(input.actorId, 'actorId');
    const actorRole = requireIdentifier(input.actorRole, 'actorRole', 60).toUpperCase();
    if (!VALID_BUSINESS_ROLES.has(actorRole)) {
      throw new BadRequestException('actorRole must be a canonical business role');
    }
    if (!VALID_EPISTEMIC_TAGS.has(input.epistemicStatus)) {
      throw new BadRequestException('epistemicStatus is invalid');
    }
    const promptText = optionalCleanText(input.promptText, 'promptText', 4000);
    const rollbackPlan = optionalCleanText(input.rollbackPlan, 'rollbackPlan', 1000);

    if (input.payload !== undefined && !isPlainRecord(input.payload)) {
      throw new BadRequestException('payload must be a plain JSON object when provided');
    }
    const cleanPayload: Record<string, unknown> = input.payload ?? {};

    // 1. UNCONDITIONAL business existence + fail-closed HealthcarePrivacy & emergency kill-switch check
    const business = await this.prisma.client.business.findUnique({
      where: { id: cleanBusinessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
    }
    const privacyPolicy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
      cleanBusinessId,
      business.metaData,
    );
    if (
      privacyPolicy.killSwitch.active &&
      (privacyPolicy.killSwitch.haltedFlows.length === 0 ||
        privacyPolicy.killSwitch.haltedFlows.includes('clinical_ai') ||
        privacyPolicy.killSwitch.haltedFlows.includes('autonomous_outreach'))
    ) {
      return {
        businessId: cleanBusinessId,
        requestedTier: input.requestedTier,
        effectiveMaxTier: 'READ',
        allowed: false,
        requiresHumanApproval: true,
        epistemicTag: 'NEEDS_YOUR_DECISION',
        clinicalRefusalCode: 'KILL_SWITCH_ACTIVE',
        authorityReasons: [
          `Halted by active emergency kill-switch: ${privacyPolicy.killSwitch.reason ?? 'emergency hold'}`,
        ],
      };
    }

    // 2. Composite clinical safety & prompt-injection scan across actionType, promptText, rollbackPlan, and payload keys/leaves (fail-closed bounds)
    const scanParts: string[] = [actionType];
    if (promptText !== null) scanParts.push(promptText);
    if (rollbackPlan !== null) scanParts.push(rollbackPlan);
    collectStringLeavesFailClosed(cleanPayload, scanParts, { chars: 0 });
    const compositePrompt = scanParts.join(' | ');

    const clinicalSafety = await this.healthcarePrivacy.evaluateClinicalAiSafety(
      cleanBusinessId,
      { prompt: compositePrompt },
    );
    if (!clinicalSafety.allowed) {
      return {
        businessId: cleanBusinessId,
        requestedTier: input.requestedTier,
        effectiveMaxTier: 'READ',
        allowed: false,
        requiresHumanApproval: true,
        epistemicTag: 'NEEDS_YOUR_DECISION',
        clinicalRefusalCode: clinicalSafety.refusalCode,
        authorityReasons: [
          clinicalSafety.safeEscalationMessage ??
            'Action refused by clinical/privacy safety guardrails',
        ],
      };
    }

    // 3. Law: Degraded cognition ALWAYS reduces autonomy (UNVERIFIED / NEEDS_YOUR_DECISION capped at DRAFT)
    if (input.epistemicStatus !== 'VERIFIED') {
      const allowed = input.requestedTier === 'READ' || input.requestedTier === 'DRAFT';
      return {
        businessId: cleanBusinessId,
        requestedTier: input.requestedTier,
        effectiveMaxTier: 'DRAFT',
        allowed,
        requiresHumanApproval: !allowed,
        epistemicTag: 'NEEDS_YOUR_DECISION',
        clinicalRefusalCode: null,
        authorityReasons: allowed
          ? []
          : [
              `Degraded epistemic status (${input.epistemicStatus}) caps autonomy at DRAFT; human verification required`,
            ],
      };
    }

    // 4. Consequential tiers require a rollback plan
    if (
      (input.requestedTier === 'PROPOSE_WITH_ROLLBACK' ||
        input.requestedTier === 'EXECUTE_WITH_APPROVAL') &&
      rollbackPlan === null
    ) {
      return {
        businessId: cleanBusinessId,
        requestedTier: input.requestedTier,
        effectiveMaxTier: 'DRAFT',
        allowed: false,
        requiresHumanApproval: true,
        epistemicTag: 'NEEDS_YOUR_DECISION',
        clinicalRefusalCode: null,
        authorityReasons: [
          `Capability tier ${input.requestedTier} requires a non-empty rollbackPlan`,
        ],
      };
    }

    // 5. Bind PROPOSE_WITH_ROLLBACK & EXECUTE_WITH_APPROVAL to AuthorityMatrixService
    if (
      input.requestedTier === 'PROPOSE_WITH_ROLLBACK' ||
      input.requestedTier === 'EXECUTE_WITH_APPROVAL'
    ) {
      const matrixEval = await this.authorityMatrix.evaluateRequest(cleanBusinessId, {
        requesterId: actorId,
        requestType: actionType,
        payload: cleanPayload,
        steps: [],
      });

      const blockingViolations = matrixEval.violations.filter(
        (v) => v.code !== 'INSUFFICIENT_DISTINCT_APPROVERS',
      );
      const combinedReasons = Array.from(
        new Set([...blockingViolations.map((v) => v.message), ...matrixEval.reasons]),
      );

      if (input.requestedTier === 'PROPOSE_WITH_ROLLBACK') {
        const needsApproval =
          !matrixEval.policyEnabled ||
          !matrixEval.autoApproveAllowed ||
          blockingViolations.length > 0;
        const proposalReasons = !matrixEval.policyEnabled
          ? [
              ...combinedReasons,
              'Authority Matrix is not enabled; human approval is required before execution',
            ]
          : combinedReasons;
        return {
          businessId: cleanBusinessId,
          requestedTier: input.requestedTier,
          effectiveMaxTier: 'PROPOSE_WITH_ROLLBACK',
          allowed: true,
          requiresHumanApproval: needsApproval,
          epistemicTag: needsApproval ? 'NEEDS_YOUR_DECISION' : 'VERIFIED',
          clinicalRefusalCode: null,
          authorityReasons: proposalReasons,
        };
      }

      // EXECUTE_WITH_APPROVAL: fail-closed when Authority Matrix disabled OR auto-approve disallowed OR violations exist
      if (!matrixEval.policyEnabled) {
        return {
          businessId: cleanBusinessId,
          requestedTier: input.requestedTier,
          effectiveMaxTier: 'PROPOSE_WITH_ROLLBACK',
          allowed: false,
          requiresHumanApproval: true,
          epistemicTag: 'NEEDS_YOUR_DECISION',
          clinicalRefusalCode: null,
          authorityReasons: [
            'Authority Matrix is not enabled; EXECUTE_WITH_APPROVAL requires explicit human approval',
          ],
        };
      }

      if (!matrixEval.autoApproveAllowed || blockingViolations.length > 0) {
        return {
          businessId: cleanBusinessId,
          requestedTier: input.requestedTier,
          effectiveMaxTier: 'PROPOSE_WITH_ROLLBACK',
          allowed: false,
          requiresHumanApproval: true,
          epistemicTag: 'NEEDS_YOUR_DECISION',
          clinicalRefusalCode: null,
          authorityReasons:
            combinedReasons.length > 0
              ? combinedReasons
              : ['Authority Matrix requires human approval before execution'],
        };
      }
    }

    return {
      businessId: cleanBusinessId,
      requestedTier: input.requestedTier,
      effectiveMaxTier: input.requestedTier,
      allowed: true,
      requiresHumanApproval: false,
      epistemicTag: 'VERIFIED',
      clinicalRefusalCode: null,
      authorityReasons: [],
    };
  }

  async createAndScoreMicroDrill(
    businessId: string,
    actorId: string,
    input: CreateAndScoreMicroDrillInput,
    nowMs?: number,
  ): Promise<MicroDrillRecord> {
    const cleanBusinessId = requireIdentifier(businessId, 'businessId');
    const cleanActor = requireIdentifier(actorId, 'actorId');
    const resolvedNow = this.resolveNowMs(nowMs);
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('Micro-drill payload must be a JSON object');
    }
    const rawTopic = requireCleanText(input.topic, 'topic', 3, 200, false);
    const traineeId = requireIdentifier(input.traineeId, 'traineeId');
    const passThresholdPct = parseIntRange(input.passThresholdPct, 'passThresholdPct', 1, 100);
    if (
      !Array.isArray(input.questions) ||
      input.questions.length === 0 ||
      input.questions.length > MAX_QUESTIONS_PER_DRILL
    ) {
      throw new BadRequestException(
        `questions must contain 1..${MAX_QUESTIONS_PER_DRILL} entries`,
      );
    }

    const seenQids = new Set<string>();
    let correctCount = 0;
    const rawRemediationSet = new Set<string>();

    for (const q of input.questions) {
      if (!isPlainRecord(q)) {
        throw new BadRequestException('Each question must be an object');
      }
      const qid = requireIdentifier(q.id, 'question.id', 64);
      if (seenQids.has(qid)) {
        throw new BadRequestException(`Duplicate question id "${qid}"`);
      }
      seenQids.add(qid);
      requireCleanText(q.prompt, `question[${qid}].prompt`, 3, 400);
      const expected = requireIdentifier(
        q.expectedAnswerKey,
        `question[${qid}].expectedAnswerKey`,
        64,
      ).toUpperCase();
      const submitted = requireIdentifier(
        q.submittedAnswerKey,
        `question[${qid}].submittedAnswerKey`,
        64,
      ).toUpperCase();
      const remTopic = requireCleanText(
        q.remediationTopic,
        `question[${qid}].remediationTopic`,
        2,
        160,
        false,
      );
      if (expected === submitted) {
        correctCount += 1;
      } else {
        rawRemediationSet.add(remTopic);
      }
    }

    const totalQuestions = input.questions.length;
    // Fail-closed floor (66.67% = 66%, never rounds up to pass 67%)
    const scorePct = Math.floor((correctCount * 100) / totalQuestions);
    const passed = scorePct >= passThresholdPct;

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business "${cleanBusinessId}" not found`);
      }
      const policy = this.healthcarePrivacy.readPolicyFromMetaOrFailClosed(
        cleanBusinessId,
        business.metaData,
      );
      const store = parseStore(business.metaData, cleanBusinessId);
      if (store.microDrills.length >= MAX_MICRO_DRILLS) {
        throw new BadRequestException(
          `Maximum stored micro-drills (${MAX_MICRO_DRILLS}) reached`,
        );
      }

      const remediationTopics = Array.from(
        new Set(
          Array.from(rawRemediationSet).map((t) => this.scrubTextForPolicy(policy, t)),
        ),
      ).sort(compareAscii);

      const record: MicroDrillRecord = {
        id: `drl_${randomUUID()}`,
        businessId: cleanBusinessId,
        topic: this.scrubTextForPolicy(policy, rawTopic),
        traineeId,
        totalQuestions,
        correctCount,
        scorePct,
        passThresholdPct,
        passed,
        remediationTopics,
        scoredAt: new Date(resolvedNow).toISOString(),
        scoredBy: cleanActor,
      };

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            deterministicKeyStore: {
              ...store,
              microDrills: [...store.microDrills, record],
            },
          } as never,
        },
      });
      return structuredClone(record);
    });
  }
}
