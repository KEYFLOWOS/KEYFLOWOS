/**
 * V1-TEST-LOCK-PROBE-HELPER: self-tests of test/helpers/pg-lock-probe.js on
 * recorded samples (no database).
 *
 * - Holders (RND-G 2.3): a holder counts only when two consecutive samples
 *   agree on backend, transaction start and state. A holder seen once (a stale
 *   activity row paired with a live lock graph) is not counted.
 * - Lock modes (RND-G P2.3): the lock sets are those read from pg_locks on main
 *   with a real seed stopped in its INSERT and a writer stopped at the blueprint
 *   row lock. A backend whose transaction wrote the table earlier and now waits
 *   at a row lock is not taken for an INSERT waiter; a second backend queued on
 *   the tuple lock is found.
 */
import { describe, expect, it } from 'vitest';
import { confirmedHolders, createHolderTally, matchesLockMode, type PgLock } from './helpers/pg-lock-probe.js';

const IDLE = 'idle in transaction';

describe('pg-lock-probe: confirmed holders', () => {
  it('a holder seen in one of two recorded samples is not counted; one seen in both, in the same state, is', () => {
    const first = [
      { pid: 101, xs: '2026-12-04 10:00:00.100+00', state: IDLE, query: 'UPDATE "public"."businesses" …' },
      { pid: 202, xs: '2026-12-04 10:00:00.200+00', state: IDLE, query: 'SELECT 1' },
    ];
    const second = [{ pid: 101, xs: '2026-12-04 10:00:00.100+00', state: IDLE, query: 'UPDATE "public"."businesses" …' }];
    expect(confirmedHolders([first])).toEqual([]);
    expect(confirmedHolders([first, second])).toEqual(['101@2026-12-04 10:00:00.100+00: UPDATE "public"."businesses" …']);
  });

  it('agreement must be on consecutive samples, the same transaction and the same state', () => {
    const a = { pid: 7, xs: 't1', state: IDLE, query: 'q' };
    // Seen, gone, seen again: never twice in a row.
    expect(confirmedHolders([[a], [], [a]])).toEqual([]);
    // Same backend, a new transaction: a different holder.
    expect(confirmedHolders([[a], [{ ...a, xs: 't2' }]])).toEqual([]);
    // Same transaction, its state changed between samples.
    expect(confirmedHolders([[a], [{ ...a, state: 'idle in transaction (aborted)' }]])).toEqual([]);
    const tally = createHolderTally();
    tally.record([a]);
    tally.record([a]);
    tally.record([a]);
    expect(tally.samples).toBe(3);
    expect(tally.holders()).toEqual(['7@t1: q']);
  });
});

const lock = (locktype: string, relation: string | null, mode: string, granted: boolean): PgLock => ({ locktype, relation, mode, granted });

/** A seed stopped in its INSERT on a conflicting uncommitted row. */
const INSERT_WAITER: PgLock[] = [
  lock('relation', 'business_blueprints', 'RowExclusiveLock', true),
  lock('virtualxid', null, 'ExclusiveLock', true),
  lock('transactionid', null, 'ShareLock', false),
];
/** A writer stopped at the row lock (SELECT … FOR NO KEY UPDATE), first in line. */
const ROW_LOCK_WAITER: PgLock[] = [
  lock('relation', 'business_blueprints', 'RowShareLock', true),
  lock('tuple', 'business_blueprints', 'ExclusiveLock', true),
  lock('transactionid', null, 'ShareLock', false),
];
/** The same, in a transaction that wrote the table earlier: RowExclusiveLock is the transaction's. */
const EARLIER_WRITER_AT_ROW_LOCK: PgLock[] = [
  lock('relation', 'business_blueprints', 'RowExclusiveLock', true),
  ...ROW_LOCK_WAITER,
];
/** A second writer queued behind the first, on the tuple lock itself. */
const QUEUED_ON_TUPLE: PgLock[] = [
  lock('relation', 'business_blueprints', 'RowShareLock', true),
  lock('tuple', 'business_blueprints', 'ExclusiveLock', false),
];

const INSERT = { relation: 'business_blueprints', holds: 'RowExclusiveLock', waitsOn: ['transactionid', 'tuple'], atRowLock: false };
const ROW_LOCK = { relation: 'business_blueprints', holds: 'RowShareLock', waitsOn: ['transactionid', 'tuple'], atRowLock: true };

describe('pg-lock-probe: waiters by lock mode', () => {
  it('a backend whose transaction wrote the table earlier and now waits at a row lock is not taken for an INSERT waiter', () => {
    expect(matchesLockMode(INSERT_WAITER, INSERT)).toBe(true);
    expect(matchesLockMode(EARLIER_WRITER_AT_ROW_LOCK, INSERT)).toBe(false);
    expect(matchesLockMode(ROW_LOCK_WAITER, INSERT)).toBe(false);
    // Nor is one that wrote the table earlier and now waits at a row of another table.
    const atAnotherTablesRow: PgLock[] = [
      lock('relation', 'business_blueprints', 'RowExclusiveLock', true),
      lock('relation', 'genome_facts', 'RowExclusiveLock', true),
      lock('tuple', 'genome_facts', 'ExclusiveLock', true),
      lock('transactionid', null, 'ShareLock', false),
    ];
    expect(matchesLockMode(atAnotherTablesRow, INSERT)).toBe(false);
    // It is a row-lock waiter.
    expect(matchesLockMode(EARLIER_WRITER_AT_ROW_LOCK, ROW_LOCK)).toBe(true);
  });

  it('a second backend queued on the tuple lock is found; an INSERT waiter is not a row-lock waiter', () => {
    expect(matchesLockMode(QUEUED_ON_TUPLE, ROW_LOCK)).toBe(true);
    expect(matchesLockMode(ROW_LOCK_WAITER, ROW_LOCK)).toBe(true);
    expect(matchesLockMode(INSERT_WAITER, ROW_LOCK)).toBe(false);
    // Waiting on a tuple lock of another table, or not waiting at all, is not a match.
    expect(matchesLockMode([lock('relation', 'business_blueprints', 'RowShareLock', true), lock('tuple', 'genome_facts', 'ExclusiveLock', false)], ROW_LOCK)).toBe(false);
    expect(matchesLockMode(ROW_LOCK_WAITER.map((l) => ({ ...l, granted: true })), ROW_LOCK)).toBe(false);
    // Only the lock types named are waited on.
    expect(matchesLockMode(QUEUED_ON_TUPLE, { ...ROW_LOCK, waitsOn: ['transactionid'] })).toBe(false);
  });

  it('refuses an incomplete spec rather than matching everything', () => {
    expect(() => matchesLockMode(INSERT_WAITER, { relation: 'business_blueprints', holds: 'RowExclusiveLock', waitsOn: [] } as never)).toThrow(TypeError);
  });
});
