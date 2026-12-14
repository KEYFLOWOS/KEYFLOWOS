// ICM-CONTEXT-01 / BG-1 (LC-D56): Verifies promoted deterministic ICM worker
// ContextBundle compiler, authority-promotion fail-closed guard, and live
// blast-radius enrichment.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileWorkerContext } from './lib/context-bundle.mjs';
import { runBuildWorkerContextCli } from './build-worker-context.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../..');

describe('ICM-CONTEXT-01 (BG-1): Promoted deterministic worker ContextBundle compiler', () => {
  it('compiles a VALID deterministic worker bundle with live PROOF-PROFILES and blast-radius telemetry', () => {
    const res = runBuildWorkerContextCli(
      [
        '--objective',
        'Harden billing parity in AiUsageService',
        '--change-class',
        'CONTROL_PLANE_CHANGE',
        '--change-class',
        'STATE_MACHINE_CHANGE',
        '--change-class',
        'AUTHORITY_MIGRATION',
        '--change-class',
        'RECOVERY_SEMANTICS',
        '--authority-source',
        'decisions/AG-OWNER-DECISION-20261213-D56-r1.json',
        '--authority-id',
        'LC-D56',
        '--module',
        'ai',
        '--json',
      ],
      REPO_ROOT,
    );
    assert.equal(res.exitCode, 0);
    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.schema_version, 1);
    assert.equal(parsed.generator.deterministic, true);
    assert.equal(parsed.health.status, 'VALID');
    assert.ok(parsed.proof_context.selected_profiles.length > 0);
    assert.equal(parsed.architecture_context.schema, 'keyflowos.system-graph.v1');
    assert.equal(parsed.architecture_context.target_blast_radius.length, 1);
    assert.equal(parsed.architecture_context.target_blast_radius[0].module, 'ai');
    assert.ok(parsed.architecture_context.target_blast_radius[0].directDependents.length > 0);
  });

  it('negative control: marks bundle INVALID when a RESEARCH_ONLY claim attempts authority promotion', () => {
    const bundle = compileWorkerContext({
      repoRoot: REPO_ROOT,
      fixture: {
        snapshot: { repository: 'KEYFLOWOS/KEYFLOWOS', main_sha: 'HEAD' },
        task: { objective: 'Test authority guard', change_classes: [] },
        authority: {
          current: {
            source: 'decisions/AG-OWNER-DECISION-20261213-D56-r1.json',
            identifier: 'LC-D56',
            freshness: 'CURRENT',
          },
        },
        semantic_context: {
          invariants: [
            {
              claim: 'Unverified research note masquerading as execution authority',
              source: 'docs/intelligence/research/note.md',
              source_authority_class: 'RESEARCH_ONLY',
              authority_class: 'EXECUTION_AUTHORITY',
              freshness: 'CURRENT',
            },
          ],
        },
      },
    });
    assert.equal(bundle.health.status, 'INVALID');
    assert.ok(
      bundle.health.reasons.some((r) => r.includes('authority promotion forbidden')),
      `Expected authority promotion rejection, got: ${JSON.stringify(bundle.health.reasons)}`,
    );
  });
});
