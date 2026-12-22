#!/usr/bin/env node
// RR-HOTSPOT-SCANNER: offline git-history hotspots (churn, fix density, co-change).
// Prints repo-wide deterministic JSON to stdout; commits nothing; reads no author/session data.
//
//   node scripts/agent-memory/hotspots.mjs [--ref <ref>] [--top N]
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { computeHotspots } from './lib.mjs';
import { repoRoot, revParse, historyNumstat } from './git.mjs';

function main() {
  const args = process.argv.slice(2);
  const fail = (msg) => {
    console.error(`${msg}\nusage: node scripts/agent-memory/hotspots.mjs [--ref <ref>] [--top <N>]`);
    process.exit(2);
  };
  let ref = 'origin/main';
  let top = 25;
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--ref') {
      const v = args[(i += 1)];
      if (!v || v.startsWith('--')) fail('--ref needs a value');
      ref = v;
    } else if (a === '--top') {
      const v = args[(i += 1)];
      const n = Number(v);
      if (!v || !Number.isInteger(n) || n <= 0) fail('--top needs a positive integer');
      top = n;
    } else {
      fail(`unknown argument: ${a}`);
    }
  }
  const root = repoRoot();
  const mainSha = revParse(root, ref);
  const commits = historyNumstat(root, ref);
  const report = computeHotspots(commits);
  const out = {
    ref,
    main_sha: mainSha,
    commits_scanned: report.commits_scanned,
    excluded_bulk: report.excluded_bulk,
    files: report.files.slice(0, top),
  };
  process.stdout.write(JSON.stringify(out, null, 1) + '\n');
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
