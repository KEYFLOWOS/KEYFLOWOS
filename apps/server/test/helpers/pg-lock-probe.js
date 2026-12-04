/**
 * Lock probes for the real-database race suites (V1-TEST-LOCK-PROBE-HELPER,
 * RND-G-DATA-INTEGRITY 2.3 and P2.3).
 *
 * WHY ONE HELPER. Each race suite used to write its own pg_blocking_pids probe,
 * and several read pg_stat_activity's state or query in the same statement.
 * Those two do not describe the same moment:
 *  - pg_stat_activity is a snapshot of backend status, taken once per
 *    transaction (https://www.postgresql.org/docs/current/monitoring-stats.html);
 *  - pg_blocking_pids and pg_locks read the live lock table.
 * So one sample can pair a backend's older state or statement text with a lock
 * graph from a moment later. The rules this file keeps:
 *  1. A holder seen in one sample is not counted. It counts only when two
 *     consecutive samples agree on the backend, its transaction start and its
 *     state (sampleConfirmedHolders, confirmedHolders).
 *  2. A waiter is identified by its locks, which come from the live lock table,
 *     not by the statement text Prisma happens to generate (waitForLockWaiter,
 *     matchesLockMode).
 *
 * LOCK MODES (https://www.postgresql.org/docs/current/explicit-locking.html).
 * An INSERT, UPDATE or DELETE takes RowExclusiveLock on its table; SELECT ... FOR
 * UPDATE and its variants take RowShareLock. A backend stopped at a row another
 * transaction holds takes the tuple lock and waits on that transaction's id; a
 * second backend queued behind it waits on the tuple lock itself. An INSERT
 * stopped on a conflicting uncommitted row waits on the transaction id and holds
 * no tuple lock. Caveat: relation locks belong to the transaction, not to the
 * statement. RowExclusiveLock means "this transaction has written the table",
 * not "is waiting in a write now". So a probe matches four things: the relation,
 * the mode held on it, the lock waited on, and the row the backend is at, if any
 * (the relation it holds or waits for a tuple lock on: `rowLockOn`).
 *
 * INSERT ... ON CONFLICT (Prisma's createMany with skipDuplicates) inserts
 * speculatively: a second inserter can wait on the first one's speculative
 * insertion token (pg_locks locktype 'speculative token') before it waits on
 * its transaction id. A spec for such an INSERT names both. An INSERT whose
 * row is written can also stop in its foreign-key check, at the referenced row
 * (a tuple lock on that table): a separate spec, rowLockOn that table. The
 * shapes BCS-01's seeds take were read on Postgres (test/pg-lock-probe.test.ts).
 *
 * The probes take a runner, `(sql, params) => Promise<rows>`, so the same code
 * serves Prisma (prismaRunner) and a pg Client of its own (pgRunner).
 *
 * JavaScript on purpose, like sql-like.js: apps/server/tsconfig.json pins
 * rootDir to ./src, and a TypeScript helper here fails the server typecheck.
 * apps/server/src/core/config/pg-lock-probe-census.spec.ts keeps new suites on
 * this helper.
 */

/** Idle-in-transaction states: a transaction open between round trips. */
export const IDLE_IN_TRANSACTION = Object.freeze(['idle in transaction', 'idle in transaction (aborted)']);

/**
 * A runner over Prisma's raw query (`$queryRawUnsafe(sql, ...params)`).
 * @param {{ $queryRawUnsafe: (sql: string, ...params: unknown[]) => Promise<unknown> }} db
 */
export function prismaRunner(db) {
  return async (sql, params = []) => /** @type {any[]} */ (await db.$queryRawUnsafe(sql, ...params));
}

/**
 * A runner over a pg Client (`client.query(sql, params)`).
 * @param {{ query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> }} client
 */
export function pgRunner(client) {
  return async (sql, params = []) => (await client.query(sql, params)).rows;
}

const BEHIND = `WITH RECURSIVE behind(pid) AS (
       SELECT a.pid FROM pg_stat_activity a WHERE $1::int = ANY(pg_blocking_pids(a.pid))
       UNION
       SELECT a.pid FROM pg_stat_activity a JOIN behind b ON b.pid = ANY(pg_blocking_pids(a.pid))
     )`;

/**
 * How many backends wait in Postgres on a lock backend `pid` holds, directly or
 * queued behind another such waiter (pg_blocking_pids, followed transitively).
 * A backend waiting on anything else is not counted. Reads no activity column.
 * @param {(sql: string, params?: unknown[]) => Promise<any[]>} run
 * @param {number} pid
 * @returns {Promise<number>}
 */
export async function waitersBehind(run, pid) {
  const rows = await run(`${BEHIND} SELECT count(*)::int AS n FROM behind`, [pid]);
  return Number(rows[0]?.n ?? 0);
}

/**
 * The backends behind `holderPid` (as waitersBehind counts them), each with what
 * blocks it and every lock it holds or waits for, read from pg_locks: the live
 * lock table, the same source as pg_blocking_pids. Reads no activity column.
 * @param {(sql: string, params?: unknown[]) => Promise<any[]>} run
 * @param {number} holderPid
 */
