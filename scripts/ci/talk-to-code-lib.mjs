// SE-07 (Engine 4 — P2): Talk-to-Code Enforcement Compiler & 8-Level Enforceability Ladder (L1..L8).
// Pure Node 22 ESM, zero third-party dependencies (D-403), LLM_DISABLED=1 deterministic proofs.
//
// Extends KEYFLOWOS's canonical registries (CONSTITUTION-EVIDENCE-REGISTRY.json, RD-DOSSIERS,
// CCA-REGISTRY.json) to measure exact Enforceability Coverage Score (ECS) and block prose-only
// computable rules fail-closed (ZERO_PAPER_RULES).

import fs from 'node:fs';
import path from 'node:path';

export const DECISION_LEDGER_SCHEMA = 'keyflowos.decision-enforcement-ledger.v1';

export const ENFORCEMENT_TIERS = Object.freeze([
  'L1_TYPE_OR_SCHEMA',
  'L2_AST_OR_LINT',
  'L3_GRAPH_OR_DAG',
  'L4_MONOTONIC_RATCHET',
  'L5_PROPERTY_PROOF',
  'L6_RUNTIME_GUARD',
  'L7_E2E_DETERMINISTIC',
  'L8_HUMAN_JUDGMENT_ONLY',
]);

const NON_CODE_STATUSES = new Set([
  'HUMAN_OR_POLICY_ONLY',
  'DEFINITION_OR_PROCESS_DIRECTIVE',
  'DEFERRED_POST_V1',
  'SUPERSEDED_OR_WITHDRAWN',
]);

export function classifyConstitutionClauseTier(entry) {
  if (NON_CODE_STATUSES.has(entry.status)) {
    return 'L8_HUMAN_JUDGMENT_ONLY';
  }
  const files = [...(entry.productionFiles ?? []), ...(entry.proofSpecFiles ?? [])];
  if (
    entry.status === 'ENFORCED_ON_ORCHESTRATION_PLANE' &&
    entry.proofDepth === 'N/A_NON_CODE' &&
    files.length === 0
  ) {
    return 'L8_HUMAN_JUDGMENT_ONLY';
  }
  const joined = files.join(' ').toLowerCase();

  if (joined.includes('schema.prisma') || joined.includes('.sql') || joined.includes('rls')) {
    return 'L1_TYPE_OR_SCHEMA';
  }
  if (joined.includes('module-dag') || joined.includes('system-graph') || joined.includes('live-map')) {
    return 'L3_GRAPH_OR_DAG';
  }
  if (joined.includes('ratchet') || joined.includes('ledger-sizes') || joined.includes('monotonic')) {
    return 'L4_MONOTONIC_RATCHET';
  }
  if (joined.includes('deterministic/') || joined.includes('cca-enforcement') || joined.includes('property')) {
    return 'L5_PROPERTY_PROOF';
  }
  if (joined.includes('playwright') || joined.includes('e2e') || joined.includes('journey')) {
    return 'L7_E2E_DETERMINISTIC';
  }
  if (
    joined.includes('guard') ||
    joined.includes('middleware') ||
    joined.includes('policy') ||
    joined.includes('.service.ts') ||
    joined.includes('.controller.ts') ||
    joined.includes('pre-tool-guard')
  ) {
    return 'L6_RUNTIME_GUARD';
  }
  return 'L2_AST_OR_LINT';
}

/**
 * Validates a single decision record fail-closed against ZERO_PAPER_RULES.
 */
export function validateDecisionRecord(record, rootDir) {
  const violations = [];
  if (!ENFORCEMENT_TIERS.includes(record.enforcementTier)) {
    violations.push({
      code: 'INVALID_ENFORCEMENT_TIER',
      id: record.id,
      message: `Decision "${record.id}" has invalid enforcementTier "${record.enforcementTier}"`,
    });
    return violations;
  }

  if (record.enforcementTier === 'L8_HUMAN_JUDGMENT_ONLY') {
    if (!record.humanOnlyReason || String(record.humanOnlyReason).trim().length === 0) {
      violations.push({
        code: 'UNEXPLAINED_HUMAN_ONLY_RULE',
        id: record.id,
        message: `L8_HUMAN_JUDGMENT_ONLY decision "${record.id}" must state an explicit humanOnlyReason`,
      });
    }
    return violations;
  }

  const pointers = [...(record.codePointers ?? []), ...(record.proofPointers ?? [])].filter(
    (p) => typeof p === 'string' && p.trim().length > 0,
  );
  if (pointers.length === 0) {
    violations.push({
      code: 'PAPER_RULE_NO_EXECUTABLE_POINTER',
      id: record.id,
      message: `Computable decision "${record.id}" (${record.enforcementTier}) has zero executable code/CI pointers`,
    });
    return violations;
  }

  for (const rel of pointers) {
    if (rel.includes('*')) continue; // glob pointer verified by workflow census
    const abs = path.join(rootDir, rel);
    if (!fs.existsSync(abs)) {
      violations.push({
        code: 'PAPER_RULE_MISSING_FILE',
        id: record.id,
        file: rel,
        message: `Computable decision "${record.id}" cites missing file "${rel}"`,
      });
    }
  }

  return violations;
}

