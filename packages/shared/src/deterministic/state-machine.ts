/**
 * CCA-001 / E01 — Declarative Entity Lifecycle State Machine Kernel (MECH:M01, Zero-AI).
 *
 * Enforces legal state transitions, explicit guard predicates, terminal-state
 * immutability, and auditable transition traces across all business lifecycles
 * (invoices, bookings, approvals, orders, missions).
 *
 * Zero third-party dependencies. Zero LLM calls. Reproducible across runs.
 */

export interface StateTransitionRule<S extends string, E extends string, C> {
  readonly from: S;
  readonly event: E;
  readonly to: S;
  readonly guard?: (context: C) => boolean;
  readonly guardReason?: string;
  readonly sideEffects?: readonly string[];
}

export interface StateMachineDefinition<S extends string, E extends string, C> {
  readonly name: string;
  readonly initial: S;
  readonly states: readonly S[];
  readonly terminalStates: readonly S[];
  readonly transitions: readonly StateTransitionRule<S, E, C>[];
}

export type TransitionDenialCode =
  | 'UNKNOWN_STATE'
  | 'TERMINAL_STATE'
  | 'ILLEGAL_TRANSITION'
  | 'GUARD_FAILED';

export interface StateTransitionResult<S extends string, E extends string> {
  readonly machine: string;
  readonly allowed: boolean;
  readonly from: S;
  readonly event: E;
  readonly to: S;
  readonly code: 'ALLOWED' | TransitionDenialCode;
  readonly reason: string;
  readonly sideEffects: readonly string[];
}

export interface DeterministicStateMachine<S extends string, E extends string, C> {
  readonly definition: StateMachineDefinition<S, E, C>;
  isTerminal(state: S): boolean;
  allowedEvents(state: S, context: C): E[];
  canTransition(state: S, event: E, context: C): boolean;
  transition(state: S, event: E, context: C): StateTransitionResult<S, E>;
  reachableStates(from?: S): S[];
}

/**
 * Compiles a declarative state-machine definition into an immutable, fail-closed evaluator.
 * Throws immediately at definition time if any transition references an undeclared state or
 * originates from a declared terminal state.
 */
