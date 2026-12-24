import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { verifyEnforcementLedger } from '../../constitution/verify-enforcement-ledger.mjs';

function makeTempLedgerFixture(mutateLedger = () => {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-wg04-'));
  const archDir = path.join(root, 'architecture');
  const atlasDir = path.join(archDir, 'rd-atlas');
  const constDir = path.join(root, 'packages/shared/constitution');
  fs.mkdirSync(atlasDir, { recursive: true });
  fs.mkdirSync(constDir, { recursive: true });

  fs.writeFileSync(
    path.join(constDir, 'CONSTITUTION-EVIDENCE-REGISTRY.json'),
    JSON.stringify({ totalClauses: 10, entries: Array.from({ length: 10 }, (_, i) => ({ id: `C-${i}` })) }),
    'utf8',
  );
  fs.writeFileSync(path.join(atlasDir, 'MULTI-LENS-RD-CORPUS.json'), JSON.stringify({ items: [] }), 'utf8');

  const ledger = {
    schema: 'keyflowos.canonical.enforcement-and-rd-ledger.v1',
    version: '1.0.0',
    constitution529Truth: {
      sourceRegistry: 'packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json',
      totalClauses: 10,
      enforcedInCodeClaimed: 8,
      verifiedBreakdown: {
        wiredRuntimeAppOrPkg: 6,
        schemaOrSqlEnforced: 1,
        ciOrScriptEnforced: 1,
        jsonOnlyPaperGreen: 0,
        unwiredRegistryOnlyRuntimeFiles: 0,
        testOrFixtureOnlyProductionFiles: 0,
      },
      unwiredRegistryOnlyClauses: [],
      testOrFixtureOnlyClauses: [],
    },
    structuralFitnessRatchetTruth: {
      zeroDebtPassed: {
        unmigratedMutatingFlowTools: 0,
        floatMoneyColumns: 0,
      },
    },
    codedButUnwiredRuntimeModulesOnMain: [],
    rdAtlasTruth: {
      multiLensCorpusFile: 'architecture/rd-atlas/MULTI-LENS-RD-CORPUS.json',
    },
    criticalScorecard: {
      currentDeployedLive: 7.4,
      currentOriginMain: 8.0,
      projectedAfterStage3WaveD: 8.9,
      targetWithL7FieldProof: 9.8,
    },
  };

  mutateLedger(ledger);
  const ledgerPath = path.join(archDir, 'ENFORCEMENT-AND-RD-LEDGER.json');
  fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2), 'utf8');
  return { root, ledgerPath };
}

test('WG-04 live architecture/ENFORCEMENT-AND-RD-LEDGER.json passes all integrity invariants', () => {
  const res = verifyEnforcementLedger();
  assert.equal(res.ok, true, `Expected live ledger to pass, got: ${res.issues.join('; ')}`);
  assert.ok(res.summary.totalClauses >= 563);
  assert.ok(res.summary.zeroDebtRatchetsCount >= 6);
});

test('NC-WG-04a: non-zero paper-green metric fails closed', () => {
  const { root, ledgerPath } = makeTempLedgerFixture((l) => {
    l.constitution529Truth.verifiedBreakdown.jsonOnlyPaperGreen = 1;
  });
  try {
    const res = verifyEnforcementLedger({ repoRoot: root, ledgerPath });
    assert.equal(res.ok, false);
    assert.ok(res.issues.some((m) => m.includes('PAPER_GREEN_REGRESSION')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('NC-WG-04b: broken sourceRegistry path fails closed', () => {
  const { root, ledgerPath } = makeTempLedgerFixture((l) => {
    l.constitution529Truth.sourceRegistry = 'packages/shared/constitution/DOES-NOT-EXIST.json';
  });
  try {
    const res = verifyEnforcementLedger({ repoRoot: root, ledgerPath });
    assert.equal(res.ok, false);
    assert.ok(res.issues.some((m) => m.includes('SOURCE_REGISTRY_NOT_FOUND')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('NC-WG-04c: broken zeroDebtPassed ratchet fails closed', () => {
  const { root, ledgerPath } = makeTempLedgerFixture((l) => {
    l.structuralFitnessRatchetTruth.zeroDebtPassed.floatMoneyColumns = 2;
  });
  try {
    const res = verifyEnforcementLedger({ repoRoot: root, ledgerPath });
    assert.equal(res.ok, false);
    assert.ok(res.issues.some((m) => m.includes('ZERO_DEBT_RATCHET_BROKEN')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('NC-WG-04d: out-of-range or inverted criticalScorecard fails closed', () => {
  const { root, ledgerPath } = makeTempLedgerFixture((l) => {
    l.criticalScorecard.currentDeployedLive = 9.9;
    l.criticalScorecard.currentOriginMain = 8.0;
  });
  try {
    const res = verifyEnforcementLedger({ repoRoot: root, ledgerPath });
    assert.equal(res.ok, false);
    assert.ok(res.issues.some((m) => m.includes('SCORECARD_ORDER_VIOLATION')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
