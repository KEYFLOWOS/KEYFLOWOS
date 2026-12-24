/**
 * SE-09: Universal Live Burn-Down List & Ever-Evolving Session Ledger CI Gate.
 *
 * Pure Node 22 ESM, zero external dependencies (D-403), LLM_DISABLED=1 deterministic.
 * Auto-discovered pre-install by `.github/workflows/ci-cd.yml` via `scripts/agent-memory/tests/*.spec.mjs`.
 */
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  BURNDOWN_SCHEMA,
  REPO_ROOT,
  compileBurndownLedger,
  renderBurndownMarkdown,
} from '../../ci/compile-burndown-ledger.mjs';

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

describe('SE-09 — Universal Live Burn-Down List & Ever-Evolving Session Ledger', () => {
  let liveLedger;
  before(() => {
    liveLedger = compileBurndownLedger(REPO_ROOT);
  });

  it('compiles deterministic live burn-down ledger with 0 paper-green violations and all zero-debt locks at 0', () => {
    assert.equal(liveLedger.schema, BURNDOWN_SCHEMA);
    assert.match(liveLedger.contentSha256, /^[a-f0-9]{64}$/);
    assert.equal(liveLedger.missionPillars.length, 3);
    assert.ok(liveLedger.burndownItems.length >= 15, 'Expected >= 15 ranked burn-down items');
    assert.ok(liveLedger.nextActions.length >= 5, 'Expected >= 5 ranked next actions');

    // Live constitutional & safety invariants that must hold across all branches & merge queue
    assert.equal(
      liveLedger.constitutionSnapshot.paperGreenViolations,
      0,
      'Paper-green constitutional violations must remain permanently at 0',
    );
    assert.ok(liveLedger.zeroDebtLocks.length >= 10, 'Expected >= 10 zero-debt safety locks');
    for (const lock of liveLedger.zeroDebtLocks) {
      assert.equal(lock.value, 0, `Zero-debt safety lock regressed: ${lock.name} = ${lock.value}`);
    }

    // Determinism check: recomputing SHA-256 over payload without contentSha256 matches exactly
    const { contentSha256, ...body } = liveLedger;
    assert.equal(sha256(JSON.stringify(body)), contentSha256);
  });

  it('verifies persisted LIVE-BURNDOWN-AND-LEDGER.json and .md are present, SHA-valid, and byte-synchronized', () => {
    const jsonPath = path.join(REPO_ROOT, 'architecture', 'LIVE-BURNDOWN-AND-LEDGER.json');
    const mdPath = path.join(REPO_ROOT, 'architecture', 'LIVE-BURNDOWN-AND-LEDGER.md');

    assert.ok(fs.existsSync(jsonPath), 'Missing architecture/LIVE-BURNDOWN-AND-LEDGER.json');
    assert.ok(fs.existsSync(mdPath), 'Missing architecture/LIVE-BURNDOWN-AND-LEDGER.md');

    const persisted = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    const actualMd = fs.readFileSync(mdPath, 'utf8');

    assert.equal(persisted.schema, BURNDOWN_SCHEMA);
    const { contentSha256, ...rest } = persisted;
    assert.equal(
      sha256(JSON.stringify(rest)),
      contentSha256,
      'LIVE-BURNDOWN-AND-LEDGER.json contentSha256 does not match payload (tamper or hand-edit detected)',
    );

    const expectedMd = renderBurndownMarkdown(persisted);
    assert.equal(
      actualMd,
      expectedMd,
      'LIVE-BURNDOWN-AND-LEDGER.md drifted from LIVE-BURNDOWN-AND-LEDGER.json (run compile-burndown-ledger.mjs --write)',
    );
    assert.ok(
      actualMd.includes(`<!-- Content SHA-256: ${contentSha256} -->`),
      'Markdown header must embed exact content SHA-256',
    );
  });

  it('verifies every chat/platform boot door and all 6 compiled constitutional projections cite LIVE-BURNDOWN-AND-LEDGER.md', () => {
    const requiredFiles = [
      'AGENTS.md',
      'CLAUDE.md',
      'architecture/CANONICAL-STATE.md',
      'packages/shared/constitution/generated/chatgpt-instructions.md',
      'packages/shared/constitution/generated/claude-instructions.md',
      'packages/shared/constitution/generated/antigravity-instructions.md',
      'packages/shared/constitution/generated/platform-projections.json',
      'packages/shared/constitution/generated/key-native-constitution.json',
    ];

    for (const rel of requiredFiles) {
      const abs = path.join(REPO_ROOT, rel);
      assert.ok(fs.existsSync(abs), `Missing boot door file: ${rel}`);
      const content = fs.readFileSync(abs, 'utf8');
      assert.ok(
        content.includes('architecture/LIVE-BURNDOWN-AND-LEDGER.md'),
        `${rel} must reference architecture/LIVE-BURNDOWN-AND-LEDGER.md so every chat boots with the live burn-down list`,
      );
    }
  });

  it('NC-BDL-01 / NC-BDL-02 negative controls: detects hand-edited markdown numbers and tampered JSON hashes', () => {
    const originalMd = renderBurndownMarkdown(liveLedger);
    const tamperedMd = originalMd.replace('`0` paper-green violations', '`99` paper-green violations');
    assert.notEqual(tamperedMd, originalMd, 'NC-BDL-01 fixture must mutate rendered markdown');
    assert.equal(
      tamperedMd === renderBurndownMarkdown(liveLedger),
      false,
      'NC-BDL-01 must detect hand-edited burn-down markdown drift',
    );

    const { contentSha256, ...rest } = liveLedger;
    const tamperedPayload = {
      ...rest,
      burndownItems: rest.burndownItems.map((item, idx) =>
        idx === 0 ? { ...item, liveValue: item.liveValue + 1 } : item,
      ),
    };
    assert.notEqual(
      sha256(JSON.stringify(tamperedPayload)),
      contentSha256,
      'NC-BDL-02 must detect silent metric tampering via SHA-256 mismatch',
    );
  });
});
