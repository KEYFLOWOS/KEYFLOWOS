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
  | 'classifier_medium';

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
 * Evaluate all input-safety findings against `INPUT_SAFETY_POLICY_TABLE` and
 * return the single highest-precedence policy decision for the turn.
 */
export function evaluateInputSafetyPolicy(
  findings: readonly InputSafetyFinding[],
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
  let winningAction: InputSafetyAction = 'continue';
  let winningMode: InputSafetyMode = 'detect';
  let winningReason: string | undefined;

  for (const finding of findings) {
    if (!seen.has(finding.findingClass)) {
      seen.add(finding.findingClass);
      findingClasses.push(finding.findingClass);
    }

    const rule = INPUT_SAFETY_POLICY_TABLE[finding.findingClass];
    if (!rule) continue;

    const currentRank = ACTION_PRECEDENCE[winningAction];
    const candidateRank = ACTION_PRECEDENCE[rule.action];

    if (candidateRank > currentRank) {
      winningAction = rule.action;
      winningMode = rule.mode;
      winningReason = finding.reason;
    } else if (candidateRank === currentRank) {
      if (rule.mode === 'enforce' && winningMode !== 'enforce') {
        winningMode = 'enforce';
        winningReason = finding.reason;
      } else if (winningReason === undefined) {
        winningReason = finding.reason;
      }
    }
  }

  return {
    policyVersion: INPUT_SAFETY_POLICY_VERSION,
    findingClasses,
    action: winningAction,
    mode: winningMode,
    ...(winningReason !== undefined ? { reason: winningReason } : {}),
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
  if (Array.isArray(result.findings)) {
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
  return [];
}
