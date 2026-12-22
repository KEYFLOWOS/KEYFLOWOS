/**
 * UH-01 Gating Pre-Install CI Spec (LC-D40a, D-331, D-403, RD-GATE-01).
 *
 * Verifies:
 * 1. All UH-01 deterministic harness and financial-ingestion modules stay strictly
 *    zero-dependency (no third-party or Node-only imports) and zero-LLM.
 * 2. Every UH-01 shared engine is genuinely wired into live non-test server callers
 *    (IngestionOrchestrator, bank-statement-parsers, BankImportService, BankMatchingService).
 * 3. Fail-closed conservation guard exists in BankImportService.persist().
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const PURE_MODULES = [
  'packages/shared/src/harness/canonical-hash.ts',
  'packages/shared/src/harness/envelope.ts',
  'packages/shared/src/harness/index.ts',
  'packages/shared/src/deterministic/financial-ingestion/money-cents.ts',
  'packages/shared/src/deterministic/financial-ingestion/statement-conservation.ts',
  'packages/shared/src/deterministic/financial-ingestion/bank-alert-rules.ts',
  'packages/shared/src/deterministic/financial-ingestion/cash-reconciler.ts',
  'packages/shared/src/deterministic/financial-ingestion/index.ts',
];

describe('UH-01 Deterministic Harness Core & Financial Ingestion Gate', () => {
  it('all UH-01 shared modules exist, have zero third-party/Node imports, and zero LLM references', () => {
    for (const rel of PURE_MODULES) {
      const full = path.join(ROOT, rel);
      assert.ok(fs.existsSync(full), `Missing UH-01 module: ${rel}`);
      const src = fs.readFileSync(full, 'utf8');
      const externalImports = [...src.matchAll(/^\s*import\s+[\s\S]*?from\s+['"]([^'"]+)['"]/gm)]
        .map((m) => m[1])
        .filter((spec) => !spec.startsWith('./') && !spec.startsWith('../'));
      assert.deepEqual(
        externalImports,
        [],
        `${rel} must remain zero-dependency and browser/Node isomorphic (found: ${externalImports.join(', ')})`,
      );
      assert.doesNotMatch(
        src,
        /\b(openai|anthropic|gemini|ModelGatewayService|generateText)\b/i,
        `${rel} must remain strictly zero-AI (LC-D40a)`,
      );
    }

    const sharedIndex = fs.readFileSync(path.join(ROOT, 'packages/shared/src/index.ts'), 'utf8');
    assert.match(sharedIndex, /export \* from ["']\.\/harness["'];/);

    const detIndex = fs.readFileSync(path.join(ROOT, 'packages/shared/src/deterministic/index.ts'), 'utf8');
    assert.match(detIndex, /export \* from ['"]\.\/financial-ingestion['"];/);
  });

  it('live non-test server callers wire HarnessEnvelopeV1, camt.053, conservation, bank alerts, and subset-sum reconciliation', () => {
    const ingestionSrc = fs.readFileSync(
      path.join(ROOT, 'apps/server/src/modules/ingestion/ingestion-orchestrator.service.ts'),
      'utf8',
    );
    assert.match(ingestionSrc, /buildHarnessEnvelopeV1/);
    assert.match(ingestionSrc, /buildCanonicalEnvelope\(/);

    const parsersSrc = fs.readFileSync(
      path.join(ROOT, 'apps/server/src/modules/finance/bank-statement-parsers.ts'),
      'utf8',
    );
    assert.match(parsersSrc, /parseCamt053Statement/);
    assert.match(parsersSrc, /verifyStatementConservation/);
    assert.match(parsersSrc, /extractMt940Balances/);
    assert.match(parsersSrc, /sanitizeSpreadsheetCell/);

    const importSrc = fs.readFileSync(
      path.join(ROOT, 'apps/server/src/modules/finance/bank-import.service.ts'),
      'utf8',
    );
    assert.match(importSrc, /parseCamt053\(/);
    assert.match(importSrc, /evaluateBankAlertEmail\(/);
    assert.match(importSrc, /outcome\.conservation\?\.status === 'MISMATCH'/);
    assert.match(importSrc, /blockedByConservationMismatch = true/);

    const matchingSrc = fs.readFileSync(
      path.join(ROOT, 'apps/server/src/modules/finance/bank-matching.service.ts'),
      'utf8',
    );
    assert.match(matchingSrc, /reconcileCashDepositToInvoices\(/);
    assert.match(matchingSrc, /proposeInvoiceSettlement\(/);
  });

  it('negative control: bank-alert-rules enforces hard DKIM + SPF authentication gate', () => {
    const alertSrc = fs.readFileSync(
      path.join(ROOT, 'packages/shared/src/deterministic/financial-ingestion/bank-alert-rules.ts'),
      'utf8',
    );
    assert.match(alertSrc, /email\.auth\.dkimPassed && email\.auth\.spfPassed/);
    assert.match(alertSrc, /UNAUTHENTICATED_EMAIL/);
  });
});
