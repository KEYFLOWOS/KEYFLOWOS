// ARCH-DAG-02 / ARCH-GRAPH-03 (LC-D56): Pure Node.js stdlib NestJS module graph
// analyzer, Tarjan Strongly Connected Components (SCC) solver, forwardRef counter,
// and O(V+E) reverse-dependency blast-radius engine. Zero third-party dependencies (D-403).

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, posix, relative, resolve, sep } from 'node:path';

const IMPORT_RE =
  /(?:^|[\s;])(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]|(?:^|[^\w$])require\s*\(\s*['"]([^'"]+)['"]\s*\)/gm;
const FORWARD_REF_RE = /\bforwardRef\s*\(/g;

function toPosix(p) {
  return p.split(sep).join(posix.sep);
}

export function isNonTestTsFile(relPath) {
  const norm = toPosix(relPath);
  if (!norm.endsWith('.ts') || norm.endsWith('.d.ts')) return false;
  if (norm.includes('/__tests__/') || norm.startsWith('__tests__/')) return false;
  if (norm.endsWith('.spec.ts') || norm.endsWith('.test.ts')) return false;
  return true;
}

function stripCommentsForScan(src) {
  // Lightweight comment stripper preserving strings/newlines so commented-out imports
  // or forwardRef examples are never miscounted.
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      out += ch;
      i++;
      while (i < n) {
        const c = src[i];
        out += c;
        if (c === '\\') {
          i++;
          if (i < n) out += src[i];
          i++;
          continue;
        }
        if (c === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function walkNonTestTsFiles(rootDir, currentDir = rootDir, acc = []) {
  if (!existsSync(currentDir)) return acc;
  const entries = readdirSync(currentDir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  for (const entry of entries) {
    const full = join(currentDir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules' || entry.name === 'dist') {
        continue;
      }
      walkNonTestTsFiles(rootDir, full, acc);
    } else if (entry.isFile()) {
      const rel = toPosix(relative(rootDir, full));
      if (isNonTestTsFile(rel)) acc.push(full);
    }
  }
  return acc;
}

function resolveRelativeTsTarget(fromFile, specifier) {
  const base = resolve(dirname(fromFile), specifier);
  const candidates = extname(base)
    ? [base]
    : [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')];
  for (const c of candidates) {
    if (existsSync(c) && statSync(c).isFile()) return c;
  }
  return base;
}

function moduleOf(modulesRoot, absFile) {
  const rel = toPosix(relative(modulesRoot, absFile));
  if (rel.startsWith('..') || rel === '') return null;
  const parts = rel.split('/');
  return parts.length >= 2 ? parts[0] : null;
}

/**
 * Compute Tarjan's Strongly Connected Components over a directed adjacency map.
 * Returns SCCs sorted deterministically (largest first, then lexicographically).
 */
export function computeTarjanSccs(adjacency) {
  const nodes = Object.keys(adjacency).sort();
  let index = 0;
  const indices = new Map();
  const lowlink = new Map();
  const stack = [];
  const onStack = new Set();
  const sccs = [];

  function strongConnect(v) {
    indices.set(v, index);
    lowlink.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);

    const neighbors = [...(adjacency[v] ?? [])].sort();
    for (const w of neighbors) {
      if (!Object.prototype.hasOwnProperty.call(adjacency, w)) continue;
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v), lowlink.get(w)));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v), indices.get(w)));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const comp = [];
      while (true) {
        const w = stack.pop();
        onStack.delete(w);
        comp.push(w);
        if (w === v) break;
      }
      comp.sort();
      sccs.push(comp);
    }
  }

  for (const v of nodes) {
    if (!indices.has(v)) strongConnect(v);
  }

  sccs.sort((a, b) => b.length - a.length || a[0].localeCompare(b[0]));
  return sccs;
}

/**
 * Summarize a directed module adjacency map into structural metrics.
 */
