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

export interface OwnerBuilderBudgetContext {
  readonly actorRole?: string | null;
  readonly hasBoundMcp?: boolean;
  readonly env?: Readonly<Record<string, string | undefined>>;
}

/** Upper ceiling for opt-in local owner builder multi-round tool loops. */
export const MAX_LOCAL_OWNER_BUILDER_MODEL_CALLS = 6;

/**
 * Resolve per-turn KEY run budget with a fail-closed opt-in ceiling for local
 * non-production owner Builder Cockpit sessions.
 *
 * Production invariant (V1/V2 `RR-KEY-RUN-BUDGET`, `D-352`, `D-336`):
 *  - Whenever `NODE_ENV === 'production'`, ALWAYS returns `DEFAULT_KEY_RUN_BUDGET` (`maxModelCallsPerTurn: 2`).
 *  - Whenever `actorRole !== 'OWNER'`, `!hasBoundMcp`, or `KEY_OWNER_BUILDER_MAX_MODEL_CALLS`
 *    is unset/invalid, ALWAYS returns `DEFAULT_KEY_RUN_BUDGET`.
 */
export function resolveKeyRunBudgetForContext(
  ctx?: OwnerBuilderBudgetContext,
): KeyRunBudget {
  const env = ctx?.env ?? process.env;
  if (env.NODE_ENV === 'production') {
    return DEFAULT_KEY_RUN_BUDGET;
  }
  if (ctx?.actorRole !== 'OWNER' || ctx?.hasBoundMcp !== true) {
    return DEFAULT_KEY_RUN_BUDGET;
  }
  const raw = env.KEY_OWNER_BUILDER_MAX_MODEL_CALLS?.trim();
  if (!raw) {
    return DEFAULT_KEY_RUN_BUDGET;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= DEFAULT_KEY_RUN_BUDGET.maxModelCallsPerTurn) {
    return DEFAULT_KEY_RUN_BUDGET;
  }
  const clamped = Math.min(parsed, MAX_LOCAL_OWNER_BUILDER_MODEL_CALLS);
  return createKeyRunBudget({
    maxToolCallsPerResponse: DEFAULT_KEY_RUN_BUDGET.maxToolCallsPerResponse,
    maxModelCallsPerTurn: clamped,
  });
}
