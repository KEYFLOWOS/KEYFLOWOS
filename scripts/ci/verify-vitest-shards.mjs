#!/usr/bin/env node
/**
 * Fail-closed verifier for sharded Vitest JSON reports (P24: FU-CI-SHARD-PARALLEL, C3;
 * hardened under P284: FG-SHARD-SKIP-TODO, D-331).
 *
 * Usage:
 *   node scripts/ci/verify-vitest-shards.mjs \
 *     --shards-dir .proof/server-shards \
 *     --total-shards 4 \
 *     [--root .] \
 *     [--subdir apps/server] \
 *     [--unit-shards-prefix unit-shard] \
 *     [--extra-reports e2e-shard.json,smoke-shard.json]
 *
 * Exits 0 ONLY when:
 *   1. All shard-1.json .. shard-N.json exist, parse as JSON, and have
 *      success === true, numFailedTestSuites === 0, numFailedTests === 0,
 *      numPendingTestSuites === 0.
 *   2. Every suite entry in every shard has status === 'passed', a non-empty
 *      assertionResults array (0 empty/describe.skip suites), and every assertion
 *      has status === 'passed' EXCEPT exact (status, count) matches registered
 *      in the shrink-only NON_PASSED_ASSERTION_ALLOWLIST ledger.
 *   3. Top-level integer counters numTotalTests, numPassedTests, numPendingTests,
 *      and numTodoTests are present in every shard and match assertionResults.
 *   4. Every tracked test file under <subdir> (git ls-files matching Vitest's
 *      default `*.{spec,test}.?(c|m)[jt]s?(x)` pattern, excluding dist/ and
 *      node_modules/) appears in EXACTLY ONE shard (0 missing, 0 duplicates,
 *      0 unexpected files), and no allowlist entry is orphaned/unseen.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TEST_FILE_RE = /\.(spec|test)\.[cm]?[jt]sx?$/;
const EXCLUDED_SEGMENTS_RE = /(?:^|\/)(?:dist|node_modules|\.next)\//;
const WEB_E2E_EXCLUDED_RE = /(?:^apps\/web\/e2e\/|\.e2e\.spec\.[cm]?[jt]sx?$)/;

/**
 * Shrink-only allowlist of acknowledged non-passed assertions (`skipped` or `todo`)
 * in sharded Vitest runs (P284 / FG-SHARD-SKIP-TODO, D-331).
 *
 * Measured and enforced as a shrink-only ledger by `scripts/os/ledger-sizes.mjs`
 * (`ci.shard_non_passed_allowlist_files` and `ci.shard_non_passed_allowlist_count`)
 * and `scripts/ci/gate-ledger-monotonic.mjs`.
 *
 * Any non-`passed` assertion outside this allowlist — or any count exceeding OR
 * falling below an active allowlist entry (stale entry), or any orphaned entry —
 * fails closed.
 */
export const NON_PASSED_ASSERTION_ALLOWLIST = {
  'apps/server/src/main.listen.spec.ts': {
    status: 'todo',
    count: 1,
    reason: 'R0-D6 follow-up: LISTEN_HOST declaration in .env.example (tracked todo)',
  },
  'apps/server/test/commerce-invoice-errors.integration.test.ts': {
    status: 'todo',
    count: 2,
    reason: 'R0-27 deferred todos ST-27-1 and ST-27-5',
  },
  'apps/server/test/identity-boundary.integration.test.ts': {
    status: 'todo',
    count: 1,
    reason: 'CR-2 deferred todo for global Supabase session revocation on logout',
  },
  'apps/server/test/ops-scope-command-procurement.integration.test.ts': {
    status: 'todo',
    count: 1,
    reason: 'OPS-T01 todo awaiting owner ruling on cockpit snapshot operations scope',
  },
  'apps/server/test/optional-services-fail-visibly.integration.test.ts': {
    status: 'todo',
    count: 3,
    reason: 'R0-07 deferred review todos ST-2, ST-3, ST-4',
  },
  'apps/server/test/pay-link-token-gate.integration.test.ts': {
    status: 'todo',
    count: 1,
    reason: 'TG-22 residual todo (PC-11b WiPay order_id binding and PC-08b PayPal TTD)',
  },
  'apps/server/test/revenue-authorization.integration.test.ts': {
    status: 'todo',
    count: 1,
    reason: 'RA-G4-13 todo awaiting owner ruling on SUPER_ADMIN membership requirement',
  },
};

