/**
 * V1-FU-BLUEPRINT-CONCURRENT-SEED: seeding a business blueprint is safe when
 * several callers reach it at once, REAL BlueprintService, REAL database.
 *
 * BlueprintService.seedFromBusiness creates the one business_blueprints row a
 * business has (business_id is unique). It is reached lazily, by the first
 * getBlueprint / updateBlueprint for a business, from request handlers,
 * background mirrors and transactions alike. Before this packet the row was
 * written by `businessBlueprint.upsert({ where, create, update: {} })`, which
 * Prisma 6.19 runs as SELECT then INSERT (an upsert with an empty `update` is
 * not sent as INSERT ... ON CONFLICT; measured, see the packet return). Two
 * callers that both read "no row" both INSERT; the second raises 23505 on
 * business_blueprints_business_id_key, and when it runs inside a Postgres
 * transaction that transaction is aborted, so the caller's next statement
 * fails with 25P02 whatever it does with the error.
 *
 * WHAT IS PROVEN HERE
 * -------------------
 *   BCS-01  eight seed calls for one fresh business, all held at the INSERT
 *           behind one barrier and released together: none rejects, exactly
 *           one row exists, every caller gets that row. Five trials, each on
 *           its own business.
 *   BCS-02  a caller that loses the race INSIDE its own $transaction keeps a
 *           usable transaction: the seed read resolves, the write it makes
 *           afterwards succeeds and the transaction commits.
 *   BCS-03  what the first seed writes (pinned: unchanged by this packet).
 *   BCS-04  a seed for a business that already has a row writes nothing: every
 *           column, updated_at included, is as it was (pinned: unchanged).
 *
 * THE BARRIER IS A DATABASE LOCK, NOT LUCK
 * ----------------------------------------
 * Every lock is this suite's own fixture, so nothing another suite runs on
 * the shared test database waits on it, and only backends waiting on this
 * fixture are counted (review R1; a table lock here would hold every suite's
 * blueprint write and could count one of them as the waiter).
 * BCS-01: the test holds ITS business row FOR UPDATE in its own transaction.
 * The INSERT's foreign-key check needs FOR KEY SHARE on that row, so every
 * caller stops inside the INSERT, after any existence read it makes. The test
 * waits until pg_blocking_pids() shows eight backends blocked behind its own
 * backend (directly, or behind another caller's uncommitted row for the same
 * business), then commits, and asserts that each of the eight was waiting in
 * an INSERT into business_blueprints.
 * BCS-02: the winner seeds first, through the service, inside a transaction
 * the test keeps open: its uncommitted row holds this business's unique key.
 * The transactional caller then seeds; its backend pid is read inside its own
 * transaction, and the test waits until THAT backend is blocked by the
 * winner's backend, then commits the winner. The transactional caller is the
 * loser every time, and the case asserts that it was observed waiting in its
 * INSERT into business_blueprints behind the winner, so it cannot pass without
 * the loser having reached the INSERT.
 *
 * Fixtures: prefix `v92w_` (registered in test/helpers/fixture-prefixes.json);
 * hard-deleted by raw SQL in beforeAll and afterAll. The barrier needs
 * committed rows and several connections, so nothing is wrapped in a rolled
 * back transaction.
 *
 * REQUIRES: DATABASE_URL with migrations applied.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';
import type { BlueprintService } from '../src/modules/blueprint/blueprint.service';

// Load repo-root .env BEFORE importing anything that reads DATABASE_URL.
loadEnv({ path: path.resolve(__dirname, '../../../.env') });

vi.setConfig({ testTimeout: 60_000 });

const P = 'v92w_';
const CALLERS = 8;
const TRIALS = 5;
const BARRIER_TIMEOUT_MS = 15_000;
const TX_OPTIONS = { timeout: 30_000, maxWait: 15_000 };

const ID = {
  owner: `${P}owner`,
  race: (trial: number) => `${P}race${trial}`,
  txBiz: `${P}txbiz`,
  firstBiz: `${P}first`,
  keptBiz: `${P}kept`,
};

type Db = (typeof import('@keyflow/db'))['db'];
type SeedRow = Awaited<ReturnType<BlueprintService['seedFromBusiness']>>;

let db: Db;
let service: BlueprintService;

/** A collaborator seeding never reaches: any use is a failure, not a silent no-op. */
function unreached<T extends object>(name: string): T {
  return new Proxy({} as T, {
    get(_target, prop) {
      throw new Error(`${name}.${String(prop)} is not part of seeding a blueprint`);
    },
  });
}

