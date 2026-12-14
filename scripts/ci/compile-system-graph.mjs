#!/usr/bin/env node
// ARCH-GRAPH-03 (LC-D56): Zero-dependency O(1) System Graph Compiler &
// <15ms reverse-dependency blast-radius query CLI for agents and developers.
//
// Usage:
//   node scripts/ci/compile-system-graph.mjs --json
//   node scripts/ci/compile-system-graph.mjs --blast crm
//   node scripts/ci/compile-system-graph.mjs --blast apps/server/src/modules/ai/ai-usage.service.ts
//   node scripts/ci/compile-system-graph.mjs --out /tmp/system-graph.json

import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeBlastRadius, scanNestModulesGraph } from './module-dag-lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(HERE, '../..');

export function runCli(argv, repoRoot = DEFAULT_ROOT) {
  let outPath = null;
  let blastTarget = null;
  let jsonMode = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') {
      jsonMode = true;
    } else if (arg === '--out') {
      outPath = argv[++i];
      if (!outPath) throw new Error('--out requires a file path');
    } else if (arg === '--blast') {
      blastTarget = argv[++i];
      if (!blastTarget) throw new Error('--blast requires a module name or file path');
    } else if (arg === '--help' || arg === '-h') {
      return {
        exitCode: 0,
        stdout:
          'Usage: compile-system-graph.mjs [--json] [--blast <module|file>] [--out <path>]\n',
      };
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  const graph = scanNestModulesGraph(repoRoot);

  if (blastTarget) {
    const blast = computeBlastRadius(graph, blastTarget);
    return {
      exitCode: 0,
      stdout: `${JSON.stringify(blast, null, 2)}\n`,
    };
  }

  const serialized = `${JSON.stringify(graph, null, 2)}\n`;
  if (outPath) {
    writeFileSync(resolve(repoRoot, outPath), serialized, 'utf8');
    return {
      exitCode: 0,
      stdout: `SYSTEM_GRAPH_WRITTEN ${outPath} (modules=${graph.moduleCount}, maxSccSize=${graph.maxSccSize}, bidirectionalPairs=${graph.bidirectionalPairCount}, forwardRefs=${graph.forwardRefCount})\n`,
    };
  }

  if (jsonMode) {
    return { exitCode: 0, stdout: serialized };
  }

  const summary = {
    schema: graph.schema,
    moduleCount: graph.moduleCount,
    totalFiles: graph.totalFiles,
    totalModuleEdges: graph.totalModuleEdges,
    maxSccSize: graph.maxSccSize,
    bidirectionalPairCount: graph.bidirectionalPairCount,
    forwardRefCount: graph.forwardRefCount,
    topHubs: graph.hubs.slice(0, 8),
  };
  return { exitCode: 0, stdout: `${JSON.stringify(summary, null, 2)}\n` };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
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
