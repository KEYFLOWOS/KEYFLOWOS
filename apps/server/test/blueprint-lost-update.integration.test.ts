/**
 * V1-FU-BLUEPRINT-LOST-UPDATE: two writers of one business's blueprint do not
 * undo each other. REAL BlueprintService, REAL scoring collaborators, REAL
 * database.
 *
 * BlueprintService.updateBlueprint merges a patch into the one
 * business_blueprints row a business has and writes every section back. The
 * read and the write must be one step per business: a writer that read the
 * row before another writer committed, and wrote afterwards, wrote its stale
 * copy of every section over that commit.
 *
 * WHAT IS PROVEN HERE
 * -------------------
 *   BLU-01  the profile mirror writes first, then a writer inside a caller's
 *           $transaction (as onboarding completion is): the mirror's identity
 *           change and the caller's legal disclaimer acceptance are both
 *           stored.
 *   BLU-02  the reverse order: the caller's transaction writes and commits
 *           first, then the mirror: the recorded disclaimer acceptance is
 *           still stored, and so is the mirror's identity change.
 *   BLU-03  two writers patch different keys of the SAME section: both keys
 *           are stored.
 *   BLU-04  a caller's $transaction writes and stays open; a writer outside
 *           any transaction waits for it; after the commit both changes are
 *           stored.
 *   BLU-05  the same, but the caller's transaction rolls back: the outside
 *           writer's change is stored and the rolled-back one is not.
 *   BLU-06  a writer stalled while it scores the genome facts holds no lock
 *           on the blueprint row, and a change committed during the stall
 *           (the disclaimer acceptance) survives the stalled writer's write.
 *   BLU-07  one writer alone stores what it stored before this packet: every
 *           column but the timestamps is pinned, for a first write (which
 *           seeds the row) and for a second write once facts exist.
 * After each race the derived columns are checked against the stored
 * sections: a write that changes nothing leaves completeness and the
 * confidence scores as the race left them.
 *
 * THE ORDER IS FIXED BY A ROW LOCK, NOT BY LUCK
 * ---------------------------------------------
 * Every lock is on a row of this suite's own fixture business, so nothing
 * another suite runs on the shared test database waits on it. BLU-01 to
 * BLU-03: the test holds the business's blueprint row FOR UPDATE in its own
 * transaction, starts the first writer, waits until pg_blocking_pids() shows
 * a backend waiting on that row behind the test's own backend, starts the
 * second writer, waits until its backend is queued behind the first, and
 * only then commits. BLU-04 and BLU-05 need no lock of the test's: the
 * caller's transaction holds the row it wrote. BLU-06 holds one genome_facts
 * row of the fixture business. Each case asserts which backend waited behind
 * which, and in which statement, so it cannot pass without the race having
 * formed; a barrier that does not form throws.
 *
 * COLLABORATORS: PrismaService, GenomeScoringService, GenomeEvidenceService,
 * GenomeFactService, GenomeModuleReadinessService, KeyGenomeService and
 * KeyGenomeBackfillService are the real classes. The fact backfill is
 * fire-and-forget in the service; here each run is recorded so a case can
 * wait for it before it reads the row. TemporalFlowService is a recorder
 * (its emit is a notification), and the EventEmitter2 is real with no
 * listener attached, so no constitution version is written.
 *
 * Fixtures: prefix `v92x_` (registered in test/helpers/fixture-prefixes.json);
 * hard-deleted by raw SQL in beforeAll and afterAll. The barriers need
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
import type { KeyGenomeBackfillService } from '../src/modules/business-genome/key-genome/key-genome-backfill.service';
import type { TemporalFlowService } from '../src/modules/temporal-flow/temporal-flow.service';

// Load repo-root .env BEFORE importing anything that reads DATABASE_URL.
loadEnv({ path: path.resolve(__dirname, '../../../.env') });

vi.setConfig({ testTimeout: 90_000 });

const P = 'v92x_';
const BARRIER_TIMEOUT_MS = 20_000;
const TX_OPTIONS = { timeout: 60_000, maxWait: 20_000 };

const ID = {
  owner: `${P}owner`,
  mirrorFirst: `${P}mirror1st`,
  callerFirst: `${P}caller1st`,
  disclaimerMirrorFirst: `${P}discMir1st`,
  disclaimerCallerFirst: `${P}discCal1st`,
  sameSection: `${P}samesec`,
  openTx: `${P}opentx`,
  rolledBack: `${P}rollback`,
  stalled: `${P}stalled`,
  single: `${P}single`,
};

const ACCEPTED_AT = '2026-11-30T12:00:00.000Z';

type Db = (typeof import('@keyflow/db'))['db'];
type Row = NonNullable<Awaited<ReturnType<Db['businessBlueprint']['findUnique']>>>;

let db: Db;
let service: BlueprintService;
/** Every fact backfill the service has started, so a case can wait for them. */
const backfills: Array<Promise<unknown>> = [];
const integrityEvents: Array<Record<string, unknown>> = [];

