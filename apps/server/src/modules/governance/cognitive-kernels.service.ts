import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import { AuthorityMatrixService } from './authority-matrix.service';
import { HealthcarePrivacyService } from './healthcare-privacy.service';
import {
  ALL_COGNITIVE_KERNELS,
  ALL_KEY_IDENTITY_SCOPES,
  createEmptyCognitiveKernelsStore,
  type AdmitEvolutionProposalInput,
  type AttachIndependentEvidenceInput,
  type CognitiveAutonomyLevel,
  type CognitiveCycleRecord,
  type CognitiveKernelId,
  type CognitiveKernelsStore,
  type EpistemicMemoryStatus,
  type EvaluateCognitiveCycleInput,
  type EvolutionEvidenceRecord,
  type EvolutionProposalRecord,
  type EvolutionProposalStatus,
  type KernelHealthStatus,
  type KeyIdentityScope,
  type MemorySourceType,
  type MissionAcceptanceSuiteReport,
  type MissionAcceptanceTestId,
  type MissionAcceptanceTestResult,
  type QueryScopedMemoryInput,
  type QueryScopedMemoryResult,
  type ReasoningBasis,
  type RecordCycleExecutionInput,
  type RecordScopedMemoryInput,
  type ScopedMemoryEntry,
  type SubmitEvolutionProposalInput,
  type VerifyCycleOutcomeInput,
} from './cognitive-kernels.types';

const VALID_SCOPES = new Set<string>(ALL_KEY_IDENTITY_SCOPES);
const OWNER_BOUND_SCOPES = new Set<KeyIdentityScope>([
  'User',
  'Session',
  'Device',
]);
const VALID_KERNELS = new Set<string>(ALL_COGNITIVE_KERNELS);
const VALID_HEALTH = new Set<string>(['NOMINAL', 'DEGRADED', 'CRITICAL']);
const VALID_EPISTEMIC = new Set<string>([
  'VERIFIED',
  'UNVERIFIED',
  'HYPOTHESIS',
  'NEEDS_YOUR_DECISION',
]);
const VALID_SOURCE_TYPES = new Set<string>([
  'CANONICAL_RECORD',
  'SENSOR_VERIFIED',
  'PROJECTION',
  'INFERENCE',
  'USER_ASSERTION',
]);
const VALID_REASONING = new Set<string>(['CAUSAL_PROVEN', 'CORRELATION_ONLY']);
const VALID_PROPOSAL_STATUS = new Set<string>([
  'PROPOSED',
  'EVIDENCE_ATTACHED',
  'ADMITTED',
  'REJECTED',
]);
const AUTONOMY_RANK: Record<CognitiveAutonomyLevel, number> = {
  HALTED: 0,
  READ_ONLY: 1,
  DRAFT_ONLY: 2,
  PROPOSE_WITH_ROLLBACK: 3,
  EXECUTE_WITH_APPROVAL: 4,
};
const VALID_AUTONOMY = new Set<string>(Object.keys(AUTONOMY_RANK));
const CANONICAL_ROLES = new Set([
  'OWNER',
  'ADMIN',
  'MANAGER',
  'STAFF',
  'VIEWER',
  'SUPER_ADMIN',
]);
const ADMIN_ROLES = new Set(['OWNER', 'ADMIN', 'SUPER_ADMIN']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const MAX_MEMORIES = 1000;
const MAX_CYCLES = 500;
const MAX_PROPOSALS = 200;
const MAX_EVIDENCE_PER_PROPOSAL = 25;

const MISSION_TEST_NAMES: Record<MissionAcceptanceTestId, string> = {
  'MT-01-IDENTITY-CONTINUITY': 'Identity Continuity',
  'MT-02-DURABLE-MEMORY': 'Durable Memory',
  'MT-03-CONTEXT-ISOLATION': 'Context Isolation',
  'MT-04-REALITY-UNDERSTANDING': 'Reality Understanding',
  'MT-05-COGNITION': 'Cognition',
  'MT-06-PLANNING': 'Planning',
  'MT-07-AUTHORITY': 'Authority',
  'MT-08-EXECUTION': 'Execution',
  'MT-09-OUTCOME-VERIFICATION': 'Outcome Verification',
  'MT-10-RECOVERY': 'Recovery',
  'MT-11-LEARNING': 'Learning',
  'MT-12-COLLECTIVE-INTELLIGENCE': 'Collective Intelligence',
  'MT-13-CAPABILITY-EXPANSION': 'Capability Expansion',
  'MT-14-CONTINUOUS-RD': 'Continuous R&D',
  'MT-15-HUMAN-AGENCY': 'Human Agency',
  'MT-16-ECONOMIC-EFFICIENCY': 'Economic Efficiency',
};

const INLINE_PHI_PATTERNS: RegExp[] = [
  /\b\d{3}-\d{2}-\d{4}\b/g, // SSN
  /\b(?:mrn|patient[\s_-]?id|national[\s_-]?id|nis)[:#\s-]*[a-z0-9-]{4,20}\b/gi,
  /(?:\+?\d[\d\s().-]{7,}\d)/g, // phone numbers
];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isNullableNonEmptyString(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && value.trim().length > 0);
}

function isNonNegIntValue(
  value: unknown,
  maxVal = Number.MAX_SAFE_INTEGER,
): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= maxVal
  );
}

function hasControlOrBidiChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (
      (code >= 0x00 && code <= 0x08) ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      (code >= 0x7f && code <= 0x9f) ||
      code === 0x200e ||
      code === 0x200f ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069)
    ) {
      return true;
    }
  }
  return false;
}

function requireCleanString(
  raw: unknown,
  field: string,
  maxLen: number,
): string {
  if (typeof raw !== 'string') {
    throw new BadRequestException(`${field} must be a non-empty string`);
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > maxLen) {
    throw new BadRequestException(
      `${field} must be between 1 and ${maxLen} characters`,
    );
  }
  if (hasControlOrBidiChars(trimmed)) {
    throw new BadRequestException(
      `${field} contains forbidden control or bidirectional characters`,
    );
  }
  return trimmed;
}

function requireNonNegInt(
  raw: unknown,
  field: string,
  maxVal = Number.MAX_SAFE_INTEGER,
): number {
  if (!isNonNegIntValue(raw, maxVal)) {
    throw new BadRequestException(
      `${field} must be an integer between 0 and ${maxVal}`,
    );
  }
  return raw;
}

function requireOptionalBoolean(
  raw: unknown,
  field: string,
  defaultVal: boolean,
): boolean {
  if (raw === undefined) return defaultVal;
  if (typeof raw !== 'boolean') {
    throw new BadRequestException(`${field} must be a boolean`);
  }
  return raw;
}

function assertNoForbiddenKeys(value: unknown, depth = 0): void {
  if (depth > 12) {
    throw new ServiceUnavailableException(
      'Stored cognitiveKernels metadata exceeds maximum nesting depth',
    );
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      assertNoForbiddenKeys(item, depth + 1);
    }
    return;
  }
  if (value !== null && typeof value === 'object') {
    if (!isPlainObject(value)) {
      throw new ServiceUnavailableException(
        'Stored cognitiveKernels metadata has invalid object prototype',
      );
    }
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) {
        throw new ServiceUnavailableException(
          'Stored cognitiveKernels metadata contains forbidden prototype key',
        );
      }
      assertNoForbiddenKeys(value[key], depth + 1);
    }
  }
}

function scrubPhiText(
  privacy: HealthcarePrivacyService,
  raw: string,
): string {
  // Normalize NFKC and strip zero-width chars + soft hyphen (\u00AD) to prevent obfuscated PHI bypass
  const normalized = raw
    .normalize('NFKC')
    .replace(/[\u00AD\u200B-\u200D\uFEFF]/g, '');
  const baseScrubbed = privacy.scrubPhiForExecutiveSurface(normalized);
  let out =
    typeof baseScrubbed === 'string' ? baseScrubbed : String(baseScrubbed);
  for (const re of INLINE_PHI_PATTERNS) {
    out = out.replace(re, '[REDACTED_PHI]');
  }
  return out;
}

