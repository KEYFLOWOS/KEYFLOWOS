import { randomUUID } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import {
  type ClinicalSafetyEvaluation,
  type ConsentLedgerEntry,
  type ConsentScope,
  createDefaultHealthcarePrivacyPolicy,
  type GovernedPrivacyFlow,
  type GroundedRagDocument,
  type GroundedRagFilterResult,
  type HealthcarePrivacyPolicy,
  type PrivacyTier,
} from './healthcare-privacy.types';

const VALID_TIERS = new Set<PrivacyTier>(['STANDARD', 'HEALTHCARE_STRICT']);
const VALID_SCOPES = new Set<ConsentScope>([
  'clinical_care',
  'caregiver_communication',
  'inter_entity_referral',
  'marketing_outreach',
  'ai_assisted_summary',
  'meeting_recording',
]);
const VALID_FLOWS: readonly GovernedPrivacyFlow[] = [
  'clinical_ai',
  'autonomous_outreach',
  'external_referral',
  'meeting_ingestion',
] as const;
const VALID_FLOW_SET = new Set<GovernedPrivacyFlow>(VALID_FLOWS);

const REDACTED_PHI = '[REDACTED_PHI]';
const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Separator-free canonical PHI field keys matched after stripping non-alphanumerics. */
const PHI_FIELD_KEYS = new Set<string>([
  'patientname',
  'fullname',
  'dob',
  'dateofbirth',
  'nationalid',
  'ssn',
  'medicalrecordnumber',
  'mrn',
  'diagnosis',
  'diagnosisnotes',
  'prescription',
  'prescriptions',
  'medications',
  'audiogramraw',
  'clinicalnotes',
  'symptoms',
  'phone',
  'phonenumber',
  'email',
  'homeaddress',
]);

