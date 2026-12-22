import {
  EthicalEvaluation,
  EthicalPrinciple,
  StakeholderAssessment,
  StakeholderImpact,
  KeyCoreValue,
} from '../key-cortex-consciousness.types';
import { serializeCanonical, variance } from './canonical-serializer';

/** Actions that inherently carry elevated ethical risk. */
const HIGH_RISK_ACTIONS = [
  'delete', 'permanently_delete', 'purge', 'export',
  'bulk_update', 'price_change', ' automated_charge',
  'data_export', 'third_party_share', 'public_post',
  'automated_email', 'refund', 'cancellation',
];


/**
 * Pure ethical principle scoring, stakeholder impact assessment, risk pattern
 * detection, and decision-explanation delegate for KeyCortexEthicsService.
 */
export class EthicalScoringDelegate {
  async scorePrinciples(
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
      const serialized = serializeCanonical(params);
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
  assessStakeholders(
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
  checkRiskPatterns(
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
  computePermitted(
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
  computeEvaluationConfidence(principles: EthicalPrinciple[]): number {
    const scoreVariance = variance(principles.map((p) => p.score));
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
  generateAlternatives(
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
  buildExplanation(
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
  formatStoredExplanation(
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
  reconstructExplanation(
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
}
