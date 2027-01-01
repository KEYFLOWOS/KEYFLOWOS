/**
 * Computational Capability Atlas (CCA) CI Enforcement Gate (Owner Authorization 2026-12-13).
 *
 * Enforces anti-fake-green invariants over:
 *   - architecture/cca/COMPUTATIONAL-CAPABILITY-PLAN.md
 *   - architecture/cca/CCA-REGISTRY.json
 *   - architecture/cca/WORKFORCE-TO-CCA-MAP.json
 *   - packages/shared/src/deterministic/*.ts
 *
 * Zero external dependencies — runs in ci-cd.yml lint-and-typecheck before pnpm install.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CCA_DIR = path.join(ROOT, 'architecture', 'cca');
const PLAN_PATH = path.join(CCA_DIR, 'COMPUTATIONAL-CAPABILITY-PLAN.md');
const REGISTRY_PATH = path.join(CCA_DIR, 'CCA-REGISTRY.json');
const MAP_PATH = path.join(CCA_DIR, 'WORKFORCE-TO-CCA-MAP.json');
const DET_DIR = path.join(ROOT, 'packages', 'shared', 'src', 'deterministic');

const ZERO_AI_MECHS = new Set([
  'MECH:M01',
  'MECH:M02',
  'MECH:M03',
  'MECH:M04',
  'MECH:M05',
  'MECH:M06',
  'MECH:M07',
  'MECH:M08',
  'MECH:M09',
  'MECH:M10',
]);
const VALID_STATUSES = new Set(['PROVEN', 'IMPLEMENTED', 'PARTIAL', 'TARGET']);

describe('Computational Capability Atlas (CCA) — Plan & Enforcement Gate', () => {
  it('adopted plan, registry, and Workforce-to-CCA map exist and parse cleanly', () => {
    assert.ok(fs.existsSync(PLAN_PATH), 'Missing architecture/cca/COMPUTATIONAL-CAPABILITY-PLAN.md');
    assert.ok(fs.existsSync(REGISTRY_PATH), 'Missing architecture/cca/CCA-REGISTRY.json');
    assert.ok(fs.existsSync(MAP_PATH), 'Missing architecture/cca/WORKFORCE-TO-CCA-MAP.json');

    const registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
    const map = JSON.parse(fs.readFileSync(MAP_PATH, 'utf8'));

    assert.ok(Array.isArray(registry.capabilities), 'CCA-REGISTRY.json must have capabilities[]');
    assert.ok(
      registry.capabilities.length >= registry.minCapabilityCount,
      `CCA capability count (${registry.capabilities.length}) fell below floor (${registry.minCapabilityCount})`,
    );
    assert.deepEqual(
      registry.engines,
      ['E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'E07', 'E08', 'E09', 'E10'],
      'All 10 reusable engines E01-E10 must remain declared',
    );
    assert.ok(Array.isArray(map.mappings) && map.mappings.length >= 6, 'WORKFORCE-TO-CCA-MAP must declare >= 6 mappings');
  });

  it('ANTI-FAKE-GREEN: every PROVEN/IMPLEMENTED capability links to real code & proof files on disk', () => {
    const registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
    const seenIds = new Set();
    const declaredEngines = new Set(registry.engines);

    for (const cap of registry.capabilities) {
      assert.match(cap.ccaId, /^CCA-\d{3}$/, `Invalid ccaId: ${cap.ccaId}`);
      assert.ok(!seenIds.has(cap.ccaId), `Duplicate ccaId: ${cap.ccaId}`);
      seenIds.add(cap.ccaId);

      assert.ok(declaredEngines.has(cap.engineId), `${cap.ccaId} references unknown engine ${cap.engineId}`);
      assert.ok(VALID_STATUSES.has(cap.status), `${cap.ccaId} has invalid status ${cap.status}`);
      assert.ok(
        Array.isArray(cap.invariants) && cap.invariants.length >= 1,
        `${cap.ccaId} must declare at least 1 executable invariant`,
      );
      assert.ok(
        Array.isArray(cap.negativeControls) && cap.negativeControls.length >= 1,
        `${cap.ccaId} must declare at least 1 negative control`,
      );

      if (cap.zeroAi) {
        assert.ok(
          ZERO_AI_MECHS.has(cap.mechanism),
          `${cap.ccaId} claims zeroAi=true but uses non-deterministic mechanism ${cap.mechanism}`,
        );
      }

      if (cap.status === 'PROVEN' || cap.status === 'IMPLEMENTED') {
        assert.ok(
          Array.isArray(cap.codePaths) && cap.codePaths.length >= 1,
          `${cap.ccaId} is ${cap.status} without any codePaths`,
        );
        for (const rel of cap.codePaths) {
          assert.ok(fs.existsSync(path.join(ROOT, rel)), `${cap.ccaId} codePath missing on disk: ${rel}`);
        }
      }

      if (cap.status === 'PROVEN') {
        assert.ok(
          Array.isArray(cap.proofPaths) && cap.proofPaths.length >= 1,
          `${cap.ccaId} is PROVEN without any proofPaths`,
        );
        for (const rel of cap.proofPaths) {
          assert.ok(fs.existsSync(path.join(ROOT, rel)), `${cap.ccaId} proofPath missing on disk: ${rel}`);
        }
      }
    }
  });

  it('every WORKFORCE-TO-CCA-MAP binding resolves to real CCA IDs in CCA-REGISTRY.json', () => {
    const registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
    const map = JSON.parse(fs.readFileSync(MAP_PATH, 'utf8'));
    const validIds = new Set(registry.capabilities.map((c) => c.ccaId));

    for (const entry of map.mappings) {
      assert.ok(entry.occupationCode && entry.duty, 'Every mapping must declare occupationCode and duty');
      assert.ok(Array.isArray(entry.ccaIds) && entry.ccaIds.length >= 1, `${entry.occupationCode} missing ccaIds`);
      for (const id of entry.ccaIds) {
        assert.ok(validIds.has(id), `${entry.occupationCode} references unknown CCA id ${id}`);
      }
    }
  });

  it('every deterministic engine in packages/shared/src/deterministic/ stays zero-dependency and zero-AI', () => {
    const expectedFiles = [
      'circuit-breaker.ts',
      'constraint-scheduler.ts',
      'hybrid-search.ts',
      'impact-graph.ts',
      'monte-carlo.ts',
      'policy-engine.ts',
      'property-runner.ts',
      'saga-outbox.ts',
      'spatial-ocr.ts',
      'state-machine.ts',
      'stats-engine.ts',
      'index.ts',
    ];
    for (const file of expectedFiles) {
      const full = path.join(DET_DIR, file);
      assert.ok(fs.existsSync(full), `Missing deterministic engine file: ${file}`);
      const src = fs.readFileSync(full, 'utf8');
      const externalImports = [...src.matchAll(/^\s*import\s+.*?from\s+['"]([^'"]+)['"]/gm)]
        .map((m) => m[1])
        .filter((spec) => !spec.startsWith('./') && !spec.startsWith('../'));
      assert.deepEqual(externalImports, [], `${file} must have zero third-party imports`);
      assert.doesNotMatch(src, /openai|anthropic|gemini|ModelGatewayService/i, `${file} must remain zero-AI`);
    }
  });

  it('Phase D Python compute sidecar solvers (CCA-009 CP-SAT/VRPTW & CCA-010 DES) pass unittest proofs', () => {
    const out = execFileSync(
      'python3',
      ['-m', 'unittest', 'discover', '-s', path.join(ROOT, 'apps', 'compute-engine', 'tests')],
      { encoding: 'utf8', cwd: ROOT },
    );
    assert.ok(typeof out === 'string');
  });

  it('Phase E formal invariants (INV-01..INV-08) + mutation negative controls pass and all 15/15 CCA primitives are PROVEN with full Workforce closure', () => {
    const registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
    const map = JSON.parse(fs.readFileSync(MAP_PATH, 'utf8'));

    const nonProven = registry.capabilities.filter((c) => c.status !== 'PROVEN');
    assert.deepEqual(
      nonProven.map((c) => `${c.ccaId}:${c.status}`),
      [],
      'All 15 CCA capabilities in CCA-REGISTRY.json must remain PROVEN (hard zero non-PROVEN invariant)',
    );

    const coveredCcaIds = new Set(map.mappings.flatMap((m) => m.ccaIds));
    const allCcaIds = registry.capabilities.map((c) => c.ccaId);
    const uncovered = allCcaIds.filter((id) => !coveredCcaIds.has(id));
    assert.deepEqual(
      uncovered,
      [],
      `WORKFORCE-TO-CCA-MAP.json must cover 100% of CCA primitives (missing: ${uncovered.join(', ')})`,
    );

    const raw = execFileSync(
      'python3',
      [path.join(ROOT, 'architecture', 'formal', 'verify_invariants.py')],
      { encoding: 'utf8', cwd: ROOT },
    );
    const summary = JSON.parse(raw);
    assert.equal(summary.status, 'FORMAL_TRANSITION_MODELS_VERIFIED');
    assert.equal(summary.invariantsProven, 8);
    assert.equal(summary.mutationNegativeControlsPassed, 8);
  });
});
