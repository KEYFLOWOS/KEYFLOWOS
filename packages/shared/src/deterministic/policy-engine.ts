/**
 * CCA-003 / E03 — Declarative Policy-as-Code Evaluation Kernel (MECH:M02, Zero-AI).
 *
 * Evaluates structured, JSON-serializable business and governance policy packs
 * deterministically with fail-closed default-deny semantics and a complete
 * rule-by-rule audit trace.
 *
 * Zero third-party dependencies. Zero LLM calls. Reproducible across runs.
 */

export type PolicyDecision = 'allow' | 'deny' | 'escalate';

export type PolicyOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'in'
  | 'not_in'
  | 'exists'
  | 'min_length';

export interface PolicyCondition {
  readonly field: string;
  readonly op: PolicyOperator;
  readonly value?: unknown;
}

export interface PolicyRule {
  readonly id: string;
  readonly description: string;
  /** Higher priority rules evaluate first (ties broken by declaration order). */
  readonly priority: number;
  readonly when: readonly PolicyCondition[];
  readonly decision: PolicyDecision;
  readonly reason: string;
  readonly escalationTier?: number;
}

export interface PolicyPack {
  readonly id: string;
  readonly version: string;
  readonly defaultDecision: PolicyDecision;
  readonly defaultReason: string;
  readonly rules: readonly PolicyRule[];
}

export interface PolicyRuleTrace {
  readonly ruleId: string;
  readonly matched: boolean;
  readonly decision: PolicyDecision;
}

export interface PolicyEvaluationResult {
  readonly packId: string;
  readonly packVersion: string;
  readonly decision: PolicyDecision;
  readonly matchedRuleId: string | null;
  readonly reason: string;
  readonly escalationTier: number | null;
  readonly trace: readonly PolicyRuleTrace[];
}