async function settleBackfills() {
  while (backfills.length > 0) await Promise.allSettled(backfills.splice(0));
}

async function cleanup() {
  for (const sql of [
    `DELETE FROM genome_evidence WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM genome_facts WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM genome_module_readiness WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM team_activity_logs WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM business_blueprints WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    await db.$executeRawUnsafe(sql);
  }
}

/** A fixture business with its blueprint row seeded and nothing else in flight. */
async function seededBusiness(id: string, extra: Record<string, unknown> = {}) {
  await db.business.create({
    data: { id, name: `${id} name`, slug: `${P}${id.slice(P.length)}-slug`, ownerId: ID.owner, currency: 'TTD', ...extra },
  });
  await service.seedFromBusiness(id);
}

async function stored(businessId: string): Promise<Row> {
  return db.businessBlueprint.findUniqueOrThrow({ where: { businessId } });
}

interface Waiter { pid: number; query: string; blockedBy: number[] }

/**
 * The statement a blueprint writer waits in when another transaction holds
 * the business's blueprint row: the row lock it takes before it reads the
 * row. A writer seen waiting here has not read the sections yet; before the
 * fix a writer waited in its UPDATE of the sections, its read already made.
 */
const BLUEPRINT_WRITE_WAIT = /^SELECT id FROM business_blueprints WHERE business_id = \$1 FOR NO KEY UPDATE/;
/** The statement the fact scoring waits in when a genome_facts row is held. */
const FACT_SCORE_UPDATE = /^UPDATE "public"\."genome_facts" SET/;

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
 * The first backend behind `holderPid` waiting in `statement` that is not one
 * of `known`. Only a writer of the sections is picked: the fact backfill a
 * write starts stamps the same row later, and may be waiting there too.
 */
async function waitForNewWaiter(holderPid: number, statement: RegExp, known: number[], what: string): Promise<Waiter> {
  let seen: Waiter[] = [];
  return waitFor(
    () => `${what}; waiting behind backend ${holderPid} now: ${JSON.stringify(seen.map((w) => [w.pid, w.query.slice(0, 70)]))}`,
    async () => {
      seen = await blockedBehind(holderPid);
      return seen.find((w) => statement.test(w.query) && !known.includes(w.pid)) ?? null;
    },
  );
}

/**
 * Resolves once backend `pid` itself is blocked and shown in `statement`, with
 * what blocks it.
 *
 * One sample is not enough to read the statement: `pg_blocking_pids` reads the
 * live lock table, while `pg_stat_activity.query` comes from the activity
 * snapshot the sampling statement took a moment earlier, so a backend can show
 * as blocked with the text of its previous statement (seen in CI on the
 * sibling suite, merge-queue run 46708215222). Each poll is a new snapshot;
 * the wait ends only when the backend is both blocked and shown in the
 * statement it waits in, and throws if that never happens.
 */
async function waitForBackendBlocked(pid: number, what: string, statement: RegExp): Promise<Waiter> {
  let last: Waiter | undefined;
  return waitFor(
    () => `${what}: backend ${pid} never waited in ${statement}; last seen: ${JSON.stringify(last ? [last.blockedBy, last.query.slice(0, 70)] : null)}`,
    async () => {
      const rows = await db.$queryRaw<Waiter[]>`
        SELECT a.pid::int AS pid, a.query AS query, pg_blocking_pids(a.pid)::int[] AS "blockedBy"
          FROM pg_stat_activity a WHERE a.pid = ${pid}::int`;
      last = rows[0];
      return last && last.blockedBy.length > 0 && statement.test(last.query) ? last : null;
    },
  );
}

async function backendPid(client: { $queryRaw: Db['$queryRaw'] }): Promise<number> {
  const rows = await client.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid()::int AS pid`;
  return rows[0].pid;
}

/** Runs `body` while this test's own transaction holds the business's blueprint row. */
async function holdingBlueprintRow(businessId: string, body: (holderPid: number) => Promise<void>) {
  await db.$transaction(async (holder) => {
    const holderPid = await backendPid(holder);
    await holder.$queryRaw`SELECT id FROM business_blueprints WHERE business_id = ${businessId} FOR UPDATE`;
    await body(holderPid);
  }, TX_OPTIONS);
}

/** A writer inside its caller's $transaction, as onboarding completion is; resolves its backend pid first. */
function writerInTransaction(businessId: string, patch: Parameters<BlueprintService['updateBlueprint']>[1]) {
  let announce: (pid: number) => void = () => undefined;
  const pid = new Promise<number>((resolve) => { announce = resolve; });
  const done = db.$transaction(async (tx) => {
    announce(await backendPid(tx));
    await service.updateBlueprint(businessId, patch, tx);
  }, TX_OPTIONS);
  done.catch(() => undefined); // judged by the case; never an unhandled rejection
  return { pid, done };
}

/** Server-owned disclaimer writer inside its caller's $transaction (V1-FU-BLUEPRINT-LEGAL-OWNERSHIP). */
function disclaimerWriterInTransaction(businessId: string, actorId = ID.owner) {
  let announce: (pid: number) => void = () => undefined;
  const pid = new Promise<number>((resolve) => { announce = resolve; });
  const done = (async () => {
    const record = service.recordLegalDisclaimerAccepted as unknown as (
      bizId: string,
      options: { actorId: string; tx?: unknown; deferAfterCommit?: boolean },
    ) => Promise<{
      disclaimerAcceptedAt: string;
      activityRecorded: boolean;
      blueprintUpdated: boolean;
      runAfterCommit?: () => Promise<void>;
    }>;
    const res = await db.$transaction(async (tx) => {
      announce(await backendPid(tx));
      return record.call(service, businessId, { actorId, tx, deferAfterCommit: true });
    }, TX_OPTIONS);
    if (res?.runAfterCommit) await res.runAfterCommit();
    return res;
  })();
  done.catch(() => undefined);
  return { pid, done };
}

const messageOf = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason));