async function cleanup() {
  for (const sql of [
    `DELETE FROM team_activity_logs WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM business_blueprints WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    await db.$executeRawUnsafe(sql);
  }
}

async function createBusiness(id: string, extra: Record<string, unknown> = {}) {
  await db.business.create({
    data: { id, name: `${id} name`, slug: `${P}${id.slice(P.length)}-slug`, ownerId: ID.owner, currency: 'TTD', ...extra },
  });
}

interface Waiter { pid: number; query: string; blockedBy: number[] }

/** The statement a seed waits in, on the old and the new code alike. */
const BLUEPRINT_INSERT = /^INSERT INTO "public"\."business_blueprints"/;

/**
 * Backends blocked by `holderPid`, directly or behind a backend that is. The
 * holder's only contended locks are this suite's fixture rows, so these are
 * backends waiting on this fixture and no other suite's.
 */
async function blockedBehind(holderPid: number): Promise<Waiter[]> {
  return db.$queryRaw<Waiter[]>`
    WITH RECURSIVE blocked(pid) AS (
      SELECT a.pid FROM pg_stat_activity a WHERE ${holderPid}::int = ANY(pg_blocking_pids(a.pid))
      UNION
      SELECT a.pid FROM pg_stat_activity a JOIN blocked b ON b.pid = ANY(pg_blocking_pids(a.pid))
    )
    SELECT a.pid::int AS pid, a.query AS query, pg_blocking_pids(a.pid)::int[] AS "blockedBy"
      FROM blocked b JOIN pg_stat_activity a ON a.pid = b.pid
     ORDER BY a.pid`;
}

/** Polls `probe` until it returns a value; throws `what` if the barrier never forms. */
async function waitFor<T>(what: () => string, probe: () => Promise<T | null>): Promise<T> {
  const deadline = Date.now() + BARRIER_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const found = await probe();
    if (found !== null) return found;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`barrier did not form: ${what()}`);
}

/**
 * Resolves with the `expected` backends waiting behind `holderPid`, each seen
 * in `statement`.
 *
 * One sample is not enough to read the statement: `pg_blocking_pids` reads the
 * live lock table, while `pg_stat_activity.query` comes from the activity
 * snapshot the sampling statement took a moment earlier. A backend that sent
 * BEGIN and then its INSERT between the two reads shows as blocked with the
 * text "BEGIN" (seen in CI, merge-queue run 46708215222). Each poll is a new
 * statement and so a new snapshot; the barrier has formed only when every
 * waiter is both blocked and shown in the statement it waits in. A waiter
 * that never reaches that statement makes the wait throw.
 */
async function waitForBlocked(holderPid: number, expected: number, statement: RegExp): Promise<Waiter[]> {
  let seen: Waiter[] = [];
  return waitFor(
    () => `${seen.filter((w) => statement.test(w.query)).length} of ${expected} callers blocked in ${statement} behind backend ${holderPid}; `
      + `waiting now: ${JSON.stringify(seen.map((w) => [w.pid, w.query.slice(0, 60)]))}`,
    async () => {
      seen = await blockedBehind(holderPid);
      const inStatement = seen.filter((w) => statement.test(w.query));
      return inStatement.length >= expected ? inStatement : null;
    },
  );
}

/**
 * Resolves once backend `pid` itself is blocked by `holderPid` and shown in
 * `statement` (same two-reads rule as waitForBlocked).
 */
async function waitForBackendBlockedBy(pid: number, holderPid: number, statement: RegExp): Promise<Waiter> {
  let last: Waiter | undefined;
  return waitFor(
    () => `backend ${pid} never waited in ${statement} behind backend ${holderPid}; last seen: ${JSON.stringify(last ? [last.blockedBy, last.query.slice(0, 60)] : null)}`,
    async () => {
      const rows = await db.$queryRaw<Waiter[]>`
        SELECT a.pid::int AS pid, a.query AS query, pg_blocking_pids(a.pid)::int[] AS "blockedBy"
          FROM pg_stat_activity a WHERE a.pid = ${pid}::int`;
      last = rows[0];
      return last?.blockedBy.includes(holderPid) && statement.test(last.query) ? last : null;
    },
  );
}

async function backendPid(client: { $queryRaw: Db['$queryRaw'] }): Promise<number> {
  const rows = await client.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid()::int AS pid`;
  return rows[0].pid;
}

const messageOf = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason));

