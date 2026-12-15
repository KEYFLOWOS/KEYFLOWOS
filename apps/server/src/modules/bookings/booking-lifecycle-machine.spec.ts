import { describe, it, expect } from 'vitest';
import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  NATIVE_BOOKING_STATE_MACHINE,
  assertBookingReschedulable,
  assertBookingStatusTransition,
  type NativeBookingStatus,
} from './booking-lifecycle-machine';

describe('U01: NativeBookingLifecycle (Engine E01 createStateMachine)', () => {
  it('permits valid operational lifecycle transitions', () => {
    const validPairs: ReadonlyArray<[NativeBookingStatus, NativeBookingStatus]> = [
      // Waitlist placeholder holds (UNCONFIRMED)
      ['UNCONFIRMED', 'CONFIRMED'],
      ['UNCONFIRMED', 'PENDING'],
      ['UNCONFIRMED', 'CANCELLED'],
      ['PENDING', 'CONFIRMED'],
      ['PENDING', 'COMPLETED'],
      ['PENDING', 'CANCELLED'],
      ['PENDING', 'NO_SHOW'],
      ['CONFIRMED', 'PENDING'],
      ['CONFIRMED', 'COMPLETED'],
      ['CONFIRMED', 'CANCELLED'],
      ['CONFIRMED', 'NO_SHOW'],
      // V1-16 reinstatements (slot re-acquired via claimSlot)
      ['CANCELLED', 'CONFIRMED'],
      ['CANCELLED', 'PENDING'],
      ['NO_SHOW', 'CONFIRMED'],
      ['NO_SHOW', 'PENDING'],
      ['NO_SHOW', 'CANCELLED'],
    ];

    for (const [from, to] of validPairs) {
      const res = assertBookingStatusTransition(from, to);
      expect('allowed' in res && res.allowed).toBe(true);
    }
  });

  it('preserves idempotent same-state transitions (COMPLETED -> COMPLETED, CANCELLED -> CANCELLED)', () => {
    const states: readonly NativeBookingStatus[] = [
      'UNCONFIRMED',
      'PENDING',
      'CONFIRMED',
      'CANCELLED',
      'COMPLETED',
      'NO_SHOW',
    ];
    for (const s of states) {
      const res = assertBookingStatusTransition(s, s);
      expect('idempotent' in res && res.idempotent).toBe(true);
    }
  });

  it('NEGATIVE CONTROL: refuses all outgoing transitions from terminal COMPLETED state', () => {
    const targets: readonly NativeBookingStatus[] = [
      'UNCONFIRMED',
      'PENDING',
      'CONFIRMED',
      'CANCELLED',
      'NO_SHOW',
    ];
    for (const to of targets) {
      expect(() => assertBookingStatusTransition('COMPLETED', to)).toThrow(ConflictException);
    }
    expect(NATIVE_BOOKING_STATE_MACHINE.isTerminal('COMPLETED')).toBe(true);
  });

  it('NEGATIVE CONTROL: refuses CANCELLED/NO_SHOW/UNCONFIRMED illegal jumps and backward UNCONFIRMED regression', () => {
    expect(() => assertBookingStatusTransition('CANCELLED', 'COMPLETED')).toThrow(ConflictException);
    expect(() => assertBookingStatusTransition('CANCELLED', 'NO_SHOW')).toThrow(ConflictException);
    expect(() => assertBookingStatusTransition('NO_SHOW', 'COMPLETED')).toThrow(ConflictException);
    expect(() => assertBookingStatusTransition('UNCONFIRMED', 'COMPLETED')).toThrow(ConflictException);
    expect(() => assertBookingStatusTransition('UNCONFIRMED', 'NO_SHOW')).toThrow(ConflictException);
    expect(() => assertBookingStatusTransition('CONFIRMED', 'UNCONFIRMED')).toThrow(ConflictException);
  });

  it('enforces reschedule eligibility via E01 terminal/cancelled check', () => {
    expect(() => assertBookingReschedulable('PENDING')).not.toThrow();
    expect(() => assertBookingReschedulable('CONFIRMED')).not.toThrow();
    expect(() => assertBookingReschedulable('NO_SHOW')).not.toThrow();
    expect(() => assertBookingReschedulable('COMPLETED')).toThrow(BadRequestException);
    expect(() => assertBookingReschedulable('CANCELLED')).toThrow(BadRequestException);
  });
});