export async function lockWaitersBehind(run, holderPid) {
  const rows = await run(
    `${BEHIND}
     SELECT b.pid::int AS pid, pg_blocking_pids(b.pid)::int[] AS "blockedBy",
            COALESCE((SELECT json_agg(json_build_object('locktype', l.locktype, 'relation', c.relname,
                                                        'mode', l.mode, 'granted', l.granted))
                        FROM pg_locks l LEFT JOIN pg_class c ON c.oid = l.relation
                       WHERE l.pid = b.pid
                         AND (l.database IS NULL OR l.database = (SELECT oid FROM pg_database WHERE datname = current_database()))),
                     '[]'::json) AS locks
       FROM behind b
      ORDER BY b.pid`,
    [holderPid],
  );
  return rows.map((r) => ({
    pid: Number(r.pid),
    blockedBy: (r.blockedBy ?? []).map(Number),
    locks: typeof r.locks === 'string' ? JSON.parse(r.locks) : r.locks ?? [],
  }));
}

/**
 * Whether one backend's locks (pg_locks rows: locktype, relation name, mode,
 * granted) match `spec`:
 *  - it waits on exactly one lock, of a type in `spec.waitsOn` (a waited tuple
 *    lock must be on `spec.rowLockOn`);
 *  - it holds `spec.holds` on `spec.relation`;
 *  - with `spec.rowLockOn` a relation, every tuple lock it holds or waits for
 *    is on that relation, and there is one; with `spec.rowLockOn` null, it
 *    holds or waits for no tuple lock at all.
 * The last test is what tells an INSERT waiter (no tuple lock) from a backend
 * whose transaction wrote the table earlier and now waits on a row lock.
 * @param {Array<{ locktype: string, relation: string | null, mode: string, granted: boolean }>} locks
 * @param {{ relation: string, holds: string, waitsOn: string[], rowLockOn: string | null }} spec
 */
export function matchesLockMode(locks, spec) {
  if (!spec || !spec.relation || !spec.holds || !Array.isArray(spec.waitsOn) || spec.waitsOn.length === 0
    || !(spec.rowLockOn === null || (typeof spec.rowLockOn === 'string' && spec.rowLockOn.length > 0))) {
    throw new TypeError('matchesLockMode: spec needs relation, holds, waitsOn and rowLockOn (a relation or null)');
  }
  const waiting = locks.filter((l) => !l.granted);
  if (waiting.length !== 1) return false;
  const [w] = waiting;
  if (!spec.waitsOn.includes(w.locktype)) return false;
  const holds = locks.some((l) => l.granted && l.locktype === 'relation' && l.relation === spec.relation && l.mode === spec.holds);
  if (!holds) return false;
  const tuples = locks.filter((l) => l.locktype === 'tuple');
  if (spec.rowLockOn === null) return tuples.length === 0;
  return tuples.length > 0 && tuples.every((l) => l.relation === spec.rowLockOn);
}

/** Whether the locks match any of `specs` (one spec or several). */
function matchesAny(locks, specs) {
  return (Array.isArray(specs) ? specs : [specs]).some((spec) => matchesLockMode(locks, spec));
}

function shownLocks(waiters) {
  return waiters.map((w) => [w.pid, w.locks.filter((l) => l.locktype !== 'virtualxid').map((l) => `${l.locktype}:${l.relation ?? ''}:${l.mode}:${l.granted ? 'held' : 'waiting'}`)]);
}

/**
 * Poll until `n` backends behind `holderPid`, none of them in `known` (and,
 * with `pid`, only that backend), match one of `specs` (matchesLockMode).
 * Resolves with them; throws a barrier error naming what waits there if they
 * do not within `timeoutMs`.
 * @param {(sql: string, params?: unknown[]) => Promise<any[]>} run
 * @param {number} holderPid
 * @param {object | object[]} specs
 * @param {number} n
 * @param {{ known?: number[], pid?: number, timeoutMs?: number, intervalMs?: number, what?: string }} [opts]
 */
