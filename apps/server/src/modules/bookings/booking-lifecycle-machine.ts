/**
 * U01 — Native Booking Lifecycle State Machine (Engine E01 / CCA-001).
 *
 * Compiles KEYFLOW OS's operational booking lifecycle through `createStateMachine`
 * from `@keyflow/shared`, making Engine E01 the authoritative transition guard on
 * `BookingsService` (`updateBookingStatus`, `confirmBooking`, `rescheduleBooking`).
 *
 * Invariants preserved:
 *  - `COMPLETED` is terminal: cannot regress to `PENDING`, `CONFIRMED`, `CANCELLED`, or `NO_SHOW`.
 *  - `CANCELLED` and `NO_SHOW` cannot jump directly to `COMPLETED` (and `CANCELLED` cannot
 *    become `NO_SHOW`); they must be reinstated (`PENDING` or `CONFIRMED`) through `claimSlot`
 *    so the slot overlap advisory lock is re-acquired first (V1-16).
 *  - Idempotent same-state transitions (`from === to`, e.g. `COMPLETED -> COMPLETED` or
 *    `CANCELLED -> CANCELLED`) remain no-op safe per `booking-settlement` / `FOLLOW3-D18`.
 *
 * Zero LLM calls. Deterministic O(1) evaluation.
 */
import { BadRequestException, ConflictException } from '@nestjs/common';
import { createStateMachine, type StateTransitionResult } from '@keyflow/shared';

export type NativeBookingStatus =
  | 'UNCONFIRMED'
  | 'PENDING'
  | 'CONFIRMED'
  | 'CANCELLED'
  | 'COMPLETED'
  | 'NO_SHOW';

export type NativeBookingEvent =
  | 'HOLD_UNCONFIRMED'
  | 'SET_PENDING'
  | 'CONFIRM'
  | 'COMPLETE'
  | 'CANCEL'
  | 'MARK_NO_SHOW';

const STATUS_TO_EVENT: Readonly<Record<NativeBookingStatus, NativeBookingEvent>> = {
  UNCONFIRMED: 'HOLD_UNCONFIRMED',
  PENDING: 'SET_PENDING',
  CONFIRMED: 'CONFIRM',
  COMPLETED: 'COMPLETE',
  CANCELLED: 'CANCEL',
  NO_SHOW: 'MARK_NO_SHOW',
};

export const NATIVE_BOOKING_STATE_MACHINE = createStateMachine<
  NativeBookingStatus,
  NativeBookingEvent,
  Record<string, never>
>({
  name: 'NativeBookingLifecycle',
  initial: 'PENDING',
  states: ['UNCONFIRMED', 'PENDING', 'CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW'],
  terminalStates: ['COMPLETED'],
  transitions: [
    // From UNCONFIRMED (waitlist placeholder hold)
    { from: 'UNCONFIRMED', event: 'CONFIRM', to: 'CONFIRMED', sideEffects: ['booking.confirmed'] },
    { from: 'UNCONFIRMED', event: 'SET_PENDING', to: 'PENDING', sideEffects: ['booking.pending'] },
    { from: 'UNCONFIRMED', event: 'CANCEL', to: 'CANCELLED', sideEffects: ['booking.cancelled'] },
    // From PENDING
    { from: 'PENDING', event: 'CONFIRM', to: 'CONFIRMED', sideEffects: ['booking.confirmed'] },
    { from: 'PENDING', event: 'COMPLETE', to: 'COMPLETED', sideEffects: ['booking.completed'] },
    { from: 'PENDING', event: 'CANCEL', to: 'CANCELLED', sideEffects: ['booking.cancelled'] },
    { from: 'PENDING', event: 'MARK_NO_SHOW', to: 'NO_SHOW', sideEffects: ['booking.no_show'] },
    // From CONFIRMED
    { from: 'CONFIRMED', event: 'SET_PENDING', to: 'PENDING', sideEffects: ['booking.pending'] },
    { from: 'CONFIRMED', event: 'COMPLETE', to: 'COMPLETED', sideEffects: ['booking.completed'] },
    { from: 'CONFIRMED', event: 'CANCEL', to: 'CANCELLED', sideEffects: ['booking.cancelled'] },
    { from: 'CONFIRMED', event: 'MARK_NO_SHOW', to: 'NO_SHOW', sideEffects: ['booking.no_show'] },
    // From CANCELLED (V1-16 reinstatement re-acquires slot lock via claimSlot)
    { from: 'CANCELLED', event: 'CONFIRM', to: 'CONFIRMED', sideEffects: ['booking.reinstated'] },
    { from: 'CANCELLED', event: 'SET_PENDING', to: 'PENDING', sideEffects: ['booking.reinstated'] },
    // From NO_SHOW (V1-16 reinstatement or explicit cancellation)
    { from: 'NO_SHOW', event: 'CONFIRM', to: 'CONFIRMED', sideEffects: ['booking.reinstated'] },
    { from: 'NO_SHOW', event: 'SET_PENDING', to: 'PENDING', sideEffects: ['booking.reinstated'] },
    { from: 'NO_SHOW', event: 'CANCEL', to: 'CANCELLED', sideEffects: ['booking.cancelled'] },
  ],
});

/**
 * Authoritative E01 guard for booking status changes.
 * Same-state idempotent writes are allowed cleanly; illegal state transitions throw 409 ConflictException.
 */
export function assertBookingStatusTransition(
  currentStatus: string,
  targetStatus: NativeBookingStatus,
): StateTransitionResult<NativeBookingStatus, NativeBookingEvent> | { idempotent: true; status: NativeBookingStatus } {
  const from = currentStatus as NativeBookingStatus;
  if (from === targetStatus) {
    return { idempotent: true, status: targetStatus };
  }
  const event = STATUS_TO_EVENT[targetStatus];
  const result = NATIVE_BOOKING_STATE_MACHINE.transition(from, event, {});
  if (!result.allowed) {
    throw new ConflictException({
      code: 'ILLEGAL_BOOKING_TRANSITION',
      message: `Cannot transition booking from ${from} to ${targetStatus}: ${result.reason}`,
      machine: result.machine,
      from,
      to: targetStatus,
      reasonCode: result.code,
    });
  }
  return result;
}

/**
 * Authoritative E01 guard for booking rescheduling.
 * Terminal (`COMPLETED`) and `CANCELLED` bookings cannot be rescheduled.
 */
export function assertBookingReschedulable(currentStatus: string): void {
  const state = currentStatus as NativeBookingStatus;
  if (NATIVE_BOOKING_STATE_MACHINE.isTerminal(state) || state === 'CANCELLED') {
    throw new BadRequestException('Cannot reschedule a cancelled or completed booking');
  }
}
