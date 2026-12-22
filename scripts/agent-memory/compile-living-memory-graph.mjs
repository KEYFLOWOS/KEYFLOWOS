#!/usr/bin/env node
/**
 * KEYFLOWOS Living Memory-to-Code Graph Compiler & Enforcer.
 *
 * Pure Node 22 ESM (zero third-party dependencies, D-403).
 * Compiles EVERY permanent knowledge source in the repository into ONE
 * machine-queryable, cryptographically hashed, monotonically enforced graph:
 *   - Living Constitution (`packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json`)
 *   - Owner rulings & decisions (`docs/reconstruction/WORK-LEDGER.json` owner_queue)
 *   - R&D Atlas (`architecture/rd-atlas/*.json`) & `docs/reconstruction/rnd/RND-*.md`
 *   - Parallel chat packets & follow-ups (`docs/reconstruction/WORK-LEDGER.json`)
 *   - Every `.md` spec/policy/doc under `architecture/` and `docs/`
 *   - Real static live-caller verification across all `apps/` and `packages/` runtime files
 *
 * Usage:
 *   node scripts/agent-memory/compile-living-memory-graph.mjs --write
 *   node scripts/agent-memory/compile-living-memory-graph.mjs --check
 *   node scripts/agent-memory/compile-living-memory-graph.mjs --json
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..', '..');

const RUNTIME_EXT_RE = /\.(ts|tsx|js|mjs|cjs|py)$/;
const TEST_FILE_RE = /(\.spec\.|\.test\.|__tests__|\/test\/|\/tests\/|\/e2e\/)/;
const CODE_PATH_RE = /\b((?:apps|packages|scripts|\.github\/workflows)\/[A-Za-z0-9._/@-]+\.(?:ts|tsx|js|mjs|cjs|py|yml|yaml|prisma|sql|json))\b/g;

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function sha256Text(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function walkFiles(dir, predicate, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === '.next' ||
      entry.name === '.turbo' ||
      entry.name === '.git' ||
      entry.name === 'coverage'
    ) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, predicate, out);
    } else if (predicate(full)) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Builds an inverted token index over all non-test runtime files under `apps/`
 * and `packages/` so counting real live callers across 1,500+ artifacts runs
 * deterministically in <2 seconds.
 */
function buildRuntimeCallerIndex(rootDir) {
  const runtimeFiles = [
    ...walkFiles(path.join(rootDir, 'apps'), (f) => RUNTIME_EXT_RE.test(f) && !TEST_FILE_RE.test(toPosix(f))),
    ...walkFiles(path.join(rootDir, 'packages'), (f) => RUNTIME_EXT_RE.test(f) && !TEST_FILE_RE.test(toPosix(f))),
  ];

  // Map from imported module basename (without extension) -> Set of caller relPaths
  const callersByStem = new Map();
  // Also map test files referencing stems
  const testFiles = [
    ...walkFiles(path.join(rootDir, 'apps'), (f) => RUNTIME_EXT_RE.test(f) && TEST_FILE_RE.test(toPosix(f))),
    ...walkFiles(path.join(rootDir, 'packages'), (f) => RUNTIME_EXT_RE.test(f) && TEST_FILE_RE.test(toPosix(f))),
    ...walkFiles(path.join(rootDir, 'scripts'), (f) => /\.spec\.(mjs|js|ts)$/.test(f)),
  ];
  const testsByStem = new Map();

  const importSpecRe = /(?:from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\))/g;

  const indexFileImports = (absPath, targetMap) => {
    const rel = toPosix(path.relative(rootDir, absPath));
    let content = '';
    try {
      content = fs.readFileSync(absPath, 'utf8');
    } catch {
      return;
    }
    let m;
    importSpecRe.lastIndex = 0;
    while ((m = importSpecRe.exec(content)) !== null) {
      const spec = m[1] || m[2] || m[3] || '';
      if (!spec) continue;
      const base = spec.split('/').pop()?.replace(/\.(ts|tsx|js|mjs|cjs)$/, '') ?? '';
      if (!base || base === 'index') continue;
      let set = targetMap.get(base);
      if (!set) {
        set = new Set();
        targetMap.set(base, set);
      }
      set.add(rel);
    }
  };

  for (const abs of runtimeFiles) indexFileImports(abs, callersByStem);
  for (const abs of testFiles) indexFileImports(abs, testsByStem);

  const ciWorkflowFiles = walkFiles(path.join(rootDir, '.github', 'workflows'), (f) => /\.ya?ml$/.test(f));
  const ciWorkflowText = ciWorkflowFiles
    .map((f) => {
      try {
        return fs.readFileSync(f, 'utf8');
      } catch {
        return '';
      }
    })
    .join('\n');

  const ciSpecFiles = walkFiles(path.join(rootDir, 'scripts', 'ci'), (f) => /\.spec\.(mjs|js|ts)$/.test(f));
  const ciSpecText = ciSpecFiles
    .map((f) => {
      try {
        return fs.readFileSync(f, 'utf8');
      } catch {
        return '';
      }
    })
    .join('\n');

  return {
    scannedRuntimeSourceFiles: runtimeFiles.length,
    callersByStem,
    testsByStem,
    ciWorkflowText,
    ciSpecText,
  };
}