/** The outcome of a writer, as a value a case can assert on. */
async function outcome(writer: Promise<unknown>): Promise<string> {
  return writer.then(() => 'written', (reason: unknown) => `rejected: ${messageOf(reason)}`);
}

/**
 * The derived columns belong to the stored sections: a write that changes no
 * section recomputes them and leaves them as they were.
 */
async function expectDerivedColumnsMatchSections(businessId: string) {
  await settleBackfills();
  const before = await stored(businessId);
  await service.updateBlueprint(businessId, {});
  await settleBackfills();
  const after = await stored(businessId);
  expect({ completeness: before.completeness, confidenceScores: before.confidenceScores }, 'derived columns the race left')
    .toEqual({ completeness: after.completeness, confidenceScores: after.confidenceScores });
}

beforeAll(async () => {
  const dbMod = await import('@keyflow/db');
  db = dbMod.db;
  const { PrismaService } = await import('../src/core/prisma/prisma.service');
  const { BlueprintService: Service } = await import('../src/modules/blueprint/blueprint.service');
  const { GenomeEvidenceService } = await import('../src/modules/business-genome/key-genome/genome-evidence.service');
  const { GenomeScoringService } = await import('../src/modules/business-genome/key-genome/genome-scoring.service');
  const { GenomeFactService } = await import('../src/modules/business-genome/key-genome/genome-fact.service');
  const { GenomeModuleReadinessService } = await import('../src/modules/business-genome/key-genome/genome-module-readiness.service');
  const { KeyGenomeService } = await import('../src/modules/business-genome/key-genome/key-genome.service');
  const { KeyGenomeBackfillService: Backfill } = await import('../src/modules/business-genome/key-genome/key-genome-backfill.service');
  const { EventEmitter2 } = await import('@nestjs/event-emitter');

  const prisma = new PrismaService();
  const evidence = new GenomeEvidenceService(prisma);
  const scoring = new GenomeScoringService(prisma, evidence);
  const readiness = new GenomeModuleReadinessService(prisma);
  const keyGenome = new KeyGenomeService(prisma, scoring, readiness);
  const realBackfill = new Backfill(prisma, new GenomeFactService(prisma), evidence);
  const backfill = {
    backfill: (businessId: string, columns?: string[]) => {
      const run = realBackfill.backfill(businessId, columns);
      backfills.push(run.catch(() => undefined));
      return run;
    },
  } as unknown as KeyGenomeBackfillService;
  const temporal = { emit: async () => undefined } as unknown as TemporalFlowService;
  const events = new EventEmitter2();
  events.on('genome.integrity_changed', (payload: Record<string, unknown>) => { integrityEvents.push(payload); });

  service = new Service(prisma, temporal, scoring, keyGenome, readiness, backfill, events);

  await cleanup();
  await db.user.create({ data: { id: ID.owner, email: `${P}owner@test.local`, name: ID.owner, role: 'USER' } });
});

afterAll(async () => {
  if (!db) return;
  await settleBackfills();
  await cleanup();
});

