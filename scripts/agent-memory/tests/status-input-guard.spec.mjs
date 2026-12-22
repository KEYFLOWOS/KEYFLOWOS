/**
 * V1-FU-STATUS-INPUT-GUARD: follow-ups from the reviews of PR #425 (HB-PLAN-TRUTH). RED pins.
 *
 *   SIG-01  the journey census differs between the ref and the working tree: status.mjs refuses to write and names it.
 *   SIG-02  the census is at the ref but absent from the working tree (or the reverse): refused.
 *   SIG-03  the census is absent on both sides: the write goes ahead (refs from before the census existed).
 *   SIG-04  --stdout and --check are never refused for a census mismatch.
 *   SIG-05  every derivation the status can emit has a legend entry: each todo derivation plus "+partial", and
 *           every row of the status built from this tree (journey suffixes aside).
 *   SIG-06  next.mjs: a ledger blocked_by naming a PROGRAMME-PLAN-001 external id is known, not an error.
 *   SIG-07  git.mjs treeRefMismatches ignores CRLF against LF (core.autocrlf=true checkouts), but still sees a real
 *           difference.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as nextMod from '../next.mjs';
import * as gitMod from '../git.mjs';
import * as lib from '../lib.mjs';
import * as statusMod from '../status.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..', '..');
const STATUS_SCRIPT = path.join(here, '..', 'status.mjs');
const PLAN = 'docs/reconstruction/V1-PLAN-RECUT.json';
const VERIFICATION = 'docs/reconstruction/handoff/V1-VERIFICATION.json';
const CENSUS = 'docs/reconstruction/journeys/JOURNEY-STEP-CENSUS.json';
const STATUS_JSON = 'docs/reconstruction/handoff/V1-STATUS.json';

const fixturePlan = {
  _about: { snapshot: '2026-12-01' },
  validation: { critical_path: [] },
  packets: [
    {
      id: 'FIX-A', title: 'fixture packet', kind: 'new', step: 3, lane: 'server', size: 'S', priority: 'P1', track: 'launch',
      depends_on: [], files: ['apps/server/src/a.ts'], decisions: [], scope: 's', definition_of_done: 'd', journeys: [], bugs: [],
    },
  ],
};
const verification = { _about: {}, checks: [] };
const censusGreen = { recorded_run: { run_id: '1', sha: 'abc1234', jobs: {} }, rows: [{ id: 'S1', file: 'f.spec.ts', title: 'S1 x', owners: ['FIX-A'], state_on_main: 'green' }] };
const censusRed = { recorded_run: { run_id: '2', sha: 'abc1234', jobs: {} }, rows: [{ id: 'S1', file: 'f.spec.ts', title: 'S1 x', owners: ['FIX-A'], state_on_main: 'red' }] };

function fixtureRepo({ atRef = {}, inTree = {}, removeInTree = [] }) {
  const repo = fs.mkdtempSync(path.join(tmpdir(), 'kf-input-guard-'));
  const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' };
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', env }).trim();
  const put = (rel, value) => {
    fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    fs.writeFileSync(path.join(repo, rel), typeof value === 'string' ? value : `${JSON.stringify(value, null, 1)}\n`);
  };
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  put(PLAN, fixturePlan);
  put(VERIFICATION, verification);
  for (const [rel, v] of Object.entries(atRef)) put(rel, v);
  git('add', '.');
  git('commit', '-q', '-m', 'chore: init');
  put('apps/server/src/a.ts', 'export const a = 1;\n');
  git('add', '.');
  git('commit', '-q', '-m', 'fix(server): FIX-A server half');
  for (const [rel, v] of Object.entries(inTree)) put(rel, v);
  for (const rel of removeInTree) fs.rmSync(path.join(repo, rel));
  return repo;
}

const runStatus = (repo, args) => spawnSync(process.execPath, [STATUS_SCRIPT, ...args], { cwd: repo, encoding: 'utf8' });
const cleanup = (repo) => fs.rmSync(repo, { recursive: true, force: true });

test('SIG-01: the census differs between the ref and the tree: refuse to write, name the census', () => {
  const repo = fixtureRepo({ atRef: { [CENSUS]: censusGreen }, inTree: { [CENSUS]: censusRed } });
  try {
    const r = runStatus(repo, ['--ref', 'main']);
    assert.notEqual(r.status, 0, 'the write must be refused');
    assert.match(r.stderr, /refus/i);
    assert.match(r.stderr, /JOURNEY-STEP-CENSUS\.json differs/);
    assert.equal(fs.existsSync(path.join(repo, STATUS_JSON)), false, 'no status file may be written');
  } finally {
    cleanup(repo);
  }
});

test('SIG-02: the census is on one side only: refused either way', () => {
  for (const [opts, re] of [
    [{ atRef: { [CENSUS]: censusGreen }, removeInTree: [CENSUS] }, /JOURNEY-STEP-CENSUS\.json is at main .* but absent from the working tree/],
    [{ inTree: { [CENSUS]: censusRed } }, /JOURNEY-STEP-CENSUS\.json is in the working tree but absent at main/],
  ]) {
    const repo = fixtureRepo(opts);
    try {
      const r = runStatus(repo, ['--ref', 'main']);
      assert.notEqual(r.status, 0, r.stdout);
      assert.match(r.stderr, re);
      assert.equal(fs.existsSync(path.join(repo, STATUS_JSON)), false);
    } finally {
      cleanup(repo);
    }
  }
});

test('SIG-03: the census is absent on both sides: the write goes ahead', () => {
  const repo = fixtureRepo({});
  try {
    const r = runStatus(repo, ['--ref', 'main']);
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(r.stderr, /refus/i);
    assert.equal(fs.existsSync(path.join(repo, STATUS_JSON)), true);
  } finally {
    cleanup(repo);
  }
});

test('SIG-04: --stdout and --check are never refused for a census mismatch', () => {
  const repo = fixtureRepo({ atRef: { [CENSUS]: censusGreen }, inTree: { [CENSUS]: censusRed } });
  try {
    const out = runStatus(repo, ['--ref', 'main', '--stdout']);
    assert.equal(out.status, 0, out.stderr);
    assert.doesNotMatch(out.stderr, /refus/i);
    const check = runStatus(repo, ['--ref', 'main', '--check']);
    assert.match(check.stdout, /V1-STATUS is (current|STALE)/);
    assert.doesNotMatch(check.stderr, /refus/i);
  } finally {
    cleanup(repo);
  }
});

const legendOf = (status) => status._generated.how_status_is_derived;
const JOURNEY_SUFFIX = /\+journey-(red(\(stale-run\))?|unproven)$/;

test('SIG-05: every derivation the status can emit has a legend entry', () => {
  const status = statusMod.generate(root, 'HEAD');
  const legend = legendOf(status);
  // Every todo derivation can gain "+partial" through applyVerification.
  const todoBases = [...new Set(status.packets.filter((p) => p.status === 'todo').map((p) => p.derived_from))];
  for (const base of ['reverted', 'prior-status-file', 'no-evidence', ...todoBases]) {
    const d = lib.applyVerification({ id: 'X', status: 'todo', derived_from: base, uncertain: false }, { id: 'X', verdict: 'PARTIAL' });
    assert.ok(legend[d.derived_from], `legend entry for ${d.derived_from}`);
  }
  // FU-STATUS-LEGEND-ONE-SIDE: code-commit-one-side and code-commit-subject can combine with all four verdicts.
  for (const base of ['code-commit-one-side', 'code-commit-subject']) {
    for (const verdict of ['VERIFIED', 'PARTIAL', 'MOOT', 'NOT_FOUND']) {
      const d = lib.applyVerification(
        { id: 'X', status: base === 'code-commit-one-side' ? 'in-progress' : 'done', derived_from: base, uncertain: true },
        { id: 'X', verdict },
      );
      assert.ok(legend[d.derived_from], `legend entry for ${d.derived_from}`);
    }
  }
  for (const p of status.packets) {
    const base = p.derived_from.replace(JOURNEY_SUFFIX, '');
    assert.ok(legend[base], `${p.id}: legend entry for ${base}`);
  }
});

test('SIG-08: every direct git invocation that decides packet status passes --no-replace-objects (FU-SRD-NO-REPLACE-OBJECTS)', () => {
  const checkedFiles = [
    'scripts/agent-memory/git.mjs',
    'scripts/agent-memory/status.mjs',
    'scripts/agent-memory/journey-census.mjs',
  ];
  const directGitCall = /(?:execFileSync|spawnSync)\(\s*'git'\s*,\s*\[([^\]]+)\]/g;
  for (const rel of checkedFiles) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    let match;
    let count = 0;
    while ((match = directGitCall.exec(src)) !== null) {
      count += 1;
      assert.ok(
        match[1].includes('--no-replace-objects'),
        `${rel}: direct git invocation missing --no-replace-objects: [${match[1].trim()}]`,
      );
    }
    assert.ok(count > 0, `${rel}: expected at least one direct git invocation`);
  }
});

test('SIG-06: a ledger blocked_by naming an external id is known', () => {
  assert.equal(typeof nextMod.ledgerKnownIds, 'function', 'next.mjs exports ledgerKnownIds');
  const v1 = { packets: [{ id: 'V-1' }] };
  const plan = { packets: [{ id: 'P-1' }], external_ids: { 'EXT-1': { status: 'done', evidence: ['x'] } } };
  const known = nextMod.ledgerKnownIds(v1, plan);
  for (const id of ['V-1', 'P-1', 'EXT-1']) assert.ok(known.has(id), id);
  const item = { id: 'IF-1', stage: 'fix', party: 'claude', waiting_on: 'claude', next_action: 'build', blocked_by: ['EXT-1'] };
  const ledger = { _about: { lane_to_party: {} }, in_flight: [item], owner_queue: [], follow_ups: [] };
  const errs = nextMod.validateLedger(ledger, { knownIds: known });
  assert.ok(!errs.some((e) => e.includes('blocked_by unknown id EXT-1')), errs.join('; '));
  const errs2 = nextMod.validateLedger({ ...ledger, in_flight: [{ ...item, blocked_by: ['NOWHERE-1'] }] }, { knownIds: known });
  assert.ok(errs2.some((e) => e.includes('blocked_by unknown id NOWHERE-1')), 'a truly unknown id is still an error');
});

test('SIG-07: treeRefMismatches ignores CRLF against LF but sees a real difference', () => {
  const repo = fixtureRepo({ atRef: { [CENSUS]: censusGreen } });
  try {
    const lf = fs.readFileSync(path.join(repo, CENSUS), 'utf8');
    fs.writeFileSync(path.join(repo, CENSUS), lf.replace(/\n/g, '\r\n'));
    assert.deepEqual(gitMod.treeRefMismatches(repo, 'main', [CENSUS]), [], 'line endings alone are not a difference');
    fs.writeFileSync(path.join(repo, CENSUS), `${JSON.stringify(censusRed, null, 1)}\r\n`.replace(/\n/g, '\r\n'));
    assert.equal(gitMod.treeRefMismatches(repo, 'main', [CENSUS]).length, 1, 'a content change is still a difference');
  } finally {
    cleanup(repo);
  }
});
