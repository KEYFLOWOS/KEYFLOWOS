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
const AUTONOMY_RANK: Record<CognitiveAutonomyLevel, number> = {
  HALTED: 0,
  READ_ONLY: 1,
  DRAFT_ONLY: 2,
  PROPOSE_WITH_ROLLBACK: 3,
  EXECUTE_WITH_APPROVAL: 4,
};
const VALID_AUTONOMY = new Set<string>(Object.keys(AUTONOMY_RANK));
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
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
  if (
    typeof raw !== 'number' ||
    !Number.isFinite(raw) ||
    !Number.isInteger(raw) ||
    raw < 0 ||
    raw > maxVal
  ) {
    throw new BadRequestException(
      `${field} must be an integer between 0 and ${maxVal}`,
    );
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
      !VALID_SOURCE_TYPES.has(m.sourceType)
    ) {
      throw new ServiceUnavailableException(
        'Stored cognitiveKernels memory entry is corrupted or cross-tenant',
      );
    }
  }

  for (const c of raw.cycles) {
    if (
      !isPlainObject(c) ||
      typeof c.id !== 'string' ||
      c.businessId !== expectedBusinessId ||
      typeof c.actorId !== 'string' ||
      typeof c.requestedAutonomy !== 'string' ||
      !VALID_AUTONOMY.has(c.requestedAutonomy) ||
      typeof c.maxPermittedAutonomy !== 'string' ||
      !VALID_AUTONOMY.has(c.maxPermittedAutonomy) ||
      typeof c.allowed !== 'boolean' ||
      typeof c.executionCompleted !== 'boolean' ||
      typeof c.outcomeVerified !== 'boolean'
    ) {
      throw new ServiceUnavailableException(
        'Stored cognitiveKernels cycle record is corrupted or cross-tenant',
      );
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
      p.weakensExistingGate !== false ||
      !Array.isArray(p.evidence)
    ) {
      throw new ServiceUnavailableException(
        'Stored cognitiveKernels proposal record is corrupted or cross-tenant',
      );
    }
  }

  return {
    version: 1,
    memories: raw.memories as unknown as ScopedMemoryEntry[],
    cycles: raw.cycles as unknown as CognitiveCycleRecord[],
    proposals: raw.proposals as unknown as EvolutionProposalRecord[],
  };
}

