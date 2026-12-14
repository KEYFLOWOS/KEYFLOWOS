/**
 * Proof suite for Engine E10 Spec-to-Module Metaprogramming Factory (CCA-015).
 * Runs directly under `node --test` (zero external dependencies) in CI.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateModuleArtifacts, validateModuleSpec } from './generate-module.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXAMPLE_SPEC_PATH = path.join(HERE, 'examples', 'equipment-rental.spec.json');

describe('CCA-015 / E10: Spec-to-Module Metaprogramming Factory', () => {
  it('compiles declarative JSON spec into Prisma Decimal(18,4), mandatory PG RLS, E01 StateMachine, E03 PolicyPack, service & spec', () => {
    const spec = JSON.parse(fs.readFileSync(EXAMPLE_SPEC_PATH, 'utf8'));
    const artifacts = generateModuleArtifacts(spec);

    assert.deepEqual(Object.keys(artifacts).sort(), [
      'lifecycle-and-policy.ts',
      'module.spec.ts',
      'rls.migration.sql',
      'schema.prisma.snippet',
      'service.scaffold.ts',
    ]);

    // Exact money physics: zero Float, mandatory Decimal(18, 4)
    assert.match(artifacts['schema.prisma.snippet'], /@db\.Decimal\(18, 4\)/);
    assert.doesNotMatch(artifacts['schema.prisma.snippet'], /\bFloat\b/);
    assert.match(artifacts['schema.prisma.snippet'], /businessId\s+String\s+@map\("business_id"\)/);

    // Mandatory PostgreSQL RLS enforcement
    assert.match(artifacts['rls.migration.sql'], /ENABLE ROW LEVEL SECURITY/);
    assert.match(artifacts['rls.migration.sql'], /FORCE ROW LEVEL SECURITY/);
    assert.match(artifacts['rls.migration.sql'], /current_setting\('app\.current_business_id', true\)/);

    // E01 + E03 deterministic bindings
    assert.match(artifacts['lifecycle-and-policy.ts'], /createStateMachine</);
    assert.match(artifacts['lifecycle-and-policy.ts'], /defaultDecision: 'deny'/);
    assert.match(artifacts['service.scaffold.ts'], /evaluatePolicy\(/);
  });

  it('rejects Float money columns, terminal outgoing transitions, and non-deny policy defaults (negative controls)', () => {
    const base = JSON.parse(fs.readFileSync(EXAMPLE_SPEC_PATH, 'utf8'));

    // Negative control 1: banned Float money column
    const withFloat = structuredClone(base);
    withFloat.fields.push({ name: 'lateFee', type: 'float', required: true });
    assert.throws(() => validateModuleSpec(withFloat), /BAN-FLOAT-MONEY/);

    // Negative control 2: outgoing transition from terminal state
    const badTerminal = structuredClone(base);
    badTerminal.lifecycle.transitions.push({ from: 'RETURNED', event: 'REOPEN', to: 'RESERVED' });
    assert.throws(() => validateModuleSpec(badTerminal), /INV-SM-01/);

    // Negative control 3: fail-open defaultDecision="allow"
    const failOpen = structuredClone(base);
    failOpen.policy.defaultDecision = 'allow';
    assert.throws(() => validateModuleSpec(failOpen), /INV-POL-01/);
  });
});
