#!/usr/bin/env node
/**
 * SYNTH-01 (KEY-GENESIS-001) — Hard, Repeatable Pre-Build Context & Constitution
 * Synthesis Engine.
 *
 * Joins the compiled Spatial Topology Manifest, 529-clause Constitution Evidence
 * Registry, CCA Specialist Engines Registry, Living Memory Graph, and optional
 * live open-PR lock map into ONE deterministic, SHA-256-anchored build dossier.
 *
 * Any agent or human running this CLI on the same commit + target gets the exact
 * same grounded synthesis — eliminating ad-hoc chat-memory drift.
 *
 * Usage:
 *   node scripts/architecture/synthesize-context.mjs <module|path|topic>
 *   node scripts/architecture/synthesize-context.mjs crm --json
 *   node scripts/architecture/synthesize-context.mjs commerce --locks /tmp/open_pr_files.json
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '../..');

function readJsonSafe(absPath) {
  if (!existsSync(absPath)) return null;
  try {
    return JSON.parse(readFileSync(absPath, 'utf8'));
  } catch {
    return null;
  }
}

export function buildPreBuildSynthesisDossier(target, options = {}) {
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const manifestPath = resolve(
    repoRoot,
    'packages/shared/self-model/SPATIAL-TOPOLOGY-MANIFEST.json',
  );
  const manifest = readJsonSafe(manifestPath);
  if (!manifest) {
    throw new Error(
      `Missing ${manifestPath}. Run: node scripts/architecture/compile-spatial-topology.mjs`,
    );
  }

  const trimmed = String(target ?? '').trim();
  if (!trimmed) {
    throw new Error('Target module, path, or topic is required');
  }
  const lower = trimmed.toLowerCase();

  // Resolve NestJS module (exact match or path prefix or fuzzy hit)
  let mod = manifest.modules.find((m) => m.name === trimmed) ?? null;
  if (!mod) {
    const m = trimmed.match(/apps\/server\/src\/modules\/([^/]+)/);
    if (m) mod = manifest.modules.find((x) => x.name === m[1]) ?? null;
  }
  if (!mod) {
    mod = manifest.modules.find((m) => m.name.toLowerCase().includes(lower)) ?? null;
  }

  // Collect files
  const files = [];
  for (const folder of manifest.folders) {
    for (const file of folder.files) {
      const inMod = mod && file.path.startsWith(`${mod.sourcePath}/`);
      const matchesName = file.path.toLowerCase().includes(lower);
      if (inMod || matchesName) {
        files.push(file);
      }
    }
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  const selectedFiles = files.slice(0, 60);

  // Compute transitive blast radius for resolved module
  let blastRadius = null;
  if (mod) {
    const byName = new Map(manifest.modules.map((m) => [m.name, m]));
    const visited = new Set([mod.name]);
    const queue = [...mod.dependents];
    for (const d of mod.dependents) visited.add(d);
    while (queue.length > 0) {
      const cur = queue.shift();
      const node = byName.get(cur);
      if (!node) continue;
      for (const next of node.dependents) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    visited.delete(mod.name);
    blastRadius = {
      module: mod.name,
      inCycle: mod.inCycle,
      sccSize: mod.sccSize,
      forwardRefs: mod.forwardRefs,
      directDependencies: mod.dependencies,
      directDependents: mod.dependents,
      transitiveDependents: Array.from(visited).sort(),
    };
  }

  // Tools, Connectors, Engines, Routes, Prisma Models
  const tools = manifest.keyTools.filter(
    (t) =>
      (mod && t.targetModule === mod.name) ||
      t.name.toLowerCase().includes(lower),
  );
  const connectors = manifest.connectors.filter(
    (c) =>
      (mod && c.targetModule === mod.name) ||
      c.key.toLowerCase().includes(lower) ||
      c.name.toLowerCase().includes(lower),
  );
  const engines = manifest.engines.filter(
    (e) =>
      e.name.toLowerCase().includes(lower) ||
      e.engineId.toLowerCase() === lower ||
      (mod && e.codePaths.some((p) => p.includes(`/${mod.name}/`))),
  );
  const routes = manifest.webRoutes.filter(
    (r) =>
      r.route.toLowerCase().includes(lower) ||
      (mod && r.route.toLowerCase().includes(`/${mod.name.toLowerCase()}`)),
  );
  const prismaModels = manifest.prismaModels.filter(
    (p) =>
      p.name.toLowerCase().includes(lower) ||
      (mod && p.name.toLowerCase().includes(mod.name.replace(/-/g, '').toLowerCase())),
  );

  // Join 529-clause Constitution Registry
  const constitutionReg = readJsonSafe(
    resolve(repoRoot, 'packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json'),
  );
  const allClauses = Array.isArray(constitutionReg?.clauses)
    ? constitutionReg.clauses
    : Array.isArray(constitutionReg?.entries)
      ? constitutionReg.entries
      : [];
  const filePathSet = new Set(selectedFiles.map((f) => f.path));
  const matchedClauses = allClauses
    .filter((c) => {
      const refs = [
        ...(Array.isArray(c.productionFiles) ? c.productionFiles : []),
        ...(Array.isArray(c.proofSpecFiles) ? c.proofSpecFiles : []),
      ];
      return refs.some((p) => filePathSet.has(String(p).replace(/^\.\//, '')));
    })
    .map((c) => ({
      ruleId: c.ruleId,
      status: c.status,
      mechanism: c.mechanism ?? null,
      proofSpecFiles: c.proofSpecFiles ?? [],
    }))
    .sort((a, b) => String(a.ruleId).localeCompare(String(b.ruleId)));

  // Optional open-PR overlap check
  const prLocks = {};
  if (options.locksPath && existsSync(options.locksPath)) {
    const lockJson = readJsonSafe(options.locksPath);
    const lockedFiles = lockJson?.lockedFiles ?? {};
    for (const f of selectedFiles) {
      if (Array.isArray(lockedFiles[f.path]) && lockedFiles[f.path].length > 0) {
        prLocks[f.path] = lockedFiles[f.path];
      }
    }
  }

  const dossierCore = {
    schema: 'keyflowos.prebuild-synthesis.v1',
    target: trimmed,
    manifestHash: manifest.contentHash,
    headCommitSha: manifest.temporal?.headCommitSha ?? 'unknown',
    resolvedModule: mod?.name ?? null,
    blastRadius,
    counts: {
      files: selectedFiles.length,
      tools: tools.length,
      connectors: connectors.length,
      engines: engines.length,
      routes: routes.length,
      prismaModels: prismaModels.length,
      constitutionClauses: matchedClauses.length,
      lockedFilesByOpenPrs: Object.keys(prLocks).length,
    },
    files: selectedFiles.map((f) => ({
      path: f.path,
      role: f.role,
      lines: f.lines,
      symbols: (f.symbols ?? []).map((s) => `${s.kind}:${s.name}@L${s.line}`),
      constitutionClauses: f.constitutionClauses ?? [],
    })),
    tools: tools.map((t) => ({ name: t.name, effectClass: t.effectClass, riskTier: t.riskTier })),
    connectors: connectors.map((c) => ({ key: c.key, kind: c.kind, authType: c.authType })),
    engines: engines.map((e) => ({ ccaId: e.ccaId, engineId: e.engineId, name: e.name, status: e.status })),
    routes: routes.map((r) => r.route),
    prismaModels: prismaModels.map((p) => ({ name: p.name, hasBusinessId: p.hasBusinessId })),
    constitutionClauses: matchedClauses,
    openPrLocks: prLocks,
  };

  const synthesisHash = createHash('sha256')
    .update(JSON.stringify(dossierCore), 'utf8')
    .digest('hex');

  return { ...dossierCore, synthesisHash };
}

function main() {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const locksIdx = args.indexOf('--locks');
  const locksPath = locksIdx !== -1 ? args[locksIdx + 1] : null;
  const target = args.find((a, i) => !a.startsWith('--') && (locksIdx === -1 || i !== locksIdx + 1));

  if (!target) {
    console.error('Usage: node scripts/architecture/synthesize-context.mjs <module|path|topic> [--json] [--locks <path>]');
    process.exit(1);
  }

  const dossier = buildPreBuildSynthesisDossier(target, { locksPath });
  if (asJson) {
    console.log(JSON.stringify(dossier, null, 2));
    return;
  }

  console.log(`=== SYNTH-01 PRE-BUILD CONTEXT DOSSIER: "${dossier.target}" ===`);
  console.log(`Manifest SHA-256 : ${dossier.manifestHash.slice(0, 12)} (HEAD ${dossier.headCommitSha})`);
  console.log(`Synthesis SHA-256: ${dossier.synthesisHash.slice(0, 12)}`);
  console.log(`Resolved Module  : ${dossier.resolvedModule ?? '(cross-cutting / topic)'}`);
  if (dossier.blastRadius) {
    console.log(
      `Blast Radius     : ${dossier.blastRadius.directDependencies.length} deps, ${dossier.blastRadius.directDependents.length} direct dependents, ${dossier.blastRadius.transitiveDependents.length} transitive dependents (inCycle=${dossier.blastRadius.inCycle})`,
    );
  }
  console.log(
    `Inventory        : ${dossier.counts.files} files · ${dossier.counts.tools} tools · ${dossier.counts.connectors} connectors · ${dossier.counts.engines} engines · ${dossier.counts.routes} UI routes · ${dossier.counts.prismaModels} Prisma models · ${dossier.counts.constitutionClauses} constitutional clauses · ${dossier.counts.lockedFilesByOpenPrs} PR-locked files`,
  );
  if (dossier.constitutionClauses.length > 0) {
    console.log(
      `Bound Clauses    : ${dossier.constitutionClauses.slice(0, 15).map((c) => `${c.ruleId}(${c.status})`).join(', ')}`,
    );
  }
  if (Object.keys(dossier.openPrLocks).length > 0) {
    console.log('Open PR Locks    :');
    for (const [p, prs] of Object.entries(dossier.openPrLocks)) {
      console.log(`  ! ${p} -> PRs ${JSON.stringify(prs)}`);
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === __filename) {
  main();
}