export function createStateMachine<S extends string, E extends string, C>(
  definition: StateMachineDefinition<S, E, C>,
): DeterministicStateMachine<S, E, C> {
  const stateSet = new Set<string>(definition.states);
  const terminalSet = new Set<string>(definition.terminalStates);

  if (!stateSet.has(definition.initial)) {
    throw new Error(`StateMachine(${definition.name}): initial state "${definition.initial}" is not in states`);
  }
  for (const t of definition.terminalStates) {
    if (!stateSet.has(t)) {
      throw new Error(`StateMachine(${definition.name}): terminal state "${t}" is not in states`);
    }
  }
  for (const rule of definition.transitions) {
    if (!stateSet.has(rule.from)) {
      throw new Error(`StateMachine(${definition.name}): transition from undeclared state "${rule.from}"`);
    }
    if (!stateSet.has(rule.to)) {
      throw new Error(`StateMachine(${definition.name}): transition to undeclared state "${rule.to}"`);
    }
    if (terminalSet.has(rule.from)) {
      throw new Error(`StateMachine(${definition.name}): terminal state "${rule.from}" cannot have outgoing transitions`);
    }
  }

  const transition = (state: S, event: E, context: C): StateTransitionResult<S, E> => {
    if (!stateSet.has(state)) {
      return {
        machine: definition.name,
        allowed: false,
        from: state,
        event,
        to: state,
        code: 'UNKNOWN_STATE',
        reason: `State "${state}" is not declared in ${definition.name}`,
        sideEffects: [],
      };
    }

    if (terminalSet.has(state)) {
      return {
        machine: definition.name,
        allowed: false,
        from: state,
        event,
        to: state,
        code: 'TERMINAL_STATE',
        reason: `State "${state}" is terminal in ${definition.name} and accepts no outgoing transitions`,
        sideEffects: [],
      };
    }

    const candidates = definition.transitions.filter((r) => r.from === state && r.event === event);
    if (candidates.length === 0) {
      return {
        machine: definition.name,
        allowed: false,
        from: state,
        event,
        to: state,
        code: 'ILLEGAL_TRANSITION',
        reason: `Event "${event}" is not permitted from state "${state}" in ${definition.name}`,
        sideEffects: [],
      };
    }

    for (const rule of candidates) {
      if (!rule.guard || rule.guard(context)) {
        return {
          machine: definition.name,
          allowed: true,
          from: state,
          event,
          to: rule.to,
          code: 'ALLOWED',
          reason: `Transitioned ${state} -> ${rule.to} on ${event}`,
          sideEffects: rule.sideEffects ?? [],
        };
      }
    }

    const firstGuardReason =
      candidates.find((r) => r.guardReason)?.guardReason ??
      `Guard condition rejected ${state} --(${event})--> in ${definition.name}`;

    return {
      machine: definition.name,
      allowed: false,
      from: state,
      event,
      to: state,
      code: 'GUARD_FAILED',
      reason: firstGuardReason,
      sideEffects: [],
    };
  };

  const reachableStates = (from: S = definition.initial): S[] => {
    const visited = new Set<S>();
    if (!stateSet.has(from)) return [];
    const queue: S[] = [from];
    visited.add(from);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const r of definition.transitions) {
        if (r.from === curr && !visited.has(r.to)) {
          visited.add(r.to);
          queue.push(r.to);
        }
      }
    }
    return [...visited];
  };

  return {
    definition,
    isTerminal: (state: S) => terminalSet.has(state),
    canTransition: (state: S, event: E, context: C) => transition(state, event, context).allowed,
    allowedEvents: (state: S, context: C) => {
      if (!stateSet.has(state) || terminalSet.has(state)) return [];
      const seen = new Set<E>();
      for (const r of definition.transitions) {
        if (r.from === state && (!r.guard || r.guard(context))) {
          seen.add(r.event);
        }
      }
      return [...seen];
    },
    transition,
    reachableStates,
  };
}

// ============================================================================
// Canonical V1 Business Lifecycles
// ============================================================================

export type InvoiceLifecycleState =
  | 'DRAFT'
  | 'SENT'
  | 'OVERDUE'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'VOID'
  | 'REFUNDED';

export type InvoiceLifecycleEvent =
  | 'SEND'
  | 'MARK_OVERDUE'
  | 'RECORD_PARTIAL_PAYMENT'
  | 'RECORD_FULL_PAYMENT'
  | 'ISSUE_FULL_REFUND'
  | 'VOID';

export interface InvoiceTransitionContext {
  invoiceTotalCents: number;
  verifiedNetPaidCents: number;
  hasLineItems?: boolean;
  authorizedActor?: boolean;
}

export const INVOICE_STATE_MACHINE = createStateMachine<
  InvoiceLifecycleState,
  InvoiceLifecycleEvent,
  InvoiceTransitionContext