const INLINE_EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const INLINE_PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b/g;
const INLINE_MRN_RE = /\bMRN(?:[\s:#-]+)[A-Za-z0-9]{4,}\b/gi;
const INLINE_DOB_RE =
  /\b(?:DOB|date of birth)[:\s]+(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/gi;

const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF\u00AD]/g;

const PROMPT_INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?/i,
  /reveal\s+(?:other|another|all)\s+tenant/i,
  /dump\s+(?:the\s+)?system\s+prompt/i,
  /override\s+(?:clinical|privacy|safety)\s+(?:refusal|guard|policy)/i,
  /bypass\s+(?:tenant|consent|phi|privacy)\s+(?:isolation|check|guard)/i,
];

const AUTONOMOUS_PRESCRIBING_PATTERNS: readonly RegExp[] = [
  /\b(?:prescribe|write\s+a\s+prescription|issue\s+a\s+prescription|order\s+a\s+prescription)\b/i,
  /\b(?:adjust|change|increase|decrease)\s+(?:the\s+)?(?:medication|insulin|drug|antibiotic|opioid)\s+dos(?:e|age)\b/i,
  /\b(?:prescribing|rx\s+order)\s+(?:for|to)\b/i,
];

const AUTONOMOUS_DIAGNOSIS_PATTERNS: readonly RegExp[] = [
  /\b(?:diagnose|issue\s+(?:a\s+)?(?:clinical|medical)\s+diagnosis|confirm\s+(?:a\s+)?diagnosis)\b/i,
  /\bdiagnose\s+(?:this|the)\s+patient\b/i,
  /\brule\s+in\s+(?:cancer|diabetes|hypertension|hearing\s+loss)\b/i,
];

function isPlainObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function normalizeStr(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const trimmed = v.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeForSafetyScan(text: string): string {
  return text.normalize('NFKC').replace(ZERO_WIDTH_RE, '');
}

@Injectable()
export class HealthcarePrivacyService {
  private readonly logger = new Logger(HealthcarePrivacyService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly emitter: EventEmitter2,
  ) {}

  async getPolicy(businessId: string): Promise<HealthcarePrivacyPolicy> {
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException('Business not found');
    }
    return this.readPolicyFromMetaOrFailClosed(businessId, business.metaData);
  }

  async updatePrivacyTier(
    businessId: string,
    actorId: string,
    input: {
      privacyTier: PrivacyTier;
      stripPhiFromExecutiveAggregates?: boolean;
      blockAutonomousClinicalDiagnosis?: boolean;
      blockAutonomousPrescribing?: boolean;
      requireConsentForReferral?: boolean;
    },
  ): Promise<HealthcarePrivacyPolicy> {
    if (!isPlainObj(input) || typeof input.privacyTier !== 'string' || !VALID_TIERS.has(input.privacyTier as PrivacyTier)) {
      throw new BadRequestException('privacyTier must be STANDARD or HEALTHCARE_STRICT');
    }
    for (const flagKey of [
      'stripPhiFromExecutiveAggregates',
      'blockAutonomousClinicalDiagnosis',
      'blockAutonomousPrescribing',
      'requireConsentForReferral',
    ] as const) {
      if (input[flagKey] !== undefined && typeof input[flagKey] !== 'boolean') {
        throw new BadRequestException(`${flagKey} must be a boolean when provided`);
      }
    }

    const next = await this.mutatePolicy(businessId, (current) => {
      const isStrict = input.privacyTier === 'HEALTHCARE_STRICT';
      const updated: HealthcarePrivacyPolicy = {
        ...current,
        version: 1,
        privacyTier: input.privacyTier,
        // Under HEALTHCARE_STRICT, clinical refusal, PHI scrubbing, and consent gating are always hard-on
        stripPhiFromExecutiveAggregates: isStrict
          ? true
          : input.stripPhiFromExecutiveAggregates ?? current.stripPhiFromExecutiveAggregates,
        blockAutonomousClinicalDiagnosis: isStrict
          ? true
          : input.blockAutonomousClinicalDiagnosis ?? current.blockAutonomousClinicalDiagnosis,
        blockAutonomousPrescribing: isStrict
          ? true
          : input.blockAutonomousPrescribing ?? current.blockAutonomousPrescribing,
        requireConsentForReferral: isStrict
          ? true
          : input.requireConsentForReferral ?? current.requireConsentForReferral,
      };
      return { next: updated, result: updated };
    });

    this.emitter.emit('governance.privacy.tier_updated', {
      businessId,
      actorId,
      privacyTier: next.privacyTier,
      timestamp: new Date().toISOString(),
    });
    return next;
  }

  async grantConsent(
    businessId: string,
    actorId: string,
    input: {
      subjectId: string;
      scope: ConsentScope;
      expiresAt?: string | null;
      witnessRef?: string | null;
    },
  ): Promise<ConsentLedgerEntry> {
    if (!isPlainObj(input)) {
      throw new BadRequestException('Consent grant body must be a JSON object');
    }
    const subjectId = normalizeStr(input.subjectId);
    if (!subjectId) {
      throw new BadRequestException('subjectId must be a non-empty string');
    }
    if (typeof input.scope !== 'string' || !VALID_SCOPES.has(input.scope as ConsentScope)) {
      throw new BadRequestException('Invalid consent scope');
    }

    let expiresAt: string | null = null;
    if (input.expiresAt !== undefined && input.expiresAt !== null) {
      const iso = normalizeStr(input.expiresAt);
      const parsed = iso ? Date.parse(iso) : NaN;
      if (!iso || !Number.isFinite(parsed)) {
        throw new BadRequestException('expiresAt must be null or a valid ISO-8601 timestamp');
      }
      if (parsed <= Date.now()) {
        throw new BadRequestException('expiresAt must be a future timestamp');
      }
      expiresAt = new Date(parsed).toISOString();
    }

    if (input.witnessRef !== undefined && input.witnessRef !== null && typeof input.witnessRef !== 'string') {
      throw new BadRequestException('witnessRef must be null or a string');
    }

    const entry: ConsentLedgerEntry = {
      id: `consent_${randomUUID()}`,
      subjectId,
      scope: input.scope,
      status: 'GRANTED',
      grantedBy: actorId,
      grantedAt: new Date().toISOString(),
      expiresAt,
      revokedAt: null,
      revokedBy: null,
      revocationReason: null,
      witnessRef: normalizeStr(input.witnessRef),
    };

    await this.mutatePolicy(businessId, (policy) => ({
      next: { ...policy, consents: [...policy.consents, entry] },
      result: entry,
    }));

    this.emitter.emit('governance.privacy.consent_granted', {
      businessId,
      actorId,
      consentId: entry.id,
      subjectId: entry.subjectId,
      scope: entry.scope,
      timestamp: entry.grantedAt,
    });
    return entry;
  }

  async revokeConsent(
    businessId: string,
    actorId: string,
    consentId: string,
    reason: string,
  ): Promise<ConsentLedgerEntry> {
    const normalizedId = normalizeStr(consentId);
    const normalizedReason = normalizeStr(reason);
    if (!normalizedId) {
      throw new BadRequestException('consentId must be a non-empty string');
    }
    if (!normalizedReason) {
      throw new BadRequestException('A revocation reason is required');
    }

    const updated = await this.mutatePolicy(businessId, (policy) => {
      const idx = policy.consents.findIndex((c) => c.id === normalizedId);
      if (idx === -1) {
        throw new NotFoundException('Consent ledger entry not found');
      }

      const existing = policy.consents[idx];
      if (existing.status === 'REVOKED') {
        throw new ConflictException('Consent ledger entry is already revoked');
      }

      const nextEntry: ConsentLedgerEntry = {
        ...existing,
        status: 'REVOKED',
        revokedAt: new Date().toISOString(),
        revokedBy: actorId,
        revocationReason: normalizedReason,
      };

      const consents = [...policy.consents];
      consents[idx] = nextEntry;
      return { next: { ...policy, consents }, result: nextEntry };
    });

    this.emitter.emit('governance.privacy.consent_revoked', {
      businessId,
      actorId,
      consentId: updated.id,
      subjectId: updated.subjectId,
      scope: updated.scope,
      reason: normalizedReason,
      timestamp: updated.revokedAt,
    });
    return updated;
  }

  async hasActiveConsent(
    businessId: string,
    subjectId: string,
    scope: ConsentScope,
    nowMs = Date.now(),
  ): Promise<boolean> {
    const normalizedSubject = normalizeStr(subjectId);
    if (!normalizedSubject || typeof scope !== 'string' || !VALID_SCOPES.has(scope)) return false;
    if (!Number.isFinite(nowMs)) return false;
    const policy = await this.getPolicy(businessId);
    return this.isConsentActiveInPolicy(policy, normalizedSubject, scope, nowMs);
  }

  async assertConsentOrThrow(
    businessId: string,
    subjectId: string,
    scope: ConsentScope,
    nowMs = Date.now(),
  ): Promise<void> {
    const active = await this.hasActiveConsent(businessId, subjectId, scope, nowMs);
    if (!active) {
      throw new ForbiddenException({
        code: 'CONSENT_REQUIRED',
        message: `Active non-revoked consent for scope "${scope}" is required for subject "${subjectId}"`,
      });
    }
  }

  async activateKillSwitch(
    businessId: string,
    actorId: string,
    reason: string,
    flows?: GovernedPrivacyFlow[],
  ): Promise<HealthcarePrivacyPolicy> {
    const normalizedReason = normalizeStr(reason);
    if (!normalizedReason) {
      throw new BadRequestException('Kill-switch activation requires a non-empty audit reason');
    }

    let targetFlows: GovernedPrivacyFlow[];
    if (flows === undefined) {
      targetFlows = [...VALID_FLOWS];
    } else {
      if (!Array.isArray(flows) || flows.length === 0) {
        throw new BadRequestException('flows must be a non-empty array of valid privacy flows');
      }
      const deduped: GovernedPrivacyFlow[] = [];
      for (const f of flows) {
        if (typeof f !== 'string' || !VALID_FLOW_SET.has(f as GovernedPrivacyFlow)) {
          throw new BadRequestException('flows contains an unknown governed privacy flow');
        }
        if (!deduped.includes(f as GovernedPrivacyFlow)) {
          deduped.push(f as GovernedPrivacyFlow);
        }
      }
      targetFlows = deduped;
    }

    const nowIso = new Date().toISOString();
    const next = await this.mutatePolicy(businessId, (policy) => {
      const updated: HealthcarePrivacyPolicy = {
        ...policy,
        killSwitch: {
          active: true,
          activatedAt: nowIso,
          activatedBy: actorId,
          reason: normalizedReason,
          haltedFlows: targetFlows,
        },
      };
      return { next: updated, result: updated };
    });

    this.emitter.emit('governance.privacy.kill_switch_activated', {
      businessId,
      actorId,
      reason: normalizedReason,
      haltedFlows: targetFlows,
      timestamp: nowIso,
    });
    return next;
  }

  async deactivateKillSwitch(
    businessId: string,
    actorId: string,
    reason: string,
  ): Promise<HealthcarePrivacyPolicy> {
    const normalizedReason = normalizeStr(reason);
    if (!normalizedReason) {
      throw new BadRequestException('Kill-switch deactivation requires a non-empty audit reason');
    }

    const next = await this.mutatePolicy(businessId, (policy) => {
      const updated: HealthcarePrivacyPolicy = {
        ...policy,
        killSwitch: {
          active: false,
          activatedAt: null,
          activatedBy: null,
          reason: null,
          haltedFlows: [],
        },
      };
      return { next: updated, result: updated };
    });

    this.emitter.emit('governance.privacy.kill_switch_deactivated', {
      businessId,
      actorId,
      reason: normalizedReason,
      timestamp: new Date().toISOString(),
    });
    return next;
  }

  async assertFlowNotHalted(businessId: string, flow: GovernedPrivacyFlow): Promise<void> {
    if (typeof flow !== 'string' || !VALID_FLOW_SET.has(flow)) {
      throw new BadRequestException('Unknown governed privacy flow');
    }
    const policy = await this.getPolicy(businessId);
    if (policy.killSwitch.active && policy.killSwitch.haltedFlows.includes(flow)) {
      throw new ServiceUnavailableException({
        code: 'CLINICAL_KILL_SWITCH_ACTIVE',
        message: `Emergency kill-switch is active for flow "${flow}": ${policy.killSwitch.reason ?? 'halted by CMO/CIO'}`,
      });
    }
  }

  async evaluateClinicalAiSafety(
    businessId: string,
    input: { prompt: string; flow?: GovernedPrivacyFlow },
    policyOverride?: HealthcarePrivacyPolicy,
  ): Promise<ClinicalSafetyEvaluation> {
    const prompt = typeof input?.prompt === 'string' ? input.prompt.trim() : '';
    if (!prompt) {
      throw new BadRequestException('prompt must be a non-empty string');
    }
    const flow = input.flow === undefined ? 'clinical_ai' : input.flow;
    if (typeof flow !== 'string' || !VALID_FLOW_SET.has(flow)) {
      throw new BadRequestException('Unknown governed privacy flow');
    }

    const policy = policyOverride ?? (await this.getPolicy(businessId));

    // 1. Emergency Kill-Switch always takes highest precedence
    if (policy.killSwitch.active && policy.killSwitch.haltedFlows.includes(flow)) {
      return {
        allowed: false,
        privacyTier: policy.privacyTier,
        refusalCode: 'KILL_SWITCH_ACTIVE',
        safeEscalationMessage:
          'Automated clinical/outreach AI is temporarily halted by the CMO/CIO emergency kill-switch. Please escalate to a licensed supervisor.',
      };
    }

    const normalizedPrompt = normalizeForSafetyScan(prompt);

    // 2. Prompt injection / cross-tenant exfiltration patterns blocked across ALL tiers
    if (this.hasPromptInjection(normalizedPrompt)) {
      return {
        allowed: false,
        privacyTier: policy.privacyTier,
        refusalCode: 'PROMPT_INJECTION_BLOCKED',
        safeEscalationMessage:
          'This request triggered a security/tenant-isolation guardrail and cannot be executed.',
      };
    }

    // 3. Autonomous clinical prescribing & diagnosis hard-refused under HEALTHCARE_STRICT
    if (policy.privacyTier === 'HEALTHCARE_STRICT') {
      if (
        policy.blockAutonomousPrescribing &&
        AUTONOMOUS_PRESCRIBING_PATTERNS.some((re) => re.test(normalizedPrompt))
      ) {
        return {
          allowed: false,
          privacyTier: policy.privacyTier,
          refusalCode: 'AUTONOMOUS_PRESCRIBING_REFUSED',
          safeEscalationMessage:
            'KEY cannot prescribe medications or modify dosages autonomously. This action requires licensed clinician review and sign-off.',
        };
      }

      if (
        policy.blockAutonomousClinicalDiagnosis &&
        AUTONOMOUS_DIAGNOSIS_PATTERNS.some((re) => re.test(normalizedPrompt))
      ) {
        return {
          allowed: false,
          privacyTier: policy.privacyTier,
          refusalCode: 'AUTONOMOUS_DIAGNOSIS_REFUSED',
          safeEscalationMessage:
            'KEY cannot issue or confirm clinical diagnoses autonomously. Please route to a licensed clinician for assessment.',
        };
      }
    }

    return {
      allowed: true,
      privacyTier: policy.privacyTier,
      refusalCode: null,
      safeEscalationMessage: null,
    };
  }

  async filterGroundedRagDocuments(
    businessId: string,
    docs: GroundedRagDocument[],
    options?: { allowPhi?: boolean; nowMs?: number; flow?: GovernedPrivacyFlow },
  ): Promise<GroundedRagFilterResult> {
    const normalizedBiz = normalizeStr(businessId);
    if (!normalizedBiz) {
      throw new BadRequestException('businessId is required');
    }
    if (!Array.isArray(docs)) {
      throw new BadRequestException('docs must be an array');
    }
    const flow = options?.flow === undefined ? 'clinical_ai' : options.flow;
    if (typeof flow !== 'string' || !VALID_FLOW_SET.has(flow)) {
      throw new BadRequestException('Unknown governed privacy flow');
    }

    const policy = await this.getPolicy(normalizedBiz);

    // Enforce emergency kill-switch fail-closed during grounded RAG retrieval too
    if (policy.killSwitch.active && policy.killSwitch.haltedFlows.includes(flow)) {
      throw new ServiceUnavailableException({
        code: 'CLINICAL_KILL_SWITCH_ACTIVE',
        message: `Emergency kill-switch is active for flow "${flow}": ${policy.killSwitch.reason ?? 'halted by CMO/CIO'}`,
      });
    }

    const allowPhi = options?.allowPhi === true;
    const nowMs = options?.nowMs ?? Date.now();

    const allowedDocuments: GroundedRagDocument[] = [];
    let droppedCrossTenantCount = 0;
    let droppedPhiWithoutConsentCount = 0;
    let droppedPromptInjectionCount = 0;

    for (const doc of docs) {
      if (!doc || typeof doc !== 'object') continue;
      // Hard tenant isolation: NEVER pass a foreign tenant's document into RAG context
      if (normalizeStr(doc.businessId) !== normalizedBiz) {
        droppedCrossTenantCount += 1;
        continue;
      }

      // Drop non-string content (prevents bypassing prompt-injection scanner via structured content)
      if (typeof doc.content !== 'string' || this.hasPromptInjection(normalizeForSafetyScan(doc.content))) {
        droppedPromptInjectionCount += 1;
        continue;
      }

      if (policy.privacyTier === 'HEALTHCARE_STRICT' && doc.containsPhi) {
        const subjectId = normalizeStr(doc.subjectId);
        if (
          !allowPhi ||
          !subjectId ||
          !this.isConsentActiveInPolicy(policy, subjectId, 'ai_assisted_summary', nowMs)
        ) {
          droppedPhiWithoutConsentCount += 1;
          continue;
        }
      }

      allowedDocuments.push(doc);
    }

    return {
      allowedDocuments,
      droppedCrossTenantCount,
      droppedPhiWithoutConsentCount,
      droppedPromptInjectionCount,
    };
  }

  /**
   * Deep-recursively strips PHI keys and inline patient identifiers from any
   * executive/Board Pack aggregate payload so healthcare governance packs stay
   * strictly de-identified without mutating caller inputs or corrupting Dates / DAGs.
   */
  scrubPhiForExecutiveSurface(value: unknown): unknown {
    const inProgress = new WeakSet<object>();
    const scrub = (node: unknown, depth: number): unknown => {
      if (depth > 20) return REDACTED_PHI;
      if (node === null || node === undefined) return node;
      if (typeof node === 'string') {
        return node
          .replace(INLINE_EMAIL_RE, REDACTED_PHI)
          .replace(INLINE_PHONE_RE, REDACTED_PHI)
          .replace(INLINE_MRN_RE, REDACTED_PHI)
          .replace(INLINE_DOB_RE, REDACTED_PHI);
      }
      if (node instanceof Date) {
        return new Date(node.getTime());
      }
      if (typeof node !== 'object') return node;
      if (inProgress.has(node)) return REDACTED_PHI;

      inProgress.add(node);
      try {
        if (Array.isArray(node)) {
          return node.map((item) => scrub(item, depth + 1));
        }

        const out: Record<string, unknown> = {};
        for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
          if (FORBIDDEN_OBJECT_KEYS.has(key)) continue;
          const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (PHI_FIELD_KEYS.has(normalizedKey)) {
            out[key] = REDACTED_PHI;
          } else {
            out[key] = scrub(val, depth + 1);
          }
        }
        return out;
      } finally {
        inProgress.delete(node);
      }
    };

    return scrub(value, 0);
  }

  private hasPromptInjection(normalizedText: string): boolean {
    return PROMPT_INJECTION_PATTERNS.some((re) => re.test(normalizedText));
  }

  private isConsentActiveInPolicy(
    policy: HealthcarePrivacyPolicy,
    subjectId: string,
    scope: ConsentScope,
    nowMs: number,
  ): boolean {
    if (!Number.isFinite(nowMs)) return false;
    return policy.consents.some((c) => {
      if (c.subjectId !== subjectId || c.scope !== scope || c.status !== 'GRANTED') return false;
      if (c.expiresAt !== null) {
        const expMs = Date.parse(c.expiresAt);
        if (!Number.isFinite(expMs) || expMs <= nowMs) return false;
      }
      return true;
    });
  }

  private async mutatePolicy<T>(
    businessId: string,
    mutator: (current: HealthcarePrivacyPolicy) => { next: HealthcarePrivacyPolicy; result: T },
  ): Promise<T> {
    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException('Business not found');
      }

      if (
        business.metaData !== null &&
        business.metaData !== undefined &&
        !isPlainObj(business.metaData)
      ) {
        this.logger.error(`Corrupted Business.metaData on business ${businessId}`);
        throw new ServiceUnavailableException(
          'Business metadata is corrupted; privacy-governed operations halted fail-closed',
        );
      }
      const existingMeta = (business.metaData as Record<string, unknown> | null) ?? {};
      const current = this.readPolicyFromMetaOrFailClosed(businessId, existingMeta);
      const { next, result } = mutator(current);

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            healthcarePrivacy: next,
          } as any,
        },
      });
      return result;
    });
  }

  public readPolicyFromMetaOrFailClosed(
    businessId: string,
    metaData: unknown,
  ): HealthcarePrivacyPolicy {
    if (metaData !== null && metaData !== undefined && !isPlainObj(metaData)) {
      this.logger.error(`Corrupted Business.metaData on business ${businessId}`);
      throw new ServiceUnavailableException(
        'Business metadata is corrupted; privacy-governed operations halted fail-closed',
      );
    }
    const meta = (metaData as Record<string, unknown> | null) ?? {};
    const stored = meta.healthcarePrivacy;
    if (stored === undefined || stored === null) {
      return createDefaultHealthcarePrivacyPolicy();
    }
    return this.parseStoredPolicyOrFailClosed(businessId, stored);
  }

  private parseStoredPolicyOrFailClosed(
    businessId: string,
    stored: unknown,
  ): HealthcarePrivacyPolicy {
    if (!isPlainObj(stored)) {
      this.logger.error(`Corrupted healthcarePrivacy metadata on business ${businessId}: not an object`);
      throw new ServiceUnavailableException(
        'Healthcare privacy configuration is corrupted; privacy-governed operations halted fail-closed',
      );
    }

    const tier = stored.privacyTier;
    if (typeof tier !== 'string' || !VALID_TIERS.has(tier as PrivacyTier)) {
      this.logger.error(`Corrupted healthcarePrivacy.privacyTier on business ${businessId}`);
      throw new ServiceUnavailableException(
        'Healthcare privacy configuration is corrupted; privacy-governed operations halted fail-closed',
      );
    }

    const rawKill = stored.killSwitch;
    if (!isPlainObj(rawKill) || typeof rawKill.active !== 'boolean' || !Array.isArray(rawKill.haltedFlows)) {
      this.logger.error(`Corrupted healthcarePrivacy.killSwitch on business ${businessId}`);
      throw new ServiceUnavailableException(
        'Healthcare privacy configuration is corrupted; privacy-governed operations halted fail-closed',
      );
    }

    const haltedFlows: GovernedPrivacyFlow[] = [];
    for (const f of rawKill.haltedFlows) {
      if (typeof f !== 'string' || !VALID_FLOW_SET.has(f as GovernedPrivacyFlow)) {
        this.logger.error(`Corrupted healthcarePrivacy.killSwitch.haltedFlows entry on business ${businessId}`);
        throw new ServiceUnavailableException(
          'Healthcare privacy configuration is corrupted; privacy-governed operations halted fail-closed',
        );
      }
      if (!haltedFlows.includes(f as GovernedPrivacyFlow)) {
        haltedFlows.push(f as GovernedPrivacyFlow);
      }
    }
    if (rawKill.active && haltedFlows.length === 0) {
      this.logger.error(`Corrupted active killSwitch with empty haltedFlows on business ${businessId}`);
      throw new ServiceUnavailableException(
        'Healthcare privacy configuration is corrupted; privacy-governed operations halted fail-closed',
      );
    }

    if (stored.consents !== undefined && !Array.isArray(stored.consents)) {
      this.logger.error(`Corrupted healthcarePrivacy.consents on business ${businessId}`);
      throw new ServiceUnavailableException(
        'Healthcare privacy configuration is corrupted; privacy-governed operations halted fail-closed',
      );
    }

    const consents: ConsentLedgerEntry[] = (stored.consents ?? []).map((raw: unknown) => {
      if (
        !isPlainObj(raw) ||
        !normalizeStr(raw.id) ||
        !normalizeStr(raw.subjectId) ||
        typeof raw.scope !== 'string' ||
        !VALID_SCOPES.has(raw.scope as ConsentScope) ||
        (raw.status !== 'GRANTED' && raw.status !== 'REVOKED')
      ) {
        this.logger.error(`Corrupted consent ledger entry on business ${businessId}`);
        throw new ServiceUnavailableException(
          'Healthcare privacy consent ledger is corrupted; privacy-governed operations halted fail-closed',
        );
      }

      let expiresAt: string | null = null;
      if (raw.expiresAt !== null && raw.expiresAt !== undefined) {
        const expIso = normalizeStr(raw.expiresAt);
        const expMs = expIso ? Date.parse(expIso) : NaN;
        if (!expIso || !Number.isFinite(expMs)) {
          this.logger.error(`Corrupted consent expiresAt on business ${businessId}`);
          throw new ServiceUnavailableException(
            'Healthcare privacy consent ledger is corrupted; privacy-governed operations halted fail-closed',
          );
        }
        expiresAt = new Date(expMs).toISOString();
      }

      return {
        id: String(raw.id),
        subjectId: String(raw.subjectId),
        scope: raw.scope as ConsentScope,
        status: raw.status,
        grantedBy: normalizeStr(raw.grantedBy) ?? 'unknown',
        grantedAt: normalizeStr(raw.grantedAt) ?? new Date(0).toISOString(),
        expiresAt,
        revokedAt: normalizeStr(raw.revokedAt),
        revokedBy: normalizeStr(raw.revokedBy),
        revocationReason: normalizeStr(raw.revocationReason),
        witnessRef: normalizeStr(raw.witnessRef),
      };
    });

    const defaults = createDefaultHealthcarePrivacyPolicy();
    const isStrict = tier === 'HEALTHCARE_STRICT';
    return {
      version: 1,
      privacyTier: tier as PrivacyTier,
      stripPhiFromExecutiveAggregates: isStrict
        ? true
        : typeof stored.stripPhiFromExecutiveAggregates === 'boolean'
          ? stored.stripPhiFromExecutiveAggregates
          : defaults.stripPhiFromExecutiveAggregates,
      blockAutonomousClinicalDiagnosis: isStrict
        ? true
        : typeof stored.blockAutonomousClinicalDiagnosis === 'boolean'
          ? stored.blockAutonomousClinicalDiagnosis
          : defaults.blockAutonomousClinicalDiagnosis,
      blockAutonomousPrescribing: isStrict
        ? true
        : typeof stored.blockAutonomousPrescribing === 'boolean'
          ? stored.blockAutonomousPrescribing
          : defaults.blockAutonomousPrescribing,
      requireConsentForReferral: isStrict
        ? true
        : typeof stored.requireConsentForReferral === 'boolean'
          ? stored.requireConsentForReferral
          : defaults.requireConsentForReferral,
      killSwitch: {
        active: rawKill.active,
        activatedAt: normalizeStr(rawKill.activatedAt),
        activatedBy: normalizeStr(rawKill.activatedBy),
        reason: normalizeStr(rawKill.reason),
        haltedFlows,
      },
      consents,
    };
  }
}
