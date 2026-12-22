/**
 * ONTO-SHACL-01: Gating Closed-World W3C SHACL Ontology-to-Code Enforcement Suite.
 *
 * Automatically executed pre-install on every PR by `.github/workflows/ci-cd.yml`
 * (`scripts/agent-memory/tests/*.spec.mjs`).
 *
 * Enforces all 5 SHACL shapes over `packages/shared/constitution/ONTOLOGY.json`
 * plus 5 adversarial mutation negative controls proving fail-closed behavior.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  extractPrismaModels,
  listServerModules,
  runOntologyShaclAudit,
  validateOntologyShacl,
} from '../ontology-shacl.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

describe('ONTO-SHACL-01: Closed-World Ontology-to-Code Guard', () => {
  let liveOntology;
  let baseContext;

  before(() => {
    liveOntology = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'packages/shared/constitution/ONTOLOGY.json'), 'utf8'),
    );
    baseContext = {
      prismaModels: extractPrismaModels(
        fs.readFileSync(path.join(ROOT, 'packages/db/prisma/schema.prisma'), 'utf8'),
      ),
      serverModules: listServerModules(ROOT),
      codeFiles: [],
      constitutionTsText: fs.readFileSync(
        path.join(ROOT, 'packages/shared/src/constitution.ts'),
        'utf8',
      ),
    };
  });

  it('validates live ONTOLOGY.json against Prisma schema, NestJS modules, and prohibited synonym rules', () => {
    const res = runOntologyShaclAudit(ROOT);
    assert.ok(res.stats.nodeCount >= 314, `expected >= 314 ontology nodes, got ${res.stats.nodeCount}`);
    assert.ok(res.stats.edgeCount >= 239, `expected >= 239 ontology edges, got ${res.stats.edgeCount}`);
    assert.ok(res.stats.clusterCount >= 16, `expected >= 16 entity clusters, got ${res.stats.clusterCount}`);
    assert.ok(res.stats.scannedCodeFiles >= 1000, `anti-vacuity: expected >= 1000 runtime files scanned`);
    assert.equal(res.ok, true, `Ontology SHACL violations:\n${res.violations.join('\n')}`);
  });

  it('NC-SHACL-01: rejects dangling edge target in ONTOLOGY.json', () => {
    const mutated = clone(liveOntology);
    mutated.graph.edges.push({ from: 'KF-CONCEPT-001', rel: 'LINKS_TO', to: 'NODE:DOES_NOT_EXIST' });
    mutated.summary.edgeCount = mutated.graph.edges.length;
    const res = validateOntologyShacl(mutated, baseContext);
    assert.equal(res.ok, false);
    assert.ok(res.violations.some((v) => v.includes('SH-GRAPH-INTEGRITY') && v.includes('dangling edge target')));
  });

  it('NC-SHACL-02: rejects duplicate node IDs in ONTOLOGY.json', () => {
    const mutated = clone(liveOntology);
    mutated.graph.nodes.push(clone(mutated.graph.nodes[0]));
    mutated.summary.nodeCount = mutated.graph.nodes.length;
    const res = validateOntologyShacl(mutated, baseContext);
    assert.equal(res.ok, false);
    assert.ok(res.violations.some((v) => v.includes('SH-GRAPH-INTEGRITY') && v.includes('duplicate node id')));
  });

  it('NC-SHACL-03: rejects broken kernel -> linkedJourneys reference', () => {
    const mutated = clone(liveOntology);
    mutated.layers.businessAndSystem.kernels[0].linkedJourneys.push('KF-JOURNEY-999');
    const res = validateOntologyShacl(mutated, baseContext);
    assert.equal(res.ok, false);
    assert.ok(res.violations.some((v) => v.includes('SH-KERNEL-JOURNEY-CLOSURE') && v.includes('KF-JOURNEY-999')));
  });

  it('NC-SHACL-04: rejects declaration of any prohibited ontology synonym in runtime code', () => {
    const res = validateOntologyShacl(liveOntology, {
      ...baseContext,
      codeFiles: [
        {
          rel: 'apps/server/src/modules/ai/rogue-memory.ts',
          text: 'export interface BeliefVersion { id: string; }',
        },
      ],
    });
    assert.equal(res.ok, false);
    assert.ok(res.violations.some((v) => v.includes('SH-PROHIBITED-SYNONYMS') && v.includes('BeliefVersion')));
  });

  it('NC-SHACL-05: rejects entity cluster whose Prisma model disappears from schema.prisma', () => {
    const depletedModels = new Set(baseContext.prismaModels);
    depletedModels.delete('Contact');
    const res = validateOntologyShacl(liveOntology, {
      ...baseContext,
      prismaModels: depletedModels,
    });
    assert.equal(res.ok, false);
    assert.ok(res.violations.some((v) => v.includes('SH-ENTITY-CLUSTER-CODE-BINDING') && v.includes('CLUSTER:03')));
  });
});