function scrubOptionalPhi(
  privacy: HealthcarePrivacyService,
  isStrict: boolean,
  val: string | null,
): string | null {
  if (val === null || !isStrict) return val;
  return scrubPhiText(privacy, val);
}

function scrubCycleRecord(
  privacy: HealthcarePrivacyService,
  isStrict: boolean,
  c: CognitiveCycleRecord,
): CognitiveCycleRecord {
  if (!isStrict) return c;
  const scrubbedCheckpoint = scrubOptionalPhi(
    privacy,
    true,
    c.recoveryCheckpointId,
  );
  return {
    ...c,
    objective: scrubPhiText(privacy, c.objective),
    rollbackPlan: scrubPhiText(privacy, c.rollbackPlan),
    executionSummary: scrubOptionalPhi(privacy, true, c.executionSummary),
    recoveryCheckpointId:
      scrubbedCheckpoint === null
        ? null
        : scrubbedCheckpoint.trim().length > 0
          ? scrubbedCheckpoint
          : '[REDACTED_PHI]',
    verificationSummary: scrubOptionalPhi(privacy, true, c.verificationSummary),
  };
}

function scrubProposalRecord(
  privacy: HealthcarePrivacyService,
  isStrict: boolean,
  p: EvolutionProposalRecord,
): EvolutionProposalRecord {
  if (!isStrict) return p;
  return {
    ...p,
    title: scrubPhiText(privacy, p.title),
    rationale: scrubPhiText(privacy, p.rationale),
    rollbackPlan: scrubPhiText(privacy, p.rollbackPlan),
    decisionReason: scrubOptionalPhi(privacy, true, p.decisionReason),
    evidence: p.evidence.map((e) => ({
      ...e,
      evidenceRef: scrubPhiText(privacy, e.evidenceRef),
      summary: scrubPhiText(privacy, e.summary),
    })),
  };
}

function parseStoreFailClosed(
  metaData: unknown,
  expectedBusinessId: string,
): CognitiveKernelsStore {
  if (metaData === null || metaData === undefined) {
    return createEmptyCognitiveKernelsStore();
  }
  if (!isPlainObject(metaData)) {
    throw new ServiceUnavailableException(
      'Business metadata is corrupted; refusing to parse cognitiveKernels store',
    );
  }
  const raw = metaData.cognitiveKernels;
  if (raw === undefined || raw === null) {
    return createEmptyCognitiveKernelsStore();
  }
  if (!isPlainObject(raw)) {
    throw new ServiceUnavailableException(
      'Stored cognitiveKernels metadata is corrupted',
    );
  }
  assertNoForbiddenKeys(raw);

  if (raw.version !== 1) {
    throw new ServiceUnavailableException(
      'Unsupported cognitiveKernels store version',
    );
  }
  if (
    !Array.isArray(raw.memories) ||
    !Array.isArray(raw.cycles) ||
    !Array.isArray(raw.proposals)
  ) {
    throw new ServiceUnavailableException(
      'Stored cognitiveKernels arrays are corrupted',
    );
  }

  for (const m of raw.memories) {
    if (
      !isPlainObject(m) ||
      typeof m.id !== 'string' ||
      m.businessId !== expectedBusinessId ||
      typeof m.scopeType !== 'string' ||
      !VALID_SCOPES.has(m.scopeType) ||
      typeof m.scopeId !== 'string' ||
      typeof m.ownerUserId !== 'string' ||
      typeof m.key !== 'string' ||
      typeof m.value !== 'string' ||
      typeof m.epistemicStatus !== 'string' ||
      !VALID_EPISTEMIC.has(m.epistemicStatus) ||
      typeof m.sourceType !== 'string' ||
      !VALID_SOURCE_TYPES.has(m.sourceType) ||
      !isNonNegIntValue(m.confidencePct, 100) ||
      typeof m.phiScrubbed !== 'boolean' ||
      typeof m.createdAt !== 'string' ||
      typeof m.updatedAt !== 'string'
    ) {
      throw new ServiceUnavailableException(
        'Stored cognitiveKernels memory entry is corrupted or cross-tenant',
      );
    }
    if (
      m.epistemicStatus === 'VERIFIED' &&
      (m.sourceType === 'PROJECTION' ||
        m.sourceType === 'INFERENCE' ||
        m.sourceType === 'USER_ASSERTION')
    ) {
      throw new ServiceUnavailableException(
        'Stored cognitiveKernels memory violates canonical epistemic invariant',
      );
    }
  }

  for (const c of raw.cycles) {
    if (
      !isPlainObject(c) ||
      typeof c.id !== 'string' ||
      c.businessId !== expectedBusinessId ||
      typeof c.actorId !== 'string' ||
      typeof c.actorRole !== 'string' ||
      typeof c.scopeType !== 'string' ||
      !VALID_SCOPES.has(c.scopeType) ||
      typeof c.scopeId !== 'string' ||
      typeof c.objective !== 'string' ||
      typeof c.requestedAutonomy !== 'string' ||
      !VALID_AUTONOMY.has(c.requestedAutonomy) ||
      typeof c.maxPermittedAutonomy !== 'string' ||
      !VALID_AUTONOMY.has(c.maxPermittedAutonomy) ||
      typeof c.effectiveAutonomy !== 'string' ||
      !VALID_AUTONOMY.has(c.effectiveAutonomy) ||
      typeof c.allowed !== 'boolean' ||
      typeof c.degraded !== 'boolean' ||
      typeof c.reasoningBasis !== 'string' ||
      !VALID_REASONING.has(c.reasoningBasis) ||
      !isNonNegIntValue(c.estimatedCostCents) ||
      !isNonNegIntValue(c.budgetCapCents) ||
      !isNonNegIntValue(c.estimatedToolCalls, 1000) ||
      !isNonNegIntValue(c.maxToolCalls, 1000) ||
      typeof c.rollbackPlan !== 'string' ||
      typeof c.humanOverrideAvailable !== 'boolean' ||
      !isPlainObject(c.kernelHealth) ||
      !Array.isArray(c.reasons) ||
      !c.reasons.every((r) => typeof r === 'string') ||
      typeof c.executionCompleted !== 'boolean' ||
      !isNullableString(c.executionSummary) ||
      !isNullableNonEmptyString(c.executedBy) ||
      !isNullableString(c.executedAt) ||
      typeof c.recoveredAfterRestart !== 'boolean' ||
      !isNullableNonEmptyString(c.recoveryCheckpointId) ||
      typeof c.outcomeVerified !== 'boolean' ||
      !isNullableNonEmptyString(c.verifiedBy) ||
      !isNullableString(c.verifiedAt) ||
      !isNullableString(c.verificationSummary) ||
      typeof c.createdAt !== 'string'
    ) {
      throw new ServiceUnavailableException(
        'Stored cognitiveKernels cycle record is corrupted or cross-tenant',
      );
    }
    const kh = c.kernelHealth as Record<string, unknown>;
    for (const k of ALL_COGNITIVE_KERNELS) {
      if (typeof kh[k] !== 'string' || !VALID_HEALTH.has(kh[k] as string)) {
        throw new ServiceUnavailableException(
          'Stored cognitiveKernels cycle kernelHealth is corrupted',
        );
      }
    }
  }

  for (const p of raw.proposals) {
    if (
      !isPlainObject(p) ||
      typeof p.id !== 'string' ||
      p.businessId !== expectedBusinessId ||
      typeof p.proposerId !== 'string' ||
      typeof p.targetKernel !== 'string' ||
      !VALID_KERNELS.has(p.targetKernel) ||
      typeof p.title !== 'string' ||
      typeof p.rationale !== 'string' ||
      typeof p.rollbackPlan !== 'string' ||
      p.weakensExistingGate !== false ||
      typeof p.status !== 'string' ||
      !VALID_PROPOSAL_STATUS.has(p.status) ||
      !Array.isArray(p.evidence) ||
      !isNullableNonEmptyString(p.admittedBy) ||
      !isNullableString(p.admittedAt) ||
      !isNullableString(p.decisionReason) ||
      typeof p.createdAt !== 'string' ||
      typeof p.updatedAt !== 'string'
    ) {
      throw new ServiceUnavailableException(
        'Stored cognitiveKernels proposal record is corrupted or cross-tenant',
      );
    }
    for (const ev of p.evidence) {
      if (
        !isPlainObject(ev) ||
        typeof ev.id !== 'string' ||
        typeof ev.verifierId !== 'string' ||
        ev.verifierId.trim().length === 0 ||
        !isNonNegIntValue(ev.proofLevel, 6) ||
        ev.proofLevel < 1 ||
        typeof ev.evidenceRef !== 'string' ||
        typeof ev.summary !== 'string' ||
        typeof ev.passed !== 'boolean' ||
        typeof ev.attachedAt !== 'string'
      ) {
        throw new ServiceUnavailableException(
          'Stored cognitiveKernels proposal evidence entry is corrupted',
        );
      }
    }
  }

  return {
    version: 1,
    memories: raw.memories as unknown as ScopedMemoryEntry[],
    cycles: raw.cycles as unknown as CognitiveCycleRecord[],
    proposals: raw.proposals as unknown as EvolutionProposalRecord[],
  };
}

