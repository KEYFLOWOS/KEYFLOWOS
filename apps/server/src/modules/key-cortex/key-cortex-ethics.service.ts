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
  KEY_VALUES,
  DataPrivacyCheck,
} from './key-cortex-consciousness.types';
import { hashEthicalAction, serializeCanonical } from './ethics/canonical-serializer';
import { EthicalScoringDelegate } from './ethics/ethical-scoring.delegate';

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
  private readonly scoring = new EthicalScoringDelegate();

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
    const stakeholders = this.scoring.assessStakeholders(action, params);

    // ── 3. Check high-risk patterns ──────────────────────────────────────
    const riskFlags = this.scoring.checkRiskPatterns(action, params);

    // ── 4. Aggregate permit/deny decision ────────────────────────────────
    const permitted = this.scoring.computePermitted(principles, stakeholders, riskFlags);

    // ── 5. Generate alternatives if denied ───────────────────────────────
    const alternativeActions = permitted
      ? undefined
      : this.scoring.generateAlternatives(action, params, principles);

    // ── 6. Build human-readable explanation ──────────────────────────────
    const explanation = this.scoring.buildExplanation(
      action, principles, stakeholders, permitted, riskFlags,
    );

    const evaluation: EthicalEvaluation = {
      action,
      permitted,
      confidence: this.scoring.computeEvaluationConfidence(principles),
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
    evaluation.confidence = this.scoring.computeEvaluationConfidence(evaluation.principles);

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
      evaluation.alternativeActions = this.scoring.generateAlternatives(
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
        return this.scoring.formatStoredExplanation(parsed, event);
      } catch (err) { this.logger.warn(`[key-cortex-ethics.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
        // Fall through to reconstruction
      }
    }

    // Reconstruct from event data
    return this.scoring.reconstructExplanation(this.toExplainable(event));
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

  private scorePrinciples(
    action: string,
    params: Record<string, unknown>,
    businessId: string,
  ): Promise<EthicalPrinciple[]> {
    return this.scoring.scorePrinciples(action, params, businessId);
  }

  private hashAction(
    action: string,
    params: Record<string, unknown>,
    businessId: string,
  ): string | null {
    return hashEthicalAction(action, params, businessId);
  }

  private serializeCanonical(
    root: unknown,
    maxDepth = 32,
    maxNodes = 2000,
    maxBytes = 65_536,
  ): { text: string; exceeded: boolean } {
    return serializeCanonical(root, maxDepth, maxNodes, maxBytes);
  }
}
