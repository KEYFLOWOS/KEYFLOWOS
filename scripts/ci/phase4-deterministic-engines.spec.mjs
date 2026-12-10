import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const DET_DIR = path.join(ROOT, 'packages/shared/src/deterministic');
const SHARED_INDEX = path.join(ROOT, 'packages/shared/src/index.ts');
const BOUNDARY_SVC = path.join(
  ROOT,
  'apps/server/src/modules/key-autonomy/action-boundary/key-action-boundary.service.ts',
);
const ETHICS_GUARD = path.join(
  ROOT,
  'apps/server/src/modules/key-autonomy/action-boundary/constitutional-ethics-guard.ts',
);

describe('LC-D41 Phase 4 zero-AI deterministic engines & constitutional write-deny gate', () => {
  it('packages/shared/src/deterministic exports M03, M05, M06 with zero third-party or LLM imports', () => {
    const files = ['constraint-scheduler.ts', 'stats-engine.ts', 'impact-graph.ts', 'index.ts'];
    for (const f of files) {
      const full = path.join(DET_DIR, f);
      assert.ok(fs.existsSync(full), `Missing deterministic engine file: ${f}`);
      const src = fs.readFileSync(full, 'utf8');
      const externalImports = [...src.matchAll(/^\s*import\s+.*?from\s+['"]([^'"]+)['"]/gm)]
        .map((m) => m[1])
        .filter((spec) => !spec.startsWith('./') && !spec.startsWith('../'));
      assert.deepEqual(
        externalImports,
        [],
        `${f} must stay zero-dependency (found imports: ${externalImports.join(', ')})`,
      );
      assert.doesNotMatch(src, /openai|anthropic|gemini|ModelGatewayService/i, `${f} must stay zero-AI`);
    }

    const indexSrc = fs.readFileSync(SHARED_INDEX, 'utf8');
    assert.match(indexSrc, /export \* from ["']\.\/deterministic["'];/);
  });

  it('EG-021 & EG-022 (D-336): KeyActionBoundaryService invokes deterministic constitutional ethics gate before writes', () => {
    const boundarySrc = fs.readFileSync(BOUNDARY_SVC, 'utf8');
    assert.match(boundarySrc, /import \{ evaluateConstitutionalEthicsGate \} from '\.\/constitutional-ethics-guard';/);
    assert.match(boundarySrc, /evaluateConstitutionalEthicsGate\(capability\.name,\s*rawArgs\)/);

    const guardSrc = fs.readFileSync(ETHICS_GUARD, 'utf8');
    assert.match(guardSrc, /D-336/);
    assert.match(guardSrc, /data_privacy/);
    assert.match(guardSrc, /user_autonomy/);
    assert.doesNotMatch(guardSrc, /from\s+['"]\.\.\/\.\.\/key-cortex/, 'Must honor ADR-0001 with zero external key-cortex imports');
  });
});