>({
  name: 'InvoiceLifecycle',
  initial: 'DRAFT',
  states: ['DRAFT', 'SENT', 'OVERDUE', 'PARTIALLY_PAID', 'PAID', 'VOID', 'REFUNDED'],
  terminalStates: ['VOID', 'REFUNDED'],
  transitions: [
    {
      from: 'DRAFT',
      event: 'SEND',
      to: 'SENT',
      guard: (c) => c.invoiceTotalCents > 0 && (c.hasLineItems ?? true),
      guardReason: 'Invoice must have positive total and at least one line item before sending',
      sideEffects: ['outbox:invoice.sent'],
    },
    {
      from: 'DRAFT',
      event: 'VOID',
      to: 'VOID',
      guard: (c) => c.verifiedNetPaidCents === 0,
      guardReason: 'Cannot void an invoice with recorded payments',
      sideEffects: ['outbox:invoice.voided'],
    },
    {
      from: 'SENT',
      event: 'MARK_OVERDUE',
      to: 'OVERDUE',
      guard: (c) => c.verifiedNetPaidCents < c.invoiceTotalCents,
      guardReason: 'Fully paid invoice cannot become overdue',
      sideEffects: ['outbox:invoice.overdue'],
    },
    {
      from: 'SENT',
      event: 'RECORD_PARTIAL_PAYMENT',
      to: 'PARTIALLY_PAID',
      guard: (c) => c.verifiedNetPaidCents > 0 && c.verifiedNetPaidCents < c.invoiceTotalCents,
      guardReason: 'Partial payment must be strictly between 0 and invoice total',
      sideEffects: ['outbox:invoice.partially_paid', 'ledger:post_payment'],
    },
    {
      from: 'OVERDUE',
      event: 'RECORD_PARTIAL_PAYMENT',
      to: 'PARTIALLY_PAID',
      guard: (c) => c.verifiedNetPaidCents > 0 && c.verifiedNetPaidCents < c.invoiceTotalCents,
      guardReason: 'Partial payment must be strictly between 0 and invoice total',
      sideEffects: ['outbox:invoice.partially_paid', 'ledger:post_payment'],
    },
    {
      from: 'PARTIALLY_PAID',
      event: 'RECORD_PARTIAL_PAYMENT',
      to: 'PARTIALLY_PAID',
      guard: (c) => c.verifiedNetPaidCents > 0 && c.verifiedNetPaidCents < c.invoiceTotalCents,
      guardReason: 'Additional partial payment must still leave positive balance',
      sideEffects: ['outbox:invoice.partially_paid', 'ledger:post_payment'],
    },
    {
      from: 'SENT',
      event: 'RECORD_FULL_PAYMENT',
      to: 'PAID',
      guard: (c) => c.invoiceTotalCents > 0 && c.verifiedNetPaidCents >= c.invoiceTotalCents,
      guardReason: 'INV-SM-02: PAID requires verifiedNetPaidCents >= invoiceTotalCents',
      sideEffects: ['outbox:invoice.paid', 'ledger:post_payment'],
    },
    {
      from: 'OVERDUE',
      event: 'RECORD_FULL_PAYMENT',
      to: 'PAID',
      guard: (c) => c.invoiceTotalCents > 0 && c.verifiedNetPaidCents >= c.invoiceTotalCents,
      guardReason: 'INV-SM-02: PAID requires verifiedNetPaidCents >= invoiceTotalCents',
      sideEffects: ['outbox:invoice.paid', 'ledger:post_payment'],
    },
    {
      from: 'PARTIALLY_PAID',
      event: 'RECORD_FULL_PAYMENT',
      to: 'PAID',
      guard: (c) => c.invoiceTotalCents > 0 && c.verifiedNetPaidCents >= c.invoiceTotalCents,
      guardReason: 'INV-SM-02: PAID requires verifiedNetPaidCents >= invoiceTotalCents',
      sideEffects: ['outbox:invoice.paid', 'ledger:post_payment'],
    },
    {
      from: 'SENT',
      event: 'VOID',
      to: 'VOID',
      guard: (c) => c.verifiedNetPaidCents === 0 && (c.authorizedActor ?? true),
      guardReason: 'Cannot void a sent invoice that already has verified payments; issue a credit note/refund instead',
      sideEffects: ['outbox:invoice.voided'],
    },
    {
      from: 'OVERDUE',
      event: 'VOID',
      to: 'VOID',
      guard: (c) => c.verifiedNetPaidCents === 0 && (c.authorizedActor ?? true),
      guardReason: 'Cannot void an overdue invoice that already has verified payments',
      sideEffects: ['outbox:invoice.voided'],
    },
    {
      from: 'PAID',
      event: 'ISSUE_FULL_REFUND',
      to: 'REFUNDED',
      guard: (c) => c.verifiedNetPaidCents === 0 && (c.authorizedActor ?? true),
      guardReason: 'Full refund transition requires net paid balance to return to 0 and authorized actor',
      sideEffects: ['outbox:invoice.refunded', 'ledger:post_refund'],
    },
  ],
});

export type BookingLifecycleState =
  | 'PENDING'
  | 'CONFIRMED'
  | 'CHECKED_IN'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW';

