/**
 * FU-STATUS-SHALLOW-CLONE (RND-STATUS-ID-ALIAS section 1.4, OQ-ALIAS-03 default): on a shallow clone status.mjs sees
 * only part of history (the boundary commit appears to add every file), so it silently reports a wrong status.
 *
 *   SSC-01  a write on a shallow clone is refused, names the cause, and writes nothing.
 *   SSC-02  --check on a shallow clone is refused too: a comparison against a wrong status is not a verdict.
 *   SSC-03  --stdout on a shallow clone still prints (CI's default checkout is shallow, and lib.spec.mjs runs it there),
 *           with a warning on stderr.
 *   SSC-04  a full clone of the same repository writes as before.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const STATUS_SCRIPT = path.join(here, '..', 'status.mjs');
const PLAN = 'docs/reconstruction/V1-PLAN-RECUT.json';
const VERIFICATION = 'docs/reconstruction/handoff/V1-VERIFICATION.json';
const STATUS_JSON = 'docs/reconstruction/handoff/V1-STATUS.json';
const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' };

const fixturePlan = {
  _about: { snapshot: '2026-12-01' },
  validation: { critical_path: [] },
  packets: [{ id: 'FIX-A', title: 'fixture', step: 3, lane: 'server', size: 'S', priority: 'P1', track: 'launch', depends_on: [], files: ['apps/server/src/a.ts'] }],
};

/** An origin with three commits, and a clone of it: shallow (depth 1) or full. Returns { base, clone }. */
function fixture({ shallow }) {
  const base = fs.mkdtempSync(path.join(tmpdir(), 'kf-shallow-'));
  const origin = path.join(base, 'origin');
  fs.mkdirSync(origin);
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env }).trim();
  const put = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(origin, rel)), { recursive: true });
    fs.writeFileSync(path.join(origin, rel), text);
  };
  git(origin, 'init', '-q', '-b', 'main');
  git(origin, 'config', 'core.autocrlf', 'false');
  put(PLAN, `${JSON.stringify(fixturePlan, null, 1)}\n`);
  put(VERIFICATION, `${JSON.stringify({ _about: {}, checks: [] }, null, 1)}\n`);
  git(origin, 'add', '.');
  git(origin, 'commit', '-q', '-m', 'chore: init');
  put('apps/server/src/a.ts', 'export const a = 1;\n');
  git(origin, 'add', '.');
  git(origin, 'commit', '-q', '-m', 'fix(server): FIX-A');
  put('README.md', 'x\n');
  git(origin, 'add', '.');
  git(origin, 'commit', '-q', '-m', 'docs: readme');
  const clone = path.join(base, 'clone');
  execFileSync('git', ['clone', '-q', ...(shallow ? ['--depth', '1'] : []), pathToFileURL(origin).href, clone], { env });
  assert.equal(git(clone, 'rev-parse', '--is-shallow-repository'), String(shallow));
  return { base, clone };
}

const run = (cwd, args) => spawnSync(process.execPath, [STATUS_SCRIPT, ...args], { cwd, encoding: 'utf8' });
const cleanup = ({ base }) => fs.rmSync(base, { recursive: true, force: true });

test('SSC-01: a write on a shallow clone is refused and nothing is written', () => {
  const f = fixture({ shallow: true });
  try {
    const r = run(f.clone, []);
    assert.notEqual(r.status, 0, r.stdout);
    assert.match(r.stderr, /shallow/i);
    assert.match(r.stderr, /fetch --unshallow/);
    assert.equal(fs.existsSync(path.join(f.clone, STATUS_JSON)), false);
  } finally {
    cleanup(f);
  }
});

test('SSC-02: --check on a shallow clone is refused', () => {
  const f = fixture({ shallow: true });
  try {
    const r = run(f.clone, ['--check']);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /shallow/i);
    assert.doesNotMatch(r.stdout, /is current/);
  } finally {
    cleanup(f);
  }
});

test('SSC-03: --stdout on a shallow clone prints, with a warning on stderr', () => {
  const f = fixture({ shallow: true });
  try {
    const r = run(f.clone, ['--stdout']);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /# V1 status \(generated\)/);
    assert.match(r.stderr, /warning: .*shallow/i);
  } finally {
    cleanup(f);
  }
});

test('SSC-04: a full clone writes as before, with no shallow warning', () => {
  const f = fixture({ shallow: false });
  try {
    const r = run(f.clone, []);
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(r.stderr, /shallow/i);
    assert.equal(fs.existsSync(path.join(f.clone, STATUS_JSON)), true);
  } finally {
    cleanup(f);
  }
});
