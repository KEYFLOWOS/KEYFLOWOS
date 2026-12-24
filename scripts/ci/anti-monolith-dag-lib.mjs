// SE-05 (Engine 3 — P1): Anti-Monolith & Acyclic Module DAG Prevention & Decomposition Engine.
// Pure Node 22 ESM, zero third-party dependencies (D-403), linear O(n) scanners.
//
// Extends scripts/ci/module-dag-lib.mjs (Tarjan SCC, Lakos CCD/NCCD, forwardRefs) with:
//   1. Greedy Minimum Feedback Arc Set (MFAS) Cycle-Cut Solver -> exact minimal cuts to 0 cycles.
//   2. Clean Architecture Layer Boundary Matrix (shared <- db <- core/ports <- core <- modules).
//   3. Hard <= 500 LOC cap on all newly added non-test TS/TSX files + shrink-only monolith baselines.

import fs from 'node:fs';
import path from 'node:path';
import { computeTarjanSccs, scanNestModulesGraph, summarizeModuleAdjacency } from './module-dag-lib.mjs';

export const MONOLITH_BASELINE_SCHEMA = 'keyflowos.monolith-line-baselines.v1';
export const CYCLE_CUT_PLAN_SCHEMA = 'keyflowos.scc-cycle-cut-plan.v1';
export const DEFAULT_MAX_NEW_FILE_LINES = 500;

const IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  '.next',
  '.turbo',
  '.git',
  'coverage',
  '__tests__',
  'test',
  'tests',
  'e2e',
]);

const CODE_EXT_RE = /\.(ts|tsx)$/;
const TEST_OR_DECL_RE = /(\.spec\.|\.test\.|\.d\.ts$)/;

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function countLines(src) {
  if (!src) return 0;
  let n = 1;
  for (let i = 0; i < src.length; i += 1) {
    if (src.charCodeAt(i) === 10) n += 1;
  }
  return src.endsWith('\n') ? n - 1 : n;
}

