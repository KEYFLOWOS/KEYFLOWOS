#!/usr/bin/env node
// SE-07 (Engine 4 — P2): Talk-to-Code Enforcement Compiler CLI.
// Pure Node 22 ESM, zero third-party dependencies (D-403).
//
// Usage:
//   node scripts/ci/talk-to-code.mjs --json
//   node scripts/ci/talk-to-code.mjs --write
//   node scripts/ci/talk-to-code.mjs --check

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileDecisionEnforcementLedger } from './talk-to-code-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..', '..');

export function runCli(argv, rootDir = REPO_ROOT) {
  let mode = 'json';
  for (const a of argv) {
    if (a === '--json') mode = 'json';
    else if (a === '--write') mode = 'write';
    else if (a === '--check') mode = 'check';
    else if (a === '--help' || a === '-h') {
      return { exitCode: 0, stdout: 'Usage: node scripts/ci/talk-to-code.mjs [--json | --write | --check]\n' };
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }

  const ledger = compileDecisionEnforcementLedger(rootDir);
  const serialized = `${JSON.stringify(ledger, null, 2)}\n`;

  if (mode === 'write') {
    const outPath = path.join(rootDir, 'architecture', 'DECISION-ENFORCEMENT-LEDGER.json');
    fs.writeFileSync(outPath, serialized, 'utf8');
    const s = ledger.summary;
    return {
      exitCode: s.paperRuleViolationCount === 0 ? 0 : 1,
      stdout: `TALK_TO_CODE_WRITTEN total=${s.totalDecisionsTracked} computable=${s.computableVerified}/${s.computableTotal} ecs=${s.enforceabilityCoveragePct}% humanOnly=${s.humanJudgmentOnlyTotal} paperViolations=${s.paperRuleViolationCount}\n`,
    };
  }

  if (mode === 'check') {
    const s = ledger.summary;
    if (s.paperRuleViolationCount > 0) {
      return {
        exitCode: 1,
        stdout: `TALK_TO_CODE_FAILED paperViolations=${s.paperRuleViolationCount}:\n${ledger.paperRuleViolations.map((v) => `  - ${v.code}: ${v.message}`).join('\n')}\n`,
      };
    }
    return {
      exitCode: 0,
      stdout: `TALK_TO_CODE_OK total=${s.totalDecisionsTracked} computable=${s.computableVerified}/${s.computableTotal} ecs=${s.enforceabilityCoveragePct}%\n`,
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
