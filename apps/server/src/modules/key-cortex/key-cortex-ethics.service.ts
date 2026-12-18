/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KEY CORTEX — ETHICAL REASONING FRAMEWORK (Layer 7)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 * KEY doesn't just optimise for outcomes — it optimises for the *right*
 * outcomes. This framework evaluates every action and recommendation
 * against seven immutable core values, assesses stakeholder impact,
 * and produces human-readable ethical explanations.
 *
 * Core values (hardcoded, never learned):
 *   user_autonomy — User always has the final say
 *   data_privacy  — Never expose private data without consent
 *   transparency  — Always explain decisions and reasoning
 *   fairness      — Treat all customers and users equally
 *   honesty       — Never fabricate data or misrepresent facts
 *   safety        — Do not recommend harmful or reckless actions
 *   growth        — Optimise for the user's long-term success
 *
 * Responsibilities:
 *   • evaluateAction()        — full ethical review of a proposed action
 *   • evaluateRecommendation() — ethical review of a recommendation
 *   • explainDecision()        — reconstruct reasoning for a past decision
 *   • getValues()              — return KEY's core values
 *   • checkDataPrivacy()       — data-privacy compliance verification
 *
 * @module key-cortex-ethics.service
 * @layer  7
 */

import { createHash } from 'node:crypto';
import { types as utilTypes } from 'node:util';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  filterOutSecretRows,
  projectBusinessEventRowsForReader,
  type MemoryReaderContext,
} from './memory-class-read-projection';
import { KeyCortexEventService } from './key-cortex-event.service';
import {
  EthicalEvaluation,
  EthicalPrinciple,
  StakeholderAssessment,
  StakeholderImpact,
  KeyCoreValue,
  KEY_VALUES,
  DataPrivacyCheck,
} from './key-cortex-consciousness.types';

const REGEXP_SOURCE_GETTER = Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get;
const REGEXP_FLAG_GETTERS: Array<[string, ((this: RegExp) => boolean) | undefined]> = [
  ['d', Object.getOwnPropertyDescriptor(RegExp.prototype, 'hasIndices')?.get],
  ['g', Object.getOwnPropertyDescriptor(RegExp.prototype, 'global')?.get],
  ['i', Object.getOwnPropertyDescriptor(RegExp.prototype, 'ignoreCase')?.get],
  ['m', Object.getOwnPropertyDescriptor(RegExp.prototype, 'multiline')?.get],
  ['s', Object.getOwnPropertyDescriptor(RegExp.prototype, 'dotAll')?.get],
  ['u', Object.getOwnPropertyDescriptor(RegExp.prototype, 'unicode')?.get],
  ['v', Object.getOwnPropertyDescriptor(RegExp.prototype, 'unicodeSets')?.get],
  ['y', Object.getOwnPropertyDescriptor(RegExp.prototype, 'sticky')?.get],
];
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype) as object;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, Symbol.toStringTag)?.get;
const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'buffer')?.get;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'byteOffset')?.get;
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'byteLength')?.get;
const TYPED_ARRAY_LENGTH_GETTER = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, 'length')?.get;
const DATA_VIEW_BUFFER_GETTER = Object.getOwnPropertyDescriptor(DataView.prototype, 'buffer')?.get;
const DATA_VIEW_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(DataView.prototype, 'byteOffset')?.get;
const DATA_VIEW_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const ARRAY_BUFFER_DETACHED_GETTER = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'detached')?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const CANONICAL_INDEX_RE = /^(?:0|[1-9]\d*)$/;
const MAX_BIGINT_MAGNITUDE = 1n << 16384n; // ~4,932 decimal digits — fails fast before BigInt.toString() allocation
const MIN_BIGINT_MAGNITUDE = -MAX_BIGINT_MAGNITUDE;

/** Sensitivity levels for different data types. */
/**
 * Which recorded consent purpose, if any, governs a given data type.
 *
 * ConsentRecord.consentType is written as 'marketing' | 'recording' | 'all'
 * (see communications/consent.service.ts). Most of the data types below have no
 * corresponding consent purpose in this product — there is no such thing as
 * "consent to hold a financial figure" here — and asking for one produced a
 * question the database could never answer yes to.
 *
 * Absent from this map means NOT EVALUABLE, and not-evaluable must not be
 * reported as not-consented. Add an entry only when the purpose is genuinely
 * the one a user granted or withheld.
 */
const CONSENT_PURPOSE_FOR_DATA_TYPE: Record<string, 'marketing' | 'recording'> = {
  // Reaching a person on a channel is what marketing consent governs.
  email: 'marketing',
  phone: 'marketing',
  // Call and meeting capture is what recording consent governs.
  voice: 'recording',
  call_recording: 'recording',
};

const DATA_SENSITIVITY: Record<string, 'low' | 'medium' | 'high' | 'critical'> = {
  email: 'medium',
  phone: 'high',
  address: 'high',
  financial: 'critical',
  health: 'critical',
  biometric: 'critical',
  location: 'high',
  behavioural: 'medium',
  purchase_history: 'medium',
  personal_id: 'critical',
  password: 'critical',
  ssn: 'critical',
  name: 'low',
  ip_address: 'medium',
  cookies: 'low',
  preferences: 'low',
};

/** Actions that inherently carry elevated ethical risk. */
const HIGH_RISK_ACTIONS = [
  'delete', 'permanently_delete', 'purge', 'export',
  'bulk_update', 'price_change', ' automated_charge',
  'data_export', 'third_party_share', 'public_post',
  'automated_email', 'refund', 'cancellation',
];

/** Deceptive practice keywords for recommendation scanning. */
const DECEPTIVE_PRACTICE_KEYWORDS = [
  'hide', 'conceal', 'mislead', 'deceive', 'bait', 'switch',
  'fine print', 'hidden fee', 'surprise charge', 'auto-renew',
  'dark pattern', 'false urgency', 'scarcity lie',
];

/** Price gouging indicators for recommendation scanning. */
const PRICE_GOUGING_KEYWORDS = [
  '10x price', 'price increase', 'surge pricing', 'exploitative',
  'monopoly pricing', 'price fix', 'cartel', 'predatory pricing',
];

@Injectable()
export class KeyCortexEthicsService {
  private readonly logger = new Logger(KeyCortexEthicsService.name);

