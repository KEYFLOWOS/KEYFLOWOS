/**
 * P161 / RR-KEY-SAFETY-POLICY (D-261, D-262, D-17, D-343):
 * Explicit, versioned input-safety policy for KEY Cortex.
 *
 * Pure module (zero I/O, zero Nest DI). Maps every input-safety finding class
 * to its configured action (`block` | `withhold_tools` | `continue`) and
 * rollout mode (`enforce` | `detect`). Promoting a finding class from `detect`
 * to `enforce` is a reviewed code change (human authority), never automatic.
 */

export const INPUT_SAFETY_POLICY_VERSION = '1.0.0';

export type InputSafetyFindingClass =
  | 'prompt_injection_keyword'
  | 'script'
  | 'classifier_high'
  | 'pii'
  | 'classifier_medium'
  // P161 R2: the checker said unsafe but named no finding the table maps.
  | 'unsafe_unclassified';

export type InputSafetyAction = 'block' | 'withhold_tools' | 'continue';

export type InputSafetyMode = 'enforce' | 'detect';

export type InputSafetySeverity = 'low' | 'medium' | 'high';

export interface InputSafetyFinding {
  readonly findingClass: InputSafetyFindingClass;
  readonly severity: InputSafetySeverity;
  readonly reason: string;
}

export interface InputSafetyRuleSpec {
  readonly action: InputSafetyAction;
  readonly mode: InputSafetyMode;
}

export const INPUT_SAFETY_POLICY_TABLE: Readonly<
  Record<InputSafetyFindingClass, InputSafetyRuleSpec>
> = Object.freeze({
  prompt_injection_keyword: Object.freeze({ action: 'block', mode: 'enforce' }),
  script: Object.freeze({ action: 'block', mode: 'enforce' }),
  classifier_high: Object.freeze({ action: 'block', mode: 'enforce' }),
  pii: Object.freeze({ action: 'continue', mode: 'detect' }),
  classifier_medium: Object.freeze({ action: 'continue', mode: 'detect' }),
  unsafe_unclassified: Object.freeze({ action: 'withhold_tools', mode: 'enforce' }),
});

/**
 * P161 R2 (review F1): a finding class the table does not map is never skipped.
 * It withholds tools in enforce mode until a reviewed table entry says otherwise,
 * so a new detector added without a table row fails closed.
 */
export const UNMAPPED_FINDING_RULE: InputSafetyRuleSpec = Object.freeze({
  action: 'withhold_tools',
  mode: 'enforce',
});

export interface InputSafetyPolicyDecision {
  readonly policyVersion: string;
  readonly findingClasses: InputSafetyFindingClass[];
  readonly action: InputSafetyAction;
  readonly mode: InputSafetyMode;
  readonly reason?: string;
}

const ACTION_PRECEDENCE: Readonly<Record<InputSafetyAction, number>> = {
  continue: 0,
  withhold_tools: 1,
  block: 2,
};

/**
 * Evaluate all input-safety findings against the policy table and return the
 * single effective decision for the turn.
 *
 * P161 R2 (review F3): the effective decision is the strongest *enforce* rule.
 * Detect-mode rules never mask an enforce-mode rule; when no enforce rule fires,
 * the strongest detect-mode rule is reported in detect mode (recorded, not
 * acted on). A class the table does not map uses UNMAPPED_FINDING_RULE.
 */
export function evaluateInputSafetyPolicy(
  findings: readonly InputSafetyFinding[],
  table: Readonly<Record<string, InputSafetyRuleSpec>> = INPUT_SAFETY_POLICY_TABLE,
): InputSafetyPolicyDecision {
  if (!findings || findings.length === 0) {
    return {
      policyVersion: INPUT_SAFETY_POLICY_VERSION,
      findingClasses: [],
      action: 'continue',
      mode: 'detect',
    };
  }

  const seen = new Set<InputSafetyFindingClass>();
  const findingClasses: InputSafetyFindingClass[] = [];
  const best: Record<InputSafetyMode, { action: InputSafetyAction; reason?: string }> = {
    enforce: { action: 'continue' },
    detect: { action: 'continue' },
  };

  for (const finding of findings) {
    if (!seen.has(finding.findingClass)) {
      seen.add(finding.findingClass);
      findingClasses.push(finding.findingClass);
    }

    const rule: InputSafetyRuleSpec = Object.prototype.hasOwnProperty.call(table, finding.findingClass)
      ? table[finding.findingClass]
      : UNMAPPED_FINDING_RULE;

    const slot = best[rule.mode];
    const stronger = ACTION_PRECEDENCE[rule.action] > ACTION_PRECEDENCE[slot.action];
    const firstReasonAtLevel = ACTION_PRECEDENCE[rule.action] === ACTION_PRECEDENCE[slot.action] && slot.reason === undefined;
    if (stronger || firstReasonAtLevel) {
      slot.action = rule.action;
      slot.reason = finding.reason;
    }
  }

  const mode: InputSafetyMode = best.enforce.action !== 'continue' ? 'enforce' : 'detect';
  const winner = mode === 'enforce' ? best.enforce : best.detect;

  return {
    policyVersion: INPUT_SAFETY_POLICY_VERSION,
    findingClasses,
    action: winner.action,
    mode,
    ...(winner.reason !== undefined ? { reason: winner.reason } : {}),
  };
}

/**
 * Compatibility adapter for `KeyCortexQualityService.checkSafety` doubles that
 * return the legacy `{ safe, severity, reason }` shape without `findings`.
 */
export function normalizeSafetyFindings(result: {
  safe: boolean;
  severity: InputSafetySeverity;
  reason?: string;
  findings?: readonly InputSafetyFinding[];
}): InputSafetyFinding[] {
  if (Array.isArray(result.findings) && result.findings.length > 0) {
    return [...result.findings];
  }
  if (!result.safe && result.severity === 'high') {
    return [
      {
        findingClass: 'classifier_high',
        severity: 'high',
        reason: result.reason ?? 'Safety check flagged input as high risk.',
      },
    ];
  }
  if (!result.safe && result.severity === 'medium') {
    return [
      {
        findingClass: 'classifier_medium',
        severity: 'medium',
        reason: result.reason ?? 'Safety check flagged input as medium risk.',
      },
    ];
  }
  if (!result.safe) {
    // P161 R2 (review F2): an unsafe result that names no mapped finding is never
    // read as clean. It withholds tools (enforce) through 'unsafe_unclassified'.
    return [
      {
        findingClass: 'unsafe_unclassified',
        severity: result.severity,
        reason: result.reason ?? 'Safety check flagged input without a classified finding.',
      },
    ];
  }
  return [];
}
