/**
 * B07 — Organizational Memory: Chat Digest -> Decision Extraction -> Versioned Rule Proposals
 * (Benchmark-001 Workflow #3).
 *
 * Deterministically parses structured chat/inbox transcripts to extract explicit business
 * decisions, action commitments, and proposed operational rules with full source provenance.
 *
 * Governance invariant:
 *  - Extracted rules are ALWAYS emitted with `status: 'PROPOSED'` and `requiresHumanApproval: true`.
 *  - Conversations NEVER silently mutate live business policies or constitutional controls.
 *  - Zero LLM calls (`llmCalls: 0`).
 */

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

function classifyCategory(text: string): ExtractedDecisionRecord['category'] {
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

    const category = classifyCategory(clean);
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
