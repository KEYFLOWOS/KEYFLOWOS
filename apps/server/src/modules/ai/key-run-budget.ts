/**
 * P444 / RR-KEY-RUN-BUDGET (D-342 Phase 2.7, D-261, D-17):
 * Typed per-turn execution budget for KEY across both Flow and Cortex
 * tool loops. Bounds the number of tool calls executed from a single
 * model response and names the structural model-call cap per turn.
 *
 * Budget never grants authority and never skips governance; an overflow
 * call is refused visibly with `toolCallBudgetRefusal(limit)` so both the
 * model and the user see why it did not run.
 */

export interface KeyRunBudget {
  readonly maxToolCallsPerResponse: number;
  readonly maxModelCallsPerTurn: number;
}

export const DEFAULT_MAX_TOOL_CALLS_PER_RESPONSE = 8;
export const DEFAULT_MAX_MODEL_CALLS_PER_TURN = 2;

export function createKeyRunBudget(overrides?: Partial<KeyRunBudget>): KeyRunBudget {
  const maxToolCallsPerResponse =
    overrides?.maxToolCallsPerResponse !== undefined &&
    Number.isInteger(overrides.maxToolCallsPerResponse) &&
    overrides.maxToolCallsPerResponse > 0
      ? overrides.maxToolCallsPerResponse
      : DEFAULT_MAX_TOOL_CALLS_PER_RESPONSE;

  const maxModelCallsPerTurn =
    overrides?.maxModelCallsPerTurn !== undefined &&
    Number.isInteger(overrides.maxModelCallsPerTurn) &&
    overrides.maxModelCallsPerTurn > 0
      ? overrides.maxModelCallsPerTurn
      : DEFAULT_MAX_MODEL_CALLS_PER_TURN;

  return Object.freeze({
    maxToolCallsPerResponse,
    maxModelCallsPerTurn,
  });
}

export function toolCallBudgetRefusal(limit: number): string {
  return `not run: this turn's limit is ${limit} actions; ask again for the rest`;
}
