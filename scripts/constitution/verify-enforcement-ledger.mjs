#!/usr/bin/env node
/**
 * Wave G (WG-04 / RD-DOSSIER-006 G4):
 * Fail-closed structural & zero-paper-green verifier for architecture/ENFORCEMENT-AND-RD-LEDGER.json.
 *
 * Designed to verify ledger integrity in CI without causing PR merge-conflict storms:
 *   - Does NOT require every unrelated PR to rewrite timestamps or commit SHAs
 *   - Enforces zero paper-green regressions (jsonOnlyPaperGreen === 0, unwiredRegistryOnlyRuntimeFiles === 0,
 *     testOrFixtureOnlyProductionFiles === 0, unwired/test-only clause lists empty)
 *   - Enforces every zeroDebtPassed structural ratchet remains 0
 *   - Verifies sourceRegistry path exists and is consistent with totalClauses (monotonic, never shrinks)
 *   - Verifies criticalScorecard scores are finite in [0, 10] and monotonically ordered
 *   - Verifies referenced multiLensCorpusFile exists on disk
 *
 * Zero LLM calls. Pure deterministic verification.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '../..');

const EXPECTED_SCHEMA = 'keyflowos.canonical.enforcement-and-rd-ledger.v1';

function isFiniteInRange(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export function verifyEnforcementLedger(options = {}) {
  const repoRoot = path.resolve(options.repoRoot ?? DEFAULT_REPO_ROOT);
  const ledgerPath = path.resolve(
    options.ledgerPath ?? path.join(repoRoot, 'architecture/ENFORCEMENT-AND-RD-LEDGER.json'),
  );
  const issues = [];

  if (!fs.existsSync(ledgerPath)) {
    return {
      ok: false,
      ledgerPath,
      issues: [`LEDGER_NOT_FOUND: ${ledgerPath}`],
      summary: null,
    };
  }

  let ledger;
  try {
    ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
  } catch (err) {
    return {
      ok: false,
      ledgerPath,
      issues: [`LEDGER_INVALID_JSON: ${err instanceof Error ? err.message : String(err)}`],
      summary: null,
    };
  }

  if (ledger.schema !== EXPECTED_SCHEMA) {
    issues.push(`SCHEMA_MISMATCH: expected "${EXPECTED_SCHEMA}", got "${String(ledger.schema)}"`);
  }

  // 1. Constitution 529+ Truth & Zero-Paper-Green invariant
  const c529 = ledger.constitution529Truth;
  if (!c529 || typeof c529 !== 'object') {
    issues.push('MISSING_SECTION: constitution529Truth');
  } else {
    const vb = c529.verifiedBreakdown ?? {};
    for (const zeroField of [
      'jsonOnlyPaperGreen',
      'unwiredRegistryOnlyRuntimeFiles',
      'testOrFixtureOnlyProductionFiles',
    ]) {
      if (vb[zeroField] !== 0) {
        issues.push(`PAPER_GREEN_REGRESSION: verifiedBreakdown.${zeroField} must be 0, got ${String(vb[zeroField])}`);
      }
    }

    for (const emptyListField of ['unwiredRegistryOnlyClauses', 'testOrFixtureOnlyClauses']) {
      if (!Array.isArray(c529[emptyListField]) || c529[emptyListField].length !== 0) {
        issues.push(
          `PAPER_GREEN_CLAUSES_PRESENT: ${emptyListField} must be empty array, got ${JSON.stringify(c529[emptyListField])}`,
        );
      }
    }

    const claimed = Number(c529.enforcedInCodeClaimed ?? -1);
    const verifiedSum =
      Number(vb.wiredRuntimeAppOrPkg ?? 0) +
      Number(vb.schemaOrSqlEnforced ?? 0) +
      Number(vb.ciOrScriptEnforced ?? 0);
    if (!Number.isInteger(claimed) || claimed <= 0 || verifiedSum !== claimed) {
      issues.push(
        `VERIFIED_CODE_BREAKDOWN_MISMATCH: wired+schema+ci (${verifiedSum}) !== enforcedInCodeClaimed (${claimed})`,
      );
    }

    // Verify sourceRegistry file exists and clause count never shrinks below ledger baseline
    const sourceRegistryRel = typeof c529.sourceRegistry === 'string' ? c529.sourceRegistry.trim() : '';
    if (!sourceRegistryRel) {
      issues.push('MISSING_SOURCE_REGISTRY: constitution529Truth.sourceRegistry is empty');
    } else {
      const regAbs = path.resolve(repoRoot, sourceRegistryRel);
      if (!fs.existsSync(regAbs)) {
        issues.push(`SOURCE_REGISTRY_NOT_FOUND: ${sourceRegistryRel}`);
      } else {
        try {
          const reg = JSON.parse(fs.readFileSync(regAbs, 'utf8'));
          const regTotal = Array.isArray(reg.entries) ? reg.entries.length : Number(reg.totalClauses ?? 0);
          const ledgerTotal = Number(c529.totalClauses ?? 0);
          if (regTotal < ledgerTotal) {
            issues.push(
              `CONSTITUTION_CLAUSE_SHRINK: registry has ${regTotal} clauses < ledger baseline ${ledgerTotal}`,
            );
          }
        } catch (err) {
          issues.push(
            `SOURCE_REGISTRY_INVALID_JSON: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }
  }

  // 2. Structural fitness zero-debt ratchets must remain strictly 0
  const zeroDebt = ledger.structuralFitnessRatchetTruth?.zeroDebtPassed;
  if (!zeroDebt || typeof zeroDebt !== 'object' || Object.keys(zeroDebt).length === 0) {
    issues.push('MISSING_SECTION: structuralFitnessRatchetTruth.zeroDebtPassed');
  } else {
    for (const [metric, val] of Object.entries(zeroDebt)) {
      if (val !== 0) {
        issues.push(`ZERO_DEBT_RATCHET_BROKEN: zeroDebtPassed.${metric} must be 0, got ${String(val)}`);
      }
    }
  }

  // 3. No coded-but-unwired runtime modules allowed on main
  if (!Array.isArray(ledger.codedButUnwiredRuntimeModulesOnMain)) {
    issues.push('MISSING_SECTION: codedButUnwiredRuntimeModulesOnMain must be an array');
  } else if (ledger.codedButUnwiredRuntimeModulesOnMain.length > 0) {
    issues.push(
      `UNWIRED_RUNTIME_MODULES_PRESENT: ${ledger.codedButUnwiredRuntimeModulesOnMain.join(', ')}`,
    );
  }

  // 4. R&D Atlas corpus reference check
  const corpusRel = ledger.rdAtlasTruth?.multiLensCorpusFile;
  if (typeof corpusRel === 'string' && corpusRel.trim().length > 0) {
    const corpusAbs = path.resolve(repoRoot, corpusRel);
    if (!fs.existsSync(corpusAbs)) {
      issues.push(`MULTI_LENS_CORPUS_NOT_FOUND: ${corpusRel}`);
    }
  }

  // 5. Critical scorecard bounds and monotonicity
  const sc = ledger.criticalScorecard;
  if (!sc || typeof sc !== 'object') {
    issues.push('MISSING_SECTION: criticalScorecard');
  } else {
    const scoreKeys = [
      'currentDeployedLive',
      'currentOriginMain',
      'projectedAfterStage3WaveD',
      'targetWithL7FieldProof',
    ];
    for (const key of scoreKeys) {
      if (!isFiniteInRange(sc[key], 0, 10)) {
        issues.push(`INVALID_SCORECARD_VALUE: criticalScorecard.${key}=${String(sc[key])} (expected 0..10)`);
      }
    }
    if (
      isFiniteInRange(sc.currentDeployedLive, 0, 10) &&
      isFiniteInRange(sc.currentOriginMain, 0, 10) &&
      isFiniteInRange(sc.projectedAfterStage3WaveD, 0, 10) &&
      isFiniteInRange(sc.targetWithL7FieldProof, 0, 10)
    ) {
      if (
        !(
          sc.currentDeployedLive <= sc.currentOriginMain &&
          sc.currentOriginMain <= sc.projectedAfterStage3WaveD &&
          sc.projectedAfterStage3WaveD <= sc.targetWithL7FieldProof
        )
      ) {
        issues.push(
          `SCORECARD_ORDER_VIOLATION: expected live(${sc.currentDeployedLive}) <= main(${sc.currentOriginMain}) <= waveD(${sc.projectedAfterStage3WaveD}) <= target(${sc.targetWithL7FieldProof})`,
        );
      }
    }
  }

  return {
    ok: issues.length === 0,
    ledgerPath,
    issues,
    summary: {
      totalClauses: c529?.totalClauses ?? 0,
      enforcedInCodeClaimed: c529?.enforcedInCodeClaimed ?? 0,
      zeroDebtRatchetsCount: zeroDebt ? Object.keys(zeroDebt).length : 0,
      liveScore: sc?.currentDeployedLive ?? null,
      mainScore: sc?.currentOriginMain ?? null,
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const result = verifyEnforcementLedger();
  if (!result.ok) {
    console.error(
      `[WG-04 verify-enforcement-ledger] FAIL (${result.issues.length} issue(s)):\n` +
        result.issues.map((i) => `  - ${i}`).join('\n'),
    );
    process.exit(1);
  }
  console.log(
    `[WG-04 verify-enforcement-ledger] PASS: ${result.summary.totalClauses} clauses ` +
      `(${result.summary.enforcedInCodeClaimed} code-verified, 0 paper-green, ` +
      `${result.summary.zeroDebtRatchetsCount} zero-debt ratchets intact)`,
  );
  process.exit(0);
}