describe('BLU-01: the profile mirror writes first, then a writer inside a caller transaction', () => {
  it("both are stored: the mirror's tagline in identity and the caller's legalProfile patch via updateBlueprint(tx)", async () => {
    const businessId = ID.mirrorFirst;
    await seededBusiness(businessId);

    let mirror: Promise<unknown> | undefined;
    let caller: ReturnType<typeof writerInTransaction> | undefined;
    let mirrorWait: Waiter | undefined;
    let callerWait: Waiter | undefined;
    let holder = 0;
    await holdingBlueprintRow(businessId, async (holderPid) => {
      holder = holderPid;
      // The profile PATCH's mirror: no transaction of its caller's.
      mirror = service.inferFromOnboarding(businessId, { tagline: 'Fresh daily' });
      mirror.catch(() => undefined);
      mirrorWait = await waitForNewWaiter(holderPid, BLUEPRINT_WRITE_WAIT, [], "the mirror's write");

      caller = writerInTransaction(businessId, { legalProfile: { hasPhysicalLocation: true } });
      callerWait = await waitForBackendBlocked(await caller.pid, "the caller transaction's write", BLUEPRINT_WRITE_WAIT);
    });

    // Not vacuous: the mirror waited on this business's row behind the test,
    // and the caller's transaction was queued on the same row behind the mirror.
    expect(mirrorWait!.blockedBy).toContain(holder);
    expect(mirrorWait!.query).toMatch(BLUEPRINT_WRITE_WAIT);
    expect(callerWait!.blockedBy).toContain(mirrorWait!.pid);
    expect(callerWait!.query).toMatch(BLUEPRINT_WRITE_WAIT);

    expect([await outcome(mirror!), await outcome(caller!.done)]).toEqual(['written', 'written']);
    const row = await stored(businessId);
    expect({ identity: row.identity, legalProfile: row.legalProfile }).toEqual({
      identity: { name: `${businessId} name`, tagline: 'Fresh daily' },
      legalProfile: { hasPhysicalLocation: true },
    });
    await expectDerivedColumnsMatchSections(businessId);
  });
});

describe('BLU-02: a caller transaction writes and commits first, then the profile mirror', () => {
  it("both are stored: the caller's legalProfile patch via updateBlueprint(tx) survives the mirror's write", async () => {
    const businessId = ID.callerFirst;
    await seededBusiness(businessId);

    let mirror: Promise<unknown> | undefined;
    let caller: ReturnType<typeof writerInTransaction> | undefined;
    let mirrorWait: Waiter | undefined;
    let callerWait: Waiter | undefined;
    let callerPid = 0;
    let holder = 0;
    await holdingBlueprintRow(businessId, async (holderPid) => {
      holder = holderPid;
      caller = writerInTransaction(businessId, { legalProfile: { hasPhysicalLocation: true } });
      callerPid = await caller.pid;
      callerWait = await waitForBackendBlocked(callerPid, "the caller transaction's write", BLUEPRINT_WRITE_WAIT);

      mirror = service.inferFromOnboarding(businessId, { tagline: 'Fresh daily' });
      mirror.catch(() => undefined);
      mirrorWait = await waitForNewWaiter(holderPid, BLUEPRINT_WRITE_WAIT, [callerPid], "the mirror's write");
    });

    expect(callerWait!.blockedBy).toContain(holder);
    expect(callerWait!.query).toMatch(BLUEPRINT_WRITE_WAIT);
    expect(mirrorWait!.blockedBy).toContain(callerPid);
    expect(mirrorWait!.query).toMatch(BLUEPRINT_WRITE_WAIT);

    expect([await outcome(caller!.done), await outcome(mirror!)]).toEqual(['written', 'written']);
    const row = await stored(businessId);
    expect({ identity: row.identity, legalProfile: row.legalProfile }).toEqual({
      identity: { name: `${businessId} name`, tagline: 'Fresh daily' },
      legalProfile: { hasPhysicalLocation: true },
    });
    await expectDerivedColumnsMatchSections(businessId);
  });
});