function resolveField(fact: Readonly<Record<string, unknown>>, fieldPath: string): unknown {
  const parts = fieldPath.split('.');
  let current: unknown = fact;
  for (const part of parts) {
    if (current == null || typeof current !== 'object') return undefined;
    if (!Object.prototype.hasOwnProperty.call(current, part)) return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function evaluateCondition(fact: Readonly<Record<string, unknown>>, cond: PolicyCondition): boolean {
  const actual = resolveField(fact, cond.field);
  switch (cond.op) {
    case 'eq':
      return actual === cond.value;
    case 'neq':
      return actual !== cond.value;
    case 'gt':
      return typeof actual === 'number' && typeof cond.value === 'number' && actual > cond.value;
    case 'gte':
      return typeof actual === 'number' && typeof cond.value === 'number' && actual >= cond.value;
    case 'lt':
      return typeof actual === 'number' && typeof cond.value === 'number' && actual < cond.value;
    case 'lte':
      return typeof actual === 'number' && typeof cond.value === 'number' && actual <= cond.value;
    case 'in':
      return Array.isArray(cond.value) && cond.value.includes(actual);
    case 'not_in':
      return Array.isArray(cond.value) && !cond.value.includes(actual);
    case 'exists': {
      const present = actual !== undefined && actual !== null && actual !== '';
      return cond.value === false ? !present : present;
    }
    case 'min_length':
      return typeof actual === 'string' && typeof cond.value === 'number' && actual.trim().length >= cond.value;
    default:
      return false;
  }
}

/**
 * Evaluates a PolicyPack against a structured fact object deterministically.
 * Highest-priority matching rule wins; if none match, falls back to pack.defaultDecision.
 */
export function evaluatePolicy(
  pack: PolicyPack,
  fact: Readonly<Record<string, unknown>>,
): PolicyEvaluationResult {
  const ordered = [...pack.rules]
    .map((rule, idx) => ({ rule, idx }))
    .sort((a, b) => (b.rule.priority !== a.rule.priority ? b.rule.priority - a.rule.priority : a.idx - b.idx));

  const trace: PolicyRuleTrace[] = [];
  for (const { rule } of ordered) {
    const matched = rule.when.every((c) => evaluateCondition(fact, c));
    trace.push({ ruleId: rule.id, matched, decision: rule.decision });
    if (matched) {
      return {
        packId: pack.id,
        packVersion: pack.version,
        decision: rule.decision,
        matchedRuleId: rule.id,
        reason: rule.reason,
        escalationTier: rule.escalationTier ?? null,
        trace,
      };
    }
  }

  return {
    packId: pack.id,
    packVersion: pack.version,
    decision: pack.defaultDecision,
    matchedRuleId: null,
    reason: pack.defaultReason,
    escalationTier: pack.defaultDecision === 'escalate' ? 2 : null,
    trace,
  };
}

// ============================================================================
// Canonical V1 Policy Packs (Fail-Closed Defaults)
// ============================================================================

export const DISCOUNT_AND_REFUND_POLICY: PolicyPack = Object.freeze<PolicyPack>({
  id: 'keyflow.commerce.discount_refund',
  version: '1.0.0',
  defaultDecision: 'deny',
  defaultReason: 'Fail-closed: operation did not match any permitted commerce policy rule',
  rules: [
    {
      id: 'DENY-NEGATIVE-OR-OVER-100',
      description: 'Reject invalid discount percentages outside [0, 100]',
      priority: 100,
      when: [{ field: 'discountPct', op: 'gt', value: 100 }],
      decision: 'deny',
      reason: 'Discount percentage cannot exceed 100%',
    },
    {
      id: 'DENY-NEGATIVE-DISCOUNT',
      description: 'Reject negative discount percentages',
      priority: 100,
      when: [{ field: 'discountPct', op: 'lt', value: 0 }],
      decision: 'deny',
      reason: 'Discount percentage cannot be negative',
    },
    {
      id: 'ESCALATE-HIGH-REFUND',
      description: 'Refunds above 500 currency units require owner approval',
      priority: 90,
      when: [
        { field: 'action', op: 'eq', value: 'refund' },
        { field: 'amount', op: 'gt', value: 500 },
        { field: 'actorRole', op: 'neq', value: 'OWNER' },
      ],
      decision: 'escalate',
      escalationTier: 3,
      reason: 'Refunds above 500 require explicit owner approval',
    },
    {
      id: 'ALLOW-OWNER-REFUND',
      description: 'Owner may issue verified refunds',
      priority: 85,
      when: [
        { field: 'action', op: 'eq', value: 'refund' },
        { field: 'amount', op: 'gt', value: 0 },
        { field: 'actorRole', op: 'eq', value: 'OWNER' },
      ],
      decision: 'allow',
      reason: 'Owner authorized to execute refund',
    },
    {
      id: 'ALLOW-SMALL-STAFF-REFUND',
      description: 'Staff/admin may refund up to 500 within scope',
      priority: 80,
      when: [
        { field: 'action', op: 'eq', value: 'refund' },
        { field: 'amount', op: 'gt', value: 0 },
        { field: 'amount', op: 'lte', value: 500 },
        { field: 'actorRole', op: 'in', value: ['ADMIN', 'STAFF'] },
      ],
      decision: 'allow',
      reason: 'Refund within staff autonomous ceiling (<= 500)',
    },
    {
      id: 'ESCALATE-LARGE-DISCOUNT',
      description: 'Discounts above 20% by non-owners require approval',
      priority: 70,
      when: [
        { field: 'action', op: 'eq', value: 'discount' },
        { field: 'discountPct', op: 'gt', value: 20 },
        { field: 'actorRole', op: 'neq', value: 'OWNER' },
      ],
      decision: 'escalate',
      escalationTier: 2,
      reason: 'Discounts over 20% require owner approval',
    },
    {
      id: 'ALLOW-STANDARD-DISCOUNT',
      description: 'Allow discounts <= 20% (or any valid discount by OWNER)',
      priority: 60,
      when: [
        { field: 'action', op: 'eq', value: 'discount' },
        { field: 'discountPct', op: 'gte', value: 0 },
        { field: 'discountPct', op: 'lte', value: 20 },
      ],
      decision: 'allow',
      reason: 'Discount within autonomous policy ceiling (<= 20%)',
    },
    {
      id: 'ALLOW-OWNER-DISCOUNT',
      description: 'Owner may apply any valid discount [0, 100]',
      priority: 55,
      when: [
        { field: 'action', op: 'eq', value: 'discount' },
        { field: 'actorRole', op: 'eq', value: 'OWNER' },
        { field: 'discountPct', op: 'gte', value: 0 },
        { field: 'discountPct', op: 'lte', value: 100 },
      ],
      decision: 'allow',
      reason: 'Owner authorized to apply discount',
    },
  ],
});

export const LLM_ESCALATION_POLICY: PolicyPack = Object.freeze<PolicyPack>({
  id: 'keyflow.constitution.llm_escalation',
  version: '1.0.0',
  defaultDecision: 'deny',
  defaultReason: 'LC-D40a: Fail-closed — unrecognized computational mechanism',
  rules: [
    {
      id: 'ALLOW-DETERMINISTIC-M01-M10',
      description: 'Zero-AI deterministic mechanisms M01-M10 are always permitted first',
      priority: 100,
      when: [
        {
          field: 'mechanism',
          op: 'in',
          value: [
            'MECH:M01',
            'MECH:M02',
            'MECH:M03',
            'MECH:M04',
            'MECH:M05',
            'MECH:M06',
            'MECH:M07',
            'MECH:M08',
            'MECH:M09',
            'MECH:M10',
          ],
        },
      ],
      decision: 'allow',
      reason: 'Zero-AI deterministic engine permitted without escalation',
    },
    {
      id: 'ALLOW-JUSTIFIED-M11',
      description: 'MECH:M11 allowed only with explicit >= 20 character justification',
      priority: 90,
      when: [
        { field: 'mechanism', op: 'eq', value: 'MECH:M11' },
        { field: 'llmJustification', op: 'min_length', value: 20 },
      ],
      decision: 'allow',
      reason: 'Gated MECH:M11 escalation satisfies LC-D40a justification requirement',
    },
    {
      id: 'DENY-UNJUSTIFIED-M11',
      description: 'Reject MECH:M11 without explicit justification',
      priority: 80,
      when: [{ field: 'mechanism', op: 'eq', value: 'MECH:M11' }],
      decision: 'deny',
      reason: 'UNJUSTIFIED_LLM_ESCALATION: MECH:M11 requires >= 20 char justification explaining why M01-M10 cannot solve this',
    },
    {
      id: 'ESCALATE-HUMAN-M12',
      description: 'MECH:M12 requires explicit human authority',
      priority: 70,
      when: [{ field: 'mechanism', op: 'eq', value: 'MECH:M12' }],
      decision: 'escalate',
      escalationTier: 4,
      reason: 'Licensed / legal / physical / policy authority requires explicit human decision',
    },
  ],
});
