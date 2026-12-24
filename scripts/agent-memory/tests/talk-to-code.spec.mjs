/**
 * SE-07 (Engine 4 — P2): Talk-to-Code L1-L8 Enforcement Compiler & Anti-Paper-Rule Gate.
 *
 * Auto-executed pre-install by `.github/workflows/ci-cd.yml` via
 * `scripts/agent-memory/tests/*.spec.mjs` (zero third-party deps, LLM_DISABLED=1).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  DECISION_LEDGER_SCHEMA,
  compileDecisionEnforcementLedger,
  validateDecisionRecord,
} from '../../ci/talk-to-code-lib.mjs';
import { evaluateGuardTheBarDiff } from '../../ci/guard-the-bar.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

describe('SE-07 (Engine 4 — P2): Talk-to-Code L1-L8 Enforcement Compiler', () => {
  let liveLedger;

  before(() => {
    liveLedger = compileDecisionEnforcementLedger(ROOT);
  });

  it('compiles all canonical decisions with 100% computable ECS and zero paper-rule violations', () => {
    assert.equal(liveLedger.schema, DECISION_LEDGER_SCHEMA);
    assert.ok(liveLedger.summary.totalDecisionsTracked >= 580, 'expected >= 580 tracked decisions');
    assert.ok(liveLedger.summary.computableTotal >= 400, 'expected >= 400 computable decisions');
    assert.equal(
      liveLedger.summary.paperRuleViolationCount,
      0,
      `Paper rule violations detected:\n${JSON.stringify(liveLedger.paperRuleViolations, null, 2)}`,
    );
    assert.equal(liveLedger.summary.enforceabilityCoveragePct, 100);
    assert.ok(
      liveLedger.summary.humanJudgmentOnlyTotal > 0,
      'must explicitly segregate human-judgment-only clauses into L8',
    );

    const ledgerPath = path.join(ROOT, 'architecture', 'DECISION-ENFORCEMENT-LEDGER.json');
    assert.equal(fs.existsSync(ledgerPath), true, 'architecture/DECISION-ENFORCEMENT-LEDGER.json must exist');
    const persisted = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
    assert.equal(persisted.schema, DECISION_LEDGER_SCHEMA);
    assert.equal(persisted.summary.paperRuleViolationCount, 0);
  });

  it('NC-VER-01: computable decision without executable code/CI pointers fails closed (PAPER_RULE_NO_EXECUTABLE_POINTER)', () => {
    const violations = validateDecisionRecord(
      {
        id: 'D-999-SYNTHETIC',
        enforcementTier: 'L6_RUNTIME_GUARD',
        codePointers: [],
        proofPointers: [],
      },
      ROOT,
    );
    assert.equal(violations.length, 1);
    assert.equal(violations[0].code, 'PAPER_RULE_NO_EXECUTABLE_POINTER');
  });

  it('NC-VER-02: computable decision citing a non-existent file fails closed (PAPER_RULE_MISSING_FILE)', () => {
    const violations = validateDecisionRecord(
      {
        id: 'D-998-MISSING',
        enforcementTier: 'L2_AST_OR_LINT',
        codePointers: ['apps/server/src/non-existent-guard.ts'],
        proofPointers: [],
      },
      ROOT,
    );
    assert.equal(violations.length, 1);
    assert.equal(violations[0].code, 'PAPER_RULE_MISSING_FILE');
  });

  it('NC-VER-03: unexplained lint suppression bypass is rejected fail-closed by Guard-the-Bar', () => {
    const pragma = ['// ', 'eslint', '-disable-next-line @typescript-eslint/no-explicit-any'].join('');
    const syntheticPatch = [
      '+++ b/apps/server/src/modules/crm/crm.service.ts',
      '@@ -10,0 +11,2 @@',
      `+${pragma}`,
      '+const x: any = {};',
    ].join('\n');
    const verdict = evaluateGuardTheBarDiff(syntheticPatch);
    assert.equal(verdict.ok, false, 'unexplained suppression must fail closed');
    assert.ok(
      verdict.findings.some((f) => (f.rule ?? f.code) === 'UNEXPLAINED_SUPPRESSION'),
      `expected UNEXPLAINED_SUPPRESSION finding, got ${JSON.stringify(verdict.findings)}`,
    );
  });
});