export function summarizeModuleAdjacency(adjacency, extra = {}) {
  const modules = Object.keys(adjacency).sort();
  const normalized = {};
  for (const m of modules) {
    normalized[m] = [...new Set(adjacency[m] ?? [])].filter((t) => t !== m).sort();
  }

  const sccs = computeTarjanSccs(normalized);
  const cyclicSccs = sccs.filter((c) => c.length > 1);
  const maxSccSize = cyclicSccs.length > 0 ? cyclicSccs[0].length : 0;
  const cyclicModuleCount = cyclicSccs.reduce((sum, c) => sum + c.length, 0);

  const bidirectionalPairs = [];
  const edgeSets = new Map(modules.map((m) => [m, new Set(normalized[m])]));
  for (let i = 0; i < modules.length; i++) {
    for (let j = i + 1; j < modules.length; j++) {
      const a = modules[i];
      const b = modules[j];
      if (edgeSets.get(a).has(b) && edgeSets.get(b).has(a)) {
        bidirectionalPairs.push([a, b]);
      }
    }
  }

  const reverseAdjacency = Object.fromEntries(modules.map((m) => [m, []]));
  let totalModuleEdges = 0;
  for (const src of modules) {
    for (const dst of normalized[src]) {
      totalModuleEdges++;
      if (!reverseAdjacency[dst]) reverseAdjacency[dst] = [];
      reverseAdjacency[dst].push(src);
    }
  }
  for (const m of Object.keys(reverseAdjacency)) {
    reverseAdjacency[m].sort();
  }

  // Lakos Cumulative Component Dependency (CCD) & Normalized CCD (NCCD)
  // Reference: John Lakos, Large-Scale C++ Software Design.
  const ccdTreeCache = new Map([[0, 0], [1, 1]]);
  function balancedBinaryTreeCcd(n) {
    if (ccdTreeCache.has(n)) return ccdTreeCache.get(n);
    const left = Math.floor((n - 1) / 2);
    const right = n - 1 - left;
    const val = n + balancedBinaryTreeCcd(left) + balancedBinaryTreeCcd(right);
    ccdTreeCache.set(n, val);
    return val;
  }

  let lakosCcd = 0;
  for (const start of modules) {
    const visited = new Set([start]);
    const queue = [start];
    while (queue.length > 0) {
      const cur = queue.shift();
      for (const next of normalized[cur] ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    lakosCcd += visited.size;
  }
  const treeCcd = balancedBinaryTreeCcd(modules.length);
  const lakosNccd = treeCcd > 0 ? Number((lakosCcd / treeCcd).toFixed(4)) : 0;

  // Cycle-Edge Circularity Index (CDFD / Tarjan cycle-edge fraction,
  // Royal Society Open Science Apr 2026): fraction of inter-module edges whose
  // endpoints lie in the same SCC (0.0 iff acyclic DAG, 1.0 iff all edges cyclic).
  const sccIdByModule = new Map();
  sccs.forEach((comp, idx) => {
    for (const m of comp) sccIdByModule.set(m, idx);
  });
  let cyclicEdgeCount = 0;
  for (const src of modules) {
    const srcScc = sccIdByModule.get(src);
    for (const dst of normalized[src]) {
      if (sccIdByModule.get(dst) === srcScc) {
        cyclicEdgeCount++;
      }
    }
  }
  const circularityIndex =
    totalModuleEdges > 0 ? Number((cyclicEdgeCount / totalModuleEdges).toFixed(4)) : 0;

  return {
    moduleCount: modules.length,
    totalModuleEdges,
    maxSccSize,
    cyclicModuleCount,
    cyclicSccCount: cyclicSccs.length,
    cyclicSccs,
    bidirectionalPairCount: bidirectionalPairs.length,
    bidirectionalPairs,
    lakosCcd,
    lakosNccd,
    cyclicEdgeCount,
    circularityIndex,
    adjacency: normalized,
    reverseAdjacency,
    ...extra,
  };
}

/**
 * Scan a NestJS modules directory (default: apps/server/src/modules) and return
 * the complete deterministic module graph + Tarjan SCC + forwardRef telemetry.
 */
export function scanNestModulesGraph(repoRoot, modulesRelDir = 'apps/server/src/modules') {
  const modulesRoot = resolve(repoRoot, modulesRelDir);
  if (!existsSync(modulesRoot)) {
    throw new Error(`Modules directory not found: ${modulesRoot}`);
  }

  const moduleDirs = readdirSync(modulesRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const adjacency = Object.fromEntries(moduleDirs.map((m) => [m, new Set()]));
  const fileCounts = Object.fromEntries(moduleDirs.map((m) => [m, 0]));
  const forwardRefsByModule = Object.fromEntries(moduleDirs.map((m) => [m, 0]));
  const pairFileEdgeCounts = new Map();
  let totalFiles = 0;
  let totalCrossModuleFileEdges = 0;
  let forwardRefCount = 0;
  let forwardRefFileCount = 0;

  const files = walkNonTestTsFiles(modulesRoot);
  for (const absFile of files) {
    const srcMod = moduleOf(modulesRoot, absFile);
    if (!srcMod) continue;
    if (!adjacency[srcMod]) {
      adjacency[srcMod] = new Set();
      fileCounts[srcMod] = 0;
      forwardRefsByModule[srcMod] = 0;
    }
    fileCounts[srcMod]++;
    totalFiles++;

    const raw = readFileSync(absFile, 'utf8');
    const cleaned = stripCommentsForScan(raw);

    const frefs = cleaned.match(FORWARD_REF_RE);
    if (frefs && frefs.length > 0) {
      forwardRefCount += frefs.length;
      forwardRefFileCount++;
      forwardRefsByModule[srcMod] += frefs.length;
    }

    IMPORT_RE.lastIndex = 0;
    let match;
    while ((match = IMPORT_RE.exec(cleaned)) !== null) {
      const spec = match[1] ?? match[2];
      if (!spec || !spec.startsWith('.')) continue;
      const targetAbs = resolveRelativeTsTarget(absFile, spec);
      const dstMod = moduleOf(modulesRoot, targetAbs);
      if (!dstMod || dstMod === srcMod) continue;
      if (!adjacency[dstMod]) {
        adjacency[dstMod] = new Set();
        fileCounts[dstMod] = 0;
        forwardRefsByModule[dstMod] = 0;
      }
      adjacency[srcMod].add(dstMod);
      totalCrossModuleFileEdges++;
      const pairKey = `${srcMod}->${dstMod}`;
      pairFileEdgeCounts.set(pairKey, (pairFileEdgeCounts.get(pairKey) ?? 0) + 1);
    }
  }

  const summary = summarizeModuleAdjacency(adjacency, {
    modulesDir: toPosix(modulesRelDir),
    totalFiles,
    totalCrossModuleFileEdges,
    forwardRefCount,
    forwardRefFileCount,
    fileCounts,
    forwardRefsByModule,
  });

  const hubs = Object.keys(summary.adjacency)
    .map((mod) => ({
      module: mod,
      files: fileCounts[mod] ?? 0,
      inModules: summary.reverseAdjacency[mod]?.length ?? 0,
      outModules: summary.adjacency[mod]?.length ?? 0,
      totalDegree:
        (summary.reverseAdjacency[mod]?.length ?? 0) + (summary.adjacency[mod]?.length ?? 0),
      forwardRefs: forwardRefsByModule[mod] ?? 0,
    }))
    .sort((a, b) => b.totalDegree - a.totalDegree || a.module.localeCompare(b.module));

  const topBidirectional = summary.bidirectionalPairs
    .map(([a, b]) => {
      const fwd = pairFileEdgeCounts.get(`${a}->${b}`) ?? 0;
      const rev = pairFileEdgeCounts.get(`${b}->${a}`) ?? 0;
      return { a, b, fwdFileEdges: fwd, revFileEdges: rev, totalFileEdges: fwd + rev };
    })
    .sort((x, y) => y.totalFileEdges - x.totalFileEdges || x.a.localeCompare(y.a));

  return {
    schema: 'keyflowos.system-graph.v1',
    ...summary,
    hubs,
    topBidirectional,
  };
}

/**
 * Compute O(V+E) reverse-dependency blast radius for a module name or file path.
 */
export function computeBlastRadius(graph, target) {
  let mod = target.trim();
  const norm = toPosix(mod);
  const marker = `${toPosix(graph.modulesDir ?? 'apps/server/src/modules')}/`;
  const idx = norm.indexOf(marker);
  if (idx !== -1) {
    mod = norm.slice(idx + marker.length).split('/')[0];
  } else if (norm.includes('/')) {
    mod = norm.split('/')[0];
  }

  if (!Object.prototype.hasOwnProperty.call(graph.adjacency, mod)) {
    throw new Error(`Unknown module "${target}" (resolved "${mod}")`);
  }

  const directDependents = [...(graph.reverseAdjacency[mod] ?? [])].sort();
  const directDependencies = [...(graph.adjacency[mod] ?? [])].sort();

  const visited = new Set([mod]);
  const queue = [...directDependents];
  for (const d of directDependents) visited.add(d);
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const next of graph.reverseAdjacency[cur] ?? []) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  visited.delete(mod);
  const transitiveDependents = [...visited].sort();

  const scc = graph.cyclicSccs.find((comp) => comp.includes(mod)) ?? null;

  return {
    target,
    module: mod,
    inCycle: scc !== null,
    sccSize: scc ? scc.length : 1,
    forwardRefs: graph.forwardRefsByModule?.[mod] ?? 0,
    directDependencies,
    directDependents,
    transitiveDependentCount: transitiveDependents.length,
    transitiveDependents,
  };
}