beforeAll(async () => {
  const dbMod = await import('@keyflow/db');
  db = dbMod.db;
  const { PrismaService } = await import('../src/core/prisma/prisma.service');
  const { BlueprintService: Service } = await import('../src/modules/blueprint/blueprint.service');
  service = new Service(
    new PrismaService(),
    unreached('TemporalFlowService'),
    unreached('GenomeScoringService'),
    unreached('KeyGenomeService'),
    unreached('GenomeModuleReadinessService'),
    unreached('KeyGenomeBackfillService'),
    unreached('EventEmitter2'),
  );

  await cleanup();
  await db.user.create({ data: { id: ID.owner, email: `${P}owner@test.local`, name: ID.owner, role: 'USER' } });
});

afterAll(async () => {
  if (db) await cleanup();
});

describe('BCS-01: concurrent seeds for one fresh business', () => {
  it(`${CALLERS} callers released together: none rejects, one row, every caller gets it (${TRIALS} trials)`, async () => {
    for (let trial = 0; trial < TRIALS; trial++) {
      const businessId = ID.race(trial);
      await createBusiness(businessId);

      let settled: Promise<Array<PromiseSettledResult<SeedRow>>> | undefined;
      let held: Waiter[] = [];
      await db.$transaction(async (holder) => {
        const holderPid = await backendPid(holder);
        await holder.$queryRaw`SELECT id FROM businesses WHERE id = ${businessId} FOR UPDATE`;
        settled = Promise.allSettled(Array.from({ length: CALLERS }, () => service.seedFromBusiness(businessId)));
        held = await waitForBlocked(holderPid, CALLERS, BLUEPRINT_INSERT);
      }, TX_OPTIONS);
      const results = await settled!;

      // Not vacuous: all CALLERS were held, each inside its INSERT of this business's row.
      expect(held, `trial ${trial}: callers held in the INSERT`).toHaveLength(CALLERS);
      expect(held.map((w) => BLUEPRINT_INSERT.test(w.query)), `trial ${trial}: ${JSON.stringify(held.map((w) => w.query.slice(0, 60)))}`)
        .toEqual(Array(CALLERS).fill(true));

      const rejections = results.flatMap((r) => (r.status === 'rejected' ? [messageOf(r.reason)] : []));
      expect(rejections, `trial ${trial}: rejected seed calls`).toEqual([]);

      const rows = await db.businessBlueprint.findMany({ where: { businessId }, select: { id: true } });
      expect(rows, `trial ${trial}: rows for the business`).toHaveLength(1);

      const returnedIds = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value.id] : []));
      expect(returnedIds, `trial ${trial}: ids returned to the callers`).toEqual(Array(CALLERS).fill(rows[0].id));
    }
  });
});

