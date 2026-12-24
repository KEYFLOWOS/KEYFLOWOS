/**
 * SE-01 (Engine 1 — P0): Live Iterative Codebase & Flow Cartography Gate & Negative Controls.
 *
 * Pure Node 22 ESM, zero third-party deps (D-403), LLM_DISABLED=1 deterministic proofs.
 * Verifies:
 *   1. Live Merkle map compiles cleanly & satisfies anti-paper-green / monotonic invariants.
 *   2. Persisted architecture/CODEBASE-ACCOUNTING.json and CANONICAL-STATE.md AUTO-MAP block
 *      are structurally valid and in exact sync with each other (merge-queue safe).
 *   3. NC-MAP-01: Removing the last @OnEvent listener triggers flowsBroken + BROKEN_EVENT_FLOW.
 *   4. NC-MAP-02: Adding a non-public NestJS route without AuthGuard triggers UNGUARDED_ROUTE.
 *   5. NC-MAP-03: Pure comment/whitespace edits leave contentSha256 & structuralSha256 invariant.
 *   6. NC-MAP-04: Corrupting CANONICAL-STATE.md AUTO-MAP block causes checkLiveMapDrift to fail closed.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  ACCOUNTING_SCHEMA,
  AUTO_MAP_END,
  AUTO_MAP_START,
  buildCodebaseAccounting,
  buildMapFromSources,
  compileCodebaseMap,
  diffCodebaseMaps,
  renderCanonicalAutoBlock,
  syncCanonicalAutoBlock,
} from './live-map-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('SE-01 (Engine 1 — P0): Live Iterative Codebase & Flow Cartography', () => {
  let liveCompiled;
  let liveAccounting;

  before(() => {
    liveCompiled = compileCodebaseMap(ROOT);
    liveAccounting = buildCodebaseAccounting(liveCompiled);
  });

  it('compiles live Merkle map with valid 64-hex root, zero paper-green clauses, and accurate topology', () => {
    assert.equal(liveAccounting.schema, ACCOUNTING_SCHEMA);
    assert.match(liveAccounting.graphMerkleRoot, /^[a-f0-9]{64}$/);
    assert.ok(liveAccounting.topology.runtimeFiles >= 3000, 'expected >= 3000 runtime files');
    assert.ok(liveAccounting.topology.routes >= 400, 'expected >= 400 mapped routes/pages');
    assert.ok(liveAccounting.topology.prismaModels >= 400, 'expected >= 400 Prisma models');
    assert.equal(liveAccounting.constitutionTruth.totalClauses, 563);
    assert.equal(liveAccounting.constitutionTruth.jsonOnlyPaperGreen, 0);
    assert.equal(liveAccounting.constitutionTruth.unwiredRuntimeFiles, 0);
    assert.equal(liveAccounting.constitutionTruth.testOrFixtureOnlyProductionFiles, 0);
    assert.ok(liveAccounting.moduleDag.maxSccSize <= 48);
    assert.ok(liveAccounting.moduleDag.forwardRefCount <= 217);
  });

  it('persists valid CODEBASE-ACCOUNTING.json synced byte-for-byte with CANONICAL-STATE.md AUTO-MAP block', () => {
    const accountingPath = path.join(ROOT, 'architecture', 'CODEBASE-ACCOUNTING.json');
    const canonicalPath = path.join(ROOT, 'architecture', 'CANONICAL-STATE.md');
    assert.equal(fs.existsSync(accountingPath), true, 'architecture/CODEBASE-ACCOUNTING.json must exist');

    const persisted = JSON.parse(fs.readFileSync(accountingPath, 'utf8'));
    assert.equal(persisted.schema, ACCOUNTING_SCHEMA);
    assert.match(persisted.graphMerkleRoot, /^[a-f0-9]{64}$/);
    assert.equal(persisted.constitutionTruth.jsonOnlyPaperGreen, 0);
    assert.equal(persisted.constitutionTruth.unwiredRuntimeFiles, 0);
    assert.equal(persisted.constitutionTruth.testOrFixtureOnlyProductionFiles, 0);

    const canonicalMd = fs.readFileSync(canonicalPath, 'utf8');
    assert.ok(canonicalMd.includes(AUTO_MAP_START), 'CANONICAL-STATE.md must include AUTO-MAP:START');
    assert.ok(canonicalMd.includes(AUTO_MAP_END), 'CANONICAL-STATE.md must include AUTO-MAP:END');

    const expectedBlockFromPersisted = renderCanonicalAutoBlock(persisted);
    const synced = syncCanonicalAutoBlock(canonicalMd, expectedBlockFromPersisted);
    assert.equal(
      canonicalMd,
      synced,
      'CANONICAL-STATE.md AUTO-MAP block drifted from architecture/CODEBASE-ACCOUNTING.json — run: node scripts/ci/live-map.mjs --write',
    );
  });

  it('NC-MAP-01: deleting the last @OnEvent listener triggers flowsBroken and BROKEN_EVENT_FLOW smell', () => {
    const baseSources = new Map([
      [
        'apps/server/src/modules/commerce/invoice.service.ts',
        'export class InvoiceService { markPaid() { this.events.emit("invoice.paid", {}); } }\n',
      ],
      [
        'apps/server/src/modules/ledger/ledger.listener.ts',
        'export class LedgerListener { @OnEvent("invoice.paid") handle() {} }\n',
      ],
    ]);
    const headSources = new Map([
      [
        'apps/server/src/modules/commerce/invoice.service.ts',
        'export class InvoiceService { markPaid() { this.events.emit("invoice.paid", {}); } }\n',
      ],
      [
        'apps/server/src/modules/ledger/ledger.listener.ts',
        'export class LedgerListener { handle() {} }\n',
      ],
    ]);

    const diff = diffCodebaseMaps(buildMapFromSources(baseSources), buildMapFromSources(headSources));
    assert.equal(diff.flowsBroken.length, 1);
    assert.equal(diff.flowsBroken[0].event, 'invoice.paid');
    assert.equal(diff.flowsBroken[0].reason, 'LISTENER_REMOVED');
    assert.ok(
      diff.smellEvents.some((s) => s.event === 'INTRODUCE' && s.kind === 'BROKEN_EVENT_FLOW' && s.target === 'invoice.paid'),
    );
  });

  it('NC-MAP-02: adding a non-public NestJS controller route without AuthGuard triggers UNGUARDED_ROUTE', () => {
    const baseSources = new Map([
      [
        'apps/server/src/modules/crm/crm.controller.ts',
        '@Controller("crm")\n@UseGuards(AuthGuard, BusinessGuard)\nexport class CrmController { @Get("contacts") list() {} }\n',
      ],
    ]);
    const headSources = new Map([
      ...baseSources,
      [
        'apps/server/src/modules/crm/export.controller.ts',
        '@Controller("crm/export")\nexport class CrmExportController { @Post("dump") dumpAll() {} }\n',
      ],
    ]);

    const diff = diffCodebaseMaps(buildMapFromSources(baseSources), buildMapFromSources(headSources));
    assert.equal(diff.routesBoundaryChanged.length, 1);
    assert.equal(diff.routesBoundaryChanged[0].change, 'UNGUARDED_ROUTE');
    assert.ok(
      diff.smellEvents.some((s) => s.event === 'INTRODUCE' && s.kind === 'UNGUARDED_ROUTE'),
    );
  });

  it('NC-MAP-03: pure comment and whitespace edits keep contentSha256 & structuralSha256 invariant (zero false churn)', () => {
    const baseSources = new Map([
      [
        'packages/shared/src/math.ts',
        'export function addCents(a: number, b: number): number { return a + b; }\n',
      ],
    ]);
    const headSources = new Map([
      [
        'packages/shared/src/math.ts',
        '// Pure documentation comment added here\n/* Multi-line\n * comment */\nexport function addCents(a: number, b: number): number {\n  return a + b;\n}\n',
      ],
    ]);

    const baseMap = buildMapFromSources(baseSources);
    const headMap = buildMapFromSources(headSources);
    const diff = diffCodebaseMaps(baseMap, headMap);

    assert.equal(diff.merkleChanged, false);
    assert.equal(diff.nodesModified.length, 0);
    assert.equal(
      baseMap.files['packages/shared/src/math.ts'].contentSha256,
      headMap.files['packages/shared/src/math.ts'].contentSha256,
    );
    assert.equal(
      baseMap.files['packages/shared/src/math.ts'].structuralSha256,
      headMap.files['packages/shared/src/math.ts'].structuralSha256,
    );
  });

  it('NC-MAP-04: corrupting a metric inside CANONICAL-STATE.md AUTO-MAP block fails sync check deterministically', () => {
    const expectedBlock = renderCanonicalAutoBlock(liveAccounting);
    const corruptedBlock = expectedBlock.replace(
      `| Prisma Schema Models (\`${liveAccounting.topology.prismaSchemaLines}L\`) | \`${liveAccounting.topology.prismaModels}\` |`,
      `| Prisma Schema Models (\`${liveAccounting.topology.prismaSchemaLines}L\`) | \`999999\` |`,
    );
    assert.notEqual(corruptedBlock, expectedBlock, 'mutation must alter rendered block');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-se01-nc04-'));
    try {
      const mdPath = path.join(tmpDir, 'CANONICAL-STATE.md');
      fs.writeFileSync(mdPath, `# Title\n\n${corruptedBlock}\n`, 'utf8');
      const current = fs.readFileSync(mdPath, 'utf8');
      const resynced = syncCanonicalAutoBlock(current, expectedBlock);
      assert.notEqual(current, resynced, 'corrupted AUTO-MAP block must be detected as drift');
      assert.ok(resynced.includes(`\`${liveAccounting.topology.prismaModels}\``));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
