/**
 * UH-02 Proof Suite — 1,000-Graph E10 Bidirectional Sync Termination Proofs,
 * Mid-Batch Crash-Resume, E09 Circuit-Breaker (429/503), Poison-Record DLQ,
 * and Adversarial Negative Controls (LC-NO-FALSE-GREEN, LC-D40a).
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => vi.resetModules());
afterAll(() => vi.resetModules());

const {
  integrationConnectionFindUnique,
  integrationConnectionFindMany,
  integrationConnectionUpdate,
  syncJobCreate,
  syncJobFindFirst,
  syncJobFindMany,
  syncJobFindUnique,
  syncJobUpdate,
} = vi.hoisted(() => ({
  integrationConnectionFindUnique: vi.fn(),
  integrationConnectionFindMany: vi.fn(),
  integrationConnectionUpdate: vi.fn(),
  syncJobCreate: vi.fn(),
  syncJobFindFirst: vi.fn(),
  syncJobFindMany: vi.fn(),
  syncJobFindUnique: vi.fn(),
  syncJobUpdate: vi.fn(),
}));

vi.mock('@keyflow/db', () => ({
  db: {
    integrationConnection: {
      findUnique: integrationConnectionFindUnique,
      findMany: integrationConnectionFindMany,
      update: integrationConnectionUpdate,
    },
    syncJob: {
      create: syncJobCreate,
      findFirst: syncJobFindFirst,
      findMany: syncJobFindMany,
      findUnique: syncJobFindUnique,
      update: syncJobUpdate,
    },
  },
}));

import {
  checkProperty,
  computeSyncDigest,
  evaluateInboundEcho,
  reconcileSyncRecord,
  recordOutboundEcho,
  type SyncEchoEntry,
  type SyncFieldMap,
} from '@keyflow/shared';
import {
  SyncEngineService,
  SyncProviderHttpError,
  type DurableSyncAdapter,
} from './sync-engine.service';

describe('UH-02 — 1,000-Graph E10 Bidirectional Sync Termination & Convergence Proofs', () => {
  it('1,000 random two-node edit schedules: 0 infinite echo loops (<=2 hops), 0 disjoint-field clobbers, 0 financial overwrites, 100% convergence', () => {
    const summary = checkProperty(
      (rng) => {
        const base = {
          name: `Customer_${rng.int(1, 50)}`,
          phone: `+1868555${rng.int(1000, 9999)}`,
          notes: `BaseNote_${rng.int(1, 20)}`,
          totalCents: rng.int(5000, 250_000),
          invoiceStatus: 'SENT',
        };
        const tBase = 1_700_000_000_000;
        const kfEditName = rng.bool(0.5);
        const extEditPhone = rng.bool(0.5);
        const bothEditNotes = rng.bool(0.5);
        const extTamperFinancial = rng.bool(0.4);

        const kfFields: SyncFieldMap = {
          name: {
            value: kfEditName ? `KF_Name_${rng.int(1, 999)}` : base.name,
            updatedAtMs: tBase + (kfEditName ? rng.int(10, 500) : 0),
            origin: 'keyflow',
            version: kfEditName ? 2 : 1,
          },
          phone: { value: base.phone, updatedAtMs: tBase, origin: 'keyflow', version: 1 },
          notes: {
            value: bothEditNotes ? `KF_Note_${rng.int(1, 999)}` : base.notes,
            updatedAtMs: tBase + (bothEditNotes ? rng.int(10, 500) : 0),
            origin: 'keyflow',
            version: bothEditNotes ? 2 : 1,
          },
          totalCents: { value: base.totalCents, updatedAtMs: tBase, origin: 'keyflow', version: 1 },
          invoiceStatus: { value: base.invoiceStatus, updatedAtMs: tBase, origin: 'keyflow', version: 1 },
        };

        const extFields: SyncFieldMap = {
          name: { value: base.name, updatedAtMs: tBase, origin: 'external', version: 1 },
          phone: {
            value: extEditPhone ? `+1868444${rng.int(1000, 9999)}` : base.phone,
            updatedAtMs: tBase + (extEditPhone ? rng.int(10, 500) : 0),
            origin: 'external',
            version: extEditPhone ? 2 : 1,
          },
          notes: {
            value: bothEditNotes ? `EXT_Note_${rng.int(1, 999)}` : base.notes,
            updatedAtMs: tBase + (bothEditNotes ? rng.int(10, 500) : 0),
            origin: 'external',
            version: bothEditNotes ? 2 : 1,
          },
          totalCents: {
            value: extTamperFinancial ? base.totalCents + 99_999 : base.totalCents,
            updatedAtMs: tBase + 9999,
            origin: 'external',
            version: extTamperFinancial ? 2 : 1,
          },
          invoiceStatus: {
            value: extTamperFinancial ? 'PAID' : base.invoiceStatus,
            updatedAtMs: tBase + 9999,
            origin: 'external',
            version: extTamperFinancial ? 2 : 1,
          },
        };

        return { base, kfFields, extFields, kfEditName, extEditPhone, extTamperFinancial };
      },
      (s) => {
        const now = 1_700_000_100_000;
        let ledger: SyncEchoEntry[] = [];

        // Hop 1: Reconcile KEYFLOW and External
        const r1 = reconcileSyncRecord({
          baseValues: s.base,
          keyflowFields: s.kfFields,
          externalFields: s.extFields,
          conflictPolicy: 'NEWEST_TIMESTAMP_TIEBREAK',
        });

        // Disjoint edit preservation invariant:
        if (s.kfEditName && r1.mergedValues.name !== s.kfFields.name.value) return false;
        if (s.extEditPhone && r1.mergedValues.phone !== s.extFields.phone.value) return false;

        // Protected financial field invariant (KEYFLOW strictly authoritative):
        if (r1.mergedValues.totalCents !== s.base.totalCents) return false;
        if (r1.mergedValues.invoiceStatus !== s.base.invoiceStatus) return false;
        if (s.extTamperFinancial) {
          const finConflicts = r1.conflicts.filter((c) => c.reason === 'KEYFLOW_FINANCIAL_AUTHORITATIVE');
          if (finConflicts.length < 2) return false;
        }

        // Simulate outbound push + provider webhook echo back (Hop 2)
        if (Object.keys(r1.outboundDelta).length > 0) {
          const rec = recordOutboundEcho(ledger, {
            resourceType: 'contact',
            externalId: 'ext_1',
            projectedFields: r1.mergedValues,
            nowMs: now,
          });
          ledger = rec.ledger;

          // External provider echoes exact pushed state back via webhook
          const echoVerdict = evaluateInboundEcho(ledger, {
            resourceType: 'contact',
            externalId: 'ext_1',
            projectedFields: r1.mergedValues,
            nowMs: now + 500,
          });
          if (!echoVerdict.suppressed) return false;
        }

        // Convergence invariant: reconciling converged sides yields 0 deltas & 0 conflicts
        const convergedFields: Record<string, SyncFieldMap[string]> = {};
        for (const [k, v] of Object.entries(r1.mergedValues)) {
          convergedFields[k] = { value: v, updatedAtMs: now, origin: 'keyflow', version: 3 };
        }
        const r2 = reconcileSyncRecord({
          baseValues: r1.mergedValues,
          keyflowFields: convergedFields,
          externalFields: convergedFields,
        });
        return (
          Object.keys(r2.inboundDelta).length === 0 &&
          Object.keys(r2.outboundDelta).length === 0 &&
          r2.conflicts.length === 0 &&
          r2.mergedDigest === computeSyncDigest(r1.mergedValues)
        );
      },
      { trials: 1000, seed: 2026122210, name: 'uh02-bidirectional-sync-1000-graphs' },
    );

    expect(summary.passed).toBe(true);
    expect(summary.trials).toBe(1000);
  });
});

describe('UH-02 — Durable SyncEngineService Crash-Resume, Circuit Breaker, DLQ & Negative Controls', () => {
  let connStore: Record<string, Record<string, unknown>>;
  let jobStore: Record<string, Record<string, unknown>>;

  beforeEach(() => {
    vi.clearAllMocks();
    connStore = {
      conn_1: {
        id: 'conn_1',
        businessId: 'biz_1',
        providerKey: 'hubspot',
        status: 'connected',
        authData: { token: 'enc_ref' },
        settings: {},
        lastSyncAt: null,
        lastError: null,
      },
    };
    jobStore = {
      job_1: {
        id: 'job_1',
        connectionId: 'conn_1',
        providerKey: 'hubspot',
        businessId: 'biz_1',
        status: 'scheduled',
        direction: 'bidirectional',
        recordsRead: 0,
        recordsCreated: 0,
        recordsUpdated: 0,
        recordsFailed: 0,
        error: null,
        meta: null,
        startedAt: new Date(),
        completedAt: null,
      },
    };

    integrationConnectionFindUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
      connStore[where.id] ? { ...connStore[where.id] } : null,
    );
    integrationConnectionFindMany.mockImplementation(async ({ where }: { where: { businessId: string } }) =>
      Object.values(connStore).filter((c) => c.businessId === where.businessId),
    );
    integrationConnectionUpdate.mockImplementation(
      async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        connStore[where.id] = { ...connStore[where.id], ...data };
        return { ...connStore[where.id] };
      },
    );
    syncJobFindUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
      jobStore[where.id] ? { ...jobStore[where.id] } : null,
    );
    syncJobFindMany.mockImplementation(async ({ where }: { where: { businessId: string; status?: { in: string[] } } }) =>
      Object.values(jobStore).filter(
        (j) =>
          j.businessId === where.businessId &&
          (!where.status?.in || where.status.in.includes(String(j.status))),
      ),
    );
    syncJobUpdate.mockImplementation(
      async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        jobStore[where.id] = { ...jobStore[where.id], ...data };
        return { ...jobStore[where.id] };
      },
    );
  });

  it('Crash-resume proof: crashes mid-batch on page 3 of 5, restarts brand-new SyncEngineService, resumes cleanly at page 3 with 0 skipped & 0 duplicates', async () => {
    let nowMs = 1_700_000_000_000;
    const appliedIds: string[] = [];
    const fetchedCursors: Array<string | null> = [];
    let crashOnceOnPage3 = true;

    const buildAdapter = (): DurableSyncAdapter => ({
      resourceType: 'contacts',
      async fetchPage({ cursorToken }) {
        fetchedCursors.push(cursorToken);
        const pageNum = cursorToken ? Number(cursorToken.replace('page_', '')) : 1;
        if (pageNum === 3 && crashOnceOnPage3) {
          crashOnceOnPage3 = false;
          throw new Error('SIMULATED_POD_CRASH_ON_PAGE_3');
        }
        return {
          records: [
            {
              externalId: `ext_p${pageNum}_a`,
              projectedFields: { email: `p${pageNum}a@example.com` },
              externalFields: {
                email: { value: `p${pageNum}a@example.com`, updatedAtMs: nowMs, origin: 'external', version: 1 },
              },
            },
          ],
          nextCursorToken: pageNum < 5 ? `page_${pageNum + 1}` : null,
          hasMore: pageNum < 5,
        };
      },
      async loadLocalState() {
        return { exists: false, baseValues: {}, keyflowFields: {} };
      },
      async applyInbound({ externalId }) {
        appliedIds.push(externalId);
      },
    });

    // Pod A runs pages 1 & 2, persists cursorToken='page_3', then crashes on page 3!
    const workerA = new SyncEngineService({ workerId: 'pod-A', clock: () => nowMs });
    workerA.registerAdapter('hubspot', buildAdapter());
    const afterCrash = await workerA.runSync('job_1');
    expect(afterCrash.status).toBe('scheduled'); // retryable failure
    expect(appliedIds).toEqual(['ext_p1_a', 'ext_p2_a']);

    const stateAfterCrash = await workerA.getDurableSyncState('biz_1', 'conn_1');
    expect(stateAfterCrash?.cursor.cursorToken).toBe('page_3');
    expect(stateAfterCrash?.cursor.pagesCompleted).toBe(2);
    expect(stateAfterCrash?.cursor.state).toBe('BACKOFF');

    // Advance clock past backoff window & start a brand-new Pod B (zero in-memory state!)
    nowMs += 10_000;
    const workerB = new SyncEngineService({ workerId: 'pod-B', clock: () => nowMs });
    workerB.registerAdapter('hubspot', buildAdapter());
    const completed = await workerB.runSync('job_1');

    expect(completed.status).toBe('success');
    expect(appliedIds).toEqual(['ext_p1_a', 'ext_p2_a', 'ext_p3_a', 'ext_p4_a', 'ext_p5_a']);
    // Pages 1 and 2 were NEVER re-fetched after crash!
    expect(fetchedCursors).toEqual([null, 'page_2', 'page_3', 'page_3', 'page_4', 'page_5']);
    const finalState = await workerB.getDurableSyncState('biz_1', 'conn_1');
    expect(finalState?.cursor.state).toBe('IDLE');
    expect(finalState?.cursor.pagesCompleted).toBe(5);
  });

  it('429/503 E09 circuit breaker + poison-record DLQ isolation + 1-click DLQ replay', async () => {
    let nowMs = 1_700_000_000_000;
    let providerFailCount = 3;
    let fetchCalls = 0;
    const appliedIds: string[] = [];

    const engine = new SyncEngineService({
      workerId: 'pod-cb',
      clock: () => nowMs,
      breakerThreshold: 3,
      breakerCooldownMs: 30_000,
    });

    engine.registerAdapter('hubspot', {
      resourceType: 'contacts',
      async fetchPage() {
        fetchCalls += 1;
        if (providerFailCount > 0) {
          providerFailCount -= 1;
          throw new SyncProviderHttpError('HTTP 429 Too Many Requests', 429, 15_000);
        }
        return {
          records: [
            {
              externalId: 'good_1',
              projectedFields: { name: 'Good One' },
              externalFields: { name: { value: 'Good One', updatedAtMs: nowMs, origin: 'external', version: 1 } },
            },
            {
              externalId: 'poison_1',
              projectedFields: { name: 'Poison' },
              externalFields: { name: { value: 'Poison', updatedAtMs: nowMs, origin: 'external', version: 1 } },
            },
            {
              externalId: 'good_2',
              projectedFields: { name: 'Good Two' },
              externalFields: { name: { value: 'Good Two', updatedAtMs: nowMs, origin: 'external', version: 1 } },
            },
          ],
          nextCursorToken: null,
          hasMore: false,
        };
      },
      async loadLocalState() {
        return { exists: false, baseValues: {}, keyflowFields: {} };
      },
      async applyInbound({ externalId }) {
        if (externalId === 'poison_1') throw new Error('SCHEMA_CONSTRAINT_POISON_RECORD');
        appliedIds.push(externalId);
      },
    });

    // 3 provider 429 failures trip the E09 circuit breaker OPEN!
    for (let i = 0; i < 3; i++) {
      await engine.runSync('job_1');
      nowMs += 20_000; // pass cursor backoff
    }
    expect(engine.getProviderCircuitSnapshot('hubspot').state).toBe('OPEN');
    const callsAtOpen = fetchCalls;

    // Reset job status to test immediate CircuitOpen rejection without hammering provider!
    jobStore.job_1.status = 'scheduled';
    jobStore.job_1.meta = JSON.stringify({ retries: 0 });
    await engine.runSync('job_1');
    expect(fetchCalls).toBe(callsAtOpen); // ZERO provider calls while circuit is OPEN!

    // Advance past E09 cooldown (30s) -> HALF_OPEN probe succeeds, healthy records apply, poison record lands in DLQ!
    nowMs += 35_000;
    jobStore.job_1.status = 'scheduled';
    jobStore.job_1.meta = JSON.stringify({ retries: 0 });
    const recovered = await engine.runSync('job_1');
    expect(recovered.status).toBe('success');
    expect(engine.getProviderCircuitSnapshot('hubspot').state).toBe('CLOSED');
    expect(appliedIds).toEqual(['good_1', 'good_2']);
    expect(recovered.recordsFailed).toBe(1);

    const state = await engine.getDurableSyncState('biz_1', 'conn_1');
    expect(state?.deadLetters).toHaveLength(1);
    expect(state?.deadLetters[0].externalId).toBe('poison_1');
    expect(state?.deadLetters[0].replayedAtMs).toBeNull();

    const replayed = await engine.markDeadLetterReplayed('biz_1', 'conn_1', state!.deadLetters[0].id);
    expect(replayed).toBe(true);
    const afterReplay = await engine.getDurableSyncState('biz_1', 'conn_1');
    expect(afterReplay?.deadLetters[0].replayedAtMs).toBe(nowMs);
  });

  it('NC-UH02-01 & NC-UH02-02: suppresses echo storms (0 re-emits), blocks active lease takeover, and reads durable getSyncStatus', async () => {
    const nowMs = 1_700_000_000_000;
    const pushSpy = vi.fn();

    const engineA = new SyncEngineService({ workerId: 'pod-A', clock: () => nowMs });
    engineA.registerAdapter('hubspot', {
      resourceType: 'contacts',
      async fetchPage() {
        return {
          records: [
            {
              externalId: 'c_1',
              projectedFields: { name: 'Echoed', email: 'e@example.com' },
              externalFields: {
                name: { value: 'Echoed', updatedAtMs: nowMs, origin: 'external', version: 2 },
                email: { value: 'e@example.com', updatedAtMs: nowMs, origin: 'external', version: 2 },
              },
              originTrace: 'keyflow:biz_1:conn_1',
            },
          ],
          nextCursorToken: null,
          hasMore: false,
        };
      },
      async loadLocalState() {
        return { exists: true, baseValues: {}, keyflowFields: {} };
      },
      async applyInbound() {},
      pushOutbound: pushSpy,
    });

    // Echoed record with our originTrace is suppressed -> 0 outbound re-writes!
    const echoRes = await engineA.runSync('job_1');
    expect(echoRes.status).toBe('success');
    expect((echoRes.meta as Record<string, unknown>)?.echoesSuppressed).toBe(1);
    expect(pushSpy).not.toHaveBeenCalled();

    // NC-UH02-02: Active lease held by pod-A blocks concurrent pod-B fail-closed
    connStore.conn_1.settings = {
      uh02SyncKernel: {
        cursor: {
          connectionId: 'conn_1',
          resourceType: 'contacts',
          cursorToken: 'page_2',
          watermarkMs: nowMs,
          epoch: 1,
          state: 'RUNNING',
          leaseOwner: 'pod-A',
          leaseExpiresAtMs: nowMs + 60_000,
          consecutiveFailures: 0,
          nextRetryAtMs: null,
          lastError: null,
          pagesCompleted: 1,
        },
        echoLedger: [],
        conflicts: [],
        deadLetters: [],
      },
    };
    jobStore.job_1.status = 'scheduled';
    const engineB = new SyncEngineService({ workerId: 'pod-B', clock: () => nowMs });
    engineB.registerAdapter('hubspot', {
      resourceType: 'contacts',
      async fetchPage() {
        throw new Error('MUST_NOT_BE_CALLED_UNDER_CONFLICTING_LEASE');
      },
      async loadLocalState() {
        return { exists: false, baseValues: {}, keyflowFields: {} };
      },
      async applyInbound() {},
    });
    const blocked = await engineB.runSync('job_1');
    expect(blocked.status).toBe('error');
    expect(blocked.error).toMatch(/LEASE_HELD_BY_OTHER_WORKER/);

    // NC-UH02-03: Durable getSyncStatus reads active status from Postgres (not empty in-memory Map!)
    jobStore.job_1.status = 'running';
    const freshEngine = new SyncEngineService({ workerId: 'pod-fresh', clock: () => nowMs });
    const statuses = await freshEngine.getSyncStatus('biz_1');
    expect(statuses).toHaveLength(1);
    expect(statuses[0].status).toBe('running');
  });
});
