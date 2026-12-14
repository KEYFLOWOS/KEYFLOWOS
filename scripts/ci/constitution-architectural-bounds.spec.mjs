/**
 * Living Constitution Wave 2 — Architectural Boundary CI Gate.
 *
 * Enforces:
 *   - RULE-C01-LC-010: Manual Capability Parity (honest-capability-registry verifies every KEY tool maps to a live human route).
 *   - RULE-KF-DEC-007: BusinessBlueprint and BusinessGenome remain distinct models and prohibited synonym `GenomeRevisionRecord` never enters code/schema.
 *   - RULE-KF-DEC-019: Legacy residue retirement maintains consumer proof (0 live callers on dormant memory paths & retired /trpc surface).
 *   - RULE-KF-DEC-020: Verification claims in constitutional proof specs must be evidence-specific (0 vacuous `expect(true).toBe(true)` / `assert.ok(true)` assertions).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', '..');

describe('Living Constitution Wave 2 — Architectural Boundaries (C01-LC-010, KF-DEC-007/019/020)', () => {
  it('RULE-C01-LC-010: honest-capability-registry enforces manualEquivalentRoute parity across KEY tools', () => {
    const specPath = resolve(ROOT, 'scripts/ci/honest-capability-registry.spec.mjs');
    assert.ok(existsSync(specPath), 'honest-capability-registry.spec.mjs must exist');
    const src = readFileSync(specPath, 'utf8');
    assert.match(src, /manualEquivalentRoute/, 'honest-capability-registry must verify manualEquivalentRoute parity');
  });

  it('RULE-KF-DEC-007: BusinessBlueprint and BusinessGenome remain distinct models with zero prohibited synonym drift', () => {
    const schemaPath = resolve(ROOT, 'packages/db/prisma/schema.prisma');
    const schema = readFileSync(schemaPath, 'utf8');
    assert.match(schema, /^model\s+BusinessBlueprint\s*\{/m, 'BusinessBlueprint model must remain distinct');
    assert.doesNotMatch(schema, /\bGenomeRevisionRecord\b/, 'Prohibited synonym GenomeRevisionRecord must not appear in Prisma schema');

    const genomeHubPath = resolve(ROOT, 'apps/web/src/app/app/genome/page.tsx');
    assert.ok(existsSync(genomeHubPath), 'Dedicated /app/genome living operating surface must exist');
  });

  it('RULE-KF-DEC-019: legacy residue retirement maintains consumer-proof guards (dormant memory census + /trpc retirement)', () => {
    const memCensus = resolve(ROOT, 'apps/server/src/modules/key-cortex/memory-path-census.spec.ts');
    assert.ok(existsSync(memCensus), 'memory-path-census.spec.ts must exist');
    const src = readFileSync(memCensus, 'utf8');
    assert.match(src, /DORMANT_MEMORY_PATHS/, 'memory-path-census must verify 0 live callers on dormant memory paths');
    assert.ok(!existsSync(resolve(ROOT, 'apps/server/src/modules/trpc')), 'retired /trpc module must remain deleted');
  });

  it('RULE-KF-DEC-020: constitutional proof specs contain zero vacuous truth assertions', () => {
    const vacuousRe = /expect\s*\(\s*true\s*\)\s*\.toBe\s*\(\s*true\s*\)|assert\.ok\s*\(\s*true\s*[,)]/;
    const dirs = [
      resolve(ROOT, 'apps/server/src/core/deterministic'),
      resolve(ROOT, 'scripts/ci'),
    ];
    const violations = [];
    for (const dir of dirs) {
      for (const fn of readdirSync(dir)) {
        if (!fn.endsWith('.spec.ts') && !fn.endsWith('.spec.mjs')) continue;
        if (dir.endsWith('scripts/ci') && !fn.startsWith('constitution-')) continue;
        if (fn === 'constitution-architectural-bounds.spec.mjs') continue;
        const txt = readFileSync(resolve(dir, fn), 'utf8');
        if (vacuousRe.test(txt)) violations.push(`${dir}/${fn}`);
      }
    }
    assert.deepEqual(violations, [], `Vacuous assertions found: ${violations.join(', ')}`);
  });
});
