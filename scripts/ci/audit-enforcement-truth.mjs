#!/usr/bin/env node
/**
 * Deterministic Enforcement Truth & Live-Caller Auditor.
 *
 * Prevents "paper-green" enforcement claims across KEYFLOWOS by measuring:
 *   1. All 529 Living Constitution clauses in CONSTITUTION-EVIDENCE-REGISTRY.json,
 *      separating ENFORCED_IN_CODE into:
 *        - wiredRuntimeAppOrPkg (runtime apps/ or packages/ files with live callers or framework entrypoints)
 *        - ciOrScriptEnforced (scripts/ or .github/ static/CI gates)
 *        - unwiredRuntimeFiles (runtime TS/TSX files with 0 non-test runtime callers)
 *        - testOrFixtureOnlyProductionFiles (clauses whose productionFiles cite only test/spec/fixture files)
 *   2. Live non-test caller status of key Stage 2 / R&D capability modules.
 *   3. Exact remaining structural debt across CI baseline JSON files.
 *   4. R&D Atlas & Multi-Lens R&D Corpus tier distribution (T0..T8).
 *
 * Usage:
 *   node scripts/ci/audit-enforcement-truth.mjs          # human-readable report
 *   node scripts/ci/audit-enforcement-truth.mjs --json   # machine-readable JSON
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const TEST_PATH_RE = /(\.spec\.|\.test\.|__tests__|\/test\/|\/tests\/|\/e2e\/|fixture-prefixes\.json$)/;
const ENTRYPOINT_STEMS = new Set([
  'index',
  'page',
  'layout',
  'main',
  'app.module',
  'route',
  'middleware',
  'loading',
  'error',
]);
const ENTRYPOINT_SUFFIX_RE = /\.(controller|module|gateway|processor|worker)$/;

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function loadNonTestRuntimeSources(rootDir = ROOT) {
  const sources = new Map();
  for (const base of ['apps', 'packages']) {
    const startDir = path.join(rootDir, base);
    if (!fs.existsSync(startDir)) continue;
    const stack = [startDir];
    while (stack.length > 0) {
      const dir = stack.pop();
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          if (
            entry.name === 'node_modules' ||
            entry.name === 'dist' ||
            entry.name === '.next' ||
            entry.name === 'coverage' ||
            entry.name === '__tests__' ||
            entry.name === 'test' ||
            entry.name === 'tests' ||
            entry.name === 'e2e'
          ) {
            continue;
          }
          stack.push(path.join(dir, entry.name));
        } else if (entry.isFile()) {
          if (!/\.(ts|tsx|js|mjs)$/.test(entry.name)) continue;
          if (/(\.spec\.|\.test\.|\.d\.ts$)/.test(entry.name)) continue;
          const full = path.join(dir, entry.name);
          const rel = path.relative(rootDir, full).replace(/\\/g, '/');
          sources.set(rel, fs.readFileSync(full, 'utf8'));
        }
      }
    }
  }
  return sources;
}

export function countRuntimeCallers(relPath, prodSources) {
  const stem = path.basename(relPath).replace(/\.[^.]+$/, '');
  if (ENTRYPOINT_STEMS.has(stem) || ENTRYPOINT_SUFFIX_RE.test(stem)) {
    return -1; // framework/NestJS/Next.js entrypoint
  }
  const pat = new RegExp(`['"][^'"]*/${escapeRegExp(stem)}(?:\\.[jt]sx?)?['"]|\\b${escapeRegExp(stem)}\\b`);
  let count = 0;
  for (const [candidate, text] of prodSources.entries()) {
    if (candidate === relPath) continue;
    if (text.includes(stem) && pat.test(text)) {
      count += 1;
    }
  }
  return count;
}

