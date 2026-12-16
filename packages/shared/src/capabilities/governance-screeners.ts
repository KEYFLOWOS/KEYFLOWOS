/**
 * D02 — Shared Deterministic Governance Screeners (Single Source of Truth across Server & Web):
 *  1. Contract Review Risk Classifier & Legal Escalation Gate (`evaluateContractRisk`)
 *  2. Organizational Memory Decision & Rule Proposal Extractor (`extractDecisionsAndRuleProposals`)
 *
 * Pure deterministic TypeScript (`llmCalls: 0`). Extracted rules are ALWAYS emitted with
 * `status: 'PROPOSED'`, `requiresHumanApproval: true`, and `autoApplied: false`.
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
  readonly riskLevel: ContractRiskSeverity | 'CLEAR';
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
    riskLevel: overallRisk,
    legalEscalationRequired,
    escalationReason,
    flags,
    llmCalls: 0,
  };
}

export interface TranscriptEntry {
  readonly messageId: string;
  readonly speakerId: string;
  readonly speakerRole?: string;
  readonly timestampIso: string;
  readonly text: string;
}

export interface ExtractedDecisionRecord {
  readonly decisionId: string;
  readonly sourceMessageId: string;
  readonly speakerId: string;
  readonly timestampIso: string;
  readonly summary: string;
  readonly category: 'PRICING' | 'OPERATIONS' | 'COMMUNICATIONS' | 'PROCUREMENT' | 'COMPLIANCE' | 'GENERAL';
}

export interface ProposedBusinessRule {
  readonly proposalId: string;
  readonly sourceDecisionId: string;
  readonly sourceMessageId: string;
  readonly ruleVersion: number;
  readonly category: ExtractedDecisionRecord['category'];
  readonly ruleStatement: string;
  readonly status: 'PROPOSED';
  readonly requiresHumanApproval: true;
  readonly autoApplied: false;
}

export interface ChatDigestExtractionResult {
  readonly businessId: string;
  readonly threadId: string;
  readonly processedMessages: number;
  readonly decisions: readonly ExtractedDecisionRecord[];
  readonly ruleProposals: readonly ProposedBusinessRule[];
  readonly llmCalls: 0;
}

const DECISION_MARKERS =
  /\b(decided|we will|going forward|from now on|policy:|rule:|approved:|agreed to|always require|never allow|must approve)\b/i;

const RULE_MARKERS =
  /\b(from now on|going forward|policy:|rule:|always require|never allow|must approve|require approval)\b/i;

function classifyDecisionCategory(text: string): ExtractedDecisionRecord['category'] {
  const lower = text.toLowerCase();
  if (/\b(phi|hipaa|consent|dnc|do not contact|compliance|audit)\b/.test(lower)) return 'COMPLIANCE';
  if (/\b(supplier|vendor|purchase order|ite|procurement|restock|fefo)\b/.test(lower)) return 'PROCUREMENT';
  if (/\b(price|pricing|discount|refund|deposit|invoice|split-payer|quote)\b/.test(lower)) return 'PRICING';
  if (/\b(email|whatsapp|reply|outreach|reminder|follow-up)\b/.test(lower)) return 'COMMUNICATIONS';
  if (/\b(booking|dispatch|recall|schedule|fitting|technician|shift)\b/.test(lower)) return 'OPERATIONS';
  return 'GENERAL';
}

export function extractDecisionsAndRuleProposals(input: {
  businessId: string;
  threadId: string;
  messages: readonly TranscriptEntry[];
  startingRuleVersion?: number;
}): ChatDigestExtractionResult {
  const decisions: ExtractedDecisionRecord[] = [];
  const ruleProposals: ProposedBusinessRule[] = [];
  let nextVersion = Math.max(1, Math.trunc(input.startingRuleVersion ?? 1));

  for (const msg of input.messages) {
    const clean = (msg.text || '').trim();
    if (!clean || !DECISION_MARKERS.test(clean)) continue;

    const category = classifyDecisionCategory(clean);
    const decisionId = `dec_${input.threadId}_${decisions.length + 1}`;
    decisions.push({
      decisionId,
      sourceMessageId: msg.messageId,
      speakerId: msg.speakerId,
      timestampIso: msg.timestampIso,
      summary: clean,
      category,
    });

    if (RULE_MARKERS.test(clean)) {
      ruleProposals.push({
        proposalId: `rule_prop_${input.threadId}_${ruleProposals.length + 1}`,
        sourceDecisionId: decisionId,
        sourceMessageId: msg.messageId,
        ruleVersion: nextVersion++,
        category,
        ruleStatement: clean,
        status: 'PROPOSED',
        requiresHumanApproval: true,
        autoApplied: false,
      });
    }
  }

  return {
    businessId: input.businessId,
    threadId: input.threadId,
    processedMessages: input.messages.length,
    decisions,
    ruleProposals,
    llmCalls: 0,
  };
}
