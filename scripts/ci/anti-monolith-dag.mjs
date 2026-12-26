#!/usr/bin/env node
// SE-05 (Engine 3 — P1): Anti-Monolith & Acyclic Module DAG CLI.
// Pure Node 22 ESM, zero third-party dependencies (D-403).
//
// Usage:
//   node scripts/ci/anti-monolith-dag.mjs --write                 # Generate MONOLITH-LINE-BASELINES.json & SCC-CYCLE-CUT-PLAN.json
//   node scripts/ci/anti-monolith-dag.mjs --tighten-dag-baseline  # Tighten scripts/ci/module-dag-baseline.json monotonically
//   node scripts/ci/anti-monolith-dag.mjs --check                 # Fail-closed check of layer matrix & monolith lock

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildMonolithBaselines,
  buildSccCycleCutPlan,
  evaluateMonolithLock,
  evaluateRepoLayerBoundaries,
  scanAllCodeLineCounts,
} from './anti-monolith-dag-lib.mjs';
import { scanNestModulesGraph } from './module-dag-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..', '..');

export function runCli(argv, rootDir = REPO_ROOT) {
  const flags = new Set(argv);
  if (flags.has('--help') || flags.has('-h')) {
    return {
      exitCode: 0,
      stdout:
        'Usage: node scripts/ci/anti-monolith-dag.mjs [--write] [--tighten-dag-baseline] [--check]\n',
    };
  }

  const lines = [];

  if (flags.has('--tighten-dag-baseline')) {
    const baselinePath = path.join(rootDir, 'scripts', 'ci', 'module-dag-baseline.json');
    const prev = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    const live = scanNestModulesGraph(rootDir);
    const tightened = {
      ...prev,
      maxSccSize: Math.min(prev.maxSccSize, live.maxSccSize),
      cyclicModuleCount: Math.min(prev.cyclicModuleCount, live.cyclicModuleCount),
      bidirectionalPairs: Math.min(prev.bidirectionalPairs, live.bidirectionalPairCount),
      forwardRefCount: Math.min(prev.forwardRefCount, live.forwardRefCount),
      lakosCcd: Math.min(prev.lakosCcd ?? live.lakosCcd, live.lakosCcd),
      circularityIndex: Math.min(prev.circularityIndex ?? live.circularityIndex, live.circularityIndex),
    };
    fs.writeFileSync(baselinePath, `${JSON.stringify(tightened, null, 2)}\n`, 'utf8');
    lines.push(
      `DAG_BASELINE_TIGHTENED scc=${prev.maxSccSize}->${tightened.maxSccSize} pairs=${prev.bidirectionalPairs}->${tightened.bidirectionalPairs} frefs=${prev.forwardRefCount}->${tightened.forwardRefCount} ccd=${prev.lakosCcd}->${tightened.lakosCcd} circ=${prev.circularityIndex}->${tightened.circularityIndex}`,
    );
  }

  if (flags.has('--write')) {
    const baselines = buildMonolithBaselines(rootDir);
    const cutPlan = buildSccCycleCutPlan(rootDir);
    fs.writeFileSync(
      path.join(rootDir, 'architecture', 'MONOLITH-LINE-BASELINES.json'),
      `${JSON.stringify(baselines, null, 2)}\n`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(rootDir, 'architecture', 'SCC-CYCLE-CUT-PLAN.json'),
      `${JSON.stringify(cutPlan, null, 2)}\n`,
      'utf8',
    );
    lines.push(
      `ANTI_MONOLITH_WRITTEN trackedMonoliths=${baselines.totalTrackedFiles} scc=${cutPlan.liveGraphSnapshot.maxSccSize} mfasCutsToZeroCycles=${cutPlan.mfasPlan.totalCutsRequired} acyclicAfterPlan=${cutPlan.mfasPlan.isAcyclicDag}`,
    );
  }

  if (flags.has('--check') || lines.length === 0) {
    const layerViolations = evaluateRepoLayerBoundaries(rootDir);
    const baselinePath = path.join(rootDir, 'architecture', 'MONOLITH-LINE-BASELINES.json');
    const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    const liveCounts = scanAllCodeLineCounts(rootDir);
    const lock = evaluateMonolithLock(liveCounts, baseline.files, baseline.threshold);

    if (layerViolations.length > 0 || !lock.ok) {
      const errs = [
        ...layerViolations.map((v) => `${v.code}: ${v.file} -> ${v.specifier} (${v.rule})`),
        ...lock.violations.map((v) => `${v.code}: ${v.message}`),
      ];
      return {
        exitCode: 1,
        stdout: `ANTI_MONOLITH_DAG_FAILED:\n${errs.map((e) => `  - ${e}`).join('\n')}\n`,
      };
    }
    lines.push(
      `ANTI_MONOLITH_DAG_OK layerViolations=0 monolithViolations=0 trackedMonoliths=${lock.totalMonolithsOverThreshold} improvements=${lock.improvements.length}`,
    );
  }

  return { exitCode: 0, stdout: `${lines.join('\n')}\n` };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const res = runCli(process.argv.slice(2));
    process.stdout.write(res.stdout);
    process.exit(res.exitCode);
  } catch (err) {
    process.stderr.write(`ERROR: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
}