export function classifyConstitutionEntries(entries, prodSources, rootDir = ROOT) {
  const result = {
    totalClauses: entries.length,
    enforcedInCodeTotal: 0,
    wiredRuntimeAppOrPkg: 0,
    schemaOrSqlEnforced: 0,
    ciOrScriptEnforced: 0,
    jsonOnlyPaperGreen: [],
    unwiredRuntimeFiles: [],
    testOrFixtureOnlyProductionFiles: [],
    missingProductionFiles: [],
    proofDepthCounts: {},
    enforceabilityClassCounts: {},
  };

  const callerCache = new Map();

  for (const entry of entries) {
    if (entry.proofDepth) {
      result.proofDepthCounts[entry.proofDepth] = (result.proofDepthCounts[entry.proofDepth] ?? 0) + 1;
    }
    if (entry.enforceabilityClass) {
      result.enforceabilityClassCounts[entry.enforceabilityClass] =
        (result.enforceabilityClassCounts[entry.enforceabilityClass] ?? 0) + 1;
    }
    if (entry.status !== 'ENFORCED_IN_CODE') continue;
    result.enforcedInCodeTotal += 1;
    const pf = Array.isArray(entry.productionFiles) ? entry.productionFiles : [];
    const missing = pf.filter((p) => !fs.existsSync(path.join(rootDir, p)));
    if (missing.length > 0) {
      result.missingProductionFiles.push({ ruleId: entry.ruleId, missing });
    }

    const runtimePfs = pf.filter(
      (p) => (p.startsWith('apps/') || p.startsWith('packages/')) && !TEST_PATH_RE.test(p),
    );
    const codeRuntimePfs = runtimePfs.filter((p) => /\.(ts|tsx|js|mjs)$/.test(p));
    const schemaRuntimePfs = runtimePfs.filter((p) => /\.(prisma|sql)$/.test(p));
    const jsonOnlyRuntimePfs = runtimePfs.filter((p) => /\.(json|yaml|yml)$/.test(p));
    const ciPfs = pf.filter((p) => p.startsWith('scripts/') || p.startsWith('.github/'));

    if (codeRuntimePfs.length > 0) {
      let hasLive = false;
      for (const p of codeRuntimePfs) {
        if (!callerCache.has(p)) {
          callerCache.set(p, countRuntimeCallers(p, prodSources));
        }
        if (callerCache.get(p) !== 0) {
          hasLive = true;
        }
      }
      if (hasLive) {
        result.wiredRuntimeAppOrPkg += 1;
      } else {
        result.unwiredRuntimeFiles.push({ ruleId: entry.ruleId, productionFiles: codeRuntimePfs });
      }
    } else if (schemaRuntimePfs.length > 0) {
      result.schemaOrSqlEnforced += 1;
    } else if (ciPfs.length > 0) {
      result.ciOrScriptEnforced += 1;
    } else if (jsonOnlyRuntimePfs.length > 0) {
      // Anti-False-Green (Wave B): declarative JSON/YAML alone never proves live runtime enforcement
      result.jsonOnlyPaperGreen.push({ ruleId: entry.ruleId, productionFiles: jsonOnlyRuntimePfs });
    } else {
      result.testOrFixtureOnlyProductionFiles.push({ ruleId: entry.ruleId, productionFiles: pf });
    }
  }

  return result;
}

