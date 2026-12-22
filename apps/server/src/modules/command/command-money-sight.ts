/**
 * FU-L-054 (FU-COMMAND-ITEM-MONEY-SIGHT, RND-A-ACCESS-SIGHT, D-394 / OQ-STATE-01):
 * Strip cash, burn, runway and monetary figures from CommandItem mirrors for
 * members who hold operations:read but do not hold revenue:read.
 *
 * Fail-closed projection:
 * - Any item with category 'MONEY', a financial/commercial sourceModule, or a
 *   non-null expectedValue is treated as money-bearing.
 * - For readers lacking revenue:read, expectedValue, currency, impactScore and
 *   executionPayload are nulled, and title/description use stored money-free
 *   cues (`executionPayload.moneyFreeTitle` / `moneyFreeDescription`) when
 *   present, failing closed to neutral money-free lines when absent.
 */

export const NEUTRAL_MONEY_COMMAND_TITLE = 'Financial action item';
export const NEUTRAL_MONEY_COMMAND_DESCRIPTION =
  'Financial details require revenue read access.';

const MONEY_SOURCE_MODULES = new Set([
  'finance',
  'commerce',
  'expenses',
  'accounting',
  'payroll',
  'billing',
  'subscriptions',
  'tax',
  'invoices',
  'quotes',
  'payments',
  'retainers',
]);

export interface CommandItemMoneyLike {
  category?: string | null;
  sourceModule?: string | null;
  title: string;
  description?: string | null;
  expectedValue?: unknown;
  currency?: string | null;
  impactScore?: number | null;
  executionPayload?: unknown;
}

export function isMoneyBearingCommandItem(item: CommandItemMoneyLike): boolean {
  const category = typeof item.category === 'string' ? item.category.trim().toUpperCase() : '';
  if (category === 'MONEY') return true;
  const sourceModule = typeof item.sourceModule === 'string' ? item.sourceModule.trim().toLowerCase() : '';
  if (MONEY_SOURCE_MODULES.has(sourceModule)) return true;
  if (item.expectedValue !== null && item.expectedValue !== undefined) return true;
  return false;
}

function readMoneyFreeStrings(executionPayload: unknown): {
  moneyFreeTitle: string | null;
  moneyFreeDescription: string | null;
} {
  if (!executionPayload || typeof executionPayload !== 'object' || Array.isArray(executionPayload)) {
    return { moneyFreeTitle: null, moneyFreeDescription: null };
  }
  const record = executionPayload as Record<string, unknown>;
  const rawTitle = typeof record.moneyFreeTitle === 'string' ? record.moneyFreeTitle.trim() : '';
  const rawDesc = typeof record.moneyFreeDescription === 'string' ? record.moneyFreeDescription.trim() : '';
  return {
    moneyFreeTitle: rawTitle.length > 0 ? rawTitle : null,
    moneyFreeDescription: rawDesc.length > 0 ? rawDesc : null,
  };
}

export function projectCommandItemForMoneySight<T extends CommandItemMoneyLike>(
  item: T,
  canReadRevenue: boolean,
): T {
  if (canReadRevenue || !isMoneyBearingCommandItem(item)) {
    return item;
  }
  const { moneyFreeTitle, moneyFreeDescription } = readMoneyFreeStrings(item.executionPayload);
  return {
    ...item,
    title: moneyFreeTitle ?? NEUTRAL_MONEY_COMMAND_TITLE,
    description: moneyFreeDescription ?? NEUTRAL_MONEY_COMMAND_DESCRIPTION,
    expectedValue: null,
    currency: null,
    impactScore: null,
    executionPayload: null,
  };
}