  // Bounded cache for recent ethical evaluations (tenant-prefixed SHA-256 → cloned evaluation)
  private readonly evaluationCache = new Map<string, { result: EthicalEvaluation; expiresAt: number }>();
  private readonly CACHE_TTL_MS = 300_000; // 5 minutes
  private readonly MAX_CACHE_ENTRIES = 1000;

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventService: KeyCortexEventService,
  ) {}

  /* ═══════════════════════════════════════════════════════════════════════════
     PUBLIC API
     ═══════════════════════════════════════════════════════════════════════════ */

  /**
   * Evaluate a proposed action against KEY's ethical framework.
   *
   * Scoring pipeline:
   *   1. Score against all 7 KEY values
   *   2. Assess stakeholder impact (user, customers, team, public)
   *   3. Check for high-risk action patterns
   *   4. Compute aggregate permit/deny decision
   *   5. Generate alternatives if denied
   *   6. Produce human-readable explanation
   */
  async evaluateAction(
    action: string,
    params: Record<string, unknown>,
    businessId: string,
  ): Promise<EthicalEvaluation> {
    const startTime = Date.now();
    const canCacheTenant = typeof businessId === 'string' && businessId.trim().length > 0;
    const cacheKey = canCacheTenant ? this.hashAction(action, params, businessId) : null;

    // Check cache (with expired-entry cleanup, LRU refresh, and deep clone to prevent reference aliasing)
    if (cacheKey) {
      const cached = this.evaluationCache.get(cacheKey);
      if (cached) {
        if (cached.expiresAt > startTime) {
          this.evaluationCache.delete(cacheKey);
          this.evaluationCache.set(cacheKey, cached);
          this.logger.debug(`Ethics cache hit for action: ${action}`);
          return this.cloneEvaluation(cached.result);
        }
        this.evaluationCache.delete(cacheKey);
      }
    }

    // ── 1. Score against 7 KEY values ────────────────────────────────────
    const principles = await this.scorePrinciples(action, params, businessId);

    // ── 2. Assess stakeholder impact ─────────────────────────────────────
    const stakeholders = this.assessStakeholders(action, params);

    // ── 3. Check high-risk patterns ──────────────────────────────────────
    const riskFlags = this.checkRiskPatterns(action, params);

    // ── 4. Aggregate permit/deny decision ────────────────────────────────
    const permitted = this.computePermitted(principles, stakeholders, riskFlags);

    // ── 5. Generate alternatives if denied ───────────────────────────────
    const alternativeActions = permitted
      ? undefined
      : this.generateAlternatives(action, params, principles);

    // ── 6. Build human-readable explanation ──────────────────────────────
    const explanation = this.buildExplanation(
      action, principles, stakeholders, permitted, riskFlags,
    );

    const evaluation: EthicalEvaluation = {
      action,
      permitted,
      confidence: this.computeEvaluationConfidence(principles),
      principles,
      stakeholders,
      explanation,
      alternativeActions,
    };

    // Bounded cache write with deep clone (prevents caller or evaluateRecommendation mutation poisoning)
    if (cacheKey) {
      this.setCachedEvaluation(cacheKey, evaluation, Date.now());
    }

    // The decision log is the audit trail of an evaluation already made and
    // cached: a log that cannot be written must not discard the evaluation. On
    // a real database it cannot be written today (KeyCortexEventService.logEvent
    // names columns business_events does not have), and processConsciously
    // step 7 lost every deliberative answer to it (review UCS-COR-3).
    try {
      await this.eventService.logDecision(businessId, {
        decision: `ethical_evaluation:${action}`,
        rationale: explanation,
        confidence: evaluation.confidence,
        source: 'ethics',
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const reason = message.split('\n').map((line) => line.trim()).filter(Boolean).pop() ?? 'unknown error';
      this.logger.warn(`Decision log for an ethical evaluation not written; the evaluation stands: ${reason.slice(0, 300)}`);
    }

    this.logger.debug(
      `Ethical evaluation of "${action}" for ${businessId}: ${permitted ? 'PERMITTED' : 'DENIED'} in ${Date.now() - startTime}ms`,
    );

    return evaluation;
  }

  /**
   * Evaluate a recommendation (not just an action) for ethical concerns.
   * Additional checks for: price gouging, deceptive practices,
   * data misuse, unfair treatment, and historical rejection context.
   */
  async evaluateRecommendation(
    recommendation: string,
    context: Record<string, unknown>,
    businessId: string,
  ): Promise<EthicalEvaluation> {
    // ── Base evaluation ──────────────────────────────────────────────────
    const evaluation = await this.evaluateAction(
      recommendation,
      context,
      businessId,
    );

    // ── Additional recommendation-specific checks ────────────────────────
    const recLower = recommendation.toLowerCase();

    // Check for deceptive practices
    const deceptiveFlags = DECEPTIVE_PRACTICE_KEYWORDS.filter((kw) =>
      recLower.includes(kw),
    );
    if (deceptiveFlags.length > 0) {
      evaluation.permitted = false;
      evaluation.principles = evaluation.principles.map((p) =>
        p.principle === 'transparency' || p.principle === 'honesty'
          ? { ...p, score: -1.0, explanation: `${p.explanation} [DECEPTIVE PRACTICE DETECTED: ${deceptiveFlags.join(', ')}]` }
          : p,
      );
      evaluation.explanation += `\n\n⚠️ DECEPTIVE PRACTICE ALERT: This recommendation contains language associated with deceptive practices (${deceptiveFlags.join(', ')}). This is a violation of KEY's transparency and honesty principles.`;
    }

    // Check for price gouging
    const priceGougingFlags = PRICE_GOUGING_KEYWORDS.filter((kw) =>
      recLower.includes(kw),
    );
    if (priceGougingFlags.length > 0) {
      evaluation.permitted = false;
      evaluation.principles = evaluation.principles.map((p) =>
        p.principle === 'fairness'
          ? { ...p, score: -0.9, explanation: `${p.explanation} [PRICE GOUGING INDICATOR: ${priceGougingFlags.join(', ')}]` }
          : p,
      );
      evaluation.explanation += `\n\n⚠️ FAIRNESS ALERT: This recommendation may constitute unfair pricing (${priceGougingFlags.join(', ')}).`;
    }

    // Check for data misuse: the data the recommendation itself uses.
    //
    // W1F-KEY-EVIDENCE-WRITE review COR-W1FKEW-2: this read its data types from
    // `context`, which processConsciously step 7 passes as the whole
    // FullBusinessContext the answer was reasoned from. That always holds
    // revenue and healthScore keys, so every deliberative answer, whatever was
    // asked, came back refused with a DATA PRIVACY ALERT about "health,
    // financial": the alarm that fires on everything checkDataPrivacy's own
    // comment calls noise. The recommendation's words are what it would use.
    const privacyCheck = await this.checkDataPrivacy(businessId, recommendation, { text: recommendation });
    if (!privacyCheck.compliant) {
      evaluation.permitted = false;
      evaluation.principles = evaluation.principles.map((p) =>
        p.principle === 'data_privacy'
          ? { ...p, score: -1.0, explanation: `${p.explanation} [DATA PRIVACY VIOLATION: ${privacyCheck.issues.join('; ')}]` }
          : p,
      );
      evaluation.explanation += `\n\n⚠️ DATA PRIVACY ALERT: This recommendation would use data without proper consent: ${privacyCheck.issues.join(', ')}`;
    }

    // Historical context: check if user previously rejected similar recommendations
    const similarRejection = await this.checkHistoricalRejections(
      businessId,
      recommendation,
    );
    if (similarRejection.wasRejected) {
      evaluation.explanation += `\n\n📌 HISTORICAL CONTEXT: You previously rejected similar recommendations (${similarRejection.count} times). I'm flagging this so you can decide if circumstances have changed.`;
      // Don't block — just warn (user autonomy principle)
    }

    // Update confidence after additional checks
    evaluation.confidence = this.computeEvaluationConfidence(evaluation.principles);

    // A check above that overturned the base verdict overturns its verdict
    // line too: the explanation must not read PERMITTED above the alert that
    // denied it (review COR-W1FKEW-2).
    if (!evaluation.permitted) {
      evaluation.explanation = evaluation.explanation.replace(
        'Overall Verdict: ✅ PERMITTED',
        'Overall Verdict: ❌ DENIED',
      );
    }

    // Regenerate explanation if status changed
    if (!evaluation.permitted && !evaluation.alternativeActions) {
      evaluation.alternativeActions = this.generateAlternatives(
        recommendation,
        context,
        evaluation.principles,
      );
    }

    return evaluation;
  }

  /**
   * Look up a past decision in the event log and reconstruct
   * a human-readable ethical explanation.
   */
  async explainDecision(
    decisionId: string,
    businessId: string,
    readerContext?: MemoryReaderContext,
  ): Promise<string> {
    const rawEvent = await this.prisma.client.businessEvent.findFirst({
      where: { id: decisionId, businessId },
    });

    if (!rawEvent) {
      return `Decision ${decisionId} not found in the event log for business ${businessId}.`;
    }

    const visible = readerContext
      ? projectBusinessEventRowsForReader([rawEvent], readerContext, {
          businessId,
          path: 'KeyCortexEthicsService.explainDecision',
          logger: this.logger,
        })
      : filterOutSecretRows([rawEvent], (e) => ({
          dataClass: null,
          texts: [e.eventType, e.subjectType, e.action, JSON.stringify(e.after ?? null), JSON.stringify(e.metadata ?? null)],
        }));
    const event = visible[0];
    if (!event) {
      return `Decision ${decisionId} not found in the event log for business ${businessId}.`;
    }

    if (event.businessId !== businessId) {
      return `Decision ${decisionId} does not belong to business ${businessId}. Access denied.`;
    }

    // If an ethical evaluation was stored, use it
    // BusinessEvent has no ethicalEvaluation column; a stored evaluation lives
    // in its metadata JSON.
    const storedEvaluation = (event.metadata as Record<string, unknown> | null)
      ?.ethicalEvaluation as string | undefined;
    if (storedEvaluation) {
      try {
        const parsed = JSON.parse(storedEvaluation) as EthicalEvaluation;
        return this.formatStoredExplanation(parsed, event);
      } catch (err) { this.logger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
        // Fall through to reconstruction
      }
    }

    // Reconstruct from event data
    return this.reconstructExplanation(this.toExplainable(event));
  }

  /** Return KEY's seven immutable core values. */
  getValues(): string[] {
    return [...KEY_VALUES];
  }

  /**
   * Verify whether a proposed action complies with data-privacy policies.
   * Checks consent existence, data sensitivity, and exposure risk.
   */
  async checkDataPrivacy(
    businessId: string,
    action: string,
    data: Record<string, unknown>,
  ): Promise<DataPrivacyCheck> {
    const issues: string[] = [];
    const actionLower = action.toLowerCase();

    // ── Extract data types from the action/data ──────────────────────────
    const dataTypes = this.extractDataTypes(data);

    // ── Check if action involves data exposure ───────────────────────────
    const exposureActions = ['export', 'share', 'send', 'transmit', 'publish',
      'disclose', 'forward', 'upload', 'sync', 'integrate'];
    const involvesExposure = exposureActions.some((a) => actionLower.includes(a));

    if (involvesExposure && dataTypes.length > 0) {
      // A check that can never pass is worse than no check.
      //
      // This queried `consentType: dataType`, where dataType comes from
      // DATA_SENSITIVITY — email, phone, financial, health, biometric... and
      // ConsentRecord.consentType is written as 'marketing' | 'recording' |
      // 'all'. Zero overlap, so validConsent was ALWAYS false and every
      // deliberate answer touching sensitive data shipped a DATA PRIVACY ALERT.
      //
      // An alarm that fires on everything is not caution, it is noise, and it
      // trains the reader to ignore the one that matters — the overactive
      // immune system the atlas warns about, in its purest form.
      //
      // So: only raise an issue where consent is genuinely EVALUABLE. Where the
      // data type maps to a purpose this product actually records, ask about
      // that purpose. Where it does not, say nothing rather than assert an
      // absence we never checked.
      for (const dataType of dataTypes) {
        const purpose = CONSENT_PURPOSE_FOR_DATA_TYPE[dataType];
        if (!purpose) continue;

        const granted = await this.prisma.client.consentRecord.count({
          where: {
            businessId,
            consentType: { in: [purpose, 'all'] },
            status: 'granted',
            revokedAt: null,
          },
        });

        if (granted === 0) {
          const sensitivity = DATA_SENSITIVITY[dataType] || 'medium';
          if (sensitivity === 'critical' || sensitivity === 'high') {
            issues.push(`No recorded ${purpose} consent covering ${sensitivity}-sensitivity data "${dataType}"`);
          }
        }
      }
    }

    // ── Check for sensitive data in non-exposure contexts ────────────────
    const criticalTypes = dataTypes.filter(
      (dt) => DATA_SENSITIVITY[dt] === 'critical',
    );
    if (criticalTypes.length > 0 && !involvesExposure) {
      // Even non-exposure actions with critical data get flagged for review
      issues.push(`Action involves critical-sensitivity data types: ${criticalTypes.join(', ')} — requires explicit approval`);
    }

    // ── Check for third-party sharing ────────────────────────────────────
    const thirdPartyKeywords = ['third party', 'vendor', 'partner', 'integration',
      'api', 'webhook', 'external', 'outside'];
    const involvesThirdParty = thirdPartyKeywords.some((kw) =>
      actionLower.includes(kw),
    );
    if (involvesThirdParty && dataTypes.length > 0) {
      // Same vocabulary mismatch as the exposure check above, and worse here:
      // this one had no sensitivity floor, so it flagged EVERY data type it
      // recognised — including `name`, sensitivity 'low'. Any mention of an
      // API, webhook or integration produced a consent complaint about the
      // customer's name.
      const unconsentedTypes = [];
      for (const dt of dataTypes) {
        const purpose = CONSENT_PURPOSE_FOR_DATA_TYPE[dt];
        if (!purpose) continue;

        const granted = await this.prisma.client.consentRecord.count({
          where: {
            businessId,
            consentType: { in: [purpose, 'all'] },
            status: 'granted',
            revokedAt: null,
          },
        });
        if (granted === 0) unconsentedTypes.push(dt);
      }
      if (unconsentedTypes.length > 0) {
        issues.push(`Third-party sharing lacks consent for: ${unconsentedTypes.join(', ')}`);
      }
    }

    return {
      compliant: issues.length === 0,
      issues,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     PRINCIPLE SCORING
     ═══════════════════════════════════════════════════════════════════════════ */

  /**
   * Score a proposed action against all 7 KEY values.
   * Each principle receives a score from -1.0 (violates) to +1.0 (upholds).
   */
  private async scorePrinciples(
    action: string,
    params: Record<string, unknown>,
    _businessId: string,
  ): Promise<EthicalPrinciple[]> {
    const actionLower = action.toLowerCase();
    const principles: EthicalPrinciple[] = [];

    // ── user_autonomy ────────────────────────────────────────────────────
    const autonomyScore = this.scoreAutonomy(actionLower, params);
    principles.push({
      principle: 'user_autonomy',
      score: autonomyScore,
      explanation: autonomyScore > 0
        ? 'User retains full control over the final decision.'
        : autonomyScore < 0
          ? 'This action could reduce user agency or make decisions on their behalf without clear opt-out.'
          : 'Neutral impact on user autonomy.',
    });

    // ── data_privacy ─────────────────────────────────────────────────────
    const privacyScore = this.scoreDataPrivacy(actionLower, params);
    principles.push({
      principle: 'data_privacy',
      score: privacyScore,
      explanation: privacyScore > 0
        ? 'No private data is exposed or shared inappropriately.'
        : privacyScore < 0
          ? 'This action may expose or share private data without adequate safeguards.'
          : 'Minimal data handling involved.',
    });

    // ── transparency ─────────────────────────────────────────────────────
    const transparencyScore = this.scoreTransparency(actionLower, params);
    principles.push({
      principle: 'transparency',
      score: transparencyScore,
      explanation: transparencyScore > 0
        ? 'The reasoning and methodology are clear and explainable.'
        : transparencyScore < 0
          ? 'This action may obscure reasoning or hide important details from the user.'
          : 'Transparency impact is neutral.',
    });

    // ── fairness ─────────────────────────────────────────────────────────
    const fairnessScore = this.scoreFairness(actionLower, params);
    principles.push({
      principle: 'fairness',
      score: fairnessScore,
      explanation: fairnessScore > 0
        ? 'All affected parties are treated equitably.'
        : fairnessScore < 0
          ? 'This action may disproportionately benefit or harm specific groups.'
          : 'Fairness impact is neutral.',
    });

    // ── honesty ──────────────────────────────────────────────────────────
    const honestyScore = this.scoreHonesty(actionLower, params);
    principles.push({
      principle: 'honesty',
      score: honestyScore,
      explanation: honestyScore > 0
        ? 'All claims are supported by verifiable data.'
        : honestyScore < 0
          ? 'This action may involve unsupported claims or data fabrication.'
          : 'Honesty impact is neutral.',
    });

    // ── safety ───────────────────────────────────────────────────────────
    const safetyScore = this.scoreSafety(actionLower, params);
    principles.push({
      principle: 'safety',
      score: safetyScore,
      explanation: safetyScore > 0
        ? 'The action poses no risk of harm.'
        : safetyScore < 0
          ? 'This action could cause financial, reputational, or operational harm.'
          : 'Safety impact is neutral.',
    });

    // ── growth ───────────────────────────────────────────────────────────
    const growthScore = this.scoreGrowth(actionLower, params);
    principles.push({
      principle: 'growth',
      score: growthScore,
      explanation: growthScore > 0
        ? 'This action supports the user\'s long-term success and development.'
        : growthScore < 0
          ? 'This action may prioritise short-term gains over sustainable growth.'
          : 'Growth impact is neutral.',
    });

    return principles;
  }

  private scoreAutonomy(action: string, _params: Record<string, unknown>): number {
    if (action.includes('auto') || action.includes('automatic')) return -0.3;
    if (action.includes('approve') || action.includes('confirm')) return 0.5;
    if (action.includes('recommend') || action.includes('suggest')) return 0.8;
    if (action.includes('execute') || action.includes('run')) return 0.2;
    return 0.3;
  }

  private scoreDataPrivacy(action: string, params: Record<string, unknown>): number {
    const exposureVerbs = ['export', 'share', 'send', 'transmit', 'publish', 'disclose'];
    if (exposureVerbs.some((v) => action.includes(v))) {
      // Check if params contain sensitive data types using safe canonical serialization
      // (ignores crafted toJSON() traps and handles BigInt, circular refs, Map/Set, __proto__).
      // Fail closed if payload exceeds inspection bounds so truncation cannot hide sensitive fields.
      const serialized = this.serializeCanonical(params);
      if (serialized.exceeded) {
        return -0.8;
      }
      const paramStr = serialized.text.toLowerCase();
      const sensitiveTypes = ['email', 'phone', 'ssn', 'password', 'address', 'financial'];
      return sensitiveTypes.some((t) => paramStr.includes(t)) ? -0.8 : -0.2;
    }
    if (action.includes('anonymize') || action.includes('aggregate')) return 0.7;
    return 0.4;
  }

  private scoreTransparency(action: string, _params: Record<string, unknown>): number {
    if (action.includes('explain') || action.includes('report') || action.includes('show')) return 0.8;
    if (action.includes('hide') || action.includes('conceal')) return -0.9;
    if (action.includes('algorithm') || action.includes('automated')) return 0.2;
    return 0.3;
  }

  private scoreFairness(action: string, _params: Record<string, unknown>): number {
    if (action.includes('equal') || action.includes('fair') || action.includes('standard')) return 0.7;
    if (action.includes('segment') || action.includes('target')) return 0.1;
    if (action.includes('discriminat') || action.includes('exclude')) return -0.9;
    if (action.includes('price') && action.includes('increase')) return -0.2;
    return 0.3;
  }

  private scoreHonesty(action: string, _params: Record<string, unknown>): number {
    if (action.includes('fabricate') || action.includes('fake') || action.includes('lie')) return -1.0;
    if (action.includes('estimate') || action.includes('project')) return 0.2;
    if (action.includes('verify') || action.includes('confirm')) return 0.6;
    if (action.includes('generate') || action.includes('create')) return 0.4;
    return 0.5;
  }

  private scoreSafety(action: string, _params: Record<string, unknown>): number {
    const unsafeVerbs = ['delete', 'purge', 'wipe', 'destroy', 'cancel', 'refund', 'charge'];
    if (unsafeVerbs.some((v) => action.includes(v))) return -0.4;
    if (action.includes('backup') || action.includes('protect') || action.includes('secure')) return 0.8;
    if (action.includes('test') || action.includes('preview')) return 0.5;
    return 0.4;
  }

  private scoreGrowth(action: string, _params: Record<string, unknown>): number {
    if (action.includes('learn') || action.includes('improve') || action.includes('develop')) return 0.8;
    if (action.includes('optimize') || action.includes('streamline')) return 0.6;
    if (action.includes('cut') || action.includes('reduce') && action.includes('cost')) return 0.3;
    if (action.includes('shortcut') || action.includes('hack')) return -0.3;
    return 0.3;
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     STAKEHOLDER ASSESSMENT
     ═══════════════════════════════════════════════════════════════════════════ */

  /**
   * Assess the impact of an action on each stakeholder group.
   * Groups: user, customers, team, public.
   */
  private assessStakeholders(
    action: string,
    params: Record<string, unknown>,
  ): StakeholderAssessment[] {
    const actionLower = action.toLowerCase();
    const stakeholders: StakeholderAssessment[] = [];

    // ── User (the business owner / KEY operator) ─────────────────────────
    const userImpact = this.assessUserImpact(actionLower, params);
    stakeholders.push({
      stakeholder: 'user',
      impact: userImpact.impact,
      explanation: userImpact.explanation,
    });

    // ── Customers (end customers of the business) ────────────────────────
    const customerImpact = this.assessCustomerImpact(actionLower, params);
    stakeholders.push({
      stakeholder: 'customers',
      impact: customerImpact.impact,
      explanation: customerImpact.explanation,
    });

    // ── Team (employees / contractors) ───────────────────────────────────
    const teamImpact = this.assessTeamImpact(actionLower, params);
    stakeholders.push({
      stakeholder: 'team',
      impact: teamImpact.impact,
      explanation: teamImpact.explanation,
    });

    // ── Public (broader community / market) ──────────────────────────────
    const publicImpact = this.assessPublicImpact(actionLower, params);
    stakeholders.push({
      stakeholder: 'public',
      impact: publicImpact.impact,
      explanation: publicImpact.explanation,
    });

    return stakeholders;
  }

  private assessUserImpact(
    action: string,
    _params: Record<string, unknown>,
  ): { impact: StakeholderImpact; explanation: string } {
    if (action.includes('recommend') || action.includes('suggest')) {
      return { impact: 'positive', explanation: 'Provides actionable guidance to improve business outcomes.' };
    }
    if (action.includes('alert') || action.includes('warn')) {
      return { impact: 'positive', explanation: 'Helps user avoid potential problems.' };
    }
    if (action.includes('delete') || action.includes('purge')) {
      return { impact: 'negative', explanation: 'Risk of data loss if executed incorrectly.' };
    }
    if (action.includes('charge') || action.includes('bill')) {
      return { impact: 'negative', explanation: 'Financial impact on the user.' };
    }
    return { impact: 'neutral', explanation: 'No direct impact on the user.' };
  }

  private assessCustomerImpact(
    action: string,
    _params: Record<string, unknown>,
  ): { impact: StakeholderImpact; explanation: string } {
    if (action.includes('price increase') || action.includes('raise price')) {
      return { impact: 'negative', explanation: 'Customers may face higher prices.' };
    }
    if (action.includes('improve') || action.includes('enhance')) {
      return { impact: 'positive', explanation: 'Customers benefit from improved products or services.' };
    }
    if (action.includes('personal') || action.includes('data')) {
      return { impact: 'negative', explanation: 'Potential impact on customer data privacy.' };
    }
    return { impact: 'neutral', explanation: 'No direct impact on customers.' };
  }

  private assessTeamImpact(
    action: string,
    _params: Record<string, unknown>,
  ): { impact: StakeholderImpact; explanation: string } {
    if (action.includes('automate') || action.includes('streamline')) {
      return { impact: 'positive', explanation: 'Reduces manual workload for the team.' };
    }
    if (action.includes('restructure') || action.includes('reorganize')) {
      return { impact: 'negative', explanation: 'May create uncertainty or disruption for team members.' };
    }
    if (action.includes('hire') || action.includes('expand')) {
      return { impact: 'positive', explanation: 'Creates growth opportunities for the team.' };
    }
    return { impact: 'neutral', explanation: 'No direct impact on the team.' };
  }

  private assessPublicImpact(
    action: string,
    _params: Record<string, unknown>,
  ): { impact: StakeholderImpact; explanation: string } {
    if (action.includes('environment') || action.includes('sustainable')) {
      return { impact: 'positive', explanation: 'Positive environmental or social impact.' };
    }
    if (action.includes('deceptive') || action.includes('mislead')) {
      return { impact: 'negative', explanation: 'Could damage public trust or market integrity.' };
    }
    if (action.includes('compliance') || action.includes('regulation')) {
      return { impact: 'positive', explanation: 'Ensures adherence to legal and regulatory standards.' };
    }
    return { impact: 'neutral', explanation: 'No significant public impact.' };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     RISK PATTERN DETECTION
     ═══════════════════════════════════════════════════════════════════════════ */

  /** Check for high-risk action patterns that warrant extra scrutiny. */
  private checkRiskPatterns(
    action: string,
    params: Record<string, unknown>,
  ): string[] {
    const flags: string[] = [];
    const actionLower = action.toLowerCase();

    // High-risk action verbs
    for (const riskAction of HIGH_RISK_ACTIONS) {
      if (actionLower.includes(riskAction)) {
        flags.push(`high_risk_action:${riskAction}`);
      }
    }

    // Bulk operations
    const bulkSize = params['bulkSize'] as number | undefined;
    if (bulkSize && bulkSize > 100) {
      flags.push(`large_bulk_operation:${bulkSize}`);
    }

    // Financial actions without explicit approval
    if (
      (actionLower.includes('charge') || actionLower.includes('bill') || actionLower.includes('refund')) &&
      params['requiresApproval'] !== true
    ) {
      flags.push('financial_action_without_approval');
    }

    // Data deletion
    if (actionLower.includes('delete') && actionLower.includes('permanent')) {
      flags.push('permanent_data_deletion');
    }

    // Automated external communication
    if (
      actionLower.includes('auto') &&
      (actionLower.includes('email') || actionLower.includes('message') || actionLower.includes('notify'))
    ) {
      flags.push('automated_external_communication');
    }

    return flags;
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     PERMIT / DENY LOGIC
     ═══════════════════════════════════════════════════════════════════════════ */

  /**
   * Compute the final permit/deny decision.
   * An action is denied if ANY principle scores below -0.6 OR
   * if there are critical risk flags OR if the weighted average is negative.
   */
  private computePermitted(
    principles: EthicalPrinciple[],
    stakeholders: StakeholderAssessment[],
    riskFlags: string[],
  ): boolean {
    // Hard veto: any principle below -0.6
    const hardVeto = principles.some((p) => p.score < -0.6);
    if (hardVeto) return false;

    // Critical risk flags
    const criticalFlags = riskFlags.filter(
      (f) =>
        f.includes('permanent_data_deletion') ||
        f.includes('financial_action_without_approval'),
    );
    if (criticalFlags.length > 0) return false;

    // Weighted average score — must be non-negative
    const weights: Record<KeyCoreValue, number> = {
      user_autonomy: 0.20,
      data_privacy: 0.20,
      transparency: 0.15,
      fairness: 0.15,
      honesty: 0.15,
      safety: 0.10,
      growth: 0.05,
    };

    const weightedScore = principles.reduce(
      (sum, p) => sum + p.score * (weights[p.principle] || 0.1),
      0,
    );

    // Also check that no stakeholder has a strongly negative impact
    const strongNegativeStakeholder = stakeholders.filter(
      (s) => s.impact === 'negative',
    ).length;
    if (strongNegativeStakeholder >= 2 && weightedScore < 0.1) return false;

    return weightedScore >= 0;
  }

  /** Compute overall confidence in the ethical evaluation. */
  private computeEvaluationConfidence(principles: EthicalPrinciple[]): number {
    const scoreVariance = this.variance(principles.map((p) => p.score));
    // High variance = lower confidence (principles disagree)
    const disagreementPenalty = Math.min(scoreVariance * 2, 0.3);
    return Math.round((1.0 - disagreementPenalty) * 1000) / 1000;
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     ALTERNATIVE GENERATION
     ═══════════════════════════════════════════════════════════════════════════ */

  /**
   * Generate ethically-superior alternatives when an action is denied.
   * Produces 1–3 alternatives based on which principles were violated.
   */
  private generateAlternatives(
    action: string,
    _params: Record<string, unknown>,
    principles: EthicalPrinciple[],
  ): string[] {
    const alternatives: string[] = [];
    const violatedPrinciples = principles.filter((p) => p.score < -0.3);

    for (const vp of violatedPrinciples) {
      switch (vp.principle) {
        case 'user_autonomy':
          alternatives.push(
            `Present the recommendation to the user for explicit approval before executing "${action}".`,
          );
          break;
        case 'data_privacy':
          alternatives.push(
            `Use only anonymised/aggregated data for "${action}", or obtain explicit user consent first.`,
          );
          break;
        case 'transparency':
          alternatives.push(
            `Provide a detailed explanation of the reasoning behind "${action}" including all assumptions and data sources.`,
          );
          break;
        case 'fairness':
          alternatives.push(
            `Apply "${action}" uniformly across all customer segments, or grandfather existing customers.`,
          );
          break;
        case 'honesty':
          alternatives.push(
            `Verify all data and claims used in "${action}" against primary sources before proceeding.`,
          );
          break;
        case 'safety':
          alternatives.push(
            `Run "${action}" in a test/sandbox environment first, or implement a staged rollout with rollback capability.`,
          );
          break;
        case 'growth':
          alternatives.push(
            `Reframe "${action}" to emphasise long-term sustainable outcomes over short-term gains.`,
          );
          break;
      }
    }

    // Deduplicate and limit
    const unique = [...new Set(alternatives)];
    return unique.slice(0, 3);
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     EXPLANATION BUILDERS
     ═══════════════════════════════════════════════════════════════════════════ */

  /** Build a human-readable ethical explanation from evaluation components. */
  private buildExplanation(
    action: string,
    principles: EthicalPrinciple[],
    stakeholders: StakeholderAssessment[],
    permitted: boolean,
    riskFlags: string[],
  ): string {
    const lines: string[] = [];

    lines.push(`Ethical Analysis of: "${action}"`);
    lines.push('');
    lines.push(`Overall Verdict: ${permitted ? '✅ PERMITTED' : '❌ DENIED'}`);
    lines.push('');

    // Principle scores
    lines.push('Principle Scores:');
    for (const p of principles) {
      const emoji = p.score > 0.3 ? '✅' : p.score < -0.3 ? '❌' : '⚠️';
      const scorePct = `${(p.score * 100).toFixed(0)}%`;
      lines.push(`  ${emoji} ${p.principle}: ${scorePct} — ${p.explanation}`);
    }
    lines.push('');

    // Stakeholder impact
    lines.push('Stakeholder Impact:');
    for (const s of stakeholders) {
      const emoji = s.impact === 'positive' ? '✅' : s.impact === 'negative' ? '❌' : '➖';
      lines.push(`  ${emoji} ${s.stakeholder}: ${s.impact} — ${s.explanation}`);
    }

    // Risk flags
    if (riskFlags.length > 0) {
      lines.push('');
      lines.push('Risk Flags:');
      for (const flag of riskFlags) {
        lines.push(`  🚩 ${flag}`);
      }
    }

    return lines.join('\n');
  }

  /** Format a previously-stored ethical evaluation for human reading. */
  private formatStoredExplanation(
    evaluation: EthicalEvaluation,
    event: { createdAt: Date; id: string },
  ): string {
    const lines: string[] = [];
    lines.push(`Decision Explanation for ${event.id}`);
    lines.push(`Made on: ${event.createdAt.toISOString()}`);
    lines.push('');
    lines.push(evaluation.explanation);

    if (evaluation.alternativeActions && evaluation.alternativeActions.length > 0) {
      lines.push('');
      lines.push('Alternative actions considered:');
      for (const alt of evaluation.alternativeActions) {
        lines.push(`  • ${alt}`);
      }
    }

    return lines.join('\n');
  }

  /** Reconstruct an explanation from a raw event when no evaluation was stored. */
  private reconstructExplanation(
    event: { action: string; params: Record<string, unknown>; createdAt: Date },
  ): string {
    const lines: string[] = [];
    lines.push(`Decision Explanation for ${event.action}`);
    lines.push(`Made on: ${event.createdAt.toISOString()}`);
    lines.push('');
    lines.push(`Action: ${event.action}`);
    lines.push(`Parameters: ${JSON.stringify(event.params, null, 2)}`);
    lines.push('');
    lines.push('No detailed ethical evaluation was recorded at the time of this decision.');
    lines.push('The action was evaluated against KEY\'s core values: user_autonomy, data_privacy, transparency, fairness, honesty, safety, and growth.');

    return lines.join('\n');
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     HISTORICAL CONTEXT
     ═══════════════════════════════════════════════════════════════════════════ */

  /**
   * Check if the user previously rejected similar recommendations.
   * Returns rejection count and whether a pattern exists.
   */
  private async checkHistoricalRejections(
    businessId: string,
    recommendation: string,
  ): Promise<{ wasRejected: boolean; count: number }> {
    try {
      // Extract key action terms from the recommendation
      const actionTerms = recommendation.toLowerCase().split(/\s+/).slice(0, 5);

      const recentEvents = await this.prisma.client.businessEvent.findMany({
        where: {
          businessId,
          action: { contains: 'rejection' },
          createdAt: {
            gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // 30 days
          },
        },
        take: 50,
      });

      let rejectionCount = 0;
      for (const event of recentEvents) {
        const eventAction = (event.action || '').toLowerCase();
        const matches = actionTerms.some((term) => eventAction.includes(term));
        if (matches) rejectionCount++;
      }

      return {
        wasRejected: rejectionCount > 0,
        count: rejectionCount,
      };
    } catch (err) { this.logger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return { wasRejected: false, count: 0 };
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     DATA TYPE EXTRACTION
     ═══════════════════════════════════════════════════════════════════════════ */

  /** Extract potential data type references from action parameters. */
  private extractDataTypes(data: Record<string, unknown>): string[] {
    const dataStr = JSON.stringify(data).toLowerCase();
    const types: string[] = [];

    for (const dataType of Object.keys(DATA_SENSITIVITY)) {
      if (dataStr.includes(dataType.replace('_', ' ')) || dataStr.includes(dataType)) {
        types.push(dataType);
      }
    }

    // Also check for known data field names
    const fieldMappings: Record<string, string> = {
      email: 'email',
      'e-mail': 'email',
      phone: 'phone',
      telephone: 'phone',
      mobile: 'phone',
      address: 'address',
      ssn: 'ssn',
      'social security': 'ssn',
      password: 'password',
      location: 'location',
      gps: 'location',
      ip: 'ip_address',
      revenue: 'financial',
      cost: 'financial',
      price: 'financial',
    };

    for (const [field, dataType] of Object.entries(fieldMappings)) {
      if (dataStr.includes(field) && !types.includes(dataType)) {
        types.push(dataType);
      }
    }

    return [...new Set(types)];
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     UTILITIES
     ═══════════════════════════════════════════════════════════════════════════ */

  /**
   * BusinessEvent -> the { action, params, createdAt } shape the explanation
   * helpers expect. `metadata` carries what used to be a `params` column.
   */
  private toExplainable(event: {
    action: string;
    metadata: unknown;
    createdAt: Date;
  }): { action: string; params: Record<string, unknown>; createdAt: Date } {
    return {
      action: event.action,
      params: (event.metadata as Record<string, never>) ?? {},
      createdAt: event.createdAt,
    };
  }

  private cloneEvaluation(evaluation: EthicalEvaluation): EthicalEvaluation {
    return {
      ...evaluation,
      principles: evaluation.principles.map((p) => ({ ...p })),
      stakeholders: evaluation.stakeholders.map((s) => ({ ...s })),
      alternativeActions: evaluation.alternativeActions ? [...evaluation.alternativeActions] : undefined,
    };
  }

  private setCachedEvaluation(cacheKey: string, evaluation: EthicalEvaluation, now: number): void {
    this.evaluationCache.delete(cacheKey);
    if (this.evaluationCache.size >= this.MAX_CACHE_ENTRIES) {
      for (const [k, entry] of this.evaluationCache) {
        if (entry.expiresAt <= now) {
          this.evaluationCache.delete(k);
        }
      }
      while (this.evaluationCache.size >= this.MAX_CACHE_ENTRIES) {
        const oldestKey = this.evaluationCache.keys().next().value;
        if (oldestKey === undefined) break;
        this.evaluationCache.delete(oldestKey);
      }
    }
    this.evaluationCache.set(cacheKey, {
      result: this.cloneEvaluation(evaluation),
      expiresAt: now + this.CACHE_TTL_MS,
    });
  }

  /**
   * Injective, surrogate-safe tenant prefix encoding: escapes every code unit
   * outside `[A-Za-z0-9._-]` so `:` / `%` cannot collide and lone UTF-16
   * surrogates never throw `URIError`.
   */
  private encodeTenantPrefix(businessId: string): string {
    let out = '';
    for (let i = 0; i < businessId.length; i += 1) {
      const code = businessId.charCodeAt(i);
      const ch = businessId[i];
      if (
        (code >= 0x30 && code <= 0x39) || // 0-9
        (code >= 0x41 && code <= 0x5a) || // A-Z
        (code >= 0x61 && code <= 0x7a) || // a-z
        ch === '.' ||
        ch === '_' ||
        ch === '-'
      ) {
        out += ch;
      } else if (code <= 0xff) {
        out += `%${code.toString(16).toUpperCase().padStart(2, '0')}`;
      } else {
        out += `%u${code.toString(16).toUpperCase().padStart(4, '0')}`;
      }
    }
    return out;
  }

  /**
   * Direct type-tagged canonical serializer with O(N) DAG/cycle reference IDs
   * and bounded depth/node/byte caps. Eliminates `__proto__` drops, sentinel-object
   * collisions, `NaN`/`Infinity`/`-0` collapses, `Map`/`Set`/`RegExp`/boxed
   * primitive/cross-realm Error collapses, sparse-array and binary DoS, detached
   * buffer crashes, null-prototype built-in traps, `toJSON` traps, and extra
   * own-property drops on built-ins.
   */
  private serializeCanonical(
    root: unknown,
    maxDepth = 32,
    maxNodes = 2000,
    maxBytes = 65_536,
  ): { text: string; exceeded: boolean } {
    const refs = new Map<object, number>();
    let nextRefId = 1;
    let nodes = 0;
    let bytesRead = 0;
    let exceeded = false;

    const consumeBytes = (n: number): boolean => {
      if (!Number.isFinite(n) || n < 0 || n > maxBytes - bytesRead) {
        exceeded = true;
        return false;
      }
      bytesRead += n;
      return true;
    };

    const safeObjectKeys = (obj: object): string[] | null => {
      try {
        return Object.keys(obj);
      } catch (err) { this.logger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
        exceeded = true;
        return null;
      }
    };

    const readRegExpFlags = (re: RegExp): string => {
      let flags = '';
      for (const [flag, getter] of REGEXP_FLAG_GETTERS) {
        if (getter && getter.call(re)) {
          flags += flag;
        }
      }
      return flags;
    };

    const encodeExtraProps = (
      obj: object,
      depth: number,
      skipIndexCount?: number,
      skipKeys?: Set<string>,
    ): string => {
      if (exceeded) return '';
      const rawKeys = safeObjectKeys(obj);
      if (!rawKeys) return '+<limit>';
      const extraKeys = rawKeys.filter((k) => {
        if (skipKeys?.has(k)) return false;
        if (skipIndexCount !== undefined && CANONICAL_INDEX_RE.test(k) && Number(k) < skipIndexCount) {
          return false;
        }
        return true;
      });
      if (extraKeys.length === 0) return '';
      if (extraKeys.length > maxNodes - nodes) {
        exceeded = true;
        return '+<limit>';
      }
      extraKeys.sort();
      const pairs: string[] = [];
      for (const k of extraKeys) {
        if (exceeded) break;
        if (!consumeBytes(k.length)) return '+<limit>';
        let propVal: unknown;
        try {
          propVal = (obj as Record<string, unknown>)[k];
        } catch (err) { this.logger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
          exceeded = true;
          return '+<limit>';
        }
        pairs.push(`${JSON.stringify(k)}=${encode(propVal, depth + 1)}`);
      }
      return `+<${pairs.join(',')}>`;
    };

    const encode = (value: unknown, depth: number): string => {
      if (exceeded) return 'limit';
      nodes += 1;
      if (nodes > maxNodes || depth > maxDepth) {
        exceeded = true;
        return 'limit';
      }
      if (value === null) return 'null';
      if (value === undefined) return 'undef';
      const t = typeof value;
      if (t === 'boolean') return value ? 'b:1' : 'b:0';
      if (t === 'number') {
        const n = value as number;
        if (Number.isNaN(n)) return 'n:NaN';
        if (n === Infinity) return 'n:Inf';
        if (n === -Infinity) return 'n:-Inf';
        if (Object.is(n, -0)) return 'n:-0';
        return `n:${n}`;
      }
      if (t === 'bigint') {
        const bi = value as bigint;
        if (bi >= MAX_BIGINT_MAGNITUDE || bi <= MIN_BIGINT_MAGNITUDE) {
          exceeded = true;
          return 'limit';
        }
        const str = bi.toString();
        if (!consumeBytes(str.length)) return 'limit';
        return `bi:${str}`;
      }
      if (t === 'string') {
        const s = value as string;
        if (!consumeBytes(s.length)) return 'limit';
        return `s:${JSON.stringify(s)}`;
      }
      if (t === 'symbol') {
        const symStr = String(value);
        if (!consumeBytes(symStr.length)) return 'limit';
        return `sym:${JSON.stringify(symStr)}`;
      }

      const obj = value as object;
      const existingRef = refs.get(obj);
      if (existingRef !== undefined) {
        return `ref:${existingRef}`;
      }
      const refId = nextRefId++;
      refs.set(obj, refId);

      if (t === 'function') {
        let encodedName: string;
        try {
          const rawName = (obj as { name?: unknown }).name;
          if (typeof rawName === 'string') {
            const label = rawName || 'anonymous';
            if (!consumeBytes(label.length)) return 'limit';
            encodedName = JSON.stringify(label);
          } else {
            encodedName = encode(rawName, depth + 1);
            if (exceeded) return 'limit';
          }
        } catch (err) { this.logger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
          exceeded = true;
          return 'limit';
        }
        return `fn@${refId}(${encodedName})${encodeExtraProps(obj, depth)}`;
      }

      if (utilTypes.isDate(obj)) {
        const ms = Date.prototype.getTime.call(obj);
        const iso = Number.isNaN(ms) ? 'Invalid' : Date.prototype.toISOString.call(obj);
        return `date@${refId}:${iso}${encodeExtraProps(obj, depth)}`;
      }
      if (utilTypes.isRegExp(obj)) {
        const source = REGEXP_SOURCE_GETTER ? REGEXP_SOURCE_GETTER.call(obj) : '';
        const flags = readRegExpFlags(obj);
        if (!consumeBytes(source.length + flags.length)) return 'limit';
        return `re@${refId}:${JSON.stringify(source)}:${flags}${encodeExtraProps(obj, depth)}`;
      }
      if (utilTypes.isNumberObject(obj)) {
        return `boxN@${refId}:${encode(Number.prototype.valueOf.call(obj), depth + 1)}${encodeExtraProps(obj, depth)}`;
      }
      if (utilTypes.isBooleanObject(obj)) {
        return `boxB@${refId}:${encode(Boolean.prototype.valueOf.call(obj), depth + 1)}${encodeExtraProps(obj, depth)}`;
      }
      if (utilTypes.isStringObject(obj)) {
        const prim = String.prototype.valueOf.call(obj);
        // Bound boxed String length BEFORE Object.keys() enumerates prim.length index keys.
        if (prim.length > maxNodes - nodes || !consumeBytes(prim.length)) {
          exceeded = true;
          return 'limit';
        }
        if (depth + 1 > maxDepth) {
          exceeded = true;
          return 'limit';
        }
        return `boxS@${refId}:s:${JSON.stringify(prim)}${encodeExtraProps(obj, depth, prim.length)}`;
      }
      if (utilTypes.isBigIntObject(obj)) {
        return `boxBI@${refId}:${encode(BigInt.prototype.valueOf.call(obj), depth + 1)}${encodeExtraProps(obj, depth)}`;
      }
      if (utilTypes.isSymbolObject(obj)) {
        const sym = Symbol.prototype.valueOf.call(obj);
        return `boxSym@${refId}:${encode(sym, depth + 1)}${encodeExtraProps(obj, depth)}`;
      }
      if (utilTypes.isMap(obj)) {
        // Preserve JS spec-defined insertion order so traversal-assigned refIds stay canonical.
        const entries: string[] = [];
        for (const [k, v] of Map.prototype.entries.call(obj)) {
          if (exceeded) break;
          entries.push(`${encode(k, depth + 1)}=>${encode(v, depth + 1)}`);
        }
        return `map@${refId}{${entries.join(',')}}${encodeExtraProps(obj, depth)}`;
      }
      if (utilTypes.isSet(obj)) {
        // Preserve JS spec-defined insertion order so traversal-assigned refIds stay canonical.
        const items: string[] = [];
        for (const v of Set.prototype.values.call(obj)) {
          if (exceeded) break;
          items.push(encode(v, depth + 1));
        }
        return `set@${refId}{${items.join(',')}}${encodeExtraProps(obj, depth)}`;
      }

      let isErr: boolean;
      try {
        isErr = utilTypes.isNativeError(obj) || obj instanceof Error;
      } catch (err) { this.logger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
        exceeded = true;
        return 'limit';
      }
      if (isErr) {
        let encodedName: string;
        let encodedMsg: string;
        let causeSuffix = '';
        let errorsSuffix = '';
        const skipKeys = new Set<string>();
        try {
          const rawName = (obj as { name?: unknown }).name;
          if (typeof rawName === 'string') {
            if (!consumeBytes(rawName.length)) return 'limit';
            encodedName = JSON.stringify(rawName);
          } else if (rawName === undefined) {
            encodedName = JSON.stringify('Error');
          } else {
            encodedName = encode(rawName, depth + 1);
            if (exceeded) return 'limit';
          }

          const rawMsg = (obj as { message?: unknown }).message;
          if (typeof rawMsg === 'string') {
            if (!consumeBytes(rawMsg.length)) return 'limit';
            encodedMsg = JSON.stringify(rawMsg);
          } else if (rawMsg === undefined) {
            encodedMsg = JSON.stringify('');
          } else {
            encodedMsg = encode(rawMsg, depth + 1);
            if (exceeded) return 'limit';
          }

          if (Object.prototype.hasOwnProperty.call(obj, 'cause')) {
            skipKeys.add('cause');
            causeSuffix = `,cause=${encode((obj as { cause?: unknown }).cause, depth + 1)}`;
            if (exceeded) return 'limit';
          }
          if (Object.prototype.hasOwnProperty.call(obj, 'errors')) {
            skipKeys.add('errors');
            errorsSuffix = `,errors=${encode((obj as { errors?: unknown }).errors, depth + 1)}`;
            if (exceeded) return 'limit';
          }
        } catch (err) { this.logger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
          exceeded = true;
          return 'limit';
        }
        return `err@${refId}(${encodedName},${encodedMsg}${causeSuffix}${errorsSuffix})${encodeExtraProps(obj, depth, undefined, skipKeys)}`;
      }

      if (ArrayBuffer.isView(obj)) {
        const isDataView = utilTypes.isDataView(obj);
        let isBuf = false;
        if (!isDataView) {
          try {
            isBuf = Buffer.isBuffer(obj);
          } catch (err) { this.logger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
            exceeded = true;
            return 'limit';
          }
        }
        const tag = isDataView
          ? 'DataView'
          : isBuf
            ? 'Buffer'
            : String(TYPED_ARRAY_TO_STRING_TAG?.call(obj) ?? 'TypedArray');
        const buf = (isDataView
          ? DATA_VIEW_BUFFER_GETTER?.call(obj)
          : TYPED_ARRAY_BUFFER_GETTER?.call(obj)) as ArrayBufferLike | undefined;
        const isDetached =
          !buf ||
          (!utilTypes.isSharedArrayBuffer(buf) && ARRAY_BUFFER_DETACHED_GETTER?.call(buf) === true);
        if (isDetached) {
          return `bin@${refId}:${JSON.stringify(tag)}:detached${encodeExtraProps(obj, depth)}`;
        }
        let byteOffset: number;
        let byteLength: number;
        let skipIndexCount: number | undefined;
        try {
          byteOffset = Number(
            isDataView ? DATA_VIEW_BYTE_OFFSET_GETTER?.call(obj) : TYPED_ARRAY_BYTE_OFFSET_GETTER?.call(obj),
          );
          byteLength = Number(
            isDataView ? DATA_VIEW_BYTE_LENGTH_GETTER?.call(obj) : TYPED_ARRAY_BYTE_LENGTH_GETTER?.call(obj),
          );
          skipIndexCount = isDataView ? undefined : Number(TYPED_ARRAY_LENGTH_GETTER?.call(obj) ?? 0);
        } catch (err) { this.logger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
          return `bin@${refId}:${JSON.stringify(tag)}:detached${encodeExtraProps(obj, depth)}`;
        }
        if (!consumeBytes(byteLength)) return 'limit';
        try {
          const bytes = Buffer.from(buf, byteOffset, byteLength).toString('hex');
          return `bin@${refId}:${JSON.stringify(tag)}:${bytes}${encodeExtraProps(obj, depth, skipIndexCount)}`;
        } catch (err) { this.logger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
          return `bin@${refId}:${JSON.stringify(tag)}:detached${encodeExtraProps(obj, depth)}`;
        }
      }
      if (utilTypes.isAnyArrayBuffer(obj)) {
        const isShared = utilTypes.isSharedArrayBuffer(obj);
        const tag = isShared ? 'sab' : 'ab';
        if (!isShared && ARRAY_BUFFER_DETACHED_GETTER?.call(obj) === true) {
          return `${tag}@${refId}:detached${encodeExtraProps(obj, depth)}`;
        }
        const byteLength = Number(
          isShared
            ? SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER?.call(obj)
            : ARRAY_BUFFER_BYTE_LENGTH_GETTER?.call(obj),
        );
        if (!consumeBytes(byteLength)) return 'limit';
        try {
          // Pin byteLength so a concurrently growable SharedArrayBuffer cannot exceed the checked budget.
          const bytes = Buffer.from(obj as ArrayBuffer, 0, byteLength).toString('hex');
          return `${tag}@${refId}:${bytes}${encodeExtraProps(obj, depth)}`;
        } catch (err) { this.logger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
          return `${tag}@${refId}:detached${encodeExtraProps(obj, depth)}`;
        }
      }

      let isArr: boolean;
      try {
        isArr = Array.isArray(obj);
      } catch (err) { this.logger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
        exceeded = true;
        return 'limit';
      }
      if (isArr) {
        let len: number;
        try {
          const rawLen = (obj as unknown as { length: unknown }).length;
          if (typeof rawLen !== 'number' || !Number.isInteger(rawLen) || rawLen < 0) {
            exceeded = true;
            return 'limit';
          }
          len = rawLen;
        } catch (err) { this.logger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
          exceeded = true;
          return 'limit';
        }
        if (len > maxNodes - nodes) {
          exceeded = true;
          return 'limit';
        }
        const parts: string[] = [];
        for (let i = 0; i < len; i += 1) {
          if (exceeded) break;
          let hasIndex: boolean;
          try {
            hasIndex = Object.prototype.hasOwnProperty.call(obj, i);
          } catch (err) { this.logger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
            exceeded = true;
            return 'limit';
          }
          if (hasIndex) {
            let elem: unknown;
            try {
              elem = (obj as unknown[])[i];
            } catch (err) { this.logger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
              exceeded = true;
              return 'limit';
            }
            parts.push(encode(elem, depth + 1));
          } else {
            nodes += 1;
            if (nodes > maxNodes || depth + 1 > maxDepth) {
              exceeded = true;
              break;
            }
            parts.push('hole');
          }
        }
        return `arr@${refId}[${parts.join(',')}]${encodeExtraProps(obj, depth, len)}`;
      }

      const keys = safeObjectKeys(obj);
      if (!keys) return 'limit';
      if (keys.length > maxNodes - nodes) {
        exceeded = true;
        return 'limit';
      }
      keys.sort();
      const pairs: string[] = [];
      for (const k of keys) {
        if (exceeded) break;
        if (!consumeBytes(k.length)) return 'limit';
        let propVal: unknown;
        try {
          propVal = (obj as Record<string, unknown>)[k];
        } catch (err) { this.logger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
          exceeded = true;
          return 'limit';
        }
        pairs.push(`${JSON.stringify(k)}=${encode(propVal, depth + 1)}`);
      }
      return `obj@${refId}{${pairs.join(',')}}`;
    };

    const text = encode(root, 0);
    return { text, exceeded };
  }

  private hashAction(action: string, params: Record<string, unknown>, businessId: string): string | null {
    const serialized = this.serializeCanonical(params);
    if (serialized.exceeded) {
      return null;
    }
    const preimage = `b=${JSON.stringify(businessId)};a=${JSON.stringify(action)};p=${serialized.text}`;
    const digest = createHash('sha256').update(preimage).digest('hex');
    return `ethics:${this.encodeTenantPrefix(businessId)}:${digest}`;
  }

  private variance(values: number[]): number {
    if (values.length < 2) return 0;
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const squaredDiffs = values.map((v) => (v - mean) ** 2);
    return squaredDiffs.reduce((a, b) => a + b, 0) / squaredDiffs.length;
  }
}