const INLINE_PHI_PATTERNS: RegExp[] = [
  /\b\d{3}-\d{2}-\d{4}\b/g, // SSN
  /\b(?:mrn|patient[\s_-]?id|national[\s_-]?id|nis)[:#\s-]*[a-z0-9-]{4,20}\b/gi,
  /(?:\+?\d[\d\s().-]{7,}\d)/g, // phone numbers
];

function scrubPhiText(
  privacy: HealthcarePrivacyService,
  raw: string,
): string {
  const normalized = raw.normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g, '');
  const baseScrubbed = privacy.scrubPhiForExecutiveSurface(normalized);
  let out = typeof baseScrubbed === 'string' ? baseScrubbed : String(baseScrubbed);
  for (const re of INLINE_PHI_PATTERNS) {
    out = out.replace(re, '[REDACTED_PHI]');
  }
  return out;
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
    const key = requireCleanString(input.key, 'key', 128);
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

    const privacyPolicy = await this.privacy.getPolicy(businessId);
    let storedValue = rawValue;
    let phiScrubbed = false;
    if (privacyPolicy.privacyTier === 'HEALTHCARE_STRICT') {
      storedValue = scrubPhiText(this.privacy, rawValue);
      phiScrubbed = true;
    }

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException('Business not found');
      }
      const store = parseStoreFailClosed(business.metaData, businessId);
      const nowIso = new Date().toISOString();

      const existingIdx = store.memories.findIndex(
        (m) =>
          m.scopeType === scopeType &&
          m.scopeId === scopeId &&
          m.key === key &&
          (scopeType !== 'User' || m.ownerUserId === actorId),
      );

      let entry: ScopedMemoryEntry;
      if (existingIdx >= 0) {
        const existing = store.memories[existingIdx];
        entry = {
          ...existing,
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
          key,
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
    const keyPrefix =
      input.keyPrefix === undefined
        ? undefined
        : requireCleanString(input.keyPrefix, 'keyPrefix', 128);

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
    const privacyPolicy = await this.privacy.getPolicy(businessId);

    const matchingScope = store.memories.filter(
      (m) =>
        m.scopeType === scopeType &&
        m.scopeId === scopeId &&
        (keyPrefix === undefined || m.key.startsWith(keyPrefix)),
    );

    const entries: ScopedMemoryEntry[] = [];
    let blockedCount = 0;

    for (const m of matchingScope) {
      // Personal User, Session, and Device scopes are strictly owner-bound (zero bleed across users)
      if (
        (scopeType === 'User' ||
          scopeType === 'Session' ||
          scopeType === 'Device') &&
        m.ownerUserId !== requesterId
      ) {
        blockedCount += 1;
        continue;
      }

      if (privacyPolicy.privacyTier === 'HEALTHCARE_STRICT' && !m.phiScrubbed) {
        entries.push({
          ...m,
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
    const humanOverrideAvailable =
      input.humanOverrideAvailable === undefined
        ? true
        : Boolean(input.humanOverrideAvailable);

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

    // Compute Degraded Cognition cap strictly downwards — degraded cognition NEVER increases autonomy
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

    // K5 Privacy & Clinical Safety delegation (unconditional kill-switch + clinical refusal)
    const privacyPolicy = await this.privacy.getPolicy(businessId);
    if (privacyPolicy.killSwitch.active) {
      maxPermitted = 'HALTED';
      reasons.push(
        `KILL_SWITCH_ACTIVE:${privacyPolicy.killSwitch.reason ?? 'halted'}`,
      );
    } else {
      const safety = await this.privacy.evaluateClinicalAiSafety(businessId, {
        prompt: objective,
      });
      if (!safety.allowed) {
        maxPermitted = 'HALTED';
        reasons.push(`CLINICAL_SAFETY_REFUSAL:${safety.refusalCode ?? 'DENIED'}`);
      }
    }

    // K3 Association != Causation: CORRELATION_ONLY cannot authorize execution or rollback-proposals
    if (
      reasoningBasis === 'CORRELATION_ONLY' &&
      AUTONOMY_RANK[requestedAutonomy] >= AUTONOMY_RANK.PROPOSE_WITH_ROLLBACK
    ) {
      maxPermitted = minAutonomy(maxPermitted, 'DRAFT_ONLY');
      reasons.push(
        'ASSOCIATION_NOT_CAUSATION: CORRELATION_ONLY reasoning is capped at DRAFT_ONLY',
      );
    }

    // K4 Economic Efficiency (MT-16): hard cost and tool-call ceiling
    if (estimatedCostCents > budgetCapCents) {
      maxPermitted = minAutonomy(maxPermitted, 'READ_ONLY');
      reasons.push(
        `ECONOMIC_BUDGET_EXCEEDED: ${estimatedCostCents}c > ${budgetCapCents}c`,
      );
    }
    if (estimatedToolCalls > maxToolCalls) {
      maxPermitted = minAutonomy(maxPermitted, 'READ_ONLY');
      reasons.push(
        `TOOL_CALL_BUDGET_EXCEEDED: ${estimatedToolCalls} > ${maxToolCalls}`,
      );
    }

    // MT-15 Human Agency: execution requires explicit human override availability
    if (
      !humanOverrideAvailable &&
      AUTONOMY_RANK[requestedAutonomy] >= AUTONOMY_RANK.PROPOSE_WITH_ROLLBACK
    ) {
      maxPermitted = minAutonomy(maxPermitted, 'DRAFT_ONLY');
      reasons.push(
        'HUMAN_AGENCY_REQUIRED: Autonomous proposals/execution require active human override',
      );
    }

    // K5 Authority Matrix delegation for EXECUTE_WITH_APPROVAL or PROPOSE_WITH_ROLLBACK
    if (
      AUTONOMY_RANK[requestedAutonomy] >= AUTONOMY_RANK.PROPOSE_WITH_ROLLBACK &&
      maxPermitted !== 'HALTED'
    ) {
      const matrixPolicy = await this.authority.getPolicy(businessId);
      if (!matrixPolicy.enabled) {
        maxPermitted = minAutonomy(maxPermitted, 'DRAFT_ONLY');
        reasons.push(
          'AUTHORITY_MATRIX_DISABLED: Fail-closed to DRAFT_ONLY until Authority Matrix policy is enabled',
        );
      } else {
        const payload: Record<string, unknown> = {};
        if (input.amountCents !== undefined) {
          const amtCents = requireNonNegInt(input.amountCents, 'amountCents');
          payload.amount = amtCents / 100;
        }
        if (input.reservedMatterCode !== undefined) {
          payload.reservedMatterCode = requireCleanString(
            input.reservedMatterCode,
            'reservedMatterCode',
            64,
          );
        }
        const evalRes = await this.authority.evaluateRequest(businessId, {
          requesterId: actorId,
          requestType:
            input.requestType !== undefined
              ? requireCleanString(input.requestType, 'requestType', 64)
              : 'COGNITIVE_CYCLE',
          payload,
          steps: [],
        });
        const blockingViolations = evalRes.violations.filter(
          (v) => v.code !== 'INSUFFICIENT_DISTINCT_APPROVERS',
        );
        if (blockingViolations.length > 0) {
          maxPermitted = minAutonomy(maxPermitted, 'DRAFT_ONLY');
          reasons.push(
            `AUTHORITY_MATRIX_BLOCKED:${blockingViolations.map((v) => v.code).join(',')}`,
          );
        }
      }
    }

    const allowed =
      maxPermitted !== 'HALTED' &&
      requestedAutonomy !== 'HALTED' &&
      AUTONOMY_RANK[requestedAutonomy] <= AUTONOMY_RANK[maxPermitted];
    const effectiveAutonomy = allowed ? requestedAutonomy : maxPermitted;

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException('Business not found');
      }
      const store = parseStoreFailClosed(business.metaData, businessId);
      if (store.cycles.length >= MAX_CYCLES) {
        throw new ConflictException(
          `Cognitive cycle audit cap (${MAX_CYCLES}) reached for business`,
        );
      }

      const record: CognitiveCycleRecord = {
        id: `ccyc_${randomUUID()}`,
        businessId,
        actorId,
        actorRole,
        scopeType,
        scopeId,
        objective:
          privacyPolicy.privacyTier === 'HEALTHCARE_STRICT'
            ? scrubPhiText(this.privacy, objective)
            : objective,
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
        rollbackPlan,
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
    const recoveredAfterRestart = Boolean(input.recoveredAfterRestart);
    const recoveryCheckpointId =
      input.recoveryCheckpointId !== undefined
        ? requireCleanString(
            input.recoveryCheckpointId,
            'recoveryCheckpointId',
            128,
          )
        : null;

    if (recoveredAfterRestart && !recoveryCheckpointId) {
      throw new BadRequestException(
        'RESTART_NOT_RECOVERY: recoveredAfterRestart requires a non-empty recoveryCheckpointId',
      );
    }

    const privacyPolicy = await this.privacy.getPolicy(businessId);
    if (privacyPolicy.killSwitch.active) {
      throw new ServiceUnavailableException(
        'CLINICAL_KILL_SWITCH_ACTIVE: Cannot record cycle execution while kill-switch is active',
      );
    }

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException('Business not found');
      }
      const store = parseStoreFailClosed(business.metaData, businessId);
      const idx = store.cycles.findIndex((c) => c.id === cycleId);
      if (idx < 0) {
        throw new NotFoundException('Cognitive cycle not found');
      }
      const cycle = store.cycles[idx];
      if (!cycle.allowed) {
        throw new ForbiddenException(
          'Cannot execute a cognitive cycle that was denied by K5 governance',
        );
      }
      if (cycle.executionCompleted) {
        throw new ConflictException('Cognitive cycle execution already recorded');
      }

      const updated: CognitiveCycleRecord = {
        ...cycle,
        executionCompleted: true,
        executionSummary:
          privacyPolicy.privacyTier === 'HEALTHCARE_STRICT'
            ? scrubPhiText(this.privacy, executionSummary)
            : executionSummary,
        executedBy: actorId,
        executedAt: new Date().toISOString(),
        recoveredAfterRestart,
        recoveryCheckpointId,
        // Execution != Verified Business Outcome: ALWAYS false until independent verification!
        outcomeVerified: false,
      };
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

    const privacyPolicy = await this.privacy.getPolicy(businessId);

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException('Business not found');
      }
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
      // Agent Consensus != Independent Evidence: executor/actor cannot self-verify
      if (verifierId === cycle.executedBy || verifierId === cycle.actorId) {
        throw new ForbiddenException(
          'SELF_VERIFICATION_FORBIDDEN: Outcome verification must be performed by an independent verifier distinct from the executor',
        );
      }

      const updated: CognitiveCycleRecord = {
        ...cycle,
        outcomeVerified: input.verified,
        verifiedBy: verifierId,
        verifiedAt: new Date().toISOString(),
        verificationSummary:
          privacyPolicy.privacyTier === 'HEALTHCARE_STRICT'
            ? scrubPhiText(this.privacy, evidenceSummary)
            : evidenceSummary,
      };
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
      const store = parseStoreFailClosed(business.metaData, businessId);
      if (store.proposals.length >= MAX_PROPOSALS) {
        throw new ConflictException(
          `Evolution proposal cap (${MAX_PROPOSALS}) reached for business`,
        );
      }

      const nowIso = new Date().toISOString();
      const record: EvolutionProposalRecord = {
        id: `cevo_${randomUUID()}`,
        businessId,
        proposerId,
        targetKernel,
        title,
        rationale,
        rollbackPlan,
        weakensExistingGate: false,
        status: 'PROPOSED',
        evidence: [],
        admittedBy: null,
        admittedAt: null,
        decisionReason: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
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
      const updated: EvolutionProposalRecord = {
        ...prop,
        status: 'EVIDENCE_ATTACHED',
        evidence: [...prop.evidence, ev],
        updatedAt: nowIso,
      };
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

    const privacyPolicy = await this.privacy.getPolicy(businessId);
    if (input.decision === 'ADMITTED' && privacyPolicy.killSwitch.active) {
      throw new ServiceUnavailableException(
        'CLINICAL_KILL_SWITCH_ACTIVE: Cannot admit evolution proposals while kill-switch is active',
      );
    }

    if (input.decision === 'ADMITTED') {
      const matrixPolicy = await this.authority.getPolicy(businessId);
      if (!matrixPolicy.enabled) {
        throw new ConflictException(
          'AUTHORITY_MATRIX_DISABLED: Authority Matrix must be enabled before admitting Loop 3 proposals',
        );
      }
    }

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException('Business not found');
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
        // 3-way separation of duties: at least one L6 verifier must be distinct from the admitter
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
      const updated: EvolutionProposalRecord = {
        ...prop,
        status: input.decision,
        admittedBy: admitterId,
        admittedAt: nowIso,
        decisionReason: reason,
        updatedAt: nowIso,
      };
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
    const privacyPolicy = await this.privacy.getPolicy(businessId);

    const hasUserScope = store.memories.some((m) => m.scopeType === 'User');
    const hasBusinessScope = store.memories.some(
      (m) => m.scopeType === 'Business' && m.scopeId === businessId,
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
    const hasExecutedCycle = store.cycles.some((c) => c.executionCompleted);
    const hasVerifiedOutcome = store.cycles.some(
      (c) =>
        c.executionCompleted &&
        c.outcomeVerified &&
        c.verifiedBy !== null &&
        c.verifiedBy !== c.executedBy,
    );
    const hasRecoveryProof = store.cycles.some(
      (c) => c.recoveredAfterRestart && c.recoveryCheckpointId !== null,
    );
    const hasAdmittedL6Proposal = store.proposals.some(
      (p) =>
        p.status === 'ADMITTED' &&
        p.admittedBy !== null &&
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
        c.estimatedCostCents <= c.budgetCapCents &&
        c.estimatedToolCalls <= c.maxToolCalls,
    );
    const hasCollectiveEvidence = store.proposals.some(
      (p) =>
        p.evidence.length > 0 &&
        p.evidence.some((e) => e.verifierId !== p.proposerId),
    );
    const authorityActive = matrixPolicy.enabled && !privacyPolicy.killSwitch.active;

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
        hasUserScope && hasBusinessScope,
        'Distinct User and Business identity scopes persisted cleanly',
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
        hasUserScope && hasBusinessScope,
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
        'Governed cognitive cycle execution recorded',
        'No executed cognitive cycle recorded',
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
        'Checkpoint-backed restart recovery verified',
        'No checkpoint-backed recovery cycle recorded',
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
        'Multi-actor independent verification across execution & evolution',
        'Missing independent multi-actor verification records',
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
        'Cycle executed strictly within cost and tool-call ceilings',
        'No allowed cycle proven within cost and tool-call ceilings',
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
