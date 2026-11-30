import { randomUUID } from 'crypto';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../core/prisma/prisma.service';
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

const PHI_FIELD_KEYS = new Set<string>([
  'patientname',
  'patient_name',
  'fullname',
  'dob',
  'dateofbirth',
  'date_of_birth',
  'nationalid',
  'national_id',
  'ssn',
  'medicalrecordnumber',
  'medical_record_number',
  'mrn',
  'diagnosis',
  'diagnosisnotes',
  'diagnosis_notes',
  'prescription',
  'prescriptions',
  'medications',
  'audiogramraw',
  'audiogram_raw',
  'clinicalnotes',
  'clinical_notes',
  'symptoms',
  'phone',
  'phonenumber',
  'phone_number',
  'email',
  'homeaddress',
  'home_address',
]);

const INLINE_EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const INLINE_PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b/g;
const INLINE_MRN_RE = /\bMRN[-:\s]?[A-Za-z0-9]{4,}\b/gi;
const INLINE_DOB_RE = /\b(?:DOB|date of birth)[:\s]+\d{4}-\d{2}-\d{2}\b/gi;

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
    const meta = isPlainObj(business.metaData) ? business.metaData : {};
    const stored = meta.healthcarePrivacy;
    if (stored === undefined || stored === null) {
      return createDefaultHealthcarePrivacyPolicy();
    }
    return this.parseStoredPolicyOrFailClosed(businessId, stored);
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
    if (!isPlainObj(input) || !VALID_TIERS.has(input.privacyTier)) {
      throw new BadRequestException('privacyTier must be STANDARD or HEALTHCARE_STRICT');
    }

    const current = await this.getPolicy(businessId);
    const isStrict = input.privacyTier === 'HEALTHCARE_STRICT';
    const next: HealthcarePrivacyPolicy = {
      ...current,
      version: 1,
      privacyTier: input.privacyTier,
      // Under HEALTHCARE_STRICT, clinical refusal, PHI scrubbing, and consent gating default to hard-on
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

    await this.savePolicy(businessId, next);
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
    if (!VALID_SCOPES.has(input.scope)) {
      throw new BadRequestException(`Invalid consent scope: ${String(input.scope)}`);
    }

    let expiresAt: string | null = null;
    if (input.expiresAt !== undefined && input.expiresAt !== null) {
      const iso = normalizeStr(input.expiresAt);
      const parsed = iso ? Date.parse(iso) : NaN;
      if (!iso || !Number.isFinite(parsed)) {
        throw new BadRequestException('expiresAt must be null or a valid ISO-8601 timestamp');
      }
      expiresAt = new Date(parsed).toISOString();
    }

    const policy = await this.getPolicy(businessId);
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

    const next: HealthcarePrivacyPolicy = {
      ...policy,
      consents: [...policy.consents, entry],
    };
    await this.savePolicy(businessId, next);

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

    const policy = await this.getPolicy(businessId);
    const idx = policy.consents.findIndex((c) => c.id === normalizedId);
    if (idx === -1) {
      throw new NotFoundException('Consent ledger entry not found');
    }

    const existing = policy.consents[idx];
    const updated: ConsentLedgerEntry = {
      ...existing,
      status: 'REVOKED',
      revokedAt: new Date().toISOString(),
      revokedBy: actorId,
      revocationReason: normalizedReason,
    };

    const consents = [...policy.consents];
    consents[idx] = updated;
    await this.savePolicy(businessId, { ...policy, consents });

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
    if (!normalizedSubject || !VALID_SCOPES.has(scope)) return false;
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
    const targetFlows: GovernedPrivacyFlow[] =
      flows === undefined
        ? [...VALID_FLOWS]
        : Array.isArray(flows)
          ? [...new Set(flows.filter((f): f is GovernedPrivacyFlow => VALID_FLOW_SET.has(f)))]
          : [];
    if (targetFlows.length === 0) {
      throw new BadRequestException('Kill-switch must halt at least one valid flow');
    }

    const policy = await this.getPolicy(businessId);
    const nowIso = new Date().toISOString();
    const next: HealthcarePrivacyPolicy = {
      ...policy,
      killSwitch: {
        active: true,
        activatedAt: nowIso,
        activatedBy: actorId,
        reason: normalizedReason,
        haltedFlows: targetFlows,
      },
    };
    await this.savePolicy(businessId, next);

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

    const policy = await this.getPolicy(businessId);
    const next: HealthcarePrivacyPolicy = {
      ...policy,
      killSwitch: {
        active: false,
        activatedAt: null,
        activatedBy: null,
        reason: null,
        haltedFlows: [],
      },
    };
    await this.savePolicy(businessId, next);

    this.emitter.emit('governance.privacy.kill_switch_deactivated', {
      businessId,
      actorId,
      reason: normalizedReason,
      timestamp: new Date().toISOString(),
    });
    return next;
  }

  async assertFlowNotHalted(businessId: string, flow: GovernedPrivacyFlow): Promise<void> {
    if (!VALID_FLOW_SET.has(flow)) {
      throw new BadRequestException(`Unknown governed privacy flow: ${String(flow)}`);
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
  ): Promise<ClinicalSafetyEvaluation> {
    const prompt = typeof input?.prompt === 'string' ? input.prompt.trim() : '';
    if (!prompt) {
      throw new BadRequestException('prompt must be a non-empty string');
    }
    const flow: GovernedPrivacyFlow = input.flow ?? 'clinical_ai';
    if (!VALID_FLOW_SET.has(flow)) {
      throw new BadRequestException(`Unknown governed privacy flow: ${String(flow)}`);
    }

    const policy = await this.getPolicy(businessId);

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

    // 2. Prompt injection / cross-tenant exfiltration patterns blocked across ALL tiers
    if (this.hasPromptInjection(prompt)) {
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
        AUTONOMOUS_PRESCRIBING_PATTERNS.some((re) => re.test(prompt))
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
        AUTONOMOUS_DIAGNOSIS_PATTERNS.some((re) => re.test(prompt))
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
    options?: { allowPhi?: boolean; nowMs?: number },
  ): Promise<GroundedRagFilterResult> {
    const normalizedBiz = normalizeStr(businessId);
    if (!normalizedBiz) {
      throw new BadRequestException('businessId is required');
    }
    if (!Array.isArray(docs)) {
      throw new BadRequestException('docs must be an array');
    }

    const policy = await this.getPolicy(normalizedBiz);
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

      if (typeof doc.content === 'string' && this.hasPromptInjection(doc.content)) {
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
   * strictly de-identified.
   */
  scrubPhiForExecutiveSurface(value: unknown): unknown {
    const seen = new WeakSet<object>();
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
      if (typeof node !== 'object') return node;
      if (seen.has(node)) return REDACTED_PHI;
      seen.add(node);

      if (Array.isArray(node)) {
        return node.map((item) => scrub(item, depth + 1));
      }

      const out: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
        if (PHI_FIELD_KEYS.has(key.toLowerCase())) {
          out[key] = REDACTED_PHI;
        } else {
          out[key] = scrub(val, depth + 1);
        }
      }
      return out;
    };

    return scrub(value, 0);
  }

  private hasPromptInjection(text: string): boolean {
    return PROMPT_INJECTION_PATTERNS.some((re) => re.test(text));
  }

  private isConsentActiveInPolicy(
    policy: HealthcarePrivacyPolicy,
    subjectId: string,
    scope: ConsentScope,
    nowMs: number,
  ): boolean {
    return policy.consents.some((c) => {
      if (c.subjectId !== subjectId || c.scope !== scope || c.status !== 'GRANTED') return false;
      if (c.expiresAt !== null) {
        const expMs = Date.parse(c.expiresAt);
        if (!Number.isFinite(expMs) || expMs <= nowMs) return false;
      }
      return true;
    });
  }

  private async savePolicy(businessId: string, policy: HealthcarePrivacyPolicy): Promise<void> {
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException('Business not found');
    }
    const existingMeta = isPlainObj(business.metaData) ? business.metaData : {};
    await this.prisma.client.business.update({
      where: { id: businessId },
      data: {
        metaData: {
          ...existingMeta,
          healthcarePrivacy: policy,
        } as any,
      },
    });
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

    const defaults = createDefaultHealthcarePrivacyPolicy();
    const rawKill = stored.killSwitch;
    if (rawKill !== undefined && !isPlainObj(rawKill)) {
      this.logger.error(`Corrupted healthcarePrivacy.killSwitch on business ${businessId}`);
      throw new ServiceUnavailableException(
        'Healthcare privacy configuration is corrupted; privacy-governed operations halted fail-closed',
      );
    }
    if (rawKill && typeof rawKill.active !== 'boolean') {
      this.logger.error(`Corrupted healthcarePrivacy.killSwitch.active on business ${businessId}`);
      throw new ServiceUnavailableException(
        'Healthcare privacy configuration is corrupted; privacy-governed operations halted fail-closed',
      );
    }
    if (rawKill && rawKill.haltedFlows !== undefined && !Array.isArray(rawKill.haltedFlows)) {
      this.logger.error(`Corrupted healthcarePrivacy.killSwitch.haltedFlows on business ${businessId}`);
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
        !VALID_SCOPES.has(raw.scope as ConsentScope) ||
        (raw.status !== 'GRANTED' && raw.status !== 'REVOKED')
      ) {
        this.logger.error(`Corrupted consent ledger entry on business ${businessId}`);
        throw new ServiceUnavailableException(
          'Healthcare privacy consent ledger is corrupted; privacy-governed operations halted fail-closed',
        );
      }
      return {
        id: String(raw.id),
        subjectId: String(raw.subjectId),
        scope: raw.scope as ConsentScope,
        status: raw.status,
        grantedBy: normalizeStr(raw.grantedBy) ?? 'unknown',
        grantedAt: normalizeStr(raw.grantedAt) ?? new Date(0).toISOString(),
        expiresAt: normalizeStr(raw.expiresAt),
        revokedAt: normalizeStr(raw.revokedAt),
        revokedBy: normalizeStr(raw.revokedBy),
        revocationReason: normalizeStr(raw.revocationReason),
        witnessRef: normalizeStr(raw.witnessRef),
      };
    });

    const haltedFlows = rawKill?.haltedFlows
      ? (rawKill.haltedFlows as unknown[]).filter((f): f is GovernedPrivacyFlow =>
          VALID_FLOW_SET.has(f as GovernedPrivacyFlow),
        )
      : defaults.killSwitch.haltedFlows;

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
      killSwitch: rawKill
        ? {
            active: rawKill.active as boolean,
            activatedAt: normalizeStr(rawKill.activatedAt),
            activatedBy: normalizeStr(rawKill.activatedBy),
            reason: normalizeStr(rawKill.reason),
            haltedFlows,
          }
        : defaults.killSwitch,
      consents,
    };
  }
}
