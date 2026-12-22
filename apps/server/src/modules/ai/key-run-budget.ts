/**
 * RR-KEY-RUN-BUDGET: typed per-turn run budget for KEY (both Flow and Cortex pipelines, D-17).
 *
 * Neither KEY tool loop iterates beyond one tool round per turn (one model call with tools,
 * then one follow-up call with no tools). This budget caps the number of tool calls executed
 * from a single model response and pins the maximum model calls per turn so a single response
 * cannot fan out unboundedly.
 *
 * Budget never grants authority and never bypasses governance; an over-budget call is simply
 * not executed and returns an explicit visible tool result to both the model and the member.
 */

export interface KeyRunBudget {
  readonly maxToolCallsPerResponse: number;
  readonly maxModelCallsPerTurn: number;
}

export const DEFAULT_KEY_RUN_BUDGET: Readonly<KeyRunBudget> = Object.freeze({
  maxToolCallsPerResponse: 8,
  maxModelCallsPerTurn: 2,
});

export function createKeyRunBudget(overrides?: Partial<KeyRunBudget>): KeyRunBudget {
  const maxToolCallsPerResponse =
    typeof overrides?.maxToolCallsPerResponse === 'number' &&
    Number.isInteger(overrides.maxToolCallsPerResponse) &&
    overrides.maxToolCallsPerResponse >= 1
      ? overrides.maxToolCallsPerResponse
      : DEFAULT_KEY_RUN_BUDGET.maxToolCallsPerResponse;

  const maxModelCallsPerTurn =
    typeof overrides?.maxModelCallsPerTurn === 'number' &&
    Number.isInteger(overrides.maxModelCallsPerTurn) &&
    overrides.maxModelCallsPerTurn >= 1
      ? overrides.maxModelCallsPerTurn
      : DEFAULT_KEY_RUN_BUDGET.maxModelCallsPerTurn;

  return Object.freeze({
    maxToolCallsPerResponse,
    maxModelCallsPerTurn,
  });
}

/**
 * Visible tool-result text returned for every tool call beyond `budget.maxToolCallsPerResponse`.
 * Never silently dropped so the follow-up model call and the member see what was not run.
 */
export function toolCallBudgetExceededMessage(limit: number): string {
  return `not run: this turn's limit is ${limit} actions; ask again for the rest`;
}
