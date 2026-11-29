// P293 (FG-RELEASE0-EXIT3, D-331): `proof:release0` MUST NOT rewrite exit 3 (NOT MET) to exit 0,
// `release0-index.json` explained counts MUST be shrink-only ledgers in `ledger-sizes.mjs`, and
// `V1-SCOPE` entries MUST require an explicit owner ruling (`ruling` field checked by `ruled(...)`).
//
// Previously:
//   1. `.github/workflows/ci-cd.yml` wrapped `pnpm --filter server proof:release0 --skip-build`
//      in `set +e; ... if [ "$code" -eq 3 ]; then echo "::warning..."; exit 0; fi`, silently
//      turning a NOT MET Release 0 gate into green CI.
//   2. `scripts/proof-admission/release0-index.json` `explained` counts were not registered as
//      shrink-only ledgers in `scripts/os/ledger-sizes.mjs`, allowing skips/todos to grow silently.
//   3. `V1-SCOPE` entries in `release0-index.json` required only `followUp`, not a BUILD-MAP owner
//      `ruling`, allowing skips/todos to bypass owner sign-off without a ruling.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEDGERS, measure } from '../os/ledger-sizes.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKFLOW_PATH = path.join(ROOT, '.github', 'workflows', 'ci-cd.yml');
const INDEX_PATH = path.join(ROOT, 'scripts', 'proof-admission', 'release0-index.json');
const COVERAGE_SPEC_PATH = path.join(ROOT, 'apps', 'server', 'src', 'core', 'config', 'release0-proof-coverage.spec.ts');

describe('P293 (FG-RELEASE0-EXIT3): Release 0 exit gate fails closed, tracks explained ledgers, and requires rulings for V1-SCOPE', () => {
  it('P293-1: ci-cd.yml runs proof:release0 directly with no exit-3 -> exit-0 rewrite or set +e', () => {
    const ci = fs.readFileSync(WORKFLOW_PATH, 'utf8');
    const stepIdx = ci.indexOf('Release 0 exit proof (proof:release0)');
    assert.ok(stepIdx >= 0, 'ci-cd.yml must contain the Release 0 exit proof step');
    const nextJobOrStep = ci.indexOf('\n  # ', stepIdx);
    const stepBlock = ci.slice(stepIdx, nextJobOrStep > stepIdx ? nextJobOrStep : stepIdx + 600);

    assert.match(stepBlock, /pnpm --filter server proof:release0 --skip-build/, 'step must invoke proof:release0');
    assert.doesNotMatch(stepBlock, /\bset \+e\b/, 'proof:release0 step must not disable errexit with set +e');
    assert.doesNotMatch(stepBlock, /-eq\s+3/, 'proof:release0 step must not special-case exit code 3');
    assert.doesNotMatch(stepBlock, /\bexit\s+0\b/, 'proof:release0 step must not rewrite failures to exit 0');
    assert.doesNotMatch(stepBlock, /continue-on-error\s*:\s*true/, 'proof:release0 step must not set continue-on-error: true');
  });

  it('P293-2: release0-index.json explained counts are registered as shrink-only ledgers in ledger-sizes.mjs', () => {
    const idx = JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8'));
    const explained = Array.isArray(idx.explained) ? idx.explained : [];

    const totalLedger = LEDGERS.find((l) => l.name === 'release0.explained_total');
    const openLedger = LEDGERS.find((l) => l.name === 'release0.explained_open');
    const v1ScopeLedger = LEDGERS.find((l) => l.name === 'release0.explained_v1_scope');

    assert.ok(totalLedger && totalLedger.direction === 'shrink', 'release0.explained_total shrink ledger must exist');
    assert.ok(openLedger && openLedger.direction === 'shrink', 'release0.explained_open shrink ledger must exist');
    assert.ok(v1ScopeLedger && v1ScopeLedger.direction === 'shrink', 'release0.explained_v1_scope shrink ledger must exist');

    const { results, errors } = measure((rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8'));
    assert.deepEqual(errors, [], `ledger-sizes.mjs measure() must succeed cleanly: ${errors.join('; ')}`);
    const byName = new Map(results.map((r) => [r.name, r.value]));

    assert.equal(byName.get('release0.explained_total'), explained.length);
    assert.equal(byName.get('release0.explained_open'), explained.filter((e) => e.status === 'OPEN').length);
    assert.equal(byName.get('release0.explained_v1_scope'), explained.filter((e) => e.status === 'V1-SCOPE').length);
    assert.equal(byName.get('release0.explained_open'), 0, 'OPEN Release 0 items must be 0 so proof:release0 exits 0');
  });

  it('P293-3: V1-SCOPE entries in release0-index.json require an owner ruling in release0-proof-coverage.spec.ts', () => {
    const specSrc = fs.readFileSync(COVERAGE_SPEC_PATH, 'utf8');
    const v1CaseMatch = /case\s+'V1-SCOPE'\s*:([\s\S]*?)break\s*;/.exec(specSrc);
    assert.ok(v1CaseMatch, "release0-proof-coverage.spec.ts must validate case 'V1-SCOPE'");
    assert.match(
      v1CaseMatch[1],
      /\bruled\s*\(\s*at\s*,\s*e\.ruling\s*\)/,
      "case 'V1-SCOPE' must enforce ruled(at, e.ruling) just like RULED and DEFERRED",
    );

    const idx = JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8'));
    for (const entry of idx.explained ?? []) {
      if (entry.status === 'V1-SCOPE') {
        assert.ok(
          typeof entry.ruling === 'string' && /^D-\d+/.test(entry.ruling.trim()),
          `V1-SCOPE entry (${entry.suite}: ${entry.titleStartsWith}) must carry an owner ruling (D-<n>)`,
        );
      }
    }
  });
});