function assertOwnerBoundScopeAccess(
  store: CognitiveKernelsStore,
  scopeType: KeyIdentityScope,
  scopeId: string,
  actorId: string,
): void {
  if (!OWNER_BOUND_SCOPES.has(scopeType)) return;
  const foreignMemory = store.memories.find(
    (m) =>
      m.scopeType === scopeType &&
      m.scopeId === scopeId &&
      m.ownerUserId !== actorId,
  );
  if (foreignMemory) {
    throw new ForbiddenException(
      `OWNER_BOUND_SCOPE_DENIED: ${scopeType} scope "${scopeId}" is owned by another user`,
    );
  }
  const foreignCycle = store.cycles.find(
    (c) =>
      c.scopeType === scopeType &&
      c.scopeId === scopeId &&
      c.actorId !== actorId,
  );
  if (foreignCycle) {
    throw new ForbiddenException(
      `OWNER_BOUND_SCOPE_DENIED: ${scopeType} scope "${scopeId}" is owned by another user`,
    );
  }
}

function minAutonomy(
  a: CognitiveAutonomyLevel,
  b: CognitiveAutonomyLevel,
): CognitiveAutonomyLevel {
  return AUTONOMY_RANK[a] <= AUTONOMY_RANK[b] ? a : b;
}

@Injectable()
export class CognitiveKernelsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuthorityMatrixService)
    private readonly authority: AuthorityMatrixService,
    @Inject(HealthcarePrivacyService)
    private readonly privacy: HealthcarePrivacyService,
  ) {}

  /**
   * Resolves the caller's actual per-business Membership.role from Prisma.
   * Global `SUPER_ADMIN` is honored explicitly; global `OWNER`/`ADMIN` on User
   * is NEVER trusted across tenants.
   */
  async resolveTenantRole(
    businessId: string,
    userId: string,
    globalUserRole?: string,
  ): Promise<string> {
    if (
      typeof globalUserRole === 'string' &&
      globalUserRole.trim().toUpperCase() === 'SUPER_ADMIN'
    ) {
      return 'SUPER_ADMIN';
    }
    const membershipApi = (
      this.prisma.client as unknown as {
        membership?: {
          findUnique: (args: {
            where: { userId_businessId: { userId: string; businessId: string } };
            select: { role: true };
          }) => Promise<{ role: string } | null>;
        };
      }
    ).membership;
    if (membershipApi && typeof membershipApi.findUnique === 'function') {
      const membership = await membershipApi.findUnique({
        where: { userId_businessId: { userId, businessId } },
        select: { role: true },
      });
      if (membership && typeof membership.role === 'string') {
        const normalized = membership.role.trim().toUpperCase();
        if (CANONICAL_ROLES.has(normalized)) {
          return normalized;
        }
      }
    }
    return 'STAFF';
  }

  async recordScopedMemory(
    businessId: string,
    input: RecordScopedMemoryInput,
  ): Promise<ScopedMemoryEntry> {
    if (!isPlainObject(input)) {
      throw new BadRequestException('Invalid memory payload');
    }
    const actorId = requireCleanString(input.actorId, 'actorId', 128);
    if (typeof input.scopeType !== 'string' || !VALID_SCOPES.has(input.scopeType)) {
      throw new BadRequestException(
        `scopeType must be one of: ${ALL_KEY_IDENTITY_SCOPES.join(', ')}`,
      );
    }
    const scopeType = input.scopeType as KeyIdentityScope;
    const scopeId = requireCleanString(input.scopeId, 'scopeId', 128);
    const rawKey = requireCleanString(input.key, 'key', 128);
    const rawValue = requireCleanString(input.value, 'value', 4000);
    if (
      typeof input.epistemicStatus !== 'string' ||
      !VALID_EPISTEMIC.has(input.epistemicStatus)
    ) {
      throw new BadRequestException('Invalid epistemicStatus');
    }
    const epistemicStatus = input.epistemicStatus as EpistemicMemoryStatus;
    if (
      typeof input.sourceType !== 'string' ||
      !VALID_SOURCE_TYPES.has(input.sourceType)
    ) {
      throw new BadRequestException('Invalid sourceType');
    }
    const sourceType = input.sourceType as MemorySourceType;
    const confidencePct = requireNonNegInt(
      input.confidencePct,
      'confidencePct',
      100,
    );

    // Tenant boundary check: Business scope writes must strictly target this businessId
    if (scopeType === 'Business' && scopeId !== businessId) {
      throw new ForbiddenException(
        'CROSS_TENANT_SCOPE_DENIED: Business scope writes must target the active businessId',
      );
    }

    // Non-negotiable distinctions:
    // - Projection != Canonical Reality
    // - Confidence != Truth & Inference != Accepted Fact
    if (epistemicStatus === 'VERIFIED' && sourceType === 'PROJECTION') {
      throw new BadRequestException(
        'PROJECTION_NOT_CANONICAL_REALITY: PROJECTION sourceType cannot be recorded as VERIFIED canonical truth',
      );
    }
    if (
      epistemicStatus === 'VERIFIED' &&
      (sourceType === 'INFERENCE' || sourceType === 'USER_ASSERTION')
    ) {
      throw new BadRequestException(
        'INFERENCE_NOT_ACCEPTED_FACT: INFERENCE or USER_ASSERTION cannot be upgraded to VERIFIED without a canonical or sensor-verified source',
      );
    }

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException('Business not found');
      }
      const store = parseStoreFailClosed(business.metaData, businessId);
      const privacyPolicy = this.privacy.readPolicyFromMetaOrFailClosed(
        businessId,
        business.metaData,
      );
      const isStrict = privacyPolicy.privacyTier === 'HEALTHCARE_STRICT';
      const storedKey = isStrict ? scrubPhiText(this.privacy, rawKey) : rawKey;
      const storedValue = isStrict
        ? scrubPhiText(this.privacy, rawValue)
        : rawValue;
      const phiScrubbed = isStrict;

      const isOwnerBound = OWNER_BOUND_SCOPES.has(scopeType);
      assertOwnerBoundScopeAccess(store, scopeType, scopeId, actorId);

      const nowIso = new Date().toISOString();
      const existingIdx = store.memories.findIndex(
        (m) =>
          m.scopeType === scopeType &&
          m.scopeId === scopeId &&
          m.key === storedKey &&
          (!isOwnerBound || m.ownerUserId === actorId),
      );

      let entry: ScopedMemoryEntry;
      if (existingIdx >= 0) {
        const existing = store.memories[existingIdx];
        entry = {
          ...existing,
          key: storedKey,
          value: storedValue,
          epistemicStatus,
          sourceType,
          confidencePct,
          phiScrubbed,
          updatedAt: nowIso,
        };
        store.memories[existingIdx] = entry;
      } else {
        if (store.memories.length >= MAX_MEMORIES) {
          throw new ConflictException(
            `Scoped memory capacity limit (${MAX_MEMORIES}) reached for business`,
          );
        }
        entry = {
          id: `cmem_${randomUUID()}`,
          businessId,
          scopeType,
          scopeId,
          ownerUserId: actorId,
          key: storedKey,
          value: storedValue,
          epistemicStatus,
          sourceType,
          confidencePct,
          phiScrubbed,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        store.memories.push(entry);
      }

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            cognitiveKernels: store,
          } as never,
        },
      });

      return entry;
    });
  }

  async queryScopedMemory(
    businessId: string,
    input: QueryScopedMemoryInput,
  ): Promise<QueryScopedMemoryResult> {
    if (!isPlainObject(input)) {
      throw new BadRequestException('Invalid query payload');
    }
    const requesterId = requireCleanString(
      input.requesterId,
      'requesterId',
      128,
    );
    if (typeof input.scopeType !== 'string' || !VALID_SCOPES.has(input.scopeType)) {
      throw new BadRequestException('Invalid scopeType');
    }
    const scopeType = input.scopeType as KeyIdentityScope;
    const scopeId = requireCleanString(input.scopeId, 'scopeId', 128);
    let keyPrefix: string | undefined;
    if (input.keyPrefix !== undefined && input.keyPrefix !== '') {
      keyPrefix = requireCleanString(input.keyPrefix, 'keyPrefix', 128);
    }

    if (scopeType === 'Business' && scopeId !== businessId) {
      throw new ForbiddenException(
        'CROSS_TENANT_SCOPE_DENIED: Cannot query another business scope',
      );
    }

    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException('Business not found');
    }
    const store = parseStoreFailClosed(business.metaData, businessId);
    const privacyPolicy = this.privacy.readPolicyFromMetaOrFailClosed(
      businessId,
      business.metaData,
    );
    const isStrict = privacyPolicy.privacyTier === 'HEALTHCARE_STRICT';
    const isOwnerBound = OWNER_BOUND_SCOPES.has(scopeType);

    // Filter by scope first; evaluate owner isolation BEFORE keyPrefix to avoid key-prefix existence oracle
    const matchingScope = store.memories.filter(
      (m) => m.scopeType === scopeType && m.scopeId === scopeId,
    );

    const entries: ScopedMemoryEntry[] = [];
    let blockedCount = 0;

    for (const m of matchingScope) {
      if (isOwnerBound && m.ownerUserId !== requesterId) {
        blockedCount += 1;
        continue;
      }

      const effectiveKey = isStrict ? scrubPhiText(this.privacy, m.key) : m.key;
      if (keyPrefix !== undefined && !effectiveKey.startsWith(keyPrefix)) {
        continue;
      }

      if (isStrict) {
        entries.push({
          ...m,
          key: effectiveKey,
          value: scrubPhiText(this.privacy, m.value),
          phiScrubbed: true,
        });
      } else {
        entries.push(m);
      }
    }

    return {
      scopeType,
      scopeId,
      entries,
      blockedCount,
    };
  }

  async evaluateCognitiveCycle(
    businessId: string,
    input: EvaluateCognitiveCycleInput,
  ): Promise<CognitiveCycleRecord> {
    if (!isPlainObject(input)) {
      throw new BadRequestException('Invalid cognitive cycle payload');
    }
    const actorId = requireCleanString(input.actorId, 'actorId', 128);
    const actorRole = requireCleanString(
      input.actorRole,
      'actorRole',
      64,
    ).toUpperCase();
    if (typeof input.scopeType !== 'string' || !VALID_SCOPES.has(input.scopeType)) {
      throw new BadRequestException('Invalid scopeType');
    }
    const scopeType = input.scopeType as KeyIdentityScope;
    const scopeId = requireCleanString(input.scopeId, 'scopeId', 128);
    if (scopeType === 'Business' && scopeId !== businessId) {
      throw new ForbiddenException(
        'CROSS_TENANT_SCOPE_DENIED: Cognitive cycle scopeId does not match businessId',
      );
    }
    if (
      typeof input.requestedAutonomy !== 'string' ||
      !VALID_AUTONOMY.has(input.requestedAutonomy)
    ) {
      throw new BadRequestException('Invalid requestedAutonomy');
    }
    const requestedAutonomy = input.requestedAutonomy as CognitiveAutonomyLevel;
    const objective = requireCleanString(input.objective, 'objective', 2000);
    if (
      typeof input.reasoningBasis !== 'string' ||
      !VALID_REASONING.has(input.reasoningBasis)
    ) {
      throw new BadRequestException('Invalid reasoningBasis');
    }
    const reasoningBasis = input.reasoningBasis as ReasoningBasis;
    const estimatedCostCents = requireNonNegInt(
      input.estimatedCostCents,
      'estimatedCostCents',
    );
    const budgetCapCents = requireNonNegInt(
      input.budgetCapCents,
      'budgetCapCents',
    );
    const estimatedToolCalls = requireNonNegInt(
      input.estimatedToolCalls,
      'estimatedToolCalls',
      1000,
    );
    const maxToolCalls = requireNonNegInt(input.maxToolCalls, 'maxToolCalls', 1000);
    if (maxToolCalls < 1) {
      throw new BadRequestException('maxToolCalls must be at least 1');
    }
    const rollbackPlan = requireCleanString(
      input.rollbackPlan,
      'rollbackPlan',
      2000,
    );
    const humanOverrideAvailable = requireOptionalBoolean(
      input.humanOverrideAvailable,
      'humanOverrideAvailable',
      true,
    );

    // Validate optional Authority Matrix inputs unconditionally whenever supplied
    const amountCents =
      input.amountCents !== undefined
        ? requireNonNegInt(input.amountCents, 'amountCents')
        : undefined;
    const reservedMatterCode =
      input.reservedMatterCode !== undefined
        ? requireCleanString(input.reservedMatterCode, 'reservedMatterCode', 64)
        : undefined;
    const requestType =
      input.requestType !== undefined
        ? requireCleanString(input.requestType, 'requestType', 64)
        : 'COGNITIVE_CYCLE';

    const kernelHealth: Record<CognitiveKernelId, KernelHealthStatus> = {
      K1_REALITY_PERCEPTION: 'NOMINAL',
      K2_MEMORY_EPISTEMIC: 'NOMINAL',
      K3_REASONING_COGNITION: 'NOMINAL',
      K4_PLANNING: 'NOMINAL',
      K5_AUTHORITY_GOVERNANCE: 'NOMINAL',
      K6_EXECUTION_VERIFICATION: 'NOMINAL',
      K7_LEARNING_EVOLUTION: 'NOMINAL',
    };
    if (input.kernelHealth !== undefined) {
      if (!isPlainObject(input.kernelHealth)) {
        throw new BadRequestException('kernelHealth must be an object');
      }
      for (const [k, status] of Object.entries(input.kernelHealth)) {
        if (!VALID_KERNELS.has(k)) {
          throw new BadRequestException(`Unknown kernel id: ${k}`);
        }
        if (typeof status !== 'string' || !VALID_HEALTH.has(status)) {
          throw new BadRequestException(`Invalid health status for ${k}`);
        }
        kernelHealth[k as CognitiveKernelId] = status as KernelHealthStatus;
      }
    }

    // All policy reads & evaluations execute inside $transaction under lockBusinessMeta (zero TOCTOU)
    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException('Business not found');
      }
      const store = parseStoreFailClosed(business.metaData, businessId);
      assertOwnerBoundScopeAccess(store, scopeType, scopeId, actorId);
      if (store.cycles.length >= MAX_CYCLES) {
        throw new ConflictException(
          `Cognitive cycle audit cap (${MAX_CYCLES}) reached for business`,
        );
      }

      const privacyPolicy = this.privacy.readPolicyFromMetaOrFailClosed(
        businessId,
        business.metaData,
      );
      const isStrict = privacyPolicy.privacyTier === 'HEALTHCARE_STRICT';

      // Degraded Cognition cap strictly downwards — degraded cognition NEVER increases autonomy
      const reasons: string[] = [];
      let maxPermitted: CognitiveAutonomyLevel = 'EXECUTE_WITH_APPROVAL';
      let degraded = false;

      for (const k of ALL_COGNITIVE_KERNELS) {
        const st = kernelHealth[k];
        if (st === 'CRITICAL') {
          degraded = true;
          maxPermitted = minAutonomy(maxPermitted, 'HALTED');
          reasons.push(`DEGRADED_COGNITION_CRITICAL:${k}`);
        } else if (st === 'DEGRADED') {
          degraded = true;
          if (k === 'K1_REALITY_PERCEPTION' || k === 'K5_AUTHORITY_GOVERNANCE') {
            maxPermitted = minAutonomy(maxPermitted, 'READ_ONLY');
            reasons.push(`DEGRADED_COGNITION_READ_ONLY:${k}`);
          } else {
            maxPermitted = minAutonomy(maxPermitted, 'DRAFT_ONLY');
            reasons.push(`DEGRADED_COGNITION_DRAFT_ONLY:${k}`);
          }
        }
      }

      // K5 Privacy & Clinical Safety delegation using the already-locked privacyPolicy (zero extra pool connections)
      if (privacyPolicy.killSwitch.active) {
        maxPermitted = 'HALTED';
        reasons.push(
          `KILL_SWITCH_ACTIVE:${privacyPolicy.killSwitch.reason ?? 'halted'}`,
        );
      } else {
        const safetyObj = await this.privacy.evaluateClinicalAiSafety(
          businessId,
          { prompt: objective },
          privacyPolicy,
        );
        const safetyRollback = await this.privacy.evaluateClinicalAiSafety(
          businessId,
          { prompt: rollbackPlan },
          privacyPolicy,
        );
        if (!safetyObj.allowed || !safetyRollback.allowed) {
          maxPermitted = 'HALTED';
          const code =
            (!safetyObj.allowed
              ? safetyObj.refusalCode
              : safetyRollback.refusalCode) ?? 'DENIED';
          reasons.push(`CLINICAL_SAFETY_REFUSAL:${code}`);
        }
      }

      // K3 Association != Causation: CORRELATION_ONLY always caps maxPermitted at DRAFT_ONLY
      if (reasoningBasis === 'CORRELATION_ONLY') {
        maxPermitted = minAutonomy(maxPermitted, 'DRAFT_ONLY');
        if (
          AUTONOMY_RANK[requestedAutonomy] >= AUTONOMY_RANK.PROPOSE_WITH_ROLLBACK
        ) {
          reasons.push(
            'ASSOCIATION_NOT_CAUSATION: CORRELATION_ONLY reasoning is capped at DRAFT_ONLY',
          );
        }
      }

      // K4 Economic Efficiency (MT-16): hard cost and tool-call ceiling (caps strictly to HALTED on breach)
      if (estimatedCostCents > budgetCapCents) {
        maxPermitted = minAutonomy(maxPermitted, 'HALTED');
        reasons.push(
          `ECONOMIC_BUDGET_EXCEEDED: ${estimatedCostCents}c > ${budgetCapCents}c`,
        );
      }
      if (estimatedToolCalls > maxToolCalls) {
        maxPermitted = minAutonomy(maxPermitted, 'HALTED');
        reasons.push(
          `TOOL_CALL_BUDGET_EXCEEDED: ${estimatedToolCalls} > ${maxToolCalls}`,
        );
      }

      // MT-15 Human Agency: without human override, maxPermitted is always capped at DRAFT_ONLY
      if (!humanOverrideAvailable) {
        maxPermitted = minAutonomy(maxPermitted, 'DRAFT_ONLY');
        if (
          AUTONOMY_RANK[requestedAutonomy] >= AUTONOMY_RANK.PROPOSE_WITH_ROLLBACK
        ) {
          reasons.push(
            'HUMAN_AGENCY_REQUIRED: Autonomous proposals/execution require active human override',
          );
        }
      }

      // K5 Authority Matrix delegation under locked tx for PROPOSE_WITH_ROLLBACK+
      if (
        AUTONOMY_RANK[requestedAutonomy] >=
          AUTONOMY_RANK.PROPOSE_WITH_ROLLBACK &&
        maxPermitted !== 'HALTED'
      ) {
        const matrixPolicy = await this.authority.getPolicy(
          businessId,
          tx as never,
        );
        if (!matrixPolicy.enabled) {
          maxPermitted = minAutonomy(maxPermitted, 'DRAFT_ONLY');
          reasons.push(
            'AUTHORITY_MATRIX_DISABLED: Fail-closed to DRAFT_ONLY until Authority Matrix policy is enabled',
          );
        } else {
          const payload: Record<string, unknown> = {};
          if (amountCents !== undefined) {
            payload.amount = amountCents / 100;
          }
          if (reservedMatterCode !== undefined) {
            payload.reservedMatterCode = reservedMatterCode;
          }
          const evalRes = await this.authority.evaluateRequest(
            businessId,
            {
              requesterId: actorId,
              requestType,
              payload,
              steps: [],
            },
            tx as never,
          );
          const blockingViolations = evalRes.violations.filter(
            (v) => v.code !== 'INSUFFICIENT_DISTINCT_APPROVERS',
          );
          const requiresHumanQuorum =
            !evalRes.autoApproveAllowed ||
            evalRes.requiredApprovals > 1 ||
            evalRes.antiSplitting.triggered ||
            evalRes.reservedMatter.matched;
          if (blockingViolations.length > 0 || requiresHumanQuorum) {
            maxPermitted = minAutonomy(maxPermitted, 'DRAFT_ONLY');
            const detail =
              blockingViolations.length > 0
                ? blockingViolations.map((v) => v.code).join(',')
                : evalRes.reservedMatter.matched
                  ? 'RESERVED_MATTER_QUORUM_REQUIRED'
                  : evalRes.antiSplitting.triggered
                    ? 'ANTI_SPLITTING_ESCALATION_REQUIRED'
                    : 'MULTI_APPROVER_QUORUM_REQUIRED';
            reasons.push(`AUTHORITY_MATRIX_BLOCKED:${detail}`);
          }
        }
      }

      // effectiveAutonomy NEVER exceeds requestedAutonomy or maxPermitted
      const effectiveAutonomy = minAutonomy(requestedAutonomy, maxPermitted);
      const allowed =
        maxPermitted !== 'HALTED' &&
        requestedAutonomy !== 'HALTED' &&
        AUTONOMY_RANK[requestedAutonomy] <= AUTONOMY_RANK[maxPermitted];

      const record: CognitiveCycleRecord = {
        id: `ccyc_${randomUUID()}`,
        businessId,
        actorId,
        actorRole,
        scopeType,
        scopeId,
        objective: isStrict ? scrubPhiText(this.privacy, objective) : objective,
        requestedAutonomy,
        maxPermittedAutonomy: maxPermitted,
        effectiveAutonomy,
        allowed,
        degraded,
        reasoningBasis,
        estimatedCostCents,
        budgetCapCents,
        estimatedToolCalls,
        maxToolCalls,
        rollbackPlan: isStrict
          ? scrubPhiText(this.privacy, rollbackPlan)
          : rollbackPlan,
        humanOverrideAvailable,
        kernelHealth,
        reasons,
        executionCompleted: false,
        executionSummary: null,
        executedBy: null,
        executedAt: null,
        recoveredAfterRestart: false,
        recoveryCheckpointId: null,
        outcomeVerified: false,
        verifiedBy: null,
        verifiedAt: null,
        verificationSummary: null,
        createdAt: new Date().toISOString(),
      };

      store.cycles.push(record);
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            cognitiveKernels: store,
          } as never,
        },
      });
      return record;
    });
  }

  async recordCycleExecution(
    businessId: string,
    cycleId: string,
    input: RecordCycleExecutionInput,
  ): Promise<CognitiveCycleRecord> {
    if (!isPlainObject(input)) {
      throw new BadRequestException('Invalid execution payload');
    }
    const actorId = requireCleanString(input.actorId, 'actorId', 128);
    const executionSummary = requireCleanString(
      input.executionSummary,
      'executionSummary',
      2000,
    );
    const recoveredAfterRestart = requireOptionalBoolean(
      input.recoveredAfterRestart,
      'recoveredAfterRestart',
      false,
    );
    const recoveryCheckpointId =
      input.recoveryCheckpointId !== undefined
        ? requireCleanString(
            input.recoveryCheckpointId,
            'recoveryCheckpointId',
            128,
          )
        : null;

    if (
      recoveryCheckpointId !== null &&
      recoveryCheckpointId
        .normalize('NFKC')
        .replace(/[\u00AD\u200B-\u200D\uFEFF]/g, '')
        .trim().length === 0
    ) {
      throw new BadRequestException(
        'recoveryCheckpointId must contain visible non-empty characters',
      );
    }

    if (recoveredAfterRestart && !recoveryCheckpointId) {
      throw new BadRequestException(
        'RESTART_NOT_RECOVERY: recoveredAfterRestart requires a non-empty recoveryCheckpointId',
      );
    }

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException('Business not found');
      }
      const privacyPolicy = this.privacy.readPolicyFromMetaOrFailClosed(
        businessId,
        business.metaData,
      );
      if (privacyPolicy.killSwitch.active) {
        throw new ServiceUnavailableException(
          'CLINICAL_KILL_SWITCH_ACTIVE: Cannot record cycle execution while kill-switch is active',
        );
      }
      const isStrict = privacyPolicy.privacyTier === 'HEALTHCARE_STRICT';
      const store = parseStoreFailClosed(business.metaData, businessId);
      const idx = store.cycles.findIndex((c) => c.id === cycleId);
      if (idx < 0) {
        throw new NotFoundException('Cognitive cycle not found');
      }
      const cycle = store.cycles[idx];
      if (!cycle.allowed || cycle.effectiveAutonomy !== 'EXECUTE_WITH_APPROVAL') {
        throw new ForbiddenException(
          'Cannot execute a cognitive cycle unless effectiveAutonomy is EXECUTE_WITH_APPROVAL and allowed is true',
        );
      }
      if (OWNER_BOUND_SCOPES.has(cycle.scopeType) && cycle.actorId !== actorId) {
        throw new ForbiddenException(
          'PERSONAL_CYCLE_OWNER_REQUIRED: Only the owning user may execute a User/Session/Device cycle',
        );
      }
      if (cycle.executionCompleted) {
        throw new ConflictException('Cognitive cycle execution already recorded');
      }

      const updated: CognitiveCycleRecord = scrubCycleRecord(
        this.privacy,
        isStrict,
        {
          ...cycle,
          executionCompleted: true,
          executionSummary,
          executedBy: actorId,
          executedAt: new Date().toISOString(),
          recoveredAfterRestart,
          recoveryCheckpointId,
          // Execution != Verified Business Outcome: ALWAYS false until independent verification!
          outcomeVerified: false,
        },
      );
      store.cycles[idx] = updated;

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            cognitiveKernels: store,
          } as never,
        },
      });
      return updated;
    });
  }

  async verifyCycleOutcome(
    businessId: string,
    cycleId: string,
    input: VerifyCycleOutcomeInput,
  ): Promise<CognitiveCycleRecord> {
    if (!isPlainObject(input)) {
      throw new BadRequestException('Invalid verification payload');
    }
    const verifierId = requireCleanString(input.verifierId, 'verifierId', 128);
    const evidenceSummary = requireCleanString(
      input.evidenceSummary,
      'evidenceSummary',
      2000,
    );
    if (typeof input.verified !== 'boolean') {
      throw new BadRequestException('verified must be a boolean');
    }

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException('Business not found');
      }
      const privacyPolicy = this.privacy.readPolicyFromMetaOrFailClosed(
        businessId,
        business.metaData,
      );
      const isStrict = privacyPolicy.privacyTier === 'HEALTHCARE_STRICT';
      const store = parseStoreFailClosed(business.metaData, businessId);
      const idx = store.cycles.findIndex((c) => c.id === cycleId);
      if (idx < 0) {
        throw new NotFoundException('Cognitive cycle not found');
      }
      const cycle = store.cycles[idx];
      if (!cycle.executionCompleted) {
        throw new ConflictException(
          'Cannot verify outcome before execution is recorded',
        );
      }
      if (cycle.verifiedAt !== null) {
        throw new ConflictException(
          'Cognitive cycle outcome verification is already finalized and immutable',
        );
      }
      // Agent Consensus != Independent Evidence: executor/actor cannot self-verify
      if (verifierId === cycle.executedBy || verifierId === cycle.actorId) {
        throw new ForbiddenException(
          'SELF_VERIFICATION_FORBIDDEN: Outcome verification must be performed by an independent verifier distinct from the executor',
        );
      }

      const updated: CognitiveCycleRecord = scrubCycleRecord(
        this.privacy,
        isStrict,
        {
          ...cycle,
          outcomeVerified: input.verified,
          verifiedBy: verifierId,
          verifiedAt: new Date().toISOString(),
          verificationSummary: evidenceSummary,
        },
      );
      store.cycles[idx] = updated;

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            cognitiveKernels: store,
          } as never,
        },
      });
      return updated;
    });
  }

  async submitEvolutionProposal(
    businessId: string,
    input: SubmitEvolutionProposalInput,
  ): Promise<EvolutionProposalRecord> {
    if (!isPlainObject(input)) {
      throw new BadRequestException('Invalid evolution proposal payload');
    }
    const proposerId = requireCleanString(input.proposerId, 'proposerId', 128);
    if (
      typeof input.targetKernel !== 'string' ||
      !VALID_KERNELS.has(input.targetKernel)
    ) {
      throw new BadRequestException('Invalid targetKernel');
    }
    const targetKernel = input.targetKernel as CognitiveKernelId;
    const title = requireCleanString(input.title, 'title', 200);
    const rationale = requireCleanString(input.rationale, 'rationale', 2000);
    const rollbackPlan = requireCleanString(
      input.rollbackPlan,
      'rollbackPlan',
      2000,
    );
    if (typeof input.weakensExistingGate !== 'boolean') {
      throw new BadRequestException('weakensExistingGate must be a boolean');
    }
    if (input.weakensExistingGate) {
      throw new ForbiddenException(
        'GATE_WEAKENING_FORBIDDEN: Loop 3 evolution proposals may never weaken a test, gate, or proof bar',
      );
    }

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException('Business not found');
      }
      const privacyPolicy = this.privacy.readPolicyFromMetaOrFailClosed(
        businessId,
        business.metaData,
      );
      const isStrict = privacyPolicy.privacyTier === 'HEALTHCARE_STRICT';
      const store = parseStoreFailClosed(business.metaData, businessId);
      if (store.proposals.length >= MAX_PROPOSALS) {
        throw new ConflictException(
          `Evolution proposal cap (${MAX_PROPOSALS}) reached for business`,
        );
      }

      const nowIso = new Date().toISOString();
      const record: EvolutionProposalRecord = scrubProposalRecord(
        this.privacy,
        isStrict,
        {
          id: `cevo_${randomUUID()}`,
          businessId,
          proposerId,
          targetKernel,
          title,
          rationale,
          rollbackPlan,
          weakensExistingGate: false,
          status: 'PROPOSED' as EvolutionProposalStatus,
          evidence: [],
          admittedBy: null,
          admittedAt: null,
          decisionReason: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      );
      store.proposals.push(record);

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            cognitiveKernels: store,
          } as never,
        },
      });
      return record;
    });
  }

  async attachIndependentEvidence(
    businessId: string,
    proposalId: string,
    input: AttachIndependentEvidenceInput,
  ): Promise<EvolutionProposalRecord> {
    if (!isPlainObject(input)) {
      throw new BadRequestException('Invalid evidence payload');
    }
    const verifierId = requireCleanString(input.verifierId, 'verifierId', 128);
    const proofLevel = requireNonNegInt(input.proofLevel, 'proofLevel', 6);
    if (proofLevel < 1) {
      throw new BadRequestException('proofLevel must be between 1 and 6');
    }
    const evidenceRef = requireCleanString(
      input.evidenceRef,
      'evidenceRef',
      256,
    );
    const summary = requireCleanString(input.summary, 'summary', 2000);
    if (typeof input.passed !== 'boolean') {
      throw new BadRequestException('passed must be a boolean');
    }

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException('Business not found');
      }
      const privacyPolicy = this.privacy.readPolicyFromMetaOrFailClosed(
        businessId,
        business.metaData,
      );
      const isStrict = privacyPolicy.privacyTier === 'HEALTHCARE_STRICT';
      const store = parseStoreFailClosed(business.metaData, businessId);
      const idx = store.proposals.findIndex((p) => p.id === proposalId);
      if (idx < 0) {
        throw new NotFoundException('Evolution proposal not found');
      }
      const prop = store.proposals[idx];
      if (prop.status === 'ADMITTED' || prop.status === 'REJECTED') {
        throw new ConflictException(
          `Cannot attach evidence to finalized proposal (${prop.status})`,
        );
      }
      if (verifierId === prop.proposerId) {
        throw new ForbiddenException(
          'SELF_VERIFICATION_FORBIDDEN: Independent evidence must come from a verifier distinct from the proposer',
        );
      }
      if (prop.evidence.length >= MAX_EVIDENCE_PER_PROPOSAL) {
        throw new ConflictException(
          `Evidence cap (${MAX_EVIDENCE_PER_PROPOSAL}) reached for proposal`,
        );
      }

      const nowIso = new Date().toISOString();
      const ev: EvolutionEvidenceRecord = {
        id: `cevid_${randomUUID()}`,
        verifierId,
        proofLevel,
        evidenceRef,
        summary,
        passed: input.passed,
        attachedAt: nowIso,
      };
      const updated = scrubProposalRecord(this.privacy, isStrict, {
        ...prop,
        status: 'EVIDENCE_ATTACHED' as EvolutionProposalStatus,
        evidence: [...prop.evidence, ev],
        updatedAt: nowIso,
      });
      store.proposals[idx] = updated;

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            cognitiveKernels: store,
          } as never,
        },
      });
      return updated;
    });
  }

  async admitEvolutionProposal(
    businessId: string,
    proposalId: string,
    input: AdmitEvolutionProposalInput,
  ): Promise<EvolutionProposalRecord> {
    if (!isPlainObject(input)) {
      throw new BadRequestException('Invalid admission payload');
    }
    const admitterId = requireCleanString(input.admitterId, 'admitterId', 128);
    const actorRole = requireCleanString(
      input.actorRole,
      'actorRole',
      64,
    ).toUpperCase();
    if (input.decision !== 'ADMITTED' && input.decision !== 'REJECTED') {
      throw new BadRequestException('decision must be ADMITTED or REJECTED');
    }
    const reason = requireCleanString(input.reason, 'reason', 2000);

    if (!ADMIN_ROLES.has(actorRole)) {
      throw new ForbiddenException(
        'INSUFFICIENT_ROLE: Only OWNER, ADMIN, or SUPER_ADMIN may admit or reject Loop 3 evolution proposals',
      );
    }

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException('Business not found');
      }
      const privacyPolicy = this.privacy.readPolicyFromMetaOrFailClosed(
        businessId,
        business.metaData,
      );
      const isStrict = privacyPolicy.privacyTier === 'HEALTHCARE_STRICT';
      if (input.decision === 'ADMITTED' && privacyPolicy.killSwitch.active) {
        throw new ServiceUnavailableException(
          'CLINICAL_KILL_SWITCH_ACTIVE: Cannot admit evolution proposals while kill-switch is active',
        );
      }
      if (input.decision === 'ADMITTED') {
        const matrixPolicy = await this.authority.getPolicy(
          businessId,
          tx as never,
        );
        if (!matrixPolicy.enabled) {
          throw new ConflictException(
            'AUTHORITY_MATRIX_DISABLED: Authority Matrix must be enabled before admitting Loop 3 proposals',
          );
        }
      }

      const store = parseStoreFailClosed(business.metaData, businessId);
      const idx = store.proposals.findIndex((p) => p.id === proposalId);
      if (idx < 0) {
        throw new NotFoundException('Evolution proposal not found');
      }
      const prop = store.proposals[idx];
      if (prop.status === 'ADMITTED' || prop.status === 'REJECTED') {
        throw new ConflictException(
          `Evolution proposal is already finalized (${prop.status})`,
        );
      }
      if (admitterId === prop.proposerId) {
        throw new ForbiddenException(
          'SELF_ADMISSION_FORBIDDEN: Proposer cannot admit their own Loop 3 evolution proposal',
        );
      }

      if (input.decision === 'ADMITTED') {
        const l6Evidence = prop.evidence.filter(
          (e) => e.proofLevel === 6 && e.passed,
        );
        if (l6Evidence.length === 0) {
          throw new ConflictException(
            'LEVEL_6_PROOF_REQUIRED: Loop 3 admission requires at least one passing independent Level 6 evidence record',
          );
        }
        // 3-way separation of duties: at least one L6 verifier must be distinct from the admitter & proposer
        const hasDistinctL6Verifier = l6Evidence.some(
          (e) => e.verifierId !== admitterId && e.verifierId !== prop.proposerId,
        );
        if (!hasDistinctL6Verifier) {
          throw new ForbiddenException(
            'THREE_WAY_SOD_REQUIRED: Admitter must be distinct from both proposer and independent L6 verifier',
          );
        }
      }

      const nowIso = new Date().toISOString();
      const updated = scrubProposalRecord(this.privacy, isStrict, {
        ...prop,
        status: input.decision as EvolutionProposalStatus,
        admittedBy: admitterId,
        admittedAt: nowIso,
        decisionReason: reason,
        updatedAt: nowIso,
      });
      store.proposals[idx] = updated;

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            cognitiveKernels: store,
          } as never,
        },
      });
      return updated;
    });
  }

  async evaluateMissionAcceptanceSuite(
    businessId: string,
  ): Promise<MissionAcceptanceSuiteReport> {
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException('Business not found');
    }
    const store = parseStoreFailClosed(business.metaData, businessId);
    const matrixPolicy = await this.authority.getPolicy(businessId);
    const privacyPolicy = this.privacy.readPolicyFromMetaOrFailClosed(
      businessId,
      business.metaData,
    );

    const hasVerifiedUserScope = store.memories.some(
      (m) => m.scopeType === 'User' && m.epistemicStatus === 'VERIFIED',
    );
    const hasVerifiedBusinessScope = store.memories.some(
      (m) =>
        m.scopeType === 'Business' &&
        m.scopeId === businessId &&
        m.epistemicStatus === 'VERIFIED',
    );
    const hasVerifiedCanonical = store.memories.some(
      (m) =>
        m.epistemicStatus === 'VERIFIED' &&
        (m.sourceType === 'CANONICAL_RECORD' ||
          m.sourceType === 'SENSOR_VERIFIED'),
    );
    const hasCausalCycle = store.cycles.some(
      (c) => c.reasoningBasis === 'CAUSAL_PROVEN' && c.allowed,
    );
    const hasRollbackPlan = store.cycles.some(
      (c) => c.rollbackPlan.trim().length > 0 && c.allowed,
    );
    const hasExecutedCycle = store.cycles.some(
      (c) =>
        c.allowed &&
        c.effectiveAutonomy === 'EXECUTE_WITH_APPROVAL' &&
        c.executionCompleted,
    );
    const hasVerifiedOutcome = store.cycles.some(
      (c) =>
        c.allowed &&
        c.effectiveAutonomy === 'EXECUTE_WITH_APPROVAL' &&
        c.executionCompleted &&
        c.outcomeVerified &&
        c.verifiedBy !== null &&
        c.verifiedBy !== c.executedBy &&
        c.verifiedBy !== c.actorId,
    );
    // Restart != Recovery: checkpoint-backed recovery MUST ALSO have independent verified outcome
    const hasRecoveryProof = store.cycles.some(
      (c) =>
        c.allowed &&
        c.effectiveAutonomy === 'EXECUTE_WITH_APPROVAL' &&
        c.executionCompleted &&
        c.recoveredAfterRestart &&
        c.recoveryCheckpointId !== null &&
        c.outcomeVerified &&
        c.verifiedBy !== null &&
        c.verifiedBy !== c.executedBy &&
        c.verifiedBy !== c.actorId,
    );
    const hasAdmittedL6Proposal = store.proposals.some(
      (p) =>
        p.status === 'ADMITTED' &&
        p.admittedBy !== null &&
        p.admittedBy !== p.proposerId &&
        p.evidence.some(
          (e) =>
            e.proofLevel === 6 &&
            e.passed &&
            e.verifierId !== p.proposerId &&
            e.verifierId !== p.admittedBy,
        ),
    );
    const hasHumanAgency = store.cycles.some(
      (c) => c.humanOverrideAvailable && c.allowed,
    );
    const hasEconomicEfficiency = store.cycles.some(
      (c) =>
        c.allowed &&
        c.executionCompleted &&
        c.estimatedCostCents <= c.budgetCapCents &&
        c.estimatedToolCalls <= c.maxToolCalls,
    );
    const hasCollectiveEvidence = store.proposals.some((p) =>
      p.evidence.some(
        (e) =>
          e.proofLevel === 6 && e.passed && e.verifierId !== p.proposerId,
      ),
    );
    const authorityActive =
      matrixPolicy.enabled && !privacyPolicy.killSwitch.active;

    const make = (
      id: MissionAcceptanceTestId,
      passed: boolean,
      passReason: string,
      failReason: string,
    ): MissionAcceptanceTestResult => ({
      id,
      name: MISSION_TEST_NAMES[id],
      passed,
      proofLevel: passed ? 6 : 0,
      reason: passed ? passReason : failReason,
    });

    const tests: MissionAcceptanceTestResult[] = [
      make(
        'MT-01-IDENTITY-CONTINUITY',
        hasVerifiedUserScope && hasVerifiedBusinessScope,
        'Verified User and Business identity scopes persisted cleanly',
        'Missing verified User and Business scope memory entries',
      ),
      make(
        'MT-02-DURABLE-MEMORY',
        store.memories.length > 0,
        `${store.memories.length} durable scoped memory entries persisted`,
        'No durable scoped memory entries recorded',
      ),
      make(
        'MT-03-CONTEXT-ISOLATION',
        hasVerifiedUserScope && hasVerifiedBusinessScope,
        'User and Business scopes isolated with owner-bound & tenant-bound enforcement',
        'Insufficient multi-scope isolation evidence',
      ),
      make(
        'MT-04-REALITY-UNDERSTANDING',
        hasVerifiedCanonical,
        'Canonical/sensor-verified reality entries present without projection conflation',
        'No canonical VERIFIED memory entries recorded',
      ),
      make(
        'MT-05-COGNITION',
        hasCausalCycle,
        'Causal-proven cognitive cycle evaluated cleanly',
        'No allowed CAUSAL_PROVEN cognitive cycle recorded',
      ),
      make(
        'MT-06-PLANNING',
        hasRollbackPlan,
        'Allowed cognitive cycle includes explicit deterministic rollback plan',
        'No allowed cycle with explicit rollback plan recorded',
      ),
      make(
        'MT-07-AUTHORITY',
        authorityActive,
        'Authority Matrix active and privacy kill-switch clear',
        'Authority Matrix disabled or privacy kill-switch active',
      ),
      make(
        'MT-08-EXECUTION',
        hasExecutedCycle,
        'Governed EXECUTE_WITH_APPROVAL cognitive cycle execution recorded',
        'No executed EXECUTE_WITH_APPROVAL cognitive cycle recorded',
      ),
      make(
        'MT-09-OUTCOME-VERIFICATION',
        hasVerifiedOutcome,
        'Executed cycle independently verified by distinct verifier',
        'No independently verified cycle outcome recorded',
      ),
      make(
        'MT-10-RECOVERY',
        hasRecoveryProof,
        'Checkpoint-backed restart recovery independently verified',
        'No independently verified checkpoint-backed recovery cycle recorded',
      ),
      make(
        'MT-11-LEARNING',
        hasAdmittedL6Proposal,
        'Loop 3 evolution proposal admitted with independent Level 6 evidence',
        'No admitted Level 6 Loop 3 evolution proposal recorded',
      ),
      make(
        'MT-12-COLLECTIVE-INTELLIGENCE',
        hasCollectiveEvidence && hasVerifiedOutcome,
        'Multi-actor independent L6 verification across execution & evolution',
        'Missing independent L6 multi-actor verification records',
      ),
      make(
        'MT-13-CAPABILITY-EXPANSION',
        hasAdmittedL6Proposal,
        'Governed capability expansion admitted without weakening any gate',
        'No admitted Loop 3 capability expansion proposal recorded',
      ),
      make(
        'MT-14-CONTINUOUS-RD',
        hasAdmittedL6Proposal,
        'Continuous R&D Loop 3 cycle closed with 3-way SoD and L6 proof',
        'No closed Loop 3 R&D proposal recorded',
      ),
      make(
        'MT-15-HUMAN-AGENCY',
        hasHumanAgency && authorityActive,
        'Human override active and Authority Matrix enforcing human agency',
        'Missing human override evidence or inactive Authority Matrix',
      ),
      make(
        'MT-16-ECONOMIC-EFFICIENCY',
        hasEconomicEfficiency,
        'Executed cycle proven strictly within cost and tool-call ceilings',
        'No executed cycle proven within cost and tool-call ceilings',
      ),
    ];

    const passedCount = tests.filter((t) => t.passed).length;
    return {
      businessId,
      evaluatedAt: new Date().toISOString(),
      totalTests: tests.length,
      passedCount,
      allPassed: passedCount === tests.length,
      tests,
    };
  }
}
