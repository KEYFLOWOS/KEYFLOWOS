/**
 * UH-02 Gating Pre-Install CI Spec (LC-D40a, D-331, D-342, D-403).
 *
 * Mechanically enforces:
 * 1. packages/shared/src/deterministic/sync-reconciler.ts stays strictly zero-dependency,
 *    browser/Node isomorphic, and zero-AI.
 * 2. apps/server/src/modules/key-connector/sync/sync-engine.service.ts has permanently
 *    removed the legacy in-memory `activeJobs: Map` and wires durable cursor leasing,
 *    CRDT field reconciliation, echo suppression, E09 CircuitBreakerRegistry, and DLQ.
 * 3. Unregistered providers still throw UnimplementedSyncAdapterError (D-342 no fake success).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('UH-02 Durable Bi-Directional Sync & Echo-Suppression Kernel Gate', () => {
  it('sync-reconciler.ts is zero-dependency, browser/Node isomorphic, and zero-AI', () => {
    const rel = 'packages/shared/src/deterministic/sync-reconciler.ts';
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `Missing ${rel}`);
    const src = fs.readFileSync(full, 'utf8');

    const externalImports = [...src.matchAll(/^\s*import\s+[\s\S]*?from\s+['"]([^'"]+)['"]/gm)]
      .map((m) => m[1])
      .filter((spec) => !spec.startsWith('./') && !spec.startsWith('../'));
    assert.deepEqual(externalImports, [], `sync-reconciler.ts must have zero external imports (found: ${externalImports.join(', ')})`);
    assert.doesNotMatch(src, /\b(openai|anthropic|gemini|ModelGatewayService|generateText)\b/i);

    const detIndex = fs.readFileSync(path.join(ROOT, 'packages/shared/src/deterministic/index.ts'), 'utf8');
    assert.match(detIndex, /export \* from ['"]\.\/sync-reconciler['"];/);
  });

  it('SyncEngineService removes in-memory activeJobs Map and wires durable cursor, echo suppression, CRDT, E09 circuit breaker, and DLQ', () => {
    const svcPath = path.join(ROOT, 'apps/server/src/modules/key-connector/sync/sync-engine.service.ts');
    const src = fs.readFileSync(svcPath, 'utf8');

    // Negative control: legacy in-memory activeJobs Map must never return
    assert.doesNotMatch(src, /activeJobs\s*:\s*Map</, 'In-memory activeJobs Map must remain removed');

    // Live wiring checks
    assert.match(src, /acquireCursorLease\(/);
    assert.match(src, /advanceCursorPage\(/);
    assert.match(src, /evaluateInboundEcho\(/);
    assert.match(src, /recordOutboundEcho\(/);
    assert.match(src, /reconcileSyncRecord\(/);
    assert.match(src, /enqueueDeadLetter\(/);
    assert.match(src, /CircuitBreakerRegistry/);
    assert.match(src, /throw new UnimplementedSyncAdapterError\(/);
  });
});