const SAFE_PREFIX_RE = /^[a-z0-9][a-z0-9._-]*$/i;
const SAFE_REPORT_FILE_RE = /^[a-z0-9][a-z0-9._-]*\.json$/i;
const NON_UNIT_TEST_RE = /\.(integration|e2e|smoke)\.test\.[cm]?[jt]sx?$/;

/**
 * Matches the exact file partition executed by `apps/server/vitest.unit.config.ts`
 * (P291 / FG-UNIT-GUARD-NOT-IN-CI): `src/**\/*.spec.*` and `test/**\/*.test.*`
 * excluding `.integration.test.*`, `.e2e.test.*`, and `.smoke.test.*`.
 * Note: `test/dto-validation-harness.spec.ts` belongs to `vitest.e2e.config.ts`.
 */
export function isUnitTestFile(relPath, subdir = 'apps/server') {
  const normalizedSubdir = toPosix(subdir).replace(/^\/+|\/+$/g, '');
  const normalizedRel = toPosix(String(relPath ?? ''));
  const prefix = `${normalizedSubdir}/`;
  if (!normalizedRel.startsWith(prefix)) return false;
  const inside = normalizedRel.slice(prefix.length);
  if (NON_UNIT_TEST_RE.test(inside)) return false;
  if (/^src\/.*\.spec\.[cm]?[jt]sx?$/.test(inside)) return true;
  if (/^test\/.*\.test\.[cm]?[jt]sx?$/.test(inside)) return true;
  return false;
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function parseArgs(argv) {
  const out = {
    root: process.cwd(),
    subdir: 'apps/server',
    shardsDir: null,
    totalShards: null,
    unitShardsPrefix: null,
    extraReports: [],
    excludeWebE2e: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const next = argv[i + 1];
    if (flag === '--root' && next) {
      out.root = next;
      i += 1;
    } else if (flag === '--subdir' && next) {
      out.subdir = next;
      i += 1;
    } else if (flag === '--shards-dir' && next) {
      out.shardsDir = next;
      i += 1;
    } else if (flag === '--total-shards' && next) {
      out.totalShards = Number(next);
      i += 1;
    } else if (flag === '--unit-shards-prefix' && next) {
      out.unitShardsPrefix = next;
      i += 1;
    } else if (flag === '--extra-reports' && next !== undefined) {
      const items = next.split(',');
      if (items.length === 0 || items.some((item) => item === '')) {
        throw new Error(`Invalid --extra-reports list (empty entry): ${JSON.stringify(next)}`);
      }
      out.extraReports.push(...items);
      i += 1;
    } else if (flag === '--exclude-web-e2e') {
      out.excludeWebE2e = true;
    } else {
      throw new Error(`Unknown or incomplete argument: ${flag}`);
    }
  }
  if (!out.shardsDir) throw new Error('Missing required --shards-dir');
  if (!Number.isInteger(out.totalShards) || out.totalShards < 1) {
    throw new Error(`--total-shards must be a positive integer, got: ${out.totalShards}`);
  }
  if (
    out.unitShardsPrefix !== null &&
    (!SAFE_PREFIX_RE.test(out.unitShardsPrefix) || out.unitShardsPrefix.toLowerCase() === 'shard')
  ) {
    throw new Error(`Invalid --unit-shards-prefix: ${JSON.stringify(out.unitShardsPrefix)}`);
  }
  for (const name of out.extraReports) {
    if (!SAFE_REPORT_FILE_RE.test(name)) {
      throw new Error(`Invalid --extra-reports filename: ${JSON.stringify(name)}`);
    }
  }
  return out;
}

function toPosix(p) {
  return p.replace(/\\/g, '/');
}

function expectedTestFiles(rootDir, subdir, { excludeWebE2e = false } = {}) {
  const normalizedSubdir = toPosix(subdir).replace(/^\/+|\/+$/g, '');
  const res = spawnSync('git', ['ls-files', '-z', '--', normalizedSubdir], {
    cwd: rootDir,
    encoding: 'utf8',
  });
  if (res.status !== 0) {
    throw new Error(`git ls-files failed in ${rootDir}: ${res.stderr}`);
  }
  return res.stdout
    .split('\0')
    .filter(Boolean)
    .map(toPosix)
    .filter((f) => TEST_FILE_RE.test(f) && !EXCLUDED_SEGMENTS_RE.test(f) && !(excludeWebE2e && WEB_E2E_EXCLUDED_RE.test(f)))
    .sort();
}

function normalizeReportedPath(rawName, rootDir, subdir) {
  if (typeof rawName !== 'string' || rawName.trim() === '') return null;
  const normalizedSubdir = toPosix(subdir).replace(/^\/+|\/+$/g, '');
  const posixRaw = toPosix(rawName);
  const resolvedRoot = toPosix(path.resolve(rootDir)).replace(/\/+$/, '');

  let rel = null;
  if (posixRaw.startsWith(`${resolvedRoot}/`)) {
    rel = posixRaw.slice(resolvedRoot.length + 1);
  } else if (posixRaw.startsWith(`${normalizedSubdir}/`)) {
    rel = posixRaw;
  } else {
    const marker = `/${normalizedSubdir}/`;
    const idx = posixRaw.lastIndexOf(marker);
    if (idx !== -1) {
      rel = `${normalizedSubdir}/${posixRaw.slice(idx + marker.length)}`;
    }
  }
  if (!rel) return null;
  const clean = path.posix.normalize(rel);
  if (clean.startsWith('..') || !clean.startsWith(`${normalizedSubdir}/`)) return null;
  return clean;
}

function validateAllowlist(allowlist, normalizedSubdir, problems) {
  if (!allowlist || typeof allowlist !== 'object' || Array.isArray(allowlist)) {
    problems.push('Invalid allowlist: expected a plain object mapping repo-relative file paths to { status, count, reason }');
    return false;
  }
  let valid = true;
  for (const key of Object.keys(allowlist)) {
    if (key.includes('\\') || path.posix.normalize(key) !== key || key.startsWith('..') || key.startsWith('/')) {
      problems.push(`Invalid allowlist key ${JSON.stringify(key)}: must be a canonical repo-relative POSIX path`);
      valid = false;
      continue;
    }
    if (!key.startsWith(`${normalizedSubdir}/`)) {
      continue;
    }
    const entry = allowlist[key];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      problems.push(`Invalid allowlist entry for ${key}: expected object`);
      valid = false;
      continue;
    }
    if (entry.status !== 'skipped' && entry.status !== 'todo') {
      problems.push(`Invalid allowlist entry for ${key}: status must be "skipped" or "todo", got ${JSON.stringify(entry.status)}`);
      valid = false;
    }
    if (!Number.isInteger(entry.count) || entry.count < 1) {
      problems.push(`Invalid allowlist entry for ${key}: count must be a positive integer, got ${JSON.stringify(entry.count)}`);
      valid = false;
    }
    if (typeof entry.reason !== 'string' || entry.reason.trim() === '') {
      problems.push(`Invalid allowlist entry for ${key}: reason must be a non-empty string`);
      valid = false;
    }
  }
  return valid;
}