export function auditDeterministicKernels(prodSources, rootDir = ROOT) {
  const detDir = path.join(rootDir, 'packages/shared/src/deterministic');
  if (!fs.existsSync(detDir)) return [];
  const exportRe =
    /^\s*export\s+(?:default\s+)?(?:abstract\s+)?(?:async\s+)?(?:class|function|const|enum)\s+([A-Za-z0-9_]+)/gm;
  const tokenRe = /\b[A-Za-z_][A-Za-z0-9_]{4,}\b/g;

  const appTokens = new Map();
  for (const [rel, txt] of prodSources.entries()) {
    if (!rel.startsWith('apps/')) continue;
    appTokens.set(rel, new Set(txt.match(tokenRe) || []));
  }

  const results = [];
  for (const fname of fs.readdirSync(detDir).sort()) {
    if (!fname.endsWith('.ts') || fname === 'index.ts' || TEST_PATH_RE.test(fname)) continue;
    const rel = `packages/shared/src/deterministic/${fname}`;
    const text = fs.readFileSync(path.join(detDir, fname), 'utf8');
    const symbols = [];
    for (const m of text.matchAll(exportRe)) {
      if (m[1] && m[1].length >= 5) symbols.push(m[1]);
    }
    const domainCallers = [];
    const advisoryCallers = [];
    for (const [appRel, toks] of appTokens.entries()) {
      if (symbols.some((s) => toks.has(s))) {
        if (appRel.includes('deterministic.controller') || appRel.includes('phase-b-runtime')) {
          advisoryCallers.push(appRel);
        } else {
          domainCallers.push(appRel);
        }
      }
    }
    const isCiOnly = fname === 'property-runner.ts';
    results.push({
      path: rel,
      exportedSymbols: symbols.length,
      domainCallers: domainCallers.length,
      advisoryCallers: advisoryCallers.length,
      sampleDomainCallers: domainCallers.slice(0, 5),
      tier: isCiOnly
        ? 'T4_CI_TEST_KERNEL'
        : domainCallers.length > 0
          ? 'T4_DOMAIN_WIRED'
          : advisoryCallers.length > 0
            ? 'T3_ADVISORY_ONLY'
            : 'T3_CODED_UNWIRED',
    });
  }
  return results;
}

