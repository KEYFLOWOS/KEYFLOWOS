#!/usr/bin/env node
/**
 * FU-L-024: Stamp apps/web/public/sw.js with the build commit SHA so service-worker
 * cache names roll automatically on every release instead of being bumped by hand.
 *
 * Usage: node scripts/stamp-sw-cache.mjs [--file apps/web/public/sw.js] [--commit <sha>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BUILD_ID_RE = /const SW_BUILD_ID = '[^']*';/;

/**
 * Normalize a build commit or release tag into a safe, concise Cache Storage suffix.
 * Empty or `"unknown"` values fall back to `"dev"`.
 */
export function normalizeSwBuildId(commit) {
  const raw = String(commit ?? '').trim();
  if (!raw || raw.toLowerCase() === 'unknown') return 'dev';
  const cleaned = raw.replace(/[^a-zA-Z0-9._-]/g, '');
  if (!cleaned) {
    throw new Error(`Invalid SW build commit value: ${JSON.stringify(commit)}`);
  }
  if (/^[0-9a-fA-F]{13,}$/.test(cleaned)) {
    return cleaned.slice(0, 12).toLowerCase();
  }
  return cleaned.slice(0, 32);
}

/**
 * Return `source` with `const SW_BUILD_ID = '...'` stamped to the normalized commit.
 * Fails closed if the marker is missing.
 */
export function stampSwSource(source, commit) {
  if (!BUILD_ID_RE.test(source)) {
    throw new Error('Could not locate SW_BUILD_ID declaration in service worker source');
  }
  const id = normalizeSwBuildId(commit);
  return source.replace(BUILD_ID_RE, `const SW_BUILD_ID = '${id}';`);
}

function main() {
  const args = process.argv.slice(2);
  let targetFile = 'apps/web/public/sw.js';
  let commit = process.env.GIT_COMMIT || process.env.SOURCE_COMMIT || '';
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--file' && args[i + 1]) {
      targetFile = args[++i];
    } else if (args[i] === '--commit' && args[i + 1]) {
      commit = args[++i];
    }
  }
  const absPath = path.resolve(targetFile);
  const current = fs.readFileSync(absPath, 'utf8');
  const next = stampSwSource(current, commit);
  fs.writeFileSync(absPath, next, 'utf8');
  console.log(`Stamped ${targetFile} with SW_BUILD_ID=${normalizeSwBuildId(commit)}`);
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isEntrypoint) main();
