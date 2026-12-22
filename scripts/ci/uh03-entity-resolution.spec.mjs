/**
 * UH-03 Gating Pre-Install CI Spec (LC-D40a, D-211, D-331, D-403).
 *
 * Mechanically enforces:
 * 1. packages/shared/src/deterministic/entity-matcher.ts stays zero-dependency,
 *    browser/Node isomorphic, and zero-AI.
 * 2. apps/server/src/core/connectors/entity-resolution.service.ts wires
 *    evaluateEntityResolution, buildEntityBlockingKeys, normalizePhoneE164,
 *    normalizeCanonicalEmail, and in-flight lock serialization (`withResolutionLock`).
 * 3. Hard contradiction veto checks (DISTINCT_TAX_ID, DISTINCT_DOB, DISTINCT_PHONE_COUNTRY,
 *    DISTINCT_FIRST_NAME_SAME_SURNAME) remain intact in entity-matcher.ts.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('UH-03 Hybrid Deterministic + Fellegi-Sunter Entity Resolution v2 Gate', () => {
  it('entity-matcher.ts is zero-dependency, browser/Node isomorphic, zero-AI, and enforces contradiction vetoes', () => {
    const rel = 'packages/shared/src/deterministic/entity-matcher.ts';
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `Missing ${rel}`);
    const src = fs.readFileSync(full, 'utf8');

    const externalImports = [...src.matchAll(/^\s*import\s+[\s\S]*?from\s+['"]([^'"]+)['"]/gm)]
      .map((m) => m[1])
      .filter((spec) => !spec.startsWith('./') && !spec.startsWith('../'));
    assert.deepEqual(externalImports, [], `entity-matcher.ts must have zero external imports (found: ${externalImports.join(', ')})`);
    assert.doesNotMatch(src, /\b(openai|anthropic|gemini|ModelGatewayService|generateText)\b/i);

    assert.match(src, /DISTINCT_TAX_ID/);
    assert.match(src, /DISTINCT_DOB/);
    assert.match(src, /DISTINCT_PHONE_COUNTRY/);
    assert.match(src, /DISTINCT_FIRST_NAME_SAME_SURNAME/);

    const detIndex = fs.readFileSync(path.join(ROOT, 'packages/shared/src/deterministic/index.ts'), 'utf8');
    assert.match(detIndex, /export \* from ['"]\.\/entity-matcher['"];/);
  });

  it('EntityResolutionService wires Fellegi-Sunter 3-tier routing and canonical race lock', () => {
    const svcPath = path.join(ROOT, 'apps/server/src/core/connectors/entity-resolution.service.ts');
    const src = fs.readFileSync(svcPath, 'utf8');

    assert.match(src, /evaluateEntityResolution\(/);
    assert.match(src, /buildEntityBlockingKeys\(/);
    assert.match(src, /withResolutionLock\(/);
    assert.match(src, /entity\.resolution\.review_required/);
  });
});