export function runEnforcementTruthAudit(rootDir = ROOT) {
  const prodSources = loadNonTestRuntimeSources(rootDir);

  const constitutionPath = path.join(
    rootDir,
    'packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json',
  );
  const constitution = JSON.parse(fs.readFileSync(constitutionPath, 'utf8'));
  const constitutionAudit = classifyConstitutionEntries(constitution.entries, prodSources, rootDir);
  const deterministicKernels = auditDeterministicKernels(prodSources, rootDir);

  const trackedCapabilities = [
    'apps/server/src/modules/ai/evening-sweep.service.ts',
    'apps/server/src/core/communications/outbound-dnc-guard.ts',
    'apps/web/src/components/workspace/adaptive-needs-workspace.tsx',
    'packages/shared/src/capabilities/adaptive-workspace.ts',
    'packages/shared/src/capabilities/custom-order-validator.ts',
    'packages/shared/src/capabilities/governance-screeners.ts',
    'apps/server/src/modules/marketing/google-business-profile-ops.ts',
    'apps/server/src/modules/marketing/research-surveillance-mission.ts',
    'apps/server/src/modules/marketing/short-video-render-bridge.ts',
    'apps/server/src/core/interceptors/idempotency.interceptor.ts',
  ].map((rel) => {
    const exists = fs.existsSync(path.join(rootDir, rel));
    const liveCallers = exists ? countRuntimeCallers(rel, prodSources) : 0;
    return {
      path: rel,
      exists,
      liveCallers,
      tier: !exists ? 'T0' : liveCallers !== 0 ? 'T4_WIRED' : 'T3_CODED_UNWIRED',
    };
  });

  const readJsonIfExists = (rel) => {
    const full = path.join(rootDir, rel);
    return fs.existsSync(full) ? JSON.parse(fs.readFileSync(full, 'utf8')) : null;
  };

  const policyPack = readJsonIfExists('packages/shared/constitution/POLICY-PACK.json');
  const policyPackAligned =
    Boolean(policyPack?.rulesLedgerSummary) &&
    policyPack.rulesLedgerSummary.totalExtractedClauses === constitution.totalClauses &&
    policyPack.rulesLedgerSummary.byStatus?.ENFORCED_IN_CODE === constitution.summary?.ENFORCED_IN_CODE;

  const actionBoundary = readJsonIfExists('scripts/ci/action-boundary-baseline.json');
  const floatMoney = readJsonIfExists('scripts/ci/float-money-columns-baseline.json');
  const offHttp = readJsonIfExists('scripts/ci/off-http-tenant-context-baseline.json');
  const constRatchets = readJsonIfExists('scripts/ci/constitution-ratchet-baselines.json');
  const moduleDag = readJsonIfExists('scripts/ci/module-dag-baseline.json');

  const ratchetDebt = {
    unmigratedMutatingFlowTools: Array.isArray(actionBoundary?.unmigratedMutatingFlowTools)
      ? actionBoundary.unmigratedMutatingFlowTools.length
      : null,
    floatMoneyColumns: Array.isArray(floatMoney?.floatMoneyColumns)
      ? floatMoney.floatMoneyColumns.length
      : null,
    unscopedOffHttpPrismaFiles: Array.isArray(offHttp?.unscopedOffHttpPrismaFiles)
      ? offHttp.unscopedOffHttpPrismaFiles.length
      : null,
    directModelGatewayCallers: Array.isArray(constRatchets?.directModelGatewayCallers)
      ? constRatchets.directModelGatewayCallers.length
      : null,
    unguardedSchedulerFiles: Array.isArray(constRatchets?.unguardedSchedulerFiles)
      ? constRatchets.unguardedSchedulerFiles.length
      : null,
    moduleDagMaxSccSize: moduleDag?.maxSccSize ?? null,
    moduleDagBidirectionalPairs: moduleDag?.bidirectionalPairs ?? null,
    moduleDagForwardRefCount: moduleDag?.forwardRefCount ?? null,
  };

  const taxonomy = readJsonIfExists('architecture/rd-atlas/research-taxonomy.json') || [];
  const multiLens = readJsonIfExists('architecture/rd-atlas/MULTI-LENS-RD-CORPUS.json');
  const tierCounts = {};
  for (const item of multiLens?.items || []) {
    tierCounts[item.evidenceTier] = (tierCounts[item.evidenceTier] || 0) + 1;
  }

  return {
    scannedRuntimeFiles: prodSources.size,
    constitutionSummary: constitution.summary,
    constitutionAudit,
    policyPackAligned,
    deterministicKernels,
    trackedCapabilities,
    ratchetDebt,
    rdAtlas: {
      taxonomyDivisions: taxonomy.length,
      taxonomyResearchQueue: taxonomy.filter((t) => t.status === 'RESEARCH_QUEUE').length,
      multiLensItems: multiLens?.items?.length ?? 0,
      multiLensByTier: tierCounts,
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = runEnforcementTruthAudit(ROOT);
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    const ca = report.constitutionAudit;
    console.log('=== KEYFLOWOS Enforcement Truth & Live-Caller Audit ===');
    console.log(`Scanned runtime non-test source files: ${report.scannedRuntimeFiles}`);
    console.log(
      `Living Constitution (${ca.totalClauses}): ${ca.wiredRuntimeAppOrPkg} wired runtime | ${ca.schemaOrSqlEnforced} schema/SQL | ${ca.ciOrScriptEnforced} CI-gated | ${ca.jsonOnlyPaperGreen.length} json-only paper-green | ${ca.unwiredRuntimeFiles.length} registry-only (0 callers) | ${ca.testOrFixtureOnlyProductionFiles.length} test/fixture-only`,
    );
    console.log('Ratchet Debt:', JSON.stringify(report.ratchetDebt));
    console.log(
      `Tracked Stage 2/R&D modules: ${report.trackedCapabilities.filter((c) => c.tier === 'T4_WIRED').length} wired | ${report.trackedCapabilities.filter((c) => c.tier === 'T3_CODED_UNWIRED').length} coded-but-0-live-callers`,
    );
    for (const cap of report.trackedCapabilities) {
      console.log(`  [${cap.tier}] ${cap.path} (callers=${cap.liveCallers})`);
    }
    console.log(
      `R&D Atlas: ${report.rdAtlas.taxonomyDivisions} taxonomy divisions (${report.rdAtlas.taxonomyResearchQueue} in RESEARCH_QUEUE) | ${report.rdAtlas.multiLensItems} Multi-Lens corpus items`,
    );
  }
}
