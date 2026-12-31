#!/usr/bin/env node
/**
 * KEYFLOWOS Wave 9 — Live Self-Awareness, Spatial-Awareness & Temporal-Awareness Triad Compiler.
 *
 * Mines REAL repository evidence (zero LLM, zero external dependencies):
 *   1. Self-Awareness: CycloneDX 1.6 SBOM inventory from package.json files + Constitution & Organism DNA presence
 *   2. Spatial-Awareness: Structural import graph from SPATIAL-TOPOLOGY-MANIFEST.json + Layer Fitness + K-Hop Blast Radius
 *   3. Temporal-Awareness: Behavioral Git Temporal Coupling + Churn x Complexity Hotspots (last 200 commits) + HLC + W3C traceparent
 *
 * Usage:
 *   node scripts/architecture/compile-awareness-triad.mjs                # print summary
 *   node scripts/architecture/compile-awareness-triad.mjs --json         # emit deterministic JSON
 *   node scripts/architecture/compile-awareness-triad.mjs --target path  # include K-hop blast radius for file
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '../..');

function sha256(s) {
  return createHash('sha256').update(s).digest('hex');
}

function resolveImportPath(fromPath, spec) {
  if (!spec || typeof spec !== 'string') return null;
  if (spec.startsWith('@keyflow/shared')) return 'packages/shared/src/index.ts';
  if (spec.startsWith('@/')) {
    const base = fromPath.startsWith('apps/web/') ? 'apps/web/src/' : '';
    return base ? `${base}${spec.slice(2)}` : null;
  }
  if (!spec.startsWith('.')) return null;
  const dir = posix.dirname(fromPath);
  return posix.normalize(posix.join(dir, spec));
}

function loadGitHistory(limit = 200) {
  try {
    const out = execFileSync(
      'git',
      ['log', `-n`, String(limit), '--name-only', '--pretty=format:___COMMIT___%H|%an|%aI'],
      { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
    );
    const commits = [];
    let current = null;
    for (const rawLine of out.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      if (line.startsWith('___COMMIT___')) {
        if (current) commits.push(current);
        const [sha, author, timestampIso] = line.slice('___COMMIT___'.length).split('|');
        current = { sha: sha || '', author: author || 'unknown', timestampIso: timestampIso || '', files: [] };
      } else if (current) {
        current.files.push(line.replace(/\\/g, '/'));
      }
    }
    if (current) commits.push(current);
    return commits;
  } catch {
    return [];
  }
}

function buildCycloneDxSbomSummary() {
  const pkgPaths = [
    'package.json',
    'apps/server/package.json',
    'apps/web/package.json',
    'packages/shared/package.json',
    'packages/db/package.json',
    'packages/api/package.json',
    'packages/ui/package.json',
  ];
  const components = new Map();
  for (const rel of pkgPaths) {
    const full = resolve(REPO_ROOT, rel);
    if (!existsSync(full)) continue;
    try {
      const pkg = JSON.parse(readFileSync(full, 'utf8'));
      for (const section of ['dependencies', 'devDependencies']) {
        const deps = pkg[section];
        if (!deps || typeof deps !== 'object') continue;
        for (const [name, version] of Object.entries(deps)) {
          if (!components.has(name)) {
            components.set(name, {
              type: 'library',
              name,
              version: String(version),
              purl: `pkg:npm/${encodeURIComponent(name)}@${encodeURIComponent(String(version).replace(/^[^0-9]*/, ''))}`,
            });
          }
        }
      }
    } catch {
      // ignore malformed package.json
    }
  }
  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.6',
    componentCount: components.size,
    sampleComponents: Array.from(components.values()).slice(0, 12),
  };
}

export function compileAwarenessTriadReport(targetPath = null) {
  const manifestPath = resolve(REPO_ROOT, 'architecture/self-model/SPATIAL-TOPOLOGY-MANIFEST.json');
  const dnaPath = resolve(REPO_ROOT, 'architecture/ORGANISM-DNA.json');
  const constPath = resolve(REPO_ROOT, 'packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json');
  const heartbeatPath = resolve(REPO_ROOT, 'scripts/os/os-heartbeat.mjs');

  const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : null;
  const commits = loadGitHistory(200);
  const fileLineMap = new Map();
  const structuralEdges = [];
  const clauseBindings = new Map();

  if (manifest && Array.isArray(manifest.folders)) {
    const knownPaths = new Set();
    for (const folder of manifest.folders) {
      for (const f of folder.files ?? []) {
        fileLineMap.set(f.path, Number(f.lines ?? 0));
        knownPaths.add(f.path);
        if (Array.isArray(f.constitutionClauses) && f.constitutionClauses.length > 0) {
          clauseBindings.set(f.path, f.constitutionClauses);
        }
      }
    }
    for (const folder of manifest.folders) {
      for (const f of folder.files ?? []) {
        for (const imp of f.imports ?? []) {
          const resolved = resolveImportPath(f.path, imp);
          if (!resolved) continue;
          const candidates = [resolved, `${resolved}.ts`, `${resolved}.tsx`, `${resolved}/index.ts`];
          const match = candidates.find((c) => knownPaths.has(c));
          if (match && match !== f.path) {
            structuralEdges.push({ from: f.path, to: match });
          }
        }
      }
    }
  }

  // Temporal Coupling (clean-room Tornhill algorithm, skip bulk commits > 40 files)
  const structuralSet = new Set(structuralEdges.flatMap((e) => [`${e.from}::${e.to}`, `${e.to}::${e.from}`]));
  const fileChurn = new Map();
  const pairCounts = new Map();
  const authorCounts = new Map();

  for (const c of commits) {
    const unique = Array.from(new Set(c.files)).sort();
    for (const f of unique) {
      fileChurn.set(f, (fileChurn.get(f) ?? 0) + 1);
      let aMap = authorCounts.get(f);
      if (!aMap) {
        aMap = new Map();
        authorCounts.set(f, aMap);
      }
      aMap.set(c.author, (aMap.get(c.author) ?? 0) + 1);
    }
    if (unique.length < 2 || unique.length > 40) continue;
    for (let i = 0; i < unique.length; i++) {
      for (let j = i + 1; j < unique.length; j++) {
        const key = `${unique[i]}::${unique[j]}`;
        const prev = pairCounts.get(key);
        if (prev) prev.count += 1;
        else pairCounts.set(key, { fileA: unique[i], fileB: unique[j], count: 1 });
      }
    }
  }

  const temporalCouplings = [];
  for (const p of pairCounts.values()) {
    if (p.count < 3) continue;
    const cA = fileChurn.get(p.fileA) ?? p.count;
    const cB = fileChurn.get(p.fileB) ?? p.count;
    const ratio = Math.round((p.count / Math.max(1, Math.min(cA, cB))) * 1000) / 1000;
    if (ratio < 0.4) continue;
    temporalCouplings.push({
      fileA: p.fileA,
      fileB: p.fileB,
      coChanges: p.count,
      couplingRatio: ratio,
      hiddenCoupling: !structuralSet.has(`${p.fileA}::${p.fileB}`),
    });
  }
  temporalCouplings.sort(
    (a, b) => Number(b.hiddenCoupling) - Number(a.hiddenCoupling) || b.coChanges - a.coChanges || b.couplingRatio - a.couplingRatio,
  );

  const hotspots = [];
  for (const [f, count] of fileChurn.entries()) {
    const lines = fileLineMap.get(f) ?? 0;
    if (lines <= 0) continue;
    const aMap = authorCounts.get(f) ?? new Map();
    const topShare = Math.round((Math.max(0, ...aMap.values()) / count) * 1000) / 1000;
    hotspots.push({
      path: f,
      lines,
      churnCommits: count,
      distinctAuthors: aMap.size,
      topAuthorShare: topShare,
      busFactorRisk: count >= 5 && topShare >= 0.85,
      hotspotScore: Math.round(count * Math.log2(Math.max(2, lines)) * 100) / 100,
    });
  }
  hotspots.sort((a, b) => b.hotspotScore - a.hotspotScore);

  // Layer Fitness Rules (Ford, Parsons & Kua)
  const layerViolations = [];
  for (const e of structuralEdges) {
    if (e.from.startsWith('packages/shared/') && e.to.startsWith('apps/')) {
      layerViolations.push({ ruleId: 'SHARED_NO_APP_IMPORT', from: e.from, to: e.to });
    } else if (e.from.startsWith('apps/web/') && e.to.startsWith('apps/server/')) {
      layerViolations.push({ ruleId: 'WEB_NO_SERVER_IMPORT', from: e.from, to: e.to });
    } else if (e.from.startsWith('apps/server/') && e.to.startsWith('apps/web/')) {
      layerViolations.push({ ruleId: 'SERVER_NO_WEB_IMPORT', from: e.from, to: e.to });
    } else if (e.from.startsWith('apps/server/src/core/') && e.to.startsWith('apps/server/src/modules/') && !e.from.includes('.spec.')) {
      layerViolations.push({ ruleId: 'CORE_NO_MODULE_IMPORT', from: e.from, to: e.to });
    }
  }

  // Optional K-Hop Blast Radius for a target file
  let blastRadius = null;
  if (targetPath) {
    const cleanTarget = targetPath.replace(/\\/g, '/').trim();
    const rev = new Map();
    for (const e of structuralEdges) {
      let l = rev.get(e.to);
      if (!l) {
        l = [];
        rev.set(e.to, l);
      }
      l.push(e.from);
    }
    const visited = new Set([cleanTarget]);
    const direct = [];
    const transitive = [];
    const q = [{ path: cleanTarget, hop: 0 }];
    while (q.length > 0) {
      const curr = q.shift();
      if (curr.hop >= 3) continue;
      for (const dep of rev.get(curr.path) ?? []) {
        if (visited.has(dep)) continue;
        visited.add(dep);
        if (curr.hop === 0) direct.push(dep);
        else transitive.push(dep);
        q.push({ path: dep, hop: curr.hop + 1 });
      }
    }
    const hiddenPeers = temporalCouplings
      .filter((p) => p.hiddenCoupling && (p.fileA === cleanTarget || p.fileB === cleanTarget))
      .map((p) => (p.fileA === cleanTarget ? p.fileB : p.fileA));
    const clauses = new Set();
    for (const p of [cleanTarget, ...direct, ...transitive, ...hiddenPeers]) {
      for (const cid of clauseBindings.get(p) ?? []) clauses.add(cid);
    }
    blastRadius = {
      target: cleanTarget,
      directDependents: direct.sort(),
      transitiveDependents: transitive.sort(),
      hiddenTemporalPeers: Array.from(new Set(hiddenPeers)).sort(),
      impactedConstitutionClauses: Array.from(clauses).sort(),
      totalImpactedFiles: direct.length + transitive.length + hiddenPeers.length,
    };
  }

  const nowMs = Date.now();
  const hlcWire = `${String(nowMs).padStart(15, '0')}-0000-keyflow-triad`;
  const traceId = sha256(`triad:${hlcWire}:${commits[0]?.sha ?? 'head'}`).slice(0, 32);
  const spanId = sha256(`span:${hlcWire}`).slice(0, 16);
  const sbom = buildCycloneDxSbomSummary();

  return {
    schema: 'keyflowos.awareness-triad.v1',
    generatedAt: new Date(nowMs).toISOString(),
    hlc: hlcWire,
    traceparent: `00-${traceId}-${spanId}-01`,
    scorecard: {
      selfAwarenessPct: existsSync(dnaPath) && existsSync(constPath) && sbom.componentCount > 0 ? 100 : 75,
      spatialAwarenessPct: manifest && structuralEdges.length > 0 ? 100 : 50,
      temporalAwarenessPct: commits.length > 0 && existsSync(heartbeatPath) ? 100 : 50,
    },
    sbom,
    spatial: {
      indexedFiles: fileLineMap.size,
      structuralEdges: structuralEdges.length,
      layerFitnessPassed: layerViolations.length === 0,
      layerViolations: layerViolations.slice(0, 20),
      blastRadius,
    },
    temporal: {
      commitsAnalyzed: commits.length,
      temporalCouplingsFound: temporalCouplings.length,
      hiddenTemporalCouplings: temporalCouplings.filter((p) => p.hiddenCoupling).slice(0, 15),
      topHotspots: hotspots.slice(0, 15),
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === __filename) {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const targetIdx = args.indexOf('--target');
  const targetPath = targetIdx >= 0 ? args[targetIdx + 1] : null;
  const report = compileAwarenessTriadReport(targetPath);
  if (asJson) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    console.log(
      `KEYFLOWOS Awareness Triad | HLC=${report.hlc} | traceparent=${report.traceparent}`,
    );
    console.log(
      `Scores: Self=${report.scorecard.selfAwarenessPct}% · Spatial=${report.scorecard.spatialAwarenessPct}% · Temporal=${report.scorecard.temporalAwarenessPct}%`,
    );
    console.log(
      `SBOM: CycloneDX ${report.sbom.specVersion} (${report.sbom.componentCount} packages) | Spatial: ${report.spatial.indexedFiles} files, ${report.spatial.structuralEdges} edges, layerViolations=${report.spatial.layerViolations.length}`,
    );
    console.log(
      `Temporal: ${report.temporal.commitsAnalyzed} commits, ${report.temporal.temporalCouplingsFound} couplings (${report.temporal.hiddenTemporalCouplings.length} hidden top), top hotspot=${report.temporal.topHotspots[0]?.path ?? 'none'} (score ${report.temporal.topHotspots[0]?.hotspotScore ?? 0})`,
    );
  }
}