function classifyGrade(binding) {
  const hasWiredRuntime = binding.wiredRuntimeFiles.length > 0 && binding.totalLiveCallers > 0;
  const hasCiGate = binding.ciGateFiles.length > 0;
  const hasTests = binding.testFiles.length > 0;
  const hasAnyRuntime = binding.runtimeFiles.length > 0;

  if (hasWiredRuntime && hasTests && hasCiGate) return 'E5_CI_GATED_END_TO_END';
  if (hasWiredRuntime && hasTests) return 'E4_RUNTIME_AND_TESTED';
  if (hasWiredRuntime || (hasCiGate && !hasAnyRuntime)) return 'E3_RUNTIME_WIRED';
  if (hasAnyRuntime) return 'E2_CODED_UNWIRED';
  if (hasTests) return 'E1_DOCS_OR_TEST_ONLY';
  return 'E0_UNBOUND_OBLIGATION';
}

function evaluateCodePaths(rootDir, rawPaths, index) {
  const uniquePaths = Array.from(
    new Set(
      rawPaths
        .map((p) => String(p ?? '').trim().replace(/^\.\//, ''))
        .filter((p) => p.length > 0 && fs.existsSync(path.join(rootDir, p))),
    ),
  ).sort();

  const runtimeFiles = [];
  const wiredRuntimeFiles = [];
  const unwiredRuntimeFiles = [];
  const testFiles = new Set();
  const ciGateFiles = new Set();
  let totalLiveCallers = 0;

  for (const rel of uniquePaths) {
    const isCi =
      rel.startsWith('.github/workflows/') ||
      rel.startsWith('scripts/ci/') ||
      rel.startsWith('scripts/agent-memory/tests/') ||
      rel.startsWith('scripts/agent-control/') ||
      rel.startsWith('scripts/rd/') ||
      (rel.startsWith('scripts/') && rel.endsWith('.sql'));
    const isTest = TEST_FILE_RE.test(rel);
    const isRuntimeAppOrPkg =
      (rel.startsWith('apps/') || rel.startsWith('packages/')) &&
      !isTest &&
      (RUNTIME_EXT_RE.test(rel) || rel.endsWith('.prisma') || rel.endsWith('.sql'));

    if (isCi) {
      ciGateFiles.add(rel);
      if (isTest) testFiles.add(rel);
      continue;
    }
    if (isTest) {
      testFiles.add(rel);
      continue;
    }
    if (
      (rel.startsWith('architecture/') || rel === 'AGENTS.md' || rel === 'CLAUDE.md') &&
      index.ciSpecText &&
      index.ciSpecText.includes(rel)
    ) {
      ciGateFiles.add(rel);
      continue;
    }
    if (isRuntimeAppOrPkg) {
      runtimeFiles.push(rel);
      if (rel.endsWith('.prisma') || rel.endsWith('.sql')) {
        // Schema / migration files are directly bound by Prisma client & migrate deploy
        wiredRuntimeFiles.push(rel);
        totalLiveCallers += 1;
        continue;
      }
      const stem = path.basename(rel).replace(/\.(ts|tsx|js|mjs|cjs|py)$/, '');
      const callers = index.callersByStem.get(stem);
      let count = 0;
      if (callers) {
        for (const c of callers) {
          if (c !== rel) count += 1;
        }
      }
      // Next.js App Router pages/routes/layouts and NestJS main.ts are framework entrypoints
      if (
        count === 0 &&
        (/(?:\/page|\/layout|\/route|\/loading|\/error|\/main)\.tsx?$/.test(rel) ||
          rel.endsWith('.controller.ts'))
      ) {
        count = 1;
      }
      if (count > 0) {
        wiredRuntimeFiles.push(rel);
        totalLiveCallers += count;
      } else {
        unwiredRuntimeFiles.push(rel);
      }
      const tSet = index.testsByStem.get(stem);
      if (tSet) {
        for (const t of tSet) {
          testFiles.add(t);
          if (t.startsWith('scripts/ci/') || t.startsWith('scripts/agent-memory/tests/')) {
            ciGateFiles.add(t);
          }
        }
      }
      if (index.ciWorkflowText.includes(path.basename(rel))) {
        ciGateFiles.add('.github/workflows/ci-cd.yml');
      }
    }
  }

  const testList = Array.from(testFiles).sort();
  const ciList = Array.from(ciGateFiles).sort();
  return {
    runtimeFiles: runtimeFiles.slice(0, 8),
    wiredRuntimeFiles: wiredRuntimeFiles.slice(0, 8),
    unwiredRuntimeFiles: unwiredRuntimeFiles.slice(0, 8),
    testFiles: testList.slice(0, 8),
    ciGateFiles: ciList.slice(0, 8),
    totalLiveCallers,
  };
}

function extractPathsFromText(text) {
  const found = [];
  let m;
  CODE_PATH_RE.lastIndex = 0;
  while ((m = CODE_PATH_RE.exec(text)) !== null) {
    found.push(m[1]);
  }
  return found;
}

function readJsonSafe(absPath) {
  if (!fs.existsSync(absPath)) return null;
  return JSON.parse(fs.readFileSync(absPath, 'utf8'));
}

export function computeCanonicalGraphHash(snapshotWithoutVolatileFields) {
  return sha256Text(JSON.stringify(snapshotWithoutVolatileFields));
}

export function compileLivingMemoryGraph(rootDir = REPO_ROOT) {
  const index = buildRuntimeCallerIndex(rootDir);
  const artifacts = [];
  const seenIds = new Set();

  const pushArtifact = (art) => {
    if (seenIds.has(art.id)) return;
    seenIds.add(art.id);
    artifacts.push(art);
  };

  // 1. Living Constitution (529 clauses)
  const constPath = 'packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json';
  const constReg = readJsonSafe(path.join(rootDir, constPath));
  const constEntries = Array.isArray(constReg?.entries)
    ? constReg.entries
    : Array.isArray(constReg?.rules)
      ? constReg.rules
      : [];
  for (const rule of constEntries) {
    const ruleId = String(rule.ruleId ?? rule.id ?? 'UNKNOWN');
    const rawPaths = [
      ...(Array.isArray(rule.productionFiles) ? rule.productionFiles : []),
      ...(Array.isArray(rule.proofSpecFiles) ? rule.proofSpecFiles : []),
      ...(Array.isArray(rule.testFiles) ? rule.testFiles : []),
      ...(Array.isArray(rule.ciGates) ? rule.ciGates : []),
    ];
    const binding = evaluateCodePaths(rootDir, rawPaths, index);
    const grade = classifyGrade(binding);
    const status = String(rule.status ?? '').toUpperCase();
    const claimStatus =
      status === 'ENFORCED_IN_CODE'
        ? 'ENFORCED'
        : status === 'DEFERRED_POST_V1' ||
            status === 'HUMAN_OR_POLICY_ONLY' ||
            status === 'DEFINITION_OR_PROCESS_DIRECTIVE' ||
            status === 'SUPERSEDED_OR_WITHDRAWN' ||
            status === 'ENFORCED_ON_ORCHESTRATION_PLANE'
          ? 'DEFERRED_OR_HUMAN'
          : 'OBLIGATION_OPEN';

    pushArtifact({
      id: `CONST:${ruleId}`,
      sourceClass: 'CONSTITUTION_CLAUSE',
      title: String(rule.mechanism ?? rule.summary ?? rule.title ?? ruleId).slice(0, 140),
      sourcePath: constPath,
      contentSha256: null,
      claimStatus,
      grade,
      binding,
    });
  }

  // 2a. R&D Atlas Taxonomy (50 divisions)
  const taxPath = 'architecture/rd-atlas/research-taxonomy.json';
  const tax = readJsonSafe(path.join(rootDir, taxPath));
  const taxDivisions = Array.isArray(tax)
    ? tax
    : Array.isArray(tax?.domains)
      ? tax.domains.flatMap((d) => d.divisions ?? [])
      : [];
  for (const div of taxDivisions) {
    const divId = String(div.id ?? div.code ?? div.division ?? div.name);
    const rawPaths = extractPathsFromText(JSON.stringify(div));
    const binding = evaluateCodePaths(rootDir, rawPaths, index);
    const grade = classifyGrade(binding);
    pushArtifact({
      id: `RD_TAX:${divId}`,
      sourceClass: 'RD_ARTEFACT',
      title: String(div.division ?? div.name ?? divId).slice(0, 140),
      sourcePath: taxPath,
      contentSha256: null,
      claimStatus: String(div.status ?? '').toUpperCase() === 'ENFORCED' ? 'ENFORCED' : 'OBLIGATION_OPEN',
      grade,
      binding,
    });
  }

  // 2b. R&D Atlas Source Register (27 peer-reviewed seed papers)
  const srcPath = 'architecture/rd-atlas/source-register.json';
  const srcReg = readJsonSafe(path.join(rootDir, srcPath));
  for (const src of Array.isArray(srcReg?.sources) ? srcReg.sources : []) {
    const srcId = String(src.id ?? src.citation ?? 'SRC');
    const rawPaths = extractPathsFromText(JSON.stringify(src));
    const binding = evaluateCodePaths(rootDir, rawPaths, index);
    const grade = classifyGrade(binding);
    const prodStatus = String(src.productionStatus ?? '').toUpperCase();
    pushArtifact({
      id: `RD_SRC:${srcId}`,
      sourceClass: 'RD_ARTEFACT',
      title: String(src.citation ?? srcId).slice(0, 140),
      sourcePath: srcPath,
      contentSha256: null,
      claimStatus: prodStatus === 'ENFORCED' || prodStatus === 'LIVE' ? 'ENFORCED' : 'OBLIGATION_OPEN',
      grade,
      binding,
    });
  }

  // 2c. Multi-Lens R&D Corpus (20 items)
  const mlPath = 'architecture/rd-atlas/MULTI-LENS-RD-CORPUS.json';
  const ml = readJsonSafe(path.join(rootDir, mlPath));
  if (ml && Array.isArray(ml.items)) {
    for (const item of ml.items) {
      const itemId = String(item.id ?? item.title);
      const rawPaths = [
        ...(Array.isArray(item.codePaths) ? item.codePaths : []),
        ...(Array.isArray(item.productionFiles) ? item.productionFiles : []),
        ...(Array.isArray(item.codeBindings) ? item.codeBindings : []),
        ...(Array.isArray(item.evidenceFiles) ? item.evidenceFiles : []),
        ...(Array.isArray(item.ciGates) ? item.ciGates : []),
        ...extractPathsFromText(JSON.stringify(item)),
      ];
      const binding = evaluateCodePaths(rootDir, rawPaths, index);
      const grade = classifyGrade(binding);
      const tier = String(item.evidenceTier ?? item.tier ?? '');
      const claimStatus = tier === 'T5' || tier === 'T6' || tier === 'T7' || tier === 'T8' ? 'ENFORCED' : 'OBLIGATION_OPEN';
      pushArtifact({
        id: `RD_ML:${itemId}`,
        sourceClass: 'RD_ARTEFACT',
        title: String(item.title ?? item.mechanism ?? itemId).slice(0, 140),
        sourcePath: mlPath,
        contentSha256: null,
        claimStatus,
        grade,
        binding,
      });
    }
  }

  // 3. R&D Records (`docs/reconstruction/rnd/*.md`)
  const rndDir = path.join(rootDir, 'docs', 'reconstruction', 'rnd');
  const rndFiles = walkFiles(rndDir, (f) => f.endsWith('.md')).sort();
  const rndRelSet = new Set();
  for (const abs of rndFiles) {
    const rel = toPosix(path.relative(rootDir, abs));
    rndRelSet.add(rel);
    const text = fs.readFileSync(abs, 'utf8');
    const binding = evaluateCodePaths(rootDir, extractPathsFromText(text), index);
    const grade = classifyGrade(binding);
    const heading = (/^#\s+(.+)$/m.exec(text)?.[1] ?? path.basename(rel, '.md')).slice(0, 140);
    pushArtifact({
      id: `RND_MD:${path.basename(rel, '.md')}`,
      sourceClass: 'RD_ARTEFACT',
      title: heading,
      sourcePath: rel,
      contentSha256: sha256Text(text),
      claimStatus: grade === 'E0_UNBOUND_OBLIGATION' ? 'OBLIGATION_OPEN' : 'ARCHIVED_CONTEXT',
      grade,
      binding,
    });
  }

  // 4. WORK-LEDGER.json (`in_flight`, `follow_ups`, `owner_queue`)
  const ledgerPath = 'docs/reconstruction/WORK-LEDGER.json';
  const ledger = readJsonSafe(path.join(rootDir, ledgerPath));
  if (ledger) {
    for (const row of ledger.owner_queue ?? []) {
      const id = String(row.id ?? row.question ?? 'OQ');
      const rawPaths = extractPathsFromText(JSON.stringify(row));
      const binding = evaluateCodePaths(rootDir, rawPaths, index);
      const grade = classifyGrade(binding);
      const status = String(row.status ?? '').toLowerCase();
      pushArtifact({
        id: `RULING:${id}`,
        sourceClass: 'OWNER_RULING',
        title: String(row.summary ?? row.question ?? id).slice(0, 140),
        sourcePath: ledgerPath,
        contentSha256: null,
        claimStatus: status === 'answered' || status === 'ruled' ? 'ARCHIVED_CONTEXT' : 'DEFERRED_OR_HUMAN',
        grade,
        binding,
      });
    }

    for (const bucket of ['in_flight', 'follow_ups']) {
      for (const row of ledger[bucket] ?? []) {
        const id = String(row.id ?? 'PKT');
        const rawPaths = extractPathsFromText(JSON.stringify(row));
        const binding = evaluateCodePaths(rootDir, rawPaths, index);
        const grade = classifyGrade(binding);
        const stage = String(row.stage ?? row.status ?? '').toLowerCase();
        pushArtifact({
          id: `PKT:${id}`,
          sourceClass: 'PACKET_AND_PR',
          title: String(row.summary ?? row.note ?? id).slice(0, 140),
          sourcePath: ledgerPath,
          contentSha256: null,
          claimStatus: stage === 'done' || stage === 'merged' ? 'ARCHIVED_CONTEXT' : 'OBLIGATION_OPEN',
          grade,
          binding,
        });
      }
    }
  }

  // 5. ALL Markdown documents across `architecture/` and `docs/`
  const mdFiles = [
    ...walkFiles(path.join(rootDir, 'architecture'), (f) => f.endsWith('.md')),
    ...walkFiles(path.join(rootDir, 'docs'), (f) => f.endsWith('.md')),
  ].sort();

  for (const abs of mdFiles) {
    const rel = toPosix(path.relative(rootDir, abs));
    if (rndRelSet.has(rel)) continue;
    const text = fs.readFileSync(abs, 'utf8');
    const binding = evaluateCodePaths(rootDir, extractPathsFromText(text), index);
    const grade = classifyGrade(binding);
    const heading = (/^#\s+(.+)$/m.exec(text)?.[1] ?? path.basename(rel, '.md')).slice(0, 140);
    pushArtifact({
      id: `MD:${rel}`,
      sourceClass: 'MARKDOWN_DOCUMENT',
      title: heading,
      sourcePath: rel,
      contentSha256: sha256Text(text),
      claimStatus: 'ARCHIVED_CONTEXT',
      grade,
      binding,
    });
  }

  artifacts.sort((a, b) => a.id.localeCompare(b.id));

  const bySourceClass = {
    CONSTITUTION_CLAUSE: 0,
    OWNER_RULING: 0,
    RD_ARTEFACT: 0,
    PACKET_AND_PR: 0,
    MARKDOWN_DOCUMENT: 0,
    RUNTIME_CODE_ENFORCEMENT: 0,
  };
  const byGrade = {
    E0_UNBOUND_OBLIGATION: 0,
    E1_DOCS_OR_TEST_ONLY: 0,
    E2_CODED_UNWIRED: 0,
    E3_RUNTIME_WIRED: 0,
    E4_RUNTIME_AND_TESTED: 0,
    E5_CI_GATED_END_TO_END: 0,
  };
  const gradeRank = {
    E0_UNBOUND_OBLIGATION: 0,
    E1_DOCS_OR_TEST_ONLY: 1,
    E2_CODED_UNWIRED: 2,
    E3_RUNTIME_WIRED: 3,
    E4_RUNTIME_AND_TESTED: 4,
    E5_CI_GATED_END_TO_END: 5,
  };

  let enforcedE3Plus = 0;
  let openObligationsE0ToE2 = 0;
  const paperGreenViolationIds = [];
  const openObligationSampleIds = [];

  for (const art of artifacts) {
    bySourceClass[art.sourceClass] += 1;
    byGrade[art.grade] += 1;
    const enforced = gradeRank[art.grade] >= 3;
    if (enforced) {
      enforcedE3Plus += 1;
    } else if (art.claimStatus === 'OBLIGATION_OPEN' || art.claimStatus === 'ENFORCED') {
      openObligationsE0ToE2 += 1;
      if (openObligationSampleIds.length < 50) openObligationSampleIds.push(art.id);
    }
    if (art.claimStatus === 'ENFORCED' && !enforced) {
      paperGreenViolationIds.push(art.id);
    }
  }

  const totals = {
    totalArtifacts: artifacts.length,
    bySourceClass,
    byGrade,
    enforcedE3Plus,
    openObligationsE0ToE2,
    paperGreenViolations: paperGreenViolationIds.length,
  };

  const canonicalBody = {
    schemaVersion: 'keyflow.living-memory-graph.v1',
    scannedRuntimeSourceFiles: index.scannedRuntimeSourceFiles,
    totals,
    paperGreenViolationIds,
    openObligationSampleIds,
    artifacts,
  };
  const graphHash = computeCanonicalGraphHash(canonicalBody);

  return {
    schemaVersion: 'keyflow.living-memory-graph.v1',
    generatedAtUtc: new Date().toISOString(),
    scannedRuntimeSourceFiles: index.scannedRuntimeSourceFiles,
    graphHash,
    totals,
    paperGreenViolationIds,
    openObligationSampleIds,
    artifacts,
  };
}

export function verifyBaselineAgainstSnapshot(baseline, snapshot) {
  const violations = [];
  const t = snapshot.totals;
  const recomputedHash = computeCanonicalGraphHash({
    schemaVersion: snapshot.schemaVersion,
    scannedRuntimeSourceFiles: snapshot.scannedRuntimeSourceFiles,
    totals: snapshot.totals,
    paperGreenViolationIds: snapshot.paperGreenViolationIds,
    openObligationSampleIds: snapshot.openObligationSampleIds,
    artifacts: snapshot.artifacts,
  });

  if (snapshot.graphHash !== recomputedHash) {
    violations.push(`INVALID_GRAPH_HASH: expected ${recomputedHash}, got ${snapshot.graphHash}`);
  }
  if (t.totalArtifacts < baseline.minTotalArtifacts) {
    violations.push(`AMNESIA_TOTAL_ARTIFACTS_SHRUNK: ${t.totalArtifacts} < ${baseline.minTotalArtifacts}`);
  }
  if (t.bySourceClass.CONSTITUTION_CLAUSE < baseline.minConstitutionClauses) {
    violations.push(
      `AMNESIA_CONSTITUTION_SHRUNK: ${t.bySourceClass.CONSTITUTION_CLAUSE} < ${baseline.minConstitutionClauses}`,
    );
  }
  if (t.bySourceClass.RD_ARTEFACT < baseline.minRdArtefacts) {
    violations.push(`AMNESIA_RD_SHRUNK: ${t.bySourceClass.RD_ARTEFACT} < ${baseline.minRdArtefacts}`);
  }
  if (t.bySourceClass.MARKDOWN_DOCUMENT < baseline.minMarkdownDocuments) {
    violations.push(
      `AMNESIA_MARKDOWN_SHRUNK: ${t.bySourceClass.MARKDOWN_DOCUMENT} < ${baseline.minMarkdownDocuments}`,
    );
  }
  if (t.bySourceClass.PACKET_AND_PR < baseline.minPacketsAndPrs) {
    violations.push(`AMNESIA_PACKETS_SHRUNK: ${t.bySourceClass.PACKET_AND_PR} < ${baseline.minPacketsAndPrs}`);
  }
  if (t.enforcedE3Plus < baseline.minEnforcedE3Plus) {
    violations.push(`ENFORCEMENT_REGRESSION_E3_SHRUNK: ${t.enforcedE3Plus} < ${baseline.minEnforcedE3Plus}`);
  }
  if (t.paperGreenViolations > baseline.maxPaperGreenViolations) {
    violations.push(
      `PAPER_GREEN_VIOLATION_INCREASED: ${t.paperGreenViolations} > ${baseline.maxPaperGreenViolations}`,
    );
  }
  return { ok: violations.length === 0, violations };
}

function main() {
  const args = new Set(process.argv.slice(2));
  const snapshot = compileLivingMemoryGraph(REPO_ROOT);
  const graphPath = path.join(REPO_ROOT, 'architecture', 'LIVING-MEMORY-GRAPH.json');
  const baselinePath = path.join(REPO_ROOT, 'architecture', 'LIVING-MEMORY-BASELINE.json');

  if (args.has('--write')) {
    fs.writeFileSync(graphPath, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
    const prev = readJsonSafe(baselinePath);
    const nextBaseline = {
      schemaVersion: 'keyflow.living-memory-baseline.v1',
      lockedAtUtc: snapshot.generatedAtUtc,
      minTotalArtifacts: Math.max(prev?.minTotalArtifacts ?? 0, snapshot.totals.totalArtifacts),
      minConstitutionClauses: Math.max(
        prev?.minConstitutionClauses ?? 0,
        snapshot.totals.bySourceClass.CONSTITUTION_CLAUSE,
      ),
      minRdArtefacts: Math.max(prev?.minRdArtefacts ?? 0, snapshot.totals.bySourceClass.RD_ARTEFACT),
      minMarkdownDocuments: Math.max(
        prev?.minMarkdownDocuments ?? 0,
        snapshot.totals.bySourceClass.MARKDOWN_DOCUMENT,
      ),
      minPacketsAndPrs: Math.max(
        prev?.minPacketsAndPrs ?? 0,
        snapshot.totals.bySourceClass.PACKET_AND_PR,
      ),
      minEnforcedE3Plus: Math.max(prev?.minEnforcedE3Plus ?? 0, snapshot.totals.enforcedE3Plus),
      maxPaperGreenViolations:
        prev?.maxPaperGreenViolations !== undefined
          ? Math.min(prev.maxPaperGreenViolations, snapshot.totals.paperGreenViolations)
          : snapshot.totals.paperGreenViolations,
    };
    fs.writeFileSync(baselinePath, JSON.stringify(nextBaseline, null, 2) + '\n', 'utf8');
  }

  if (args.has('--check')) {
    const baseline = readJsonSafe(baselinePath);
    if (!baseline) {
      console.error('Missing architecture/LIVING-MEMORY-BASELINE.json');
      process.exit(1);
    }
    const verdict = verifyBaselineAgainstSnapshot(baseline, snapshot);
    if (!verdict.ok) {
      console.error('Living Memory Enforcement FAILED:', verdict.violations);
      process.exit(1);
    }
  }

  if (args.has('--json')) {
    console.log(
      JSON.stringify(
        {
          graphHash: snapshot.graphHash,
          scannedRuntimeSourceFiles: snapshot.scannedRuntimeSourceFiles,
          totals: snapshot.totals,
          paperGreenViolationIds: snapshot.paperGreenViolationIds,
        },
        null,
        2,
      ),
    );
    return;
  }

  const t = snapshot.totals;
  console.log('=== KEYFLOWOS Living Memory-to-Code Enforcement Graph ===');
  console.log(`Graph SHA-256: ${snapshot.graphHash.slice(0, 16)}... | Runtime files scanned: ${snapshot.scannedRuntimeSourceFiles}`);
  console.log(`Total permanent memory artifacts: ${t.totalArtifacts}`);
  console.log(`  By source: ${JSON.stringify(t.bySourceClass)}`);
  console.log(`  By grade:  ${JSON.stringify(t.byGrade)}`);
  console.log(
    `  Live-enforced (E3+): ${t.enforcedE3Plus} | Open obligations (E0-E2): ${t.openObligationsE0ToE2} | Paper-green violations: ${t.paperGreenViolations}`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