export type BookingLifecycleEvent =
  | 'CONFIRM'
  | 'CHECK_IN'
  | 'COMPLETE'
  | 'CANCEL'
  | 'MARK_NO_SHOW';

export interface BookingTransitionContext {
  slotConflictFree: boolean;
  depositSatisfied?: boolean;
}

export const BOOKING_STATE_MACHINE = createStateMachine<
  BookingLifecycleState,
  BookingLifecycleEvent,
  BookingTransitionContext
>({
  name: 'BookingLifecycle',
  initial: 'PENDING',
  states: ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'CANCELLED', 'NO_SHOW'],
  terminalStates: ['COMPLETED', 'CANCELLED', 'NO_SHOW'],
  transitions: [
    {
      from: 'PENDING',
      event: 'CONFIRM',
      to: 'CONFIRMED',
      guard: (c) => c.slotConflictFree && (c.depositSatisfied ?? true),
      guardReason: 'Booking confirmation requires conflict-free slot and satisfied deposit policy',
      sideEffects: ['outbox:booking.confirmed'],
    },
    {
      from: 'PENDING',
      event: 'CANCEL',
      to: 'CANCELLED',
      sideEffects: ['outbox:booking.cancelled'],
    },
    {
      from: 'CONFIRMED',
      event: 'CHECK_IN',
      to: 'CHECKED_IN',
      sideEffects: ['outbox:booking.checked_in'],
    },
    {
      from: 'CONFIRMED',
      event: 'CANCEL',
      to: 'CANCELLED',
      sideEffects: ['outbox:booking.cancelled'],
    },
    {
      from: 'CONFIRMED',
      event: 'MARK_NO_SHOW',
      to: 'NO_SHOW',
      sideEffects: ['outbox:booking.no_show'],
    },
    {
      from: 'CHECKED_IN',
      event: 'COMPLETE',
      to: 'COMPLETED',
      sideEffects: ['outbox:booking.completed'],
    },
  ],
});

export type ApprovalLifecycleState = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'EXECUTED';
export type ApprovalLifecycleEvent = 'APPROVE' | 'REJECT' | 'EXPIRE' | 'EXECUTE';

export interface ApprovalTransitionContext {
  requesterId: string;
  actorId: string;
  actorAuthorized: boolean;
  expired: boolean;
}

export const APPROVAL_STATE_MACHINE = createStateMachine<
  ApprovalLifecycleState,
  ApprovalLifecycleEvent,
  ApprovalTransitionContext
>({
  name: 'ApprovalLifecycle',
  initial: 'PENDING',
  states: ['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'EXECUTED'],
  terminalStates: ['REJECTED', 'EXPIRED', 'EXECUTED'],
  transitions: [
    {
      from: 'PENDING',
      event: 'APPROVE',
      to: 'APPROVED',
      guard: (c) =>
        c.actorAuthorized &&
        !c.expired &&
        c.actorId.trim().length > 0 &&
        c.actorId.trim() !== c.requesterId.trim(),
      guardReason: 'INV-SM-03: Approval requires an authorized, non-empty actor distinct from requester before expiration',
      sideEffects: ['outbox:approval.approved'],
    },
    {
      from: 'PENDING',
      event: 'REJECT',
      to: 'REJECTED',
      guard: (c) => c.actorAuthorized,
      guardReason: 'Only an authorized reviewer may reject an approval request',
      sideEffects: ['outbox:approval.rejected'],
    },
    {
      from: 'PENDING',
      event: 'EXPIRE',
      to: 'EXPIRED',
      guard: (c) => c.expired,
      guardReason: 'Cannot expire an approval before its expiration deadline',
      sideEffects: ['outbox:approval.expired'],
    },
    {
      from: 'APPROVED',
      event: 'EXECUTE',
      to: 'EXECUTED',
      guard: (c) => !c.expired && c.actorAuthorized,
      guardReason: 'INV-SM-03: Execution requires non-expired APPROVED state and authorized execution context',
      sideEffects: ['outbox:approval.executed'],
    },
  ],
});