export function verifyShards({
  rootDir,
  subdir = 'apps/server',
  shardsDir,
  totalShards,
  unitShardsPrefix = null,
  extraReports = [],
  excludeWebE2e = false,
  allowlist = NON_PASSED_ASSERTION_ALLOWLIST,
  checkUnseenAllowlist,
}) {
  if (!shardsDir) throw new Error('Missing required --shards-dir');
  if (!Number.isInteger(totalShards) || totalShards < 1) {
    throw new Error(`--total-shards must be a positive integer, got: ${totalShards}`);
  }
  if (unitShardsPrefix !== null && unitShardsPrefix !== undefined) {
    if (
      typeof unitShardsPrefix !== 'string' ||
      !SAFE_PREFIX_RE.test(unitShardsPrefix) ||
      unitShardsPrefix.toLowerCase() === 'shard'
    ) {
      throw new Error(`Invalid --unit-shards-prefix: ${JSON.stringify(unitShardsPrefix)}`);
    }
  }
  if (!Array.isArray(extraReports)) {
    throw new Error('extraReports must be an array of .json filenames');
  }
  for (const name of extraReports) {
    if (typeof name !== 'string' || !SAFE_REPORT_FILE_RE.test(name)) {
      throw new Error(`Invalid --extra-reports filename: ${JSON.stringify(name)}`);
    }
  }
  const resolvedRoot = path.resolve(rootDir);
  const resolvedShardsDir = path.resolve(shardsDir);
  const normalizedSubdir = toPosix(subdir).replace(/^\/+|\/+$/g, '');
  if (excludeWebE2e && normalizedSubdir !== 'apps/web') {
    throw new Error(`--exclude-web-e2e is only permitted for --subdir apps/web, got: ${normalizedSubdir}`);
  }
  const problems = [];

  validateAllowlist(allowlist, normalizedSubdir, problems);

  const expected = expectedTestFiles(resolvedRoot, normalizedSubdir, { excludeWebE2e });
  if (expected.length === 0) {
    problems.push(`No expected test files discovered under ${normalizedSubdir}`);
  }
  const expectedSet = new Set(expected);

  if (!fs.existsSync(resolvedShardsDir) || !fs.statSync(resolvedShardsDir).isDirectory()) {
    problems.push(`Shards directory does not exist: ${resolvedShardsDir}`);
  }

  const seenByFile = new Map();
  let totalPassedSuites = 0;

  if (problems.length === 0) {
    const shardSpecs = [];
    const expectedShardNames = new Set();
    const expectedShardNamesLower = new Set();
    const addSpec = (fileName, label, kind) => {
      const lower = fileName.toLowerCase();
      if (expectedShardNamesLower.has(lower)) {
        throw new Error(`Duplicate or colliding report filename: ${fileName}`);
      }
      expectedShardNames.add(fileName);
      expectedShardNamesLower.add(lower);
      shardSpecs.push({ fileName, label, kind });
    };

    for (let i = 1; i <= totalShards; i += 1) {
      if (unitShardsPrefix) {
        addSpec(`${unitShardsPrefix}-${i}.json`, `${unitShardsPrefix}-${i}`, 'unit');
        addSpec(`shard-${i}.json`, `shard-${i}`, 'non-unit');
      } else {
        addSpec(`shard-${i}.json`, `shard ${i}`, 'all');
      }
    }
    for (const extraName of extraReports) {
      addSpec(extraName, extraName.replace(/\.json$/i, ''), unitShardsPrefix ? 'non-unit' : 'all');
    }

    const dirEntries = fs.readdirSync(resolvedShardsDir).filter((f) => /\.json$/i.test(f)).sort();
    for (const entry of dirEntries) {
      if (!expectedShardNames.has(entry)) {
        problems.push(`Unexpected extra shard report found: ${entry}`);
      }
    }

    for (const spec of shardSpecs) {
      const { fileName, label, kind } = spec;
      const fullPath = path.join(resolvedShardsDir, fileName);
      if (!fs.existsSync(fullPath)) {
        problems.push(`Missing shard report: ${fileName}`);
        continue;
      }

      let report;
      try {
        report = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
      } catch (err) {
        problems.push(`Invalid JSON in ${fileName}: ${err.message}`);
        continue;
      }

      if (report?.success !== true) {
        problems.push(`${fileName}: report.success is ${JSON.stringify(report?.success)}, expected true`);
      }
      if (report?.numFailedTestSuites !== 0) {
        problems.push(`${fileName}: numFailedTestSuites is ${JSON.stringify(report?.numFailedTestSuites)}, expected 0`);
      }
      if (report?.numFailedTests !== 0) {
        problems.push(`${fileName}: numFailedTests is ${JSON.stringify(report?.numFailedTests)}, expected 0`);
      }
      if (report?.numPendingTestSuites !== 0) {
        problems.push(`${fileName}: numPendingTestSuites is ${JSON.stringify(report?.numPendingTestSuites)}, expected 0`);
      }
      if (!Array.isArray(report?.testResults)) {
        problems.push(`${fileName}: missing testResults array`);
        continue;
      }

      let shardTotalAssertions = 0;
      let shardPassedTests = 0;
      let shardPendingTests = 0;
      let shardTodoTests = 0;

      for (const suite of report.testResults) {
        const rel = normalizeReportedPath(suite?.name, resolvedRoot, normalizedSubdir);
        if (!rel) {
          problems.push(`${fileName}: could not normalize suite path ${JSON.stringify(suite?.name)}`);
          continue;
        }
        if (kind === 'unit' && !isUnitTestFile(rel, normalizedSubdir)) {
          problems.push(`${fileName}: non-unit suite ${rel} ran inside unit shard`);
        } else if (kind === 'non-unit' && isUnitTestFile(rel, normalizedSubdir)) {
          problems.push(`${fileName}: unit suite ${rel} ran outside unit network guard (in ${fileName})`);
        }
        if (suite?.status !== 'passed') {
          problems.push(`${fileName}: suite ${rel} status is ${JSON.stringify(suite?.status)}, expected "passed"`);
        }
        const allowEntry = hasOwn(allowlist, rel) ? allowlist[rel] : null;
        let allowlistedCountForSuite = 0;

        if (!Array.isArray(suite?.assertionResults)) {
          problems.push(`${fileName}: suite ${rel} missing assertionResults array`);
        } else if (suite.assertionResults.length === 0) {
          problems.push(`${fileName}: suite ${rel} has 0 assertions in assertionResults (empty or describe.skip suite)`);
        } else {
          for (const assertion of suite.assertionResults) {
            shardTotalAssertions += 1;
            if (!assertion || typeof assertion !== 'object') {
              problems.push(`${fileName}: suite ${rel} has non-object entry in assertionResults`);
              continue;
            }
            const status = assertion.status;
            if (status === 'passed') {
              shardPassedTests += 1;
              continue;
            }

            if (status === 'skipped' || status === 'pending') shardPendingTests += 1;
            else if (status === 'todo') shardTodoTests += 1;

            if (
              allowEntry &&
              (status === 'skipped' || status === 'todo') &&
              status === allowEntry.status
            ) {
              allowlistedCountForSuite += 1;
              continue;
            }

            problems.push(
              `${fileName}: suite ${rel} assertion ${JSON.stringify(assertion.fullName ?? assertion.title ?? 'unknown')} has non-passed status ${JSON.stringify(status)}`,
            );
          }

          if (allowEntry && allowlistedCountForSuite !== allowEntry.count) {
            if (allowlistedCountForSuite > allowEntry.count) {
              problems.push(
                `${fileName}: suite ${rel} has ${allowlistedCountForSuite} ${allowEntry.status} assertion(s), exceeding allowlisted count ${allowEntry.count}`,
              );
            } else {
              problems.push(
                `${fileName}: suite ${rel} has stale allowlist entry (observed ${allowlistedCountForSuite} ${allowEntry.status}, allowlisted ${allowEntry.count}) — shrink NON_PASSED_ASSERTION_ALLOWLIST`,
              );
            }
          }
        }
        if (seenByFile.has(rel)) {
          problems.push(`Duplicate test file across shards: ${rel} (${seenByFile.get(rel)} and ${label})`);
        } else {
          seenByFile.set(rel, label);
          totalPassedSuites += 1;
        }
      }

      if (!Number.isInteger(report.numTotalTests) || report.numTotalTests !== shardTotalAssertions) {
        problems.push(
          `${fileName}: numTotalTests is ${JSON.stringify(report.numTotalTests)}, expected ${shardTotalAssertions} matching assertionResults`,
        );
      }
      if (!Number.isInteger(report.numPassedTests) || report.numPassedTests !== shardPassedTests) {
        problems.push(
          `${fileName}: numPassedTests is ${JSON.stringify(report.numPassedTests)}, expected ${shardPassedTests} matching assertionResults`,
        );
      }
      if (!Number.isInteger(report.numPendingTests) || report.numPendingTests !== shardPendingTests) {
        problems.push(
          `${fileName}: numPendingTests is ${JSON.stringify(report.numPendingTests)}, expected ${shardPendingTests} matching assertionResults`,
        );
      }
      if (!Number.isInteger(report.numTodoTests) || report.numTodoTests !== shardTodoTests) {
        problems.push(
          `${fileName}: numTodoTests is ${JSON.stringify(report.numTodoTests)}, expected ${shardTodoTests} matching assertionResults`,
        );
      }
    }

    const missing = expected.filter((f) => !seenByFile.has(f));
    if (missing.length > 0) {
      problems.push(
        `Missing ${missing.length} expected test file(s): ${missing.slice(0, 10).join(', ')}${missing.length > 10 ? ', ...' : ''}`,
      );
    }

    const unexpected = [...seenByFile.keys()].filter((f) => !expectedSet.has(f)).sort();
    if (unexpected.length > 0) {
      problems.push(
        `Unexpected ${unexpected.length} reported test file(s) not in git ls-files: ${unexpected.slice(0, 10).join(', ')}${unexpected.length > 10 ? ', ...' : ''}`,
      );
    }

    const shouldCheckUnseenAllowlist =
      typeof checkUnseenAllowlist === 'boolean'
        ? checkUnseenAllowlist
        : allowlist !== NON_PASSED_ASSERTION_ALLOWLIST ||
          fs.existsSync(path.join(resolvedRoot, 'scripts/ci/verify-vitest-shards.mjs'));
    if (shouldCheckUnseenAllowlist) {
      for (const key of Object.keys(allowlist)) {
        if (!key.startsWith(`${normalizedSubdir}/`)) continue;
        if (!seenByFile.has(key)) {
          problems.push(
            `Orphaned allowlist entry not seen in any shard: ${key} — remove stale entry from NON_PASSED_ASSERTION_ALLOWLIST`,
          );
        }
      }
    }
  }

  return {
    ok: problems.length === 0,
    problems,
    summary: `VERIFIED: ${totalShards} shards${unitShardsPrefix ? ' (unit + non-unit)' : ''}${extraReports.length ? ` + ${extraReports.length} extra report(s)` : ''}, ${totalPassedSuites}/${expected.length} unique ${normalizedSubdir} test files passed (0 missing, 0 duplicates, 0 failures)`,
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const result = verifyShards({
    rootDir: args.root,
    subdir: args.subdir,
    shardsDir: args.shardsDir,
    totalShards: args.totalShards,
    unitShardsPrefix: args.unitShardsPrefix,
    extraReports: args.extraReports,
    excludeWebE2e: args.excludeWebE2e,
  });

  if (!result.ok) {
    for (const p of result.problems) {
      console.error(`ERROR: ${p}`);
    }
    process.exit(1);
  }

  console.log(result.summary);
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  try {
    main();
  } catch (err) {
    console.error(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
