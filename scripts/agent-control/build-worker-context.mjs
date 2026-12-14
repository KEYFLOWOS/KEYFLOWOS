#!/usr/bin/env node
// ICM-CONTEXT-01 / BG-1 (LC-D56): Read-only deterministic ICM worker ContextBundle CLI.
// Emits YAML (default) or JSON to stdout; writes zero untracked files.
//
// Usage:
//   node scripts/agent-control/build-worker-context.mjs --fixture <task.yaml> [--module ai] [--json]
//   node scripts/agent-control/build-worker-context.mjs --objective "..." --change-class api_contract --authority-source main --authority-id LC-D56 [--module crm] [--json]

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_PROOF_PROFILES_PATH,
  compileWorkerContext,
  formatWorkerContext,
} from './lib/context-bundle.mjs';
import { parseYaml } from './lib/yaml.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(HERE, '../..');

export function runBuildWorkerContextCli(argv, repoRoot = DEFAULT_ROOT) {
  let fixturePath = null;
  let proofRegistryPath = DEFAULT_PROOF_PROFILES_PATH;
  let format = 'yaml';
  let objective = '';
  let authoritySource = '';
  let authorityId = '';
  const changeClasses = [];
  const allowedScope = [];
  const targetModules = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--fixture') {
      fixturePath = argv[++i];
      if (!fixturePath) throw new Error('--fixture requires a path');
    } else if (arg === '--proof-profiles') {
      proofRegistryPath = argv[++i];
      if (!proofRegistryPath) throw new Error('--proof-profiles requires a path');
    } else if (arg === '--json') {
      format = 'json';
    } else if (arg === '--yaml') {
      format = 'yaml';
    } else if (arg === '--objective') {
      objective = argv[++i] ?? '';
    } else if (arg === '--change-class') {
      const v = argv[++i];
      if (v) changeClasses.push(v);
    } else if (arg === '--scope') {
      const v = argv[++i];
      if (v) allowedScope.push(v);
    } else if (arg === '--module') {
      const v = argv[++i];
      if (v) targetModules.push(v);
    } else if (arg === '--authority-source') {
      authoritySource = argv[++i] ?? '';
    } else if (arg === '--authority-id') {
      authorityId = argv[++i] ?? '';
    } else if (arg === '--help' || arg === '-h') {
      return {
        exitCode: 0,
        stdout:
          'Usage: build-worker-context.mjs (--fixture <yaml> | --objective <text> --change-class <cls> --authority-source <src> --authority-id <id>) [--module <mod>] [--json|--yaml]\n',
      };
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  let fixture;
  if (fixturePath) {
    fixture = parseYaml(readFileSync(resolve(repoRoot, fixturePath), 'utf8'));
  } else {
    if (!objective) {
      throw new Error('Provide either --fixture <yaml> or --objective <text>');
    }
    fixture = {
      snapshot: { repository: 'KEYFLOWOS/KEYFLOWOS', main_sha: 'HEAD' },
      task: {
        objective,
        change_classes: changeClasses,
        allowed_scope: allowedScope,
      },
      authority: {
        current:
          authoritySource && authorityId
            ? { source: authoritySource, identifier: authorityId, freshness: 'CURRENT' }
            : null,
      },
    };
  }

  const bundle = compileWorkerContext({
    fixture,
    repoRoot,
    proofRegistryPath,
    targetModules,
  });

  return {
    exitCode: 0,
    bundle,
    stdout: formatWorkerContext(bundle, format),
  };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const res = runBuildWorkerContextCli(process.argv.slice(2));
    process.stdout.write(res.stdout);
    process.exit(res.exitCode);
  } catch (err) {
    process.stderr.write(`ERROR: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
}
