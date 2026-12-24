import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  checkLedgerMonotonicity,
  checkStateFreshness,
  evaluateOsHeartbeat,
  parseRecordedStateLedgers,
} from '../../os/os-heartbeat.mjs';
import {
  MAX_LEASE_TTL_MINUTES,
  acquireFileLease,
  checkFileLeaseConflicts,
  pruneExpiredLeases,
  releaseFileLease,
} from '../../orchestration/file-lease.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

describe('Living OS Heartbeat (scripts/os/os-heartbeat.mjs)', () => {
  it('POSITIVE CONTROL: current STATE.md and CANONICAL-STATE.md pass freshness and monotonicity', () => {
    const stateText = fs.readFileSync(path.join(ROOT, 'architecture', 'os', 'state', 'STATE.md'), 'utf8');
    const canonicalText = fs.readFileSync(path.join(ROOT, 'architecture', 'CANONICAL-STATE.md'), 'utf8');

    const fresh = checkStateFreshness({
      stateText,
      nowIso: '2026-12-24T13:00:00Z',
      maxStaleDays: 14,
    });
    assert.equal(fresh.ok, true, fresh.reason || 'STATE.md must be fresh');
    assert.ok(parseRecordedStateLedgers(stateText).size >= 14);

    const evalRes = evaluateOsHeartbeat({
      stateText,
      canonicalText,
      liveLedgers: [
        { name: 'auth.public_handlers', direction: 'shrink', value: 117 },
        { name: 'tenant.acknowledged_unscoped', direction: 'shrink', value: 0 },
        { name: 'tenant.business_id_models', direction: 'grow', value: 346 },
        { name: 'tenant.never_scope', direction: 'fixed', value: 10 },
      ],
      nowIso: '2026-12-24T13:00:00Z',
      maxStaleDays: 14,
    });
    assert.equal(evalRes.ok, true);
    assert.equal(evalRes.monotonicity.regressions.length, 0);
    assert.equal(evalRes.monotonicity.frozenTracked.length, 1);
  });

  it('NEGATIVE CONTROL: stale STATE.md (> 14d) fails closed', () => {
    const stale = '---\nderived: 2026-09-12\n---\n';
    const res = checkStateFreshness({
      stateText: stale,
      nowIso: '2026-12-24T13:00:00Z',
      maxStaleDays: 14,
    });
    assert.equal(res.ok, false);
    assert.match(res.reason, /OS_STATE_STALE/);
  });

  it('NEGATIVE CONTROL: rising shrink ledger or falling grow floor fails closed; improving shrink ledger reports tighten opportunity', () => {
    const recordedLedgers = new Map([
      ['auth.public_handlers', { direction: 'shrink', recorded: 117, frozen: false }],
      ['ai.handler_coverage_floor_pct', { direction: 'grow', recorded: 86, frozen: false }],
      ['hygiene.server_bare_catches', { direction: 'shrink', recorded: 405, frozen: false }],
    ]);

    const reg = checkLedgerMonotonicity({
      recordedLedgers,
      liveLedgers: [
        { name: 'auth.public_handlers', direction: 'shrink', value: 120 },
        { name: 'ai.handler_coverage_floor_pct', direction: 'grow', value: 80 },
        { name: 'hygiene.server_bare_catches', direction: 'shrink', value: 380 },
      ],
    });
    assert.equal(reg.ok, false);
    assert.equal(reg.regressions.length, 2);
    assert.equal(reg.tightenOpportunities.length, 1);
    assert.equal(reg.tightenOpportunities[0].name, 'hygiene.server_bare_catches');
  });
});

describe('Pre-Code Multi-Chat File-Lease Lock (scripts/agent-control/file-lease.mjs)', () => {
  const t0 = '2026-12-24T12:00:00.000Z';
  const tPlus10m = '2026-12-24T12:10:00.000Z';
  const tPlus5h = '2026-12-24T17:00:00.000Z';

  it('POSITIVE CONTROL: acquires disjoint leases across lanes, clamps TTL, renews idempotently, and releases cleanly', () => {
    const empty = { schemaVersion: 1, updatedAt: null, leases: [] };
    const r1 = acquireFileLease({
      state: empty,
      lane: 'antigravity',
      branch: 'fix/evening-sweep',
      files: ['./apps/server/src/modules/ai/evening-sweep.service.ts'],
      ttlMinutes: 999,
      nowIso: t0,
    });
    assert.equal(r1.acquired, true);
    assert.equal(
      Date.parse(r1.lease.expiresAt) - Date.parse(t0),
      MAX_LEASE_TTL_MINUTES * 60_000,
    );

    const renew = acquireFileLease({
      state: r1.nextState,
      lane: 'antigravity',
      branch: 'fix/evening-sweep',
      files: ['apps/server/src/modules/ai/evening-sweep.service.ts'],
      ttlMinutes: 60,
      nowIso: tPlus10m,
    });
    assert.equal(renew.acquired, true);

    const r2 = acquireFileLease({
      state: renew.nextState,
      lane: 'claude',
      branch: 'refactor/server-batch26',
      files: ['apps/server/src/modules/crm/crm.service.ts'],
      ttlMinutes: 60,
      nowIso: tPlus10m,
    });
    assert.equal(r2.acquired, true);
    assert.equal(r2.nextState.leases.length, 2);

    const rel = releaseFileLease({
      state: r2.nextState,
      lane: 'antigravity',
      branch: 'fix/evening-sweep',
      nowIso: tPlus10m,
    });
    assert.equal(rel.released, 1);
    assert.equal(rel.nextState.leases.length, 1);
  });

  it('NEGATIVE CONTROL: overlapping active file across different lanes is rejected fail-closed until TTL expires', () => {
    const r1 = acquireFileLease({
      state: { schemaVersion: 1, updatedAt: null, leases: [] },
      lane: 'antigravity',
      branch: 'feat/wave-3b-federated',
      files: ['apps/server/src/modules/ai/model-gateway.service.ts'],
      ttlMinutes: 60,
      nowIso: t0,
    });
    assert.equal(r1.acquired, true);

    const collision = acquireFileLease({
      state: r1.nextState,
      lane: 'claude',
      branch: 'refactor/model-gateway-types',
      files: ['apps/server/src/modules/ai/model-gateway.service.ts', 'apps/server/src/modules/ai/ai.module.ts'],
      ttlMinutes: 60,
      nowIso: tPlus10m,
    });
    assert.equal(collision.acquired, false);
    assert.equal(collision.conflicts.length, 1);
    assert.deepEqual(collision.conflicts[0].overlappingFiles, [
      'apps/server/src/modules/ai/model-gateway.service.ts',
    ]);

    const pruned = pruneExpiredLeases(r1.nextState.leases, tPlus5h);
    assert.equal(pruned.active.length, 0);
    assert.equal(pruned.expired.length, 1);

    const afterExpiry = checkFileLeaseConflicts({
      leases: r1.nextState.leases,
      lane: 'claude',
      branch: 'refactor/model-gateway-types',
      files: ['apps/server/src/modules/ai/model-gateway.service.ts'],
      nowIso: tPlus5h,
    });
    assert.equal(afterExpiry.ok, true);
  });
});