describe('BLU-08: profile mirror writes first, then server-owned recordLegalDisclaimerAccepted inside a caller transaction', () => {
  it("both are stored: the mirror's tagline and the server-stamped disclaimer acceptance + activity row", async () => {
    const businessId = ID.disclaimerMirrorFirst;
    await seededBusiness(businessId);

    let mirror: Promise<unknown> | undefined;
    let caller: ReturnType<typeof disclaimerWriterInTransaction> | undefined;
    let mirrorWait: Waiter | undefined;
    let callerWait: Waiter | undefined;
    let holder = 0;
    await holdingBlueprintRow(businessId, async (holderPid) => {
      holder = holderPid;
      mirror = service.inferFromOnboarding(businessId, { tagline: 'Fresh daily' });
      mirror.catch(() => undefined);
      mirrorWait = await waitForNewWaiter(holderPid, BLUEPRINT_WRITE_WAIT, [], "the mirror's write");

      caller = disclaimerWriterInTransaction(businessId);
      callerWait = await waitForBackendBlocked(await caller.pid, "the disclaimer transaction's write", BLUEPRINT_WRITE_WAIT);
    });

    expect(mirrorWait!.blockedBy).toContain(holder);
    expect(callerWait!.blockedBy).toContain(mirrorWait!.pid);
    expect([await outcome(mirror!), await outcome(caller!.done)]).toEqual(['written', 'written']);

    const recorded = await caller!.done;
    const row = await stored(businessId);
    expect({ identity: row.identity, legalProfile: row.legalProfile }).toEqual({
      identity: { name: `${businessId} name`, tagline: 'Fresh daily' },
      legalProfile: { disclaimerAcceptedAt: recorded.disclaimerAcceptedAt },
    });
    const logs = await db.teamActivityLog.findMany({
      where: { businessId, action: 'legal_disclaimer_accepted' },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0].userId).toBe(ID.owner);
    expect(logs[0].meta).toMatchObject({ disclaimerAcceptedAt: recorded.disclaimerAcceptedAt });
    await expectDerivedColumnsMatchSections(businessId);
  });
});

describe('BLU-09: server-owned recordLegalDisclaimerAccepted commits first, then the profile mirror', () => {
  it("both are stored: the server-stamped disclaimer acceptance survives the mirror's write", async () => {
    const businessId = ID.disclaimerCallerFirst;
    await seededBusiness(businessId);

    let mirror: Promise<unknown> | undefined;
    let caller: ReturnType<typeof disclaimerWriterInTransaction> | undefined;
    let mirrorWait: Waiter | undefined;
    let callerWait: Waiter | undefined;
    let callerPid = 0;
    let holder = 0;
    await holdingBlueprintRow(businessId, async (holderPid) => {
      holder = holderPid;
      caller = disclaimerWriterInTransaction(businessId);
      callerPid = await caller.pid;
      callerWait = await waitForBackendBlocked(callerPid, "the disclaimer transaction's write", BLUEPRINT_WRITE_WAIT);

      mirror = service.inferFromOnboarding(businessId, { tagline: 'Fresh daily' });
      mirror.catch(() => undefined);
      mirrorWait = await waitForNewWaiter(holderPid, BLUEPRINT_WRITE_WAIT, [callerPid], "the mirror's write");
    });

    expect(callerWait!.blockedBy).toContain(holder);
    expect(mirrorWait!.blockedBy).toContain(callerPid);
    expect([await outcome(caller!.done), await outcome(mirror!)]).toEqual(['written', 'written']);

    const recorded = await caller!.done;
    const row = await stored(businessId);
    expect({ identity: row.identity, legalProfile: row.legalProfile }).toEqual({
      identity: { name: `${businessId} name`, tagline: 'Fresh daily' },
      legalProfile: { disclaimerAcceptedAt: recorded.disclaimerAcceptedAt },
    });
    await expectDerivedColumnsMatchSections(businessId);
  });
});

describe('BLU-03: two writers patch different keys of the same section', () => {
  it('both keys are stored', async () => {
    const businessId = ID.sameSection;
    await seededBusiness(businessId);

    let first: Promise<unknown> | undefined;
    let second: Promise<unknown> | undefined;
    let firstWait: Waiter | undefined;
    let secondWait: Waiter | undefined;
    let holder = 0;
    await holdingBlueprintRow(businessId, async (holderPid) => {
      holder = holderPid;
      first = service.updateBlueprint(businessId, { identity: { tagline: 'Fresh daily' } });
      first.catch(() => undefined);
      firstWait = await waitForNewWaiter(holderPid, BLUEPRINT_WRITE_WAIT, [], "the first writer's write");

      second = service.updateBlueprint(businessId, { identity: { mission: 'Bread for the whole street' } });
      second.catch(() => undefined);
      secondWait = await waitForNewWaiter(holderPid, BLUEPRINT_WRITE_WAIT, [firstWait.pid], "the second writer's write");
    });

    expect(firstWait!.blockedBy).toContain(holder);
    expect(firstWait!.query).toMatch(BLUEPRINT_WRITE_WAIT);
    expect(secondWait!.blockedBy).toContain(firstWait!.pid);
    expect(secondWait!.query).toMatch(BLUEPRINT_WRITE_WAIT);

    expect([await outcome(first!), await outcome(second!)]).toEqual(['written', 'written']);
    expect((await stored(businessId)).identity).toEqual({
      name: `${businessId} name`,
      tagline: 'Fresh daily',
      mission: 'Bread for the whole street',
    });
    await expectDerivedColumnsMatchSections(businessId);
  });
});

