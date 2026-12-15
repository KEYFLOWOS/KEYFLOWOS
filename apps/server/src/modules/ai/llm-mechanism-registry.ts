/**
 * U05 — Typed Operation Mechanism Registry & Mandatory LLM Escalation Guard (LC-D40a / E03 / E10).
 *
 * Replaces text-length-only LLM justification with an authoritative operation-level
 * mechanism policy:
 *  - `DETERMINISTIC_ONLY` operations are unconditionally refused at ModelGatewayService
 *    even if a caller supplies a long `llmJustification` string.
 *  - `LLM_BOUNDED` / `DETERMINISTIC_FIRST_LLM_FALLBACK` operations are permitted when
 *    valid justification (if supplied) satisfies `assertMechanismSelection`.
 *
 * Zero LLM calls. Deterministic O(1) lookup.
 */
import { ForbiddenException } from '@nestjs/common';
import { assertMechanismSelection } from '@keyflow/shared';

export type OperationMechanismMode =
  | 'DETERMINISTIC_ONLY'
  | 'DETERMINISTIC_FIRST_LLM_FALLBACK'
  | 'LLM_BOUNDED';

export interface OperationMechanismEntry {
  readonly operationId: string;
  readonly mode: OperationMechanismMode;
  readonly primaryEngines: readonly string[];
  readonly rationale: string;
}

export const DETERMINISTIC_ONLY_OPERATIONS: Readonly<Record<string, OperationMechanismEntry>> = Object.freeze({
  bookings_schedule_optimizer: {
    operationId: 'bookings_schedule_optimizer',
    mode: 'DETERMINISTIC_ONLY',
    primaryEngines: ['E04', 'E05'],
    rationale: 'Peak hours, gaps, and utilization scores are computed deterministically without LLM inference.',
  },
  bookings_no_show_predictor: {
    operationId: 'bookings_no_show_predictor',
    mode: 'DETERMINISTIC_ONLY',
    primaryEngines: ['E05'],
    rationale: 'No-show probability uses Empirical Bayes Beta-Binomial scoring over historical bookings.',
  },
  bookings_revenue_insights: {
    operationId: 'bookings_revenue_insights',
    mode: 'DETERMINISTIC_ONLY',
    primaryEngines: ['E05'],
    rationale: 'Booking revenue growth, service revenue/hour, and staff rankings are exact arithmetic.',
  },
  commerce_revenue_analysis: {
    operationId: 'commerce_revenue_analysis',
    mode: 'DETERMINISTIC_ONLY',
    primaryEngines: ['E05', 'E03'],
    rationale: 'Revenue performance metrics and health scoring are exact ledger aggregations.',
  },
  commerce_pricing_suggestion: {
    operationId: 'commerce_pricing_suggestion',
    mode: 'DETERMINISTIC_ONLY',
    primaryEngines: ['E05', 'E03'],
    rationale: 'Pricing benchmarks use deterministic category quartiles and realized sales unit prices.',
  },
  commerce_cashflow_forecast: {
    operationId: 'commerce_cashflow_forecast',
    mode: 'DETERMINISTIC_ONLY',
    primaryEngines: ['E05', 'E06'],
    rationale: '30/60/90-day cashflow runway uses seeded Engine E06 Monte Carlo simulation.',
  },
  booking_lifecycle_transition: {
    operationId: 'booking_lifecycle_transition',
    mode: 'DETERMINISTIC_ONLY',
    primaryEngines: ['E01'],
    rationale: 'Entity lifecycle transitions are enforced by Engine E01 state machines.',
  },
  invoice_lifecycle_transition: {
    operationId: 'invoice_lifecycle_transition',
    mode: 'DETERMINISTIC_ONLY',
    primaryEngines: ['E01', 'E03'],
    rationale: 'Invoice transitions and balance conservation are enforced by InvoiceWorkflowService.',
  },
  commerce_refund_policy: {
    operationId: 'commerce_refund_policy',
    mode: 'DETERMINISTIC_ONLY',
    primaryEngines: ['E03'],
    rationale: 'Refund authorization is enforced fail-closed by Engine E03 DISCOUNT_AND_REFUND_POLICY.',
  },
  commerce_discount_policy: {
    operationId: 'commerce_discount_policy',
    mode: 'DETERMINISTIC_ONLY',
    primaryEngines: ['E03'],
    rationale: 'Discount authorization is enforced fail-closed by Engine E03 DISCOUNT_AND_REFUND_POLICY.',
  },
  inventory_fefo_allocate: {
    operationId: 'inventory_fefo_allocate',
    mode: 'DETERMINISTIC_ONLY',
    primaryEngines: ['E03', 'E04'],
    rationale: 'FEFO stock lot allocation is strictly deterministic and atomic.',
  },
});

export function assertOperationLlmEligible(
  operationId?: string | null,
  llmJustification?: string,
): void {
  const normalized = (operationId ?? '').trim();
  if (normalized) {
    const blocked = DETERMINISTIC_ONLY_OPERATIONS[normalized];
    if (blocked) {
      throw new ForbiddenException({
        code: 'DETERMINISTIC_MECHANISM_REQUIRED',
        message: `LC-D40a: Operation "${normalized}" is DETERMINISTIC_ONLY (use ${blocked.primaryEngines.join('/')}); LLM invocation is prohibited.`,
        operationId: normalized,
        primaryEngines: blocked.primaryEngines,
        rationale: blocked.rationale,
      });
    }
  }

  if (llmJustification !== undefined) {
    assertMechanismSelection('MECH:M11', llmJustification);
  }
}