describe('BCS-02: a seed that loses the race inside a caller transaction', () => {
  it('does not abort that transaction: the seed read resolves, the later write succeeds, the transaction commits', async () => {
    const businessId = ID.txBiz;
    await createBusiness(businessId);

    let seedError: string | null = null;
    let loser: Promise<{ name: string | undefined } | null> | undefined;
    let winnerRowId = '';
    let winnerPid = 0;
    let loserWait: Waiter | undefined;
    let announceLoserPid: (pid: number) => void = () => undefined;
    const loserPid = new Promise<number>((resolve) => { announceLoserPid = resolve; });

    await db.$transaction(async (winner) => {
      winnerPid = await backendPid(winner);
      // The winner's row, uncommitted: this business's unique key is now held
      // by this transaction and by nothing else in the database.
      winnerRowId = (await service.seedFromBusiness(businessId, winner)).id;

      // The transactional caller, shaped as the onboarding completion is: it
      // reads the blueprint in its transaction, tolerates a failed read, and
      // then writes its own row in the same transaction.
      loser = db.$transaction(async (tx) => {
        announceLoserPid(await backendPid(tx));
        const blueprint = await service.getBlueprint(businessId, tx).catch((err: unknown) => {
          seedError = messageOf(err);
          return null;
        });
        await tx.teamActivityLog.create({
          data: {
            businessId,
            userId: ID.owner,
            module: 'settings',
            action: 'v92w_after_seed',
            entityType: 'business',
            entityId: businessId,
            title: 'Write made after the blueprint seed, in the same transaction',
          },
        });
        return blueprint ? { name: blueprint.identity?.name } : null;
      }, TX_OPTIONS);
      loser.catch(() => undefined); // judged below; never an unhandled rejection

      loserWait = await waitForBackendBlockedBy(await loserPid, winnerPid, BLUEPRINT_INSERT);
    }, TX_OPTIONS);

    // Not vacuous: the transactional caller's own backend was waiting, behind
    // the winner, in its INSERT of this business's row when the winner committed.
    expect(loserWait?.blockedBy).toContain(winnerPid);
    expect(loserWait?.query).toMatch(BLUEPRINT_INSERT);

    const outcome = await loser!.then(
      (value) => ({ committed: true as const, value }),
      (reason: unknown) => ({ committed: false as const, reason: messageOf(reason) }),
    );

    expect({ seedError, outcome }, 'the losing transaction').toEqual({
      seedError: null,
      outcome: { committed: true, value: { name: `${businessId} name` } },
    });

    const rows = await db.businessBlueprint.findMany({ where: { businessId }, select: { id: true } });
    expect(rows).toEqual([{ id: winnerRowId }]);
    expect(
      await db.teamActivityLog.count({ where: { businessId, action: 'v92w_after_seed' } }),
      'the write made after the seed is committed',
    ).toBe(1);
  });
});

describe('BCS-03: what the first seed writes', () => {
  it('mirrors the Business row, leaves the genesis sections empty and scores what it wrote', async () => {
    const businessId = ID.firstBiz;
    await createBusiness(businessId, {
      industry: 'Bakery',
      tagline: 'Fresh daily',
      revenueModel: 'PRODUCT',
      primaryColor: '#112233',
      metaData: { idealCustomer: 'Office workers' },
    });

    const returned = await service.seedFromBusiness(businessId);
    const stored = await db.businessBlueprint.findUniqueOrThrow({ where: { businessId } });

    expect(returned).toEqual(stored);
    expect(stored).toMatchObject({
      businessId,
      schemaVersion: 2,
      identity: { name: `${businessId} name`, industry: 'Bakery', tagline: 'Fresh daily' },
      operatingModel: { revenueModel: 'PRODUCT' },
      goals: {},
      constraints: {},
      brand: { primaryColor: '#112233' },
      customerModel: { idealCustomer: 'Office workers' },
      financials: { currency: 'TTD' },
      intelligence: {},
      workflowModel: {},
      aiPreferences: {},
      founderProfile: {},
      legalProfile: {},
      documentProfile: {},
      readinessScore: 0,
      executiveReadinessScore: 0,
      lastAnalyzedAt: null,
      lastGenomeSyncAt: null,
    });
    expect(stored.completeness).toBeGreaterThan(0);
    expect(stored.confidenceScores).toMatchObject({ financials: expect.any(Number), founderProfile: 0 });
    expect((stored.confidenceScores as Record<string, number>).identity).toBeGreaterThan(0);
  });
});

describe('BCS-04: a seed for a business that already has a blueprint', () => {
  it('returns the stored row and writes nothing: edited fields, scores and updated_at are as they were', async () => {
    const businessId = ID.keptBiz;
    await createBusiness(businessId);
    await service.seedFromBusiness(businessId);
    await db.businessBlueprint.update({
      where: { businessId },
      data: {
        identity: { name: 'Edited by the owner', mission: 'Kept' },
        legalProfile: { disclaimerAcceptedAt: '2026-01-01T00:00:00.000Z' },
        completeness: 77,
        readinessScore: 41,
        confidenceScores: { identity: 99 },
        schemaVersion: 1,
      },
    });
    // The Business row has since changed: a second seed must not mirror it over the stored row.
    await db.business.update({ where: { id: businessId }, data: { name: `${businessId} renamed` } });
    const before = await db.businessBlueprint.findUniqueOrThrow({ where: { businessId } });

    const returned = await service.seedFromBusiness(businessId);

    const after = await db.businessBlueprint.findUniqueOrThrow({ where: { businessId } });
    expect(after).toEqual(before);
    expect(returned).toEqual(before);
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
  });
});