describe("BLU-04 and BLU-05: a writer outside any transaction meets a caller transaction's uncommitted write", () => {
  /** The caller's transaction writes `brand.voice` and stays open until `finish` is called. */
  function openCallerTransaction(businessId: string, end: 'commit' | 'rollback') {
    let announce: (pid: number) => void = () => undefined;
    const wrote = new Promise<number>((resolve) => { announce = resolve; });
    let finish: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    const done = db.$transaction(async (tx) => {
      const pid = await backendPid(tx);
      await service.updateBlueprint(businessId, { brand: { voice: 'warm' } }, tx);
      announce(pid);
      await gate;
      if (end === 'rollback') throw new Error('v92x: the caller rolls its transaction back');
    }, TX_OPTIONS);
    done.catch(() => undefined);
    return { wrote, finish, done };
  }

  it('BLU-04 the caller commits: its change and the outside writer\'s change to the same section are both stored', async () => {
    const businessId = ID.openTx;
    await seededBusiness(businessId, { primaryColor: '#112233' });
    const seededBrand = (await stored(businessId)).brand as Record<string, unknown>;
    expect(seededBrand).toMatchObject({ primaryColor: '#112233' });

    const caller = openCallerTransaction(businessId, 'commit');
    const callerPid = await caller.wrote;
    const outside = service.updateBlueprint(businessId, { brand: { tone: 'plain' } });
    outside.catch(() => undefined);
    const outsideWait = await waitForNewWaiter(callerPid, BLUEPRINT_WRITE_WAIT, [], "the outside writer's write");
    caller.finish();

    // Not vacuous: the outside writer waited behind the caller's open
    // transaction (directly, or behind the fact-sync stamp the caller's own
    // write started, which waits on the same uncommitted row).
    expect(outsideWait.blockedBy.length).toBeGreaterThan(0);
    expect(outsideWait.query).toMatch(BLUEPRINT_WRITE_WAIT);

    expect([await outcome(caller.done), await outcome(outside)]).toEqual(['written', 'written']);
    expect((await stored(businessId)).brand).toEqual({ ...seededBrand, voice: 'warm', tone: 'plain' });
    await expectDerivedColumnsMatchSections(businessId);
  });

  it('BLU-05 the caller rolls back: the outside writer\'s change is stored and the rolled-back one is not', async () => {
    const businessId = ID.rolledBack;
    await seededBusiness(businessId, { primaryColor: '#112233' });
    const seededBrand = (await stored(businessId)).brand as Record<string, unknown>;
    expect(seededBrand).toMatchObject({ primaryColor: '#112233' });

    const caller = openCallerTransaction(businessId, 'rollback');
    const callerPid = await caller.wrote;
    const outside = service.updateBlueprint(businessId, { brand: { tone: 'plain' } });
    outside.catch(() => undefined);
    const outsideWait = await waitForNewWaiter(callerPid, BLUEPRINT_WRITE_WAIT, [], "the outside writer's write");
    caller.finish();

    expect(outsideWait.blockedBy.length).toBeGreaterThan(0);
    expect(outsideWait.query).toMatch(BLUEPRINT_WRITE_WAIT);

    expect([await outcome(caller.done), await outcome(outside)])
      .toEqual(['rejected: v92x: the caller rolls its transaction back', 'written']);
    expect((await stored(businessId)).brand).toEqual({ ...seededBrand, tone: 'plain' });
    await expectDerivedColumnsMatchSections(businessId);
  });
});

