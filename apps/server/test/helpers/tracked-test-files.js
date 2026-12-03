/**
 * The server test files CI runs: the git index (tracked and staged), not the
 * directory as it is at this instant (FU-K12-P41-PROBE-RACE, record
 * docs/reconstruction/rnd/RND-K-K12-P41-PROBE-RACE.md).
 *
 * A census that walks apps/server/test with readdirSync also sees a file that
 * another spec holds there for a moment: the K12-P41 negative control writes an
 * untracked probe spec into the real checkout for the length of a child proof
 * run, and test-coverage-gating.spec.ts, in a concurrent worker, judged it an
 * orphan. CI's own completeness check (scripts/ci/verify-vitest-shards.mjs)
 * already defines the set as `git ls-files`; this is the same definition.
 *
 * A committed or staged file is listed, so `git add` is enough for a local
 * signal. A never-staged file cannot reach CI and is still labelled by the
 * proof runner (untracked source file, NOT-EXACT-HEAD). Fails closed: a git
 * error throws instead of returning an empty list.
 *
 * JavaScript on purpose, like sql-like.js: see its header (TS6059).
 */
import { spawnSync } from 'node:child_process';

const TEST_FILE = /\.(spec|test)\.[cm]?[jt]sx?$/;
const SKIPPED_DIR = /(^|\/)(node_modules|dist|coverage)\//;

/**
 * @param {string} serverRoot absolute path of the package (apps/server)
 * @param {readonly string[]} roots directories under it, e.g. ['src', 'test']
 * @returns {string[]} sorted posix paths relative to serverRoot
 */
export function trackedTestFiles(serverRoot, roots) {
  if (!Array.isArray(roots) || roots.length === 0) {
    throw new TypeError('trackedTestFiles: expected at least one root directory');
  }
  const res = spawnSync('git', ['ls-files', '-z', '--', ...roots], {
    cwd: serverRoot,
    encoding: 'utf8',
  });
  if (res.error || res.status !== 0) {
    throw new Error(
      `git ls-files failed in ${serverRoot}: ${res.error?.message ?? (res.stderr || `exit ${res.status}`).trim()}`,
    );
  }
  // Without --full-name, git prints paths relative to cwd (serverRoot).
  return [
    ...new Set(
      res.stdout
        .split('\0')
        .filter(Boolean)
        .filter((rel) => TEST_FILE.test(rel) && !SKIPPED_DIR.test(rel)),
    ),
  ].sort();
}
