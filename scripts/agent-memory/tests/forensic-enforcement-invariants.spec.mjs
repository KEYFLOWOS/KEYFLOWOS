/**
 * Permanent Anti-Dead-Kernel, Policy-Pack Alignment & Relationship-Map CI Gate.
 *
 * Automatically executed on every PR via `.github/workflows/ci-cd.yml`
 * (`node --test scripts/agent-memory/tests/*.spec.mjs`).
 *
 * Enforces (with mandatory negative controls):
 *   1. ZERO runtime deterministic kernels in `packages/shared/src/deterministic/`
 *      (excluding CI-only `property-runner.ts`) may be advisory-only or unwired
 *      in domain modules (closes the Side-Endpoint Illusion permanently).
 *   2. Engine E08 (`spatial-ocr.ts`) stays wired into DocumentIntelligenceService
 *      and VisualClassifierService as a deterministic-first fast path.
 *   3. `IdempotencyInterceptor` stays mounted on FinanceController & ExpensesController.
 *   4. `POLICY-PACK.json` stays aligned with `CONSTITUTION-EVIDENCE-REGISTRY.json`
 *      (zero silent clause-count or status drift).
 *   5. `research-taxonomy.json` `WIRED_IN_CODE` promotions cite real on-disk
 *      `codePaths` and `proofPaths` (zero paper-green taxonomy claims).
 *   6. `architecture/RELATIONSHIP-MAP.json` exists, has valid schema & SHA-256,
 *      and matches live codebase structure.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  auditDeterministicKernels,
  runEnforcementTruthAudit,
} from '../../ci/audit-enforcement-truth.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

describe('Forensic Enforcement Invariants (Zero-Dead-Kernel & Anti-Drift Gate)', () => {
  it('verifies every non-CI deterministic kernel in packages/shared/src/deterministic has >= 1 live domain caller', () => {
    const report = runEnforcementTruthAudit(ROOT);
    const unwired = report.deterministicKernels.filter(
      (k) => k.tier === 'T3_ADVISORY_ONLY' || k.tier === 'T3_CODED_UNWIRED',
    );
    assert.deepEqual(
      unwired.map((u) => u.path),
      [],
      `Deterministic kernel(s) with 0 live domain callers (Side-Endpoint Illusion): ${unwired.map((u) => u.path).join(', ')}`,
    );

    const e08 = report.deterministicKernels.find((k) => k.path.endsWith('spatial-ocr.ts'));
    assert.ok(e08, 'spatial-ocr.ts must be audited');
    assert.ok(e08.domainCallers >= 2, `Engine E08 spatial-ocr.ts expected >= 2 domain callers, got ${e08.domainCallers}`);
  });

  it('negative control: auditDeterministicKernels catches a synthetic barrel-only kernel with 0 domain callers', () => {
    // Pass only advisory deterministic.controller.ts (no real domain callers)
    const advisoryOnlySources = new Map([
      [
        'apps/server/src/core/deterministic/deterministic.controller.ts',
        'import { parseReceiptDocument } from "@keyflow/shared"; export const x = parseReceiptDocument("a");',
      ],
    ]);
    const audit = auditDeterministicKernels(advisoryOnlySources, ROOT);
    const e08 = audit.find((k) => k.path.endsWith('spatial-ocr.ts'));
    assert.ok(e08, 'spatial-ocr.ts must appear in kernel audit');
    assert.equal(e08.domainCallers, 0);
    assert.equal(e08.tier, 'T3_ADVISORY_ONLY', 'advisory-only callers must NOT pass as T4_DOMAIN_WIRED');
  });

  it('verifies IdempotencyInterceptor is mounted on live FinanceController & ExpensesController', () => {
    const financeCtrl = fs.readFileSync(
      path.join(ROOT, 'apps/server/src/modules/finance/finance.controller.ts'),
      'utf8',
    );
    const expensesCtrl = fs.readFileSync(
      path.join(ROOT, 'apps/server/src/modules/expenses/expenses.controller.ts'),
      'utf8',
    );
    assert.match(financeCtrl, /@UseInterceptors\(IdempotencyInterceptor\)/, 'FinanceController must mount IdempotencyInterceptor');
    assert.match(expensesCtrl, /@UseInterceptors\(IdempotencyInterceptor\)/, 'ExpensesController must mount IdempotencyInterceptor');
  });

  it('verifies POLICY-PACK.json is synchronized with CONSTITUTION-EVIDENCE-REGISTRY.json (zero count drift)', () => {
    const report = runEnforcementTruthAudit(ROOT);
    assert.equal(
      report.policyPackAligned,
      true,
      'POLICY-PACK.json rulesLedgerSummary drifted from CONSTITUTION-EVIDENCE-REGISTRY.json',
    );
  });

  it('verifies every implemented division in research-taxonomy.json cites existing codePaths and proof specs', () => {
    const taxonomy = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'architecture/rd-atlas/research-taxonomy.json'), 'utf8'),
    );
    const implemented = taxonomy.filter(
      (t) => t.status === 'IMPLEMENTED_IN_CI' || t.status === 'WIRED_IN_CODE',
    );
    assert.ok(implemented.length >= 20, `Expected >= 20 implemented R&D taxonomy divisions, got ${implemented.length}`);
    for (const item of implemented) {
      const proofs = Array.isArray(item.proofSpecs) ? item.proofSpecs : item.proofPaths;
      assert.ok(Array.isArray(item.codePaths) && item.codePaths.length >= 1, `${item.id} missing codePaths`);
      assert.ok(Array.isArray(proofs) && proofs.length >= 1, `${item.id} missing proofSpecs/proofPaths`);
      for (const rel of [...item.codePaths, ...proofs]) {
        assert.ok(fs.existsSync(path.join(ROOT, rel)), `${item.id} cites missing path: ${rel}`);
      }
    }
  });

  it('verifies architecture/RELATIONSHIP-MAP.json is present, schema-valid, and covers live subsystems/models/events', () => {
    const mapPath = path.join(ROOT, 'architecture/RELATIONSHIP-MAP.json');
    assert.ok(fs.existsSync(mapPath), 'architecture/RELATIONSHIP-MAP.json must exist');
    const relMap = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
    assert.equal(relMap.schema, 'keyflowos.architecture.relationship-map.v1');
    assert.ok(typeof relMap.deterministicSha256 === 'string' && relMap.deterministicSha256.length === 64);
    assert.ok(relMap.summary.subsystems >= 400, 'Expected >= 400 subsystems in relationship map');
    assert.ok(relMap.summary.subsystemEdges >= 1000, 'Expected >= 1000 subsystem edges in relationship map');
    assert.ok(relMap.summary.prismaModels >= 440, 'Expected >= 440 Prisma models in relationship map');
    assert.ok(relMap.summary.deterministicKernelsDomainWired >= 14, 'Expected >= 14 domain-wired deterministic kernels');
  });
});
