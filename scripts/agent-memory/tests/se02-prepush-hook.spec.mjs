/**
 * SE-02 (Engine 1 — P0): Pre-Push Hook & SystemMap Runtime Controller Contract Gate.
 *
 * Automatically executed pre-install by `.github/workflows/ci-cd.yml` via
 * `scripts/agent-memory/tests/*.spec.mjs` (zero third-party deps, D-403).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

describe('SE-02: Pre-push Engine 1 hook & SystemMap runtime auth contract', () => {
  it('wires Engine 1 live-map check and diff into .githooks/pre-push while preserving constitutional compiler check', () => {
    const prePushPath = path.join(ROOT, '.githooks', 'pre-push');
    assert.equal(fs.existsSync(prePushPath), true, '.githooks/pre-push must exist');
    const text = fs.readFileSync(prePushPath, 'utf8');
    assert.ok(text.includes('compile-constitution.mjs --check'), 'must preserve constitutional compiler check');
    assert.ok(text.includes('scripts/ci/live-map.mjs'), 'must wire Engine 1 live-map script');
    assert.ok(text.includes('--check'), 'must run live-map --check');
    assert.ok(text.includes('--diff HEAD~1..HEAD'), 'must run live-map --diff HEAD~1..HEAD');
  });

  it('verifies SystemMapController keeps @UseGuards(AuthGuard, AdminGuard) directly beneath @Controller and enforces D-291', () => {
    const ctrlPath = path.join(
      ROOT,
      'apps/server/src/modules/diagnostics/system-map.controller.ts',
    );
    assert.equal(fs.existsSync(ctrlPath), true, 'system-map.controller.ts must exist');
    const src = fs.readFileSync(ctrlPath, 'utf8');
    assert.match(
      src,
      /@Controller\('api\/system\/map'\)\s*\n@UseGuards\(AuthGuard,\s*AdminGuard\)/,
      'UseGuards(AuthGuard, AdminGuard) must sit directly below Controller decorator',
    );
    assert.ok(src.includes('isAdminSignIn('), 'must enforce D-291 admin sign-in kind defense-in-depth');
    assert.ok(src.includes("role !== 'SUPER_ADMIN'"), 'must enforce SUPER_ADMIN role');
  });

  it('verifies DiagnosticsModule registers SystemMapController & SystemMapService with zero forwardRef additions', () => {
    const modPath = path.join(ROOT, 'apps/server/src/modules/diagnostics/diagnostics.module.ts');
    const src = fs.readFileSync(modPath, 'utf8');
    assert.ok(src.includes('SystemMapController'), 'DiagnosticsModule must register SystemMapController');
    assert.ok(src.includes('SystemMapService'), 'DiagnosticsModule must provide SystemMapService');
    assert.equal(src.includes('forwardRef'), false, 'DiagnosticsModule must not introduce forwardRef');
  });
});