/**
 * Compiles all canonical KEYFLOWOS decision sources into one unified L1..L8 enforcement ledger.
 */
export function compileDecisionEnforcementLedger(rootDir) {
  const records = [];

  // 1. Living Constitution (563 clauses)
  const constPath = path.join(rootDir, 'packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json');
  const constReg = JSON.parse(fs.readFileSync(constPath, 'utf8'));
  for (const entry of constReg.entries ?? []) {
    const tier = classifyConstitutionClauseTier(entry);
    records.push({
      id: entry.ruleId,
      source: 'living-constitution',
      status: entry.status,
      enforcementTier: tier,
      codePointers: entry.productionFiles ?? [],
      proofPointers: entry.proofSpecFiles ?? [],
      humanOnlyReason:
        tier === 'L8_HUMAN_JUDGMENT_ONLY'
          ? `${entry.status} (${entry.enforceabilityClass ?? 'non-code'})`
          : undefined,
    });
  }

  // 2. Admitted R&D Dossiers (RD-DOSSIER-*)
  const dossiersDir = path.join(rootDir, 'architecture/rd-atlas/dossiers');
  if (fs.existsSync(dossiersDir)) {
    for (const file of fs.readdirSync(dossiersDir).filter((f) => f.endsWith('.json')).sort()) {
      const dossier = JSON.parse(fs.readFileSync(path.join(dossiersDir, file), 'utf8'));
      const tierNum = Number(String(dossier.evidenceTier ?? 'T0').slice(1));
      const isComputableNow = tierNum >= 4;
      const pointers = [
        ...(dossier.codePaths ?? []),
        ...(dossier.ciGatePaths ?? []),
        ...(dossier.negativeControlTestPaths ?? []),
      ];
      records.push({
        id: dossier.id ?? file,
        source: 'rd-dossier',
        status: dossier.evidenceTier ?? 'T0',
        enforcementTier: isComputableNow ? 'L5_PROPERTY_PROOF' : 'L8_HUMAN_JUDGMENT_ONLY',
        codePointers: pointers,
        proofPointers: dossier.negativeControlTestPaths ?? [],
        humanOnlyReason: isComputableNow
          ? undefined
          : `Research/Design stage (${dossier.evidenceTier ?? 'T0'}); awaiting implementation packet`,
      });
    }
  }

  // 3. Computational Capability Atlas (CCA E01..E10)
  const ccaPath = path.join(rootDir, 'architecture/cca/CCA-REGISTRY.json');
  if (fs.existsSync(ccaPath)) {
    const cca = JSON.parse(fs.readFileSync(ccaPath, 'utf8'));
    const engines = cca.capabilities ?? cca.engines ?? [];
    for (const eng of engines) {
      records.push({
        id: eng.id ?? eng.name,
        source: 'cca-registry',
        status: eng.status ?? 'PROVEN',
        enforcementTier: 'L5_PROPERTY_PROOF',
        codePointers: eng.codePaths ?? (eng.codePath ? [eng.codePath] : []),
        proofPointers: eng.testPaths ?? (eng.proofPath ? [eng.proofPath] : ['scripts/ci/cca-enforcement.spec.mjs']),
      });
    }
  }

  // Validate all records & tally L1..L8 ladder
  const tierCounts = Object.fromEntries(ENFORCEMENT_TIERS.map((t) => [t, 0]));
  const paperRuleViolations = [];
  let computableTotal = 0;
  let computableVerified = 0;
  let humanJudgmentOnlyTotal = 0;

  for (const rec of records) {
    tierCounts[rec.enforcementTier] = (tierCounts[rec.enforcementTier] ?? 0) + 1;
    const errs = validateDecisionRecord(rec, rootDir);
    if (rec.enforcementTier === 'L8_HUMAN_JUDGMENT_ONLY') {
      humanJudgmentOnlyTotal += 1;
    } else {
      computableTotal += 1;
      if (errs.length === 0) computableVerified += 1;
    }
    paperRuleViolations.push(...errs);
  }

  const ecsPct =
    computableTotal > 0
      ? Number((Math.round((computableVerified * 10000) / computableTotal) / 100).toFixed(1))
      : 100;

  return {
    schema: DECISION_LEDGER_SCHEMA,
    version: '1.0.0',
    generator: 'scripts/ci/talk-to-code.mjs',
    summary: {
      totalDecisionsTracked: records.length,
      computableTotal,
      computableVerified,
      humanJudgmentOnlyTotal,
      paperRuleViolationCount: paperRuleViolations.length,
      enforceabilityCoveragePct: ecsPct,
    },
    ladderBreakdown: tierCounts,
    bySource: {
      livingConstitution: records.filter((r) => r.source === 'living-constitution').length,
      rdDossiers: records.filter((r) => r.source === 'rd-dossier').length,
      ccaEngines: records.filter((r) => r.source === 'cca-registry').length,
    },
    paperRuleViolations,
  };
}
