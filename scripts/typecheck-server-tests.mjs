#!/usr/bin/env node
/**
 * P290b-4c (FG-SERVER-TESTS-UNTYPED): Deterministic sharded TypeScript checker
 * for all server test files (`apps/server/src/**\/*.{spec,test}.ts` and
 * `apps/server/test/**\/*.ts`).
 *
 * Why sharded instead of one monolithic `tsc -p tsconfig.test.json --noEmit`?
 * `apps/server/src` alone (~1,416 files + generated `@prisma/client` types)
 * already takes ~4.1 GB of V8 heap. Adding all ~1,069 test files into a single
 * TypeScript Program exceeds 6.2 GB (OOM at `--max-old-space-size=6144`) and
 * pushes past 10 GB on 8 GB developer machines.
 *
 * Every shard extends `apps/server/tsconfig.test.json` with zero compiler option
 * or exclude overrides, overrides only `include: []` + `files: [...ambient, ...shard]`,
 * and runs `tsc --noEmit` strictly. The union of all shards is verified to cover
 * 100% of discovered test files with zero gaps.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER_DIR = path.join(ROOT, 'apps', 'server');
const BASE_TSCONFIG = path.join(SERVER_DIR, 'tsconfig.test.json');
const DEFAULT_BUILDINFO_DIR = path.join(SERVER_DIR, '.tsbuildinfo-tests');
const TSC_BIN = path.join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');

export function buildShardTsBuildInfoPath(shardIndex, buildInfoDir = DEFAULT_BUILDINFO_DIR) {
  return path.join(buildInfoDir, `shard-${shardIndex + 1}.tsbuildinfo`);
}

export function buildTscShardArgs(shardConfigPath, tsBuildInfoFile) {
  return ['-p', shardConfigPath, '--noEmit', '--incremental', '--tsBuildInfoFile', tsBuildInfoFile];
}

const DEFAULT_BATCH_SIZE = 320;
const DEFAULT_INTEGRATION_BATCH_SIZE = 160;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === 'node_modules' || ent.name === 'dist') continue;
      walk(full, out);
    } else if (ent.isFile()) {
      out.push(full);
    }
  }
  return out;
}

export function discoverServerTestFiles(serverDir = SERVER_DIR) {
  const srcFiles = walk(path.join(serverDir, 'src'));
  const testDirFiles = walk(path.join(serverDir, 'test'));

  const dtsFiles = [...srcFiles, ...testDirFiles]
    .filter((f) => {
      if (f.endsWith('.d.ts')) return true;
      if (!f.endsWith('.ts') || f.endsWith('.spec.ts') || f.endsWith('.test.ts')) return false;
      const content = fs.readFileSync(f, 'utf8');
      return /\bdeclare\s+(?:global|module)\b/.test(content);
    })
    .sort();

  const srcTests = srcFiles
    .filter((f) => !f.endsWith('.d.ts') && (f.endsWith('.spec.ts') || f.endsWith('.test.ts')))
    .sort();
  const integrationTests = testDirFiles
    .filter((f) => !f.endsWith('.d.ts') && f.endsWith('.ts'))
    .sort();

  const testFiles = [...srcTests, ...integrationTests];
  return { testFiles, srcTests, integrationTests, dtsFiles };
}

export function partitionFiles(files, batchSize = DEFAULT_BATCH_SIZE) {
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new Error(`Invalid batch size: ${batchSize}`);
  }
  const shards = [];
  for (let i = 0; i < files.length; i += batchSize) {
    shards.push(files.slice(i, i + batchSize));
  }
  return shards;
}

const ALLOWED_INT_FLAGS = new Set([
  'batch-size',
  'integration-batch-size',
  'concurrency',
  'from-shard',
  'to-shard',
]);

function validateCliArgs(argv) {
  const seen = new Set();
  for (const arg of argv) {
    if (arg === '--') continue;
    const m = arg.match(/^--([a-z-]+)=([1-9]\d*)$/);
    if (!m || !ALLOWED_INT_FLAGS.has(m[1])) {
      throw new Error(`Unsupported CLI argument: ${arg}`);
    }
    seen.add(m[1]);
  }
  const isCi = Boolean(process.env.CI) && !['0', 'false'].includes(String(process.env.CI).toLowerCase());
  if (isCi && (seen.has('from-shard') || seen.has('to-shard'))) {
    throw new Error('Partial shard flags (--from-shard / --to-shard) are forbidden when CI is set');
  }
}

function parseIntFlag(name, fallback) {
  const prefix = `--${name}=`;
  const raw = process.argv.find((a) => a.startsWith(prefix));
  if (!raw) return fallback;
  const val = Number(raw.slice(prefix.length));
  if (!Number.isInteger(val) || val < 1) {
    throw new Error(`Invalid --${name} value: ${raw}`);
  }
  return val;
}

function runTscShard(shardConfigPath, tsBuildInfoFile, activeChildren) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(TSC_BIN, buildTscShardArgs(shardConfigPath, tsBuildInfoFile), {
      cwd: SERVER_DIR,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    activeChildren.add(child);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      activeChildren.delete(child);
      resolve({ status: null, signal: null, error: err, stdout, stderr, elapsedSec: ((Date.now() - started) / 1000).toFixed(1) });
    });
    child.on('close', (code, signal) => {
      activeChildren.delete(child);
      resolve({ status: code, signal: signal ?? null, error: null, stdout, stderr, elapsedSec: ((Date.now() - started) / 1000).toFixed(1) });
    });
  });
}

async function main() {
  validateCliArgs(process.argv.slice(2));

  if (!fs.existsSync(BASE_TSCONFIG)) {
    console.error(`Missing ${BASE_TSCONFIG}`);
    process.exit(1);
  }
  if (!fs.existsSync(TSC_BIN)) {
    console.error(`Missing tsc binary at ${TSC_BIN}`);
    process.exit(1);
  }

  const batchSize = parseIntFlag('batch-size', DEFAULT_BATCH_SIZE);
  const integrationBatchSize = parseIntFlag('integration-batch-size', DEFAULT_INTEGRATION_BATCH_SIZE);
  const concurrency = parseIntFlag('concurrency', 1);

  const { testFiles, srcTests, integrationTests, dtsFiles } = discoverServerTestFiles(SERVER_DIR);
  if (testFiles.length === 0) {
    console.error('Discovered 0 server test files — refusing empty typecheck');
    process.exit(1);
  }

  const shards = [
    ...partitionFiles(srcTests, batchSize),
    ...partitionFiles(integrationTests, integrationBatchSize),
  ];
  const covered = new Set(shards.flat());
  if (covered.size !== testFiles.length) {
    console.error(`Shard partition mismatch: ${covered.size} !== ${testFiles.length}`);
    process.exit(1);
  }

  const fromShard = parseIntFlag('from-shard', 1);
  const toShard = parseIntFlag('to-shard', shards.length);
  if (fromShard > toShard || toShard > shards.length) {
    console.error(`Invalid shard range ${fromShard}..${toShard} (total shards: ${shards.length})`);
    process.exit(1);
  }

  const cacheRoot = path.join(SERVER_DIR, 'node_modules', '.cache');
  fs.mkdirSync(cacheRoot, { recursive: true });
  fs.mkdirSync(DEFAULT_BUILDINFO_DIR, { recursive: true });
  // Prune stale shard .tsbuildinfo files if shard count shrank
  for (const ent of fs.readdirSync(DEFAULT_BUILDINFO_DIR)) {
    const m = ent.match(/^shard-(\d+)\.tsbuildinfo$/);
    if (m && Number(m[1]) > shards.length) {
      fs.rmSync(path.join(DEFAULT_BUILDINFO_DIR, ent), { force: true });
    }
  }
  const tmpDir = fs.mkdtempSync(path.join(cacheRoot, 'tsc-test-shards-'));
  const activeChildren = new Set();

  const cleanup = () => {
    for (const child of activeChildren) {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  };
  process.on('SIGINT', () => {
    cleanup();
    process.exit(130);
  });
  process.on('SIGTERM', () => {
    cleanup();
    process.exit(143);
  });

  let totalErrors = 0;
  let failedShards = 0;
  const indices = [];
  for (let i = fromShard - 1; i < toShard; i++) indices.push(i);

  try {
    console.log(
      `Type-checking ${testFiles.length} server test files across shards ${fromShard}..${toShard}/${shards.length} (batch=${batchSize}, concurrency=${concurrency}, base=apps/server/tsconfig.test.json)...`,
    );

    let cursor = 0;
    async function worker() {
      while (cursor < indices.length) {
        const idx = indices[cursor++];
        const shard = shards[idx];
        const shardConfigPath = path.join(tmpDir, `tsconfig.shard-${idx + 1}.json`);
        const tsBuildInfoFile = buildShardTsBuildInfoPath(idx, DEFAULT_BUILDINFO_DIR);
        const shardConfig = {
          extends: BASE_TSCONFIG,
          include: [],
          files: [...dtsFiles, ...shard],
        };
        fs.writeFileSync(shardConfigPath, JSON.stringify(shardConfig, null, 2));

        const res = await runTscShard(shardConfigPath, tsBuildInfoFile, activeChildren);
        if (res.error) {
          console.error(`[shard ${idx + 1}/${shards.length}] spawn error: ${res.error.message}`);
          failedShards++;
          continue;
        }
        if (res.status !== 0) {
          failedShards++;
          const output = `${res.stdout}${res.stderr}`.trim();
          const errLines = output.split(/\r?\n/).filter((l) => /error TS\d+:/.test(l));
          totalErrors += errLines.length;
          const sigNote = res.signal ? `, signal=${res.signal}` : '';
          console.error(
            `[shard ${idx + 1}/${shards.length}] FAIL (${shard.length} files, ${res.elapsedSec}s, ${errLines.length} TS errors, exit=${res.status}${sigNote})`,
          );
          if (output) console.error(output);
        } else {
          console.log(
            `[shard ${idx + 1}/${shards.length}] PASS (${shard.length} files, ${res.elapsedSec}s)`,
          );
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, indices.length) }, () => worker()));
  } finally {
    cleanup();
  }

  if (failedShards > 0) {
    console.error(
      `\nServer test typecheck FAILED: ${failedShards}/${indices.length} shards failed (${totalErrors} TS errors).`,
    );
    process.exit(1);
  }

  console.log(`\nServer test typecheck PASSED: shards ${fromShard}..${toShard}/${shards.length} (${indices.reduce((n, i) => n + shards[i].length, 0)} files), 0 errors.`);
}

let isMain = false;
if (process.argv[1]) {
  try {
    isMain = fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    isMain = path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}
if (isMain) {
  await main();
}