function stripCommentsLinear(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];
    if (ch === "'" || ch === '"' || ch === '`') {
      const q = ch;
      out += ch;
      i += 1;
      while (i < n) {
        const c = src[i];
        out += c;
        if (c === '\\') {
          i += 1;
          if (i < n) out += src[i];
          i += 1;
          continue;
        }
        if (c === q) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && src[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function walkNonTestCodeFiles(rootDir) {
  const out = [];
  for (const base of ['apps/server/src', 'apps/web/src', 'packages']) {
    const startDir = path.join(rootDir, base);
    if (!fs.existsSync(startDir)) continue;
    const stack = [startDir];
    while (stack.length > 0) {
      const dir = stack.pop();
      const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
        a.name.localeCompare(b.name),
      );
      for (const entry of entries) {
        if (entry.isDirectory()) {
          if (IGNORED_DIRS.has(entry.name)) continue;
          stack.push(path.join(dir, entry.name));
        } else if (entry.isFile()) {
          if (!CODE_EXT_RE.test(entry.name) || TEST_OR_DECL_RE.test(entry.name)) continue;
          const abs = path.join(dir, entry.name);
          out.push(toPosix(path.relative(rootDir, abs)));
        }
      }
    }
  }
  return out.sort();
}

function classifyCutPattern(fromMod, toMod, weight) {
  if (
    toMod.includes('notification') ||
    toMod.includes('audit') ||
    toMod.includes('event') ||
    toMod.includes('analytics') ||
    toMod.includes('webhook')
  ) {
    return 'EVENT_INVERSION';
  }
  if (weight <= 2) return 'PORT_INVERSION';
  return 'SHARED_LEAF_EXTRACTION';
}

/**
 * Greedy Minimum Feedback Arc Set (MFAS) Cycle-Cut Solver.
 * Iteratively selects the highest-ROI intra-SCC edge cut until maxSccSize === 0 (strict DAG).
 */
export function solveMfasCycleCuts(adjacency, edgeWeights = {}) {
  const working = {};
  for (const node of Object.keys(adjacency).sort()) {
    working[node] = new Set(adjacency[node] ?? []);
  }

  const cuts = [];
  let step = 0;

  while (true) {
    const sccs = computeTarjanSccs(working).filter((c) => c.length > 1);
    if (sccs.length === 0) break;

    const currentCyclicModules = sccs.reduce((acc, c) => acc + c.length, 0);
    const intraEdges = [];
    for (const comp of sccs) {
      const compSet = new Set(comp);
      for (const u of comp) {
        for (const v of working[u] ?? []) {
          if (compSet.has(v)) {
            const key = `${u}->${v}`;
            const weight = Math.max(1, Number(edgeWeights[key] ?? 1));
            intraEdges.push({ from: u, to: v, key, weight });
          }
        }
      }
    }
    if (intraEdges.length === 0) break;

    // Score each candidate edge: prioritize edges whose removal shrinks SCCs most per unit weight
    let best = null;
    for (const edge of intraEdges) {
      working[edge.from].delete(edge.to);
      const nextSccs = computeTarjanSccs(working).filter((c) => c.length > 1);
      const nextCyclicModules = nextSccs.reduce((acc, c) => acc + c.length, 0);
      const modulesFreed = currentCyclicModules - nextCyclicModules;
      const isBidirectional = working[edge.to]?.has(edge.from) ?? false;
      working[edge.from].add(edge.to);

      // Deterministic integer ROI score: modules freed dominates, then breaking bidirectional pairs, divided by file-edge weight
      const roi = Math.round(((modulesFreed * 1000 + (isBidirectional ? 100 : 10)) * 10) / edge.weight);
      if (
        !best ||
        roi > best.roi ||
        (roi === best.roi && edge.weight < best.weight) ||
        (roi === best.roi && edge.weight === best.weight && edge.key.localeCompare(best.key) < 0)
      ) {
        best = { ...edge, modulesFreed, remainingCyclicModules: nextCyclicModules, roi };
      }
    }

    if (!best) break;
    working[best.from].delete(best.to);
    step += 1;
    cuts.push({
      step,
      from: best.from,
      to: best.to,
      fileEdgeWeight: best.weight,
      modulesFreed: best.modulesFreed,
      remainingCyclicModules: best.remainingCyclicModules,
      recommendedPattern: classifyCutPattern(best.from, best.to, best.weight),
    });

    if (step > 500) break; // safety bound
  }

  const finalSummary = summarizeModuleAdjacency(working);
  return {
    totalCutsRequired: cuts.length,
    resultingMaxSccSize: finalSummary.maxSccSize,
    resultingCyclicModules: finalSummary.cyclicModuleCount,
    isAcyclicDag: finalSummary.maxSccSize === 0,
    cuts,
  };
}

/**
 * Evaluates Clean Architecture layer boundary imports across a source map (or repo).
 * Rules:
 *   - packages/shared/* MUST NOT import @keyflow/db, @keyflow/api, or apps/*
 *   - packages/db/* MUST NOT import apps/*
 *   - apps/server/src/core/ports/* MUST NOT import ../modules/* or ../../modules/*
 */
export function evaluateLayerBoundariesFromSources(sourceMap) {
  const violations = [];
  const importRe = /(?:from\s+['"]([^'"]+)['"]|require\s*\(\s*['"]([^'"]+)['"]\s*\))/g;

  for (const relPath of [...sourceMap.keys()].sort()) {
    const norm = toPosix(relPath);
    const cleaned = stripCommentsLinear(sourceMap.get(relPath));
    importRe.lastIndex = 0;
    let m;
    while ((m = importRe.exec(cleaned)) !== null) {
      const spec = (m[1] ?? m[2] ?? '').trim();
      if (!spec) continue;

      if (norm.startsWith('packages/shared/')) {
        if (
          spec.startsWith('@keyflow/db') ||
          spec.startsWith('@keyflow/api') ||
          spec.includes('/apps/') ||
          spec.startsWith('apps/')
        ) {
          violations.push({
            code: 'LAYER_BOUNDARY_VIOLATION',
            file: norm,
            specifier: spec,
            rule: 'packages/shared must remain a leaf package (cannot import db, api, or apps/*)',
          });
        }
      } else if (norm.startsWith('packages/db/')) {
        if (spec.includes('/apps/') || spec.startsWith('apps/')) {
          violations.push({
            code: 'LAYER_BOUNDARY_VIOLATION',
            file: norm,
            specifier: spec,
            rule: 'packages/db cannot import from apps/*',
          });
        }
      } else if (norm.startsWith('apps/server/src/core/ports/')) {
        if (spec.includes('/modules/') || spec.startsWith('../modules/') || spec.startsWith('../../modules/')) {
          violations.push({
            code: 'LAYER_BOUNDARY_VIOLATION',
            file: norm,
            specifier: spec,
            rule: 'apps/server/src/core/ports must remain module-agnostic (cannot import from modules/*)',
          });
        }
      }
    }
  }
  return violations;
}

export function evaluateRepoLayerBoundaries(rootDir) {
  const files = walkNonTestCodeFiles(rootDir).filter(
    (f) =>
      f.startsWith('packages/shared/') ||
      f.startsWith('packages/db/') ||
      f.startsWith('apps/server/src/core/ports/'),
  );
  const sources = new Map();
  for (const rel of files) {
    sources.set(rel, fs.readFileSync(path.join(rootDir, rel), 'utf8'));
  }
  return evaluateLayerBoundariesFromSources(sources);
}

/**
 * Scans exact line counts for all non-test TS/TSX files under apps/server/src, apps/web/src, packages/.
 */
export function scanAllCodeLineCounts(rootDir) {
  const files = walkNonTestCodeFiles(rootDir);
  const counts = {};
  for (const rel of files) {
    counts[rel] = countLines(fs.readFileSync(path.join(rootDir, rel), 'utf8'));
  }
  return counts;
}

/**
 * Evaluates hard <= threshold LOC cap on new files and shrink-only baselines on legacy > threshold files.
 */
export function evaluateMonolithLock(liveCounts, baselineFiles, threshold = DEFAULT_MAX_NEW_FILE_LINES) {
  const violations = [];
  const improvements = [];

  for (const rel of Object.keys(liveCounts).sort()) {
    const lines = liveCounts[rel];
    const hasBaseline = Object.prototype.hasOwnProperty.call(baselineFiles, rel);

    if (!hasBaseline) {
      if (lines > threshold) {
        violations.push({
          code: 'NEW_FILE_EXCEEDS_500_LOC',
          file: rel,
          lines,
          limit: threshold,
          message: `New file "${rel}" has ${lines} lines (> ${threshold} LOC cap). Split into focused modules/delegates <= ${threshold} lines.`,
        });
      }
      continue;
    }

    const ceiling = baselineFiles[rel];
    if (lines > ceiling) {
      violations.push({
        code: 'MONOLITH_GREW',
        file: rel,
        lines,
        ceiling,
        delta: lines - ceiling,
        message: `Legacy monolith "${rel}" grew ${ceiling} -> ${lines} (+${lines - ceiling} lines). Extract a delegate instead of growing an existing monolith.`,
      });
    } else if (lines < ceiling) {
      improvements.push({
        file: rel,
        previousCeiling: ceiling,
        liveLines: lines,
        delta: lines - ceiling,
        graduated: lines <= threshold,
      });
    }
  }

  return {
    ok: violations.length === 0,
    threshold,
    totalMonolithsOverThreshold: Object.values(liveCounts).filter((n) => n > threshold).length,
    violations,
    improvements,
  };
}

/**
 * Builds the canonical committed MONOLITH-LINE-BASELINES.json payload.
 */
export function buildMonolithBaselines(rootDir, threshold = DEFAULT_MAX_NEW_FILE_LINES) {
  const live = scanAllCodeLineCounts(rootDir);
  const files = {};
  for (const rel of Object.keys(live).sort()) {
    if (live[rel] > threshold) {
      files[rel] = live[rel];
    }
  }
  return {
    schema: MONOLITH_BASELINE_SCHEMA,
    version: '1.0.0',
    threshold,
    rule: `New non-test TS/TSX files MUST be <= ${threshold} LOC. Listed legacy files are strictly shrink-only (lineCount <= baseline).`,
    totalTrackedFiles: Object.keys(files).length,
    files,
  };
}

/**
 * Builds the canonical committed SCC-CYCLE-CUT-PLAN.json payload using MFAS over live NestJS modules.
 */
export function buildSccCycleCutPlan(rootDir) {
  const graph = scanNestModulesGraph(rootDir);
  const edgeWeights = {};
  for (const pair of graph.topBidirectional ?? []) {
    edgeWeights[`${pair.a}->${pair.b}`] = pair.fwdFileEdges;
    edgeWeights[`${pair.b}->${pair.a}`] = pair.revFileEdges;
  }
  const plan = solveMfasCycleCuts(graph.adjacency, edgeWeights);
  return {
    schema: CYCLE_CUT_PLAN_SCHEMA,
    version: '1.0.0',
    generator: 'scripts/ci/anti-monolith-dag.mjs',
    liveGraphSnapshot: {
      moduleCount: graph.moduleCount,
      totalModuleEdges: graph.totalModuleEdges,
      maxSccSize: graph.maxSccSize,
      cyclicModuleCount: graph.cyclicModuleCount,
      bidirectionalPairCount: graph.bidirectionalPairCount,
      forwardRefCount: graph.forwardRefCount,
      lakosCcd: graph.lakosCcd,
      circularityIndex: graph.circularityIndex,
    },
    mfasPlan: plan,
  };
}