describe('BLU-06: a writer stalled while it scores the genome facts', () => {
  it('holds no lock on the blueprint row, and a disclaimer acceptance committed during the stall survives its write', async () => {
    const businessId = ID.stalled;
    await seededBusiness(businessId);
    // One write, so the business has genome facts for the next write to score.
    await service.updateBlueprint(businessId, { identity: { industry: 'Bakery' } });
    await settleBackfills();
    const fact = await db.genomeFact.findFirstOrThrow({ where: { businessId }, select: { id: true }, orderBy: { id: 'asc' } });

    let mirror: Promise<unknown> | undefined;
    let mirrorWait: Waiter | undefined;
    let holder = 0;
    let rowLockDuringStall: string | undefined;
    await db.$transaction(async (holderTx) => {
      holder = await backendPid(holderTx);
      await holderTx.$queryRaw`SELECT id FROM genome_facts WHERE id = ${fact.id} AND business_id = ${businessId} FOR UPDATE`;

      mirror = service.inferFromOnboarding(businessId, { tagline: 'Fresh daily' });
      mirror.catch(() => undefined);
      mirrorWait = await waitForNewWaiter(holder, FACT_SCORE_UPDATE, [], "the mirror's fact scoring");

      // The blueprint row is free while the mirror scores facts: NOWAIT would
      // raise 55P03 if any backend held it.
      rowLockDuringStall = await db.$transaction(async (probe) => {
        await probe.$queryRaw`SELECT id FROM business_blueprints WHERE business_id = ${businessId} FOR NO KEY UPDATE NOWAIT`;
        return 'free';
      }).catch((err: unknown) => `held: ${messageOf(err)}`);

      // What onboarding completion commits, while the mirror is still scoring.
      await db.businessBlueprint.update({ where: { businessId }, data: { legalProfile: { disclaimerAcceptedAt: ACCEPTED_AT } } });
    }, TX_OPTIONS);

    // Not vacuous: the mirror was held in the fact scoring, behind the test's fact row.
    expect(mirrorWait!.blockedBy).toContain(holder);
    expect(mirrorWait!.query).toMatch(FACT_SCORE_UPDATE);
    expect(rowLockDuringStall).toBe('free');

    expect(await outcome(mirror!)).toBe('written');
    const row = await stored(businessId);
    expect({ identity: row.identity, legalProfile: row.legalProfile }).toEqual({
      identity: { name: `${businessId} name`, industry: 'Bakery', tagline: 'Fresh daily' },
      legalProfile: { disclaimerAcceptedAt: ACCEPTED_AT },
    });
    await expectDerivedColumnsMatchSections(businessId);
  });
});

