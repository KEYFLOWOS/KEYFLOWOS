/**
 * UH-01 Gating Pre-Install CI Spec (LC-D40a, D-331, D-403, RD-GATE-01).
 *
 * Mechanically enforces:
 * 1. All UH-01 deterministic harness and financial-ingestion modules stay strictly
 *    zero-dependency (no third-party or Node-only imports) and zero-LLM.
 * 2. Every UH-01 shared engine is genuinely wired into live non-test server callers
 *    (IngestionOrchestrator, bank-statement-parsers, BankImportService, BankMatchingService).
 * 3. Fail-closed conservation guard exists in BankImportService.persist() and
 *    DKIM+SPF authentication gate exists in bank-alert-rules.ts.
 * 4. Unified canonical `architecture/rd-atlas/ULTIMATE-HARNESS-ATLAS.json` is wired into
 *    the ICM L0/L1 Front Door (CANONICAL-STATE.md, ENFORCEMENT-AND-RD-LEDGER.json,
 *    rd-atlas/README.md) with complete C1-C9, UH-01..UH-09, 12 everyday-app domains,
 *    15 replaceable SaaS categories, 5 sovereign rails, and 33 audited OSS repos.
 * 5. Executable OSS License Safety Gate (Negative Control): NO AGPL-3.0, GPL-2.0, ELv2,
 *    or RED-gated repository may EVER carry disposition ADOPT or ADAPT.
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

const COPYLEFT_OR_RESTRICTED_RE = /\b(AGPL|GPL|ELv2|BSL)\b/i;

function assertLicenseSafety(repositories) {
  for (const r of repositories) {
    const isRestricted = r.licenseGate === 'RED' || COPYLEFT_OR_RESTRICTED_RE.test(String(r.license ?? ''));
    if (isRestricted && (r.disposition === 'ADOPT' || r.disposition === 'ADAPT')) {
      throw new Error(
        `OSS_LICENSE_GATE_VIOLATION: ${r.repo} (${r.license}, gate=${r.licenseGate}) cannot be ${r.disposition}`,
      );
    }
  }
}

describe('UH-01 Deterministic Harness Core & Unified R&D Atlas Gate', () => {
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

  it('validates unified ULTIMATE-HARNESS-ATLAS.json completeness, ICM Front Door routing, and honest T0-T8 tiers', () => {
    const atlasPath = path.join(ROOT, 'architecture/rd-atlas/ULTIMATE-HARNESS-ATLAS.json');
    assert.ok(fs.existsSync(atlasPath), 'ULTIMATE-HARNESS-ATLAS.json must exist');
    const atlas = JSON.parse(fs.readFileSync(atlasPath, 'utf8'));

    assert.equal(atlas.schema, 'keyflowos.rd-atlas.ultimate-harness.v1');
    assert.equal(atlas.everydayAppsUniverse.universalArchetypes.length, 6);
    assert.equal(atlas.everydayAppsUniverse.domains.length, 12);
    assert.equal(atlas.components.length, 9);
    assert.equal(atlas.progressiveAppReplacement.replaceableSaasCategories.length, 15);
    assert.equal(atlas.progressiveAppReplacement.permanentSovereignRails.length, 5);
    assert.equal(atlas.implementationPackets.length, 9);
    assert.ok(atlas.ossRepositoryAudit.repositories.length >= 33, 'Must record >= 33 audited OSS repos');

    // Every verified L0 seam path must exist in repo
    for (const seam of atlas.l0CodebaseSeams) {
      assert.ok(fs.existsSync(path.join(ROOT, seam.path)), `Missing L0 seam path: ${seam.path}`);
    }

    // Honest evidence-tier enforcement: >= T4 packets must cite existing codePaths and ciGatePaths
    for (const pkt of atlas.implementationPackets) {
      const tierNum = Number(String(pkt.evidenceTier).replace(/^T/, ''));
      if (tierNum >= 4) {
        assert.ok(pkt.codePaths.length >= 1, `${pkt.id} (${pkt.evidenceTier}) must cite live codePaths`);
        for (const rel of pkt.codePaths) {
          assert.ok(fs.existsSync(path.join(ROOT, rel)), `${pkt.id} cites missing codePath: ${rel}`);
        }
      }
      if (tierNum >= 5) {
        assert.ok(pkt.ciGatePaths.length >= 1, `${pkt.id} (${pkt.evidenceTier}) must cite ciGatePaths`);
        for (const rel of pkt.ciGatePaths) {
          assert.ok(fs.existsSync(path.join(ROOT, rel)), `${pkt.id} cites missing ciGatePath: ${rel}`);
        }
      }
    }

    // Executable OSS license safety gate across all audited repositories
    assertLicenseSafety(atlas.ossRepositoryAudit.repositories);

    // Negative control: copyleft/ELv2 repos marked ADOPT/ADAPT must fail closed
    assert.throws(
      () => assertLicenseSafety([{ repo: 'evil/agpl-lib', license: 'AGPL-3.0', licenseGate: 'RED', disposition: 'ADAPT' }]),
      /OSS_LICENSE_GATE_VIOLATION/,
    );
    assert.throws(
      () => assertLicenseSafety([{ repo: 'evil/elv2-lib', license: 'ELv2', licenseGate: 'RED', disposition: 'ADOPT' }]),
      /OSS_LICENSE_GATE_VIOLATION/,
    );

    // ICM L0/L1 Canonical Front Door routing verification
    const canonicalState = fs.readFileSync(path.join(ROOT, 'architecture/CANONICAL-STATE.md'), 'utf8');
    const ledger = fs.readFileSync(path.join(ROOT, 'architecture/ENFORCEMENT-AND-RD-LEDGER.json'), 'utf8');
    const atlasReadme = fs.readFileSync(path.join(ROOT, 'architecture/rd-atlas/README.md'), 'utf8');
    assert.ok(canonicalState.includes('architecture/rd-atlas/ULTIMATE-HARNESS-ATLAS.json'), 'CANONICAL-STATE.md must route to ULTIMATE-HARNESS-ATLAS.json');
    assert.ok(ledger.includes('architecture/rd-atlas/ULTIMATE-HARNESS-ATLAS.json'), 'ENFORCEMENT-AND-RD-LEDGER.json must route to ULTIMATE-HARNESS-ATLAS.json');
    assert.ok(atlasReadme.includes('ULTIMATE-HARNESS-ATLAS.json'), 'architecture/rd-atlas/README.md must list ULTIMATE-HARNESS-ATLAS.json');
  });
});
