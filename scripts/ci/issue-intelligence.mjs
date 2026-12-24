#!/usr/bin/env node
// SE-03 (Engine 2 — P1): Autonomous Issue Materiality & Predictive Risk Intelligence CLI.
// Pure Node 22 ESM, zero third-party dependencies (D-403).
//
// Usage:
//   node scripts/ci/issue-intelligence.mjs --json
//   node scripts/ci/issue-intelligence.mjs --write
//   node scripts/ci/issue-intelligence.mjs --top 25

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileIssueIntelligence } from './issue-intelligence-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..', '..');

export function runCli(argv, rootDir = REPO_ROOT) {
  let mode = 'json';
  let topN = 25;

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') {
      mode = 'json';
    } else if (a === '--write') {
      mode = 'write';
    } else if (a === '--top') {
      const n = Number(argv[(i += 1)]);
      if (!Number.isInteger(n) || n <= 0) throw new Error('--top requires a positive integer');
      topN = n;
    } else if (a === '--help' || a === '-h') {
      return {
        exitCode: 0,
        stdout: 'Usage: node scripts/ci/issue-intelligence.mjs [--json | --write] [--top <N>]\n',
      };
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }

  const report = compileIssueIntelligence(rootDir, { topN });
  const serialized = `${JSON.stringify(report, null, 2)}\n`;

  if (mode === 'write') {
    const outPath = path.join(rootDir, 'architecture', 'ISSUE-INTELLIGENCE-LEDGER.json');
    fs.writeFileSync(outPath, serialized, 'utf8');
    const p = report.paretoMateriality;
    return {
      exitCode: 0,
      stdout: `ISSUE_INTELLIGENCE_WRITTEN records=${p.totalIssueRecords} items=${p.totalItemCount} materialCountPct=${p.materialCountPct}% materialRiskPct=${p.materialRiskPct}% slackFindings=${report.ratchetSlackFindings.length} hotspots=${report.predictedHotspots.length}\n`,
    };
  }

  return { exitCode: 0, stdout: serialized };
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
