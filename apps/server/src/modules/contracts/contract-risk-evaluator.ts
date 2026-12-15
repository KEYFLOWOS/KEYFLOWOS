/**
 * B07 — Deterministic Contract Review Risk Classifier & Legal Escalation Gate
 * (Benchmark-001 Workflow #8).
 *
 * Scans contract clauses deterministically (`llmCalls: 0`) for high-severity commercial
 * and legal risks and enforces mandatory legal/owner escalation before execution.
 */

export type ContractRiskSeverity = 'HIGH' | 'MEDIUM' | 'LOW';

export interface ContractRiskFlag {
  readonly code: string;
  readonly severity: ContractRiskSeverity;
  readonly clauseTitle: string;
  readonly matchedExcerpt: string;
  readonly recommendation: string;
}

export interface ContractReviewEvaluation {
  readonly contractId: string;
  readonly riskScore: number;
  readonly overallRisk: ContractRiskSeverity | 'CLEAR';
  readonly legalEscalationRequired: boolean;
  readonly escalationReason: string | null;
  readonly flags: readonly ContractRiskFlag[];
  readonly llmCalls: 0;
}

interface RiskPatternRule {
  readonly code: string;
  readonly severity: ContractRiskSeverity;
  readonly weight: number;
  readonly pattern: RegExp;
  readonly recommendation: string;
}

const RISK_RULES: readonly RiskPatternRule[] = [
  {
    code: 'UNLIMITED_LIABILITY',
    severity: 'HIGH',
    weight: 40,
    pattern: /\b(unlimited liability|without limitation of liability|uncapped indemnit)/i,
    recommendation: 'Cap aggregate liability to fees paid in the preceding 12 months before signing.',
  },
  {
    code: 'UNILATERAL_TERMINATION_OR_CHANGE',
    severity: 'HIGH',
    weight: 30,
    pattern: /\b(terminate at any time without notice|unilaterally modify|change fees without notice)\b/i,
    recommendation: 'Require mutual 30-day written notice and bilateral written amendment.',
  },
  {
    code: 'BROAD_IP_ASSIGNMENT',
    severity: 'HIGH',
    weight: 35,
    pattern: /\b(assigns all intellectual property|irrevocable transfer of all ip|work made for hire covering pre-existing)\b/i,
    recommendation: 'Carve out pre-existing background IP and limit assignment strictly to paid deliverables.',
  },
  {
    code: 'AUTO_RENEWAL_LOCKIN',
    severity: 'MEDIUM',
    weight: 20,
    pattern: /\b(automatically renew|auto-renew|evergreen term)\b/i,
    recommendation: 'Add a 30-day pre-renewal reminder and opt-out notice window.',
  },
  {
    code: 'EXCLUSIVE_LOCKIN',
    severity: 'MEDIUM',
    weight: 20,
    pattern: /\b(exclusive supplier|non-compete|exclusivity obligation)\b/i,
    recommendation: 'Verify commercial exclusivity boundaries and geographic/time limits with counsel.',
  },
  {
    code: 'DATA_BREACH_STRICT_INDEMNITY',
    severity: 'HIGH',
    weight: 35,
    pattern: /\b(indemnify against all data breach|hipaa business associate|phi liability)\b/i,
    recommendation: 'Escalate immediately to legal counsel and verify Non-PHI operational boundary.',
  },
];

export function evaluateContractRisk(input: {
  contractId: string;
  clauses: ReadonlyArray<{ title: string; body: string }>;
}): ContractReviewEvaluation {
  const flags: ContractRiskFlag[] = [];
  let rawScore = 0;

  for (const clause of input.clauses) {
    const text = `${clause.title}\n${clause.body}`;
    for (const rule of RISK_RULES) {
      const m = text.match(rule.pattern);
      if (m) {
        flags.push({
          code: rule.code,
          severity: rule.severity,
          clauseTitle: clause.title,
          matchedExcerpt: m[0],
          recommendation: rule.recommendation,
        });
        rawScore += rule.weight;
      }
    }
  }

  const riskScore = Math.min(100, rawScore);
  const hasHigh = flags.some((f) => f.severity === 'HIGH');
  const hasMedium = flags.some((f) => f.severity === 'MEDIUM');

  const overallRisk: ContractReviewEvaluation['overallRisk'] = hasHigh
    ? 'HIGH'
    : hasMedium
      ? 'MEDIUM'
      : flags.length > 0
        ? 'LOW'
        : 'CLEAR';

  const legalEscalationRequired = hasHigh || riskScore >= 40;
  const escalationReason = legalEscalationRequired
    ? `Contract contains ${flags.filter((f) => f.severity === 'HIGH').length} HIGH-risk clause(s) (score ${riskScore}/100); legal/owner sign-off required.`
    : null;

  return {
    contractId: input.contractId,
    riskScore,
    overallRisk,
    legalEscalationRequired,
    escalationReason,
    flags,
    llmCalls: 0,
  };
}