export async function waitForLockWaiters(run, holderPid, specs, n, opts = {}) {
  const { known = [], pid, timeoutMs = 20_000, intervalMs = 20, what = 'lock waiters' } = opts;
  if (!Number.isInteger(n) || n < 1) throw new TypeError('waitForLockWaiters: n must be a positive integer');
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const seen = await lockWaitersBehind(run, holderPid);
    const found = seen.filter((w) => !known.includes(w.pid) && (pid === undefined || w.pid === pid) && matchesAny(w.locks, specs));
    if (found.length >= n) return found;
    if (Date.now() > deadline) {
      throw new Error(`barrier did not form: ${what}: ${found.length} of ${n} (${JSON.stringify(specs)}); waiting behind backend ${holderPid} now: ${JSON.stringify(shownLocks(seen))}`);
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

/**
 * The first backend behind `holderPid` matching one of `specs`
 * (waitForLockWaiters with n = 1).
 * @param {(sql: string, params?: unknown[]) => Promise<any[]>} run
 * @param {number} holderPid
 * @param {object | object[]} specs
 * @param {{ known?: number[], pid?: number, timeoutMs?: number, intervalMs?: number, what?: string }} [opts]
 */
export async function waitForLockWaiter(run, holderPid, specs, opts = {}) {
  const [first] = await waitForLockWaiters(run, holderPid, specs, 1, { what: 'a lock waiter', ...opts });
  return first;
}

/**
 * A tally of holders over consecutive samples. A holder (backend pid @
 * transaction start) is confirmed only when two consecutive samples both show
 * it, in the same state; a holder seen once is not counted.
 */
export function createHolderTally() {
  /** @type {Map<string, string>} key -> state, from the previous sample */
  let previous = new Map();
  /** @type {Map<string, string>} key -> query text, confirmed holders */
  const confirmed = new Map();
  let samples = 0;
  return {
    /** @param {Array<{ pid: number, xs: string | null, state: string, query?: string | null }>} rows */
    record(rows) {
      samples += 1;
      const current = new Map();
      for (const r of rows) {
        const key = `${r.pid}@${r.xs}`;
        current.set(key, r.state);
        if (previous.get(key) === r.state && !confirmed.has(key)) confirmed.set(key, String(r.query ?? ''));
      }
      previous = current;
    },
    get samples() {
      return samples;
    },
    holders() {
      return [...confirmed].map(([key, query]) => `${key}: ${query}`);
    },
  };
}

/**
 * The confirmed holders over a list of recorded samples (createHolderTally).
 * @param {Array<Array<{ pid: number, xs: string | null, state: string, query?: string | null }>>} samples
 */
export function confirmedHolders(samples) {
  const tally = createHolderTally();
  for (const s of samples) tally.record(s);
  return tally.holders();
}

/**
 * Sample, every `intervalMs` on the runner's own connection, the backends in
 * `pids()` seen in one of `states` while another of those backends waits on a
 * lock they hold. A holder counts only when two consecutive samples agree
 * (createHolderTally). stop() ends the sampling, runs `close`, rethrows a
 * sampling error, and answers the confirmed holders and the number of samples.
 *
 * This is the one statement in the server tests that may read pg_stat_activity's
 * state or query together with pg_blocking_pids (the census in
 * apps/server/src/core/config/pg-lock-probe-census.spec.ts).
 * @param {{ run: (sql: string, params?: unknown[]) => Promise<any[]>, pids: () => number[], states?: readonly string[], intervalMs?: number, close?: () => Promise<unknown> | unknown }} opts
 */
export function sampleConfirmedHolders({ run, pids, states = IDLE_IN_TRANSACTION, intervalMs = 10, close }) {
  const tally = createHolderTally();
  let running = true;
  const loop = (async () => {
    while (running) {
      const rows = await run(
        `SELECT h.pid::int AS pid, h.xact_start::text AS xs, h.state AS state, left(h.query, 100) AS query
           FROM pg_stat_activity h
          WHERE h.pid = ANY ($1::int[])
            AND h.state = ANY ($2::text[])
            AND EXISTS (SELECT 1 FROM pg_stat_activity w
                         WHERE w.pid = ANY ($1::int[]) AND h.pid = ANY (pg_blocking_pids(w.pid)))`,
        [pids(), [...states]],
      );
      tally.record(rows);
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  })();
  // A sampling error is rethrown by stop(); until then it is not an unhandled rejection.
  loop.catch(() => undefined);
  /** @type {Promise<{ samples: number, holders: string[] }> | undefined} */
  let stopped;
  return {
    stop() {
      running = false;
      stopped ??= loop
        .finally(() => (close ? close() : undefined))
        .then(() => ({ samples: tally.samples, holders: tally.holders() }));
      return stopped;
    },
  };
}

/**
 * The timeout a race case needs (RND-G P2.4): each trial may wait `maxWaitMs`
 * for its holder transaction's connection and then up to `barrierMs` in each of
 * its `waits` barrier waits; `slackMs` covers the rest of the case. A case whose
 * timeout is below this fails with vitest's "Test timed out" instead of the
 * barrier's own error, and leaves its holder transaction and row lock open into
 * the next case. Pass it as the case's timeout.
 * @param {{ waits: number, barrierMs: number, maxWaitMs?: number, trials?: number, slackMs?: number }} opts
 * @returns {number}
 */
export function raceBudget({ waits, barrierMs, maxWaitMs = 0, trials = 1, slackMs = 10_000 }) {
  const whole = (n, min) => Number.isInteger(n) && n >= min;
  if (!whole(waits, 1) || !whole(barrierMs, 1) || !whole(maxWaitMs, 0) || !whole(trials, 1) || !whole(slackMs, 0)) {
    throw new TypeError('raceBudget: waits, barrierMs and trials must be positive integers; maxWaitMs and slackMs non-negative integers');
  }
  return trials * (maxWaitMs + waits * barrierMs) + slackMs;
}