describe('BLU-07: one writer alone stores what it stored before', () => {
  /** Every column but the row id and the timestamps. */
  function comparable(row: Row) {
    const rest: Record<string, unknown> = { ...row };
    for (const key of ['id', 'createdAt', 'updatedAt']) delete rest[key];
    return {
      ...rest,
      lastAnalyzedAt: row.lastAnalyzedAt instanceof Date,
      lastGenomeSyncAt: row.lastGenomeSyncAt instanceof Date,
    };
  }

  const FIRST_PATCH = {
    identity: { tagline: 'Fresh daily', mission: 'Bread for the whole street' },
    operatingModel: { deliveryMode: 'in_person', serviceArea: 'Port of Spain', channels: ['STOREFRONT'] },
    goals: { northStar: 'Weekly repeat orders' },
    customerModel: { segments: ['offices'], painPoints: ['late delivery'] },
    founderProfile: { founderName: 'A. Baker', skills: ['baking'] },
    legalProfile: { hasPhysicalLocation: true },
    readinessScore: 140,
  };
  const SECOND_PATCH = {
    identity: { mission: 'Bread for the whole town' },
    marketProfile: { targetGeography: 'Trinidad', marketCategory: 'bakery' },
    readinessScore: 55,
  };

  it('a first write (which seeds the row) and a second write once facts exist: every column but the timestamps is pinned', async () => {
    const businessId = ID.single;
    await db.business.create({
      data: {
        id: businessId, name: `${businessId} name`, slug: `${P}single-slug`, ownerId: ID.owner, currency: 'TTD',
        industry: 'Bakery', revenueModel: 'PRODUCT', primaryColor: '#112233', metaData: { idealCustomer: 'Office workers' },
      },
    });
    integrityEvents.length = 0;

    const returnedFirst = await service.updateBlueprint(businessId, FIRST_PATCH);
    await settleBackfills();
    const first = await stored(businessId);
    const eventsAfterFirst = integrityEvents.splice(0);

    const returnedSecond = await service.updateBlueprint(businessId, SECOND_PATCH);
    await settleBackfills();
    const second = await stored(businessId);
    const eventsAfterSecond = integrityEvents.splice(0);

    expect(comparable(first)).toEqual(PINNED_FIRST);
    expect(eventsAfterFirst).toEqual(PINNED_FIRST_EVENTS);
    expect(comparable(second)).toEqual(PINNED_SECOND);
    expect(eventsAfterSecond).toEqual(PINNED_SECOND_EVENTS);

    // What the caller is handed is the row it stored.
    expect({ identity: returnedFirst.identity, completeness: returnedFirst.completeness, readinessScore: returnedFirst.readinessScore })
      .toEqual({ identity: first.identity, completeness: first.completeness, readinessScore: first.readinessScore });
    expect({ identity: returnedSecond.identity, completeness: returnedSecond.completeness, readinessScore: returnedSecond.readinessScore })
      .toEqual({ identity: second.identity, completeness: second.completeness, readinessScore: second.readinessScore });
    expect(await db.genomeFact.count({ where: { businessId } })).toBe(PINNED_FACT_COUNT);
  });

  // Recorded from the code before this packet (the first run of this case),
  // and unchanged by it: what one writer stores is not what the packet changes.
  const PINNED_FIRST: Record<string, unknown> = {
    businessId: ID.single,
    schemaVersion: 2,
    identity: { name: `${ID.single} name`, mission: 'Bread for the whole street', tagline: 'Fresh daily', industry: 'Bakery' },
    operatingModel: { channels: ['STOREFRONT'], serviceArea: 'Port of Spain', deliveryMode: 'in_person', revenueModel: 'PRODUCT' },
    goals: { northStar: 'Weekly repeat orders' },
    constraints: {},
    brand: { primaryColor: '#112233', secondaryColor: '#14B8A6' },
    customerModel: { segments: ['offices'], painPoints: ['late delivery'], idealCustomer: 'Office workers' },
    financials: { currency: 'TTD' },
    intelligence: {},
    workflowModel: {},
    aiPreferences: {},
    founderProfile: { skills: ['baking'], founderName: 'A. Baker' },
    legalProfile: { hasPhysicalLocation: true },
    registrationProfile: {},
    taxProfile: {},
    ownershipProfile: {},
    marketProfile: {},
    offerArchitecture: {},
    salesSystem: {},
    marketingSystem: {},
    operationsSystem: {},
    projectionProfile: {},
    riskProfile: {},
    complianceProfile: {},
    executionRoadmap: {},
    documentProfile: {},
    readinessScore: 100,
    confidenceScores: { brand: 25, goals: 25, identity: 67, financials: 25, taxProfile: 0, constraints: 0, riskProfile: 0, salesSystem: 0, intelligence: 0, legalProfile: 0, aiPreferences: 0, customerModel: 100, marketProfile: 0, workflowModel: 0, founderProfile: 50, operatingModel: 80, documentProfile: 0, marketingSystem: 0, executionRoadmap: 0, operationsSystem: 0, ownershipProfile: 0, complianceProfile: 0, offerArchitecture: 0, projectionProfile: 0, registrationProfile: 0 },
    completeness: 32,
    genomeIntegrity: 22,
    genomeDnaScores: { risk: 0, legal: 0, sales: 0, growth: 0, market: 50, vision: 17, founder: 50, business: 43, financial: 14, marketing: 0, operations: 0, technology: 0 },
    genomeDnaConfidence: { risk: 0, legal: 0, sales: 0, growth: 0, market: 50, vision: 17, founder: 50, business: 43, financial: 14, marketing: 0, operations: 0, technology: 0 },
    genomeStage: 'CONCEPT',
    genesisCompleted: false,
    constitutionVersion: 1,
    businessAssets: {},
    executiveReadinessScore: 10,
    lastAnalyzedAt: true,
    lastGenomeSyncAt: true,
    constitutionGeneratedAt: null,
  };
  const PINNED_FIRST_EVENTS = [{ businessId: ID.single, previousIntegrity: 0, currentIntegrity: 22, genomeStage: 'CONCEPT', executiveReadinessScore: 10 }];
  const PINNED_SECOND: Record<string, unknown> = {
    ...PINNED_FIRST,
    identity: { name: `${ID.single} name`, mission: 'Bread for the whole town', tagline: 'Fresh daily', industry: 'Bakery' },
    marketProfile: { marketCategory: 'bakery', targetGeography: 'Trinidad' },
    readinessScore: 55,
    confidenceScores: { brand: 25, goals: 25, identity: 67, financials: 25, taxProfile: 0, constraints: 0, riskProfile: 0, salesSystem: 0, intelligence: 0, legalProfile: 0, aiPreferences: 0, customerModel: 100, marketProfile: 67, workflowModel: 0, founderProfile: 50, operatingModel: 80, documentProfile: 0, marketingSystem: 0, executionRoadmap: 0, operationsSystem: 0, ownershipProfile: 0, complianceProfile: 0, offerArchitecture: 0, projectionProfile: 0, registrationProfile: 0 },
    genomeIntegrity: 31,
    genomeDnaScores: { risk: 0, legal: 71, sales: 0, growth: 0, market: 71, vision: 71, founder: 71, business: 71, financial: 14, marketing: 0, operations: 0, technology: 0 },
    genomeDnaConfidence: { risk: 0, legal: 57, sales: 0, growth: 0, market: 57, vision: 57, founder: 57, business: 57, financial: 14, marketing: 0, operations: 0, technology: 0 },
    genomeStage: 'VALIDATED_CONCEPT',
    executiveReadinessScore: 24,
  };
  const PINNED_SECOND_EVENTS = [{ businessId: ID.single, previousIntegrity: 22, currentIntegrity: 31, genomeStage: 'VALIDATED_CONCEPT', executiveReadinessScore: 24 }];
  const PINNED_FACT_COUNT = 17;
});
