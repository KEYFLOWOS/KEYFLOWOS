/**
 * V1-FU-LEDGER-273: the local worker reads the control-room ledger.
 *
 * The worker polled the archived #80 only, so a ChatGPT DIRECTIVE or HOLD on
 * the active #273 never reached it. It now reads every issue listed in
 * scripts/agent-control/control-room.json, selects over all of them in one
 * fold, serves (and posts to) the last listed issue, and treats any unreadable
 * issue as an unreadable control channel.
 *
 * These run the real claude-worker.ps1 tick with -DryRun under pwsh (Linux
 * included) against fixtures/stub-gh.ps1 with one comment file per issue, so
 * no network and no Claude session is involved. The Windows-only proofs
 * (tests/windows/) cover the escalation post and the machine lock, on the
 * Windows worker-proof leg of CI.
 *
 * In CI a missing PowerShell fails these rather than skipping (D-61).
 *
 * Run: node --test scripts/agent-control/tests/worker-ledger.spec.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PS } from './helpers/powershell.mjs';

const WORKER = 'scripts/agent-control/claude-worker.ps1';
const STUB_GH = 'scripts/agent-control/fixtures/stub-gh.ps1';
const STUB_CLAUDE = 'scripts/agent-control/fixtures/stub-claude.ps1';
const OWNER = 'SaCH-PRO';

const ci = ['1', 'true', 'yes'].includes(String(process.env.CI ?? '').toLowerCase())
  || String(process.env.GITHUB_ACTIONS ?? '').toLowerCase() === 'true'
  || process.env.KF_REQUIRE_POWERSHELL === '1';
const opts = { skip: PS || ci ? false : 'no PowerShell available' };

let clock = Date.parse('2026-11-01T00:00:00Z');
let nextId = 8000;

/** A control-room comment as `gh issue view --json comments` returns it; each call is newer. */
function comment(issue, { id, type = 'DIRECTIVE', packet = 'KF-LEDGER-001', control_effect }) {
  const fields = {
    message_id: id, message_type: type, packet_id: packet, sender: 'chatgpt',
    source_main: 'null', implementation_branch: 'null', state: type === 'HOLD' ? 'BLOCKED' : 'RELEASED',
    health: 'GREEN', scope_changed: 'false', production_touched: 'false',
  };
  if (control_effect) fields.control_effect = control_effect;
  clock += 60000;
  nextId += 1;
  return {
    author: { login: OWNER },
    body: ['```yaml', ...Object.entries(fields).map(([k, v]) => `${k}: ${v}`), '```'].join('\n'),
    createdAt: new Date(clock).toISOString().replace('.000Z', 'Z'),
    includesCreatedEdit: false,
    url: `https://github.com/${OWNER}/KEYFLOWOS/issues/${issue}#issuecomment-${nextId}`,
  };
}

/** One worker tick over per-issue comments; `extra` adds worker arguments. */
function tick(byIssue, { unreadable = [], extra = [] } = {}) {
  assert.ok(PS, 'PowerShell is required for the worker ledger proofs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-worker-ledger-'));
  try {
    fs.mkdirSync(path.join(root, '.agent-control', '.worker'), { recursive: true });
    const env = { ...process.env, KF_STUB_GH_VIEW_LOG: path.join(root, 'views.log'), KF_STUB_GH_LOG: path.join(root, 'gh.log') };
    for (const [n, comments] of Object.entries(byIssue)) {
      const file = path.join(root, `issue-${n}.json`);
      fs.writeFileSync(file, JSON.stringify({ comments }), 'utf8');
      env[`KF_STUB_COMMENTS_${n}`] = file;
    }
    // Nothing falls through to a shared file: an issue without its own file is not served.
    env.KF_STUB_COMMENTS = path.join(root, 'no-such-file.json');
    if (unreadable.length) env.KF_STUB_UNREADABLE = unreadable.join(',');
    const run = spawnSync(PS, [
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.resolve(WORKER),
      '-DryRun', '-RepoRoot', root, '-LockRoot', path.join(root, 'locks'),
      '-GhPath', path.resolve(STUB_GH), '-ClaudePath', path.resolve(STUB_CLAUDE), ...extra,
    ], { encoding: 'utf8', timeout: 180000, env });
    const views = fs.existsSync(env.KF_STUB_GH_VIEW_LOG) ? fs.readFileSync(env.KF_STUB_GH_VIEW_LOG, 'utf8').split(/\r?\n/).filter(Boolean) : [];
    const logFile = path.join(root, '.agent-control', '.worker', 'worker.log');
    const log = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '';
    return { status: run.status, out: `${run.stdout}\n${run.stderr}`, views, log };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('worker ledger: a DIRECTIVE on the active #273 is selected over an older one on #80, and both issues are read', opts, () => {
  const r = tick({ 80: [comment(80, { id: 'CG-DIRECTIVE-LEDGER-OLD-080' })], 273: [comment(273, { id: 'CG-DIRECTIVE-LEDGER-NEW-273' })] });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /DRY RUN: would invoke claude for CG-DIRECTIVE-LEDGER-NEW-273/, r.out);
  assert.deepEqual([...new Set(r.views)].sort(), ['273', '80']);
});

test('worker ledger: a HOLD on #273 newer than a #80 DIRECTIVE wakes nothing', opts, () => {
  const r = tick({
    80: [comment(80, { id: 'CG-DIRECTIVE-LEDGER-HELD-080' })],
    273: [comment(273, { id: 'CG-HOLD-LEDGER-273', type: 'HOLD', control_effect: 'HOLD_SET' })],
  });
  assert.equal(r.status, 0, r.out);
  assert.doesNotMatch(r.out, /would invoke claude/, r.out);
  assert.doesNotMatch(r.out, /unprocessed DIRECTIVE: CG-DIRECTIVE-LEDGER-HELD-080/, r.out);
});

test('worker ledger: an unreadable ledger issue stops the tick before any selection', opts, () => {
  for (const bad of ['80', '273']) {
    const r = tick({ 80: [comment(80, { id: `CG-DIRECTIVE-LEDGER-U80-${bad}` })], 273: [comment(273, { id: `CG-DIRECTIVE-LEDGER-U273-${bad}` })] }, { unreadable: [bad] });
    assert.doesNotMatch(r.out, /would invoke claude/, `#${bad} unreadable: ${r.out}`);
    assert.ok(r.views.includes(bad), `#${bad} was asked for: ${r.views}`);
    assert.match(r.out + r.log, /could not read the control issue/, `#${bad} unreadable: ${r.out}`);
  }
});

test('worker ledger: the worker serves the active issue #273 by default', opts, () => {
  const r = tick({ 80: [], 273: [] }, { extra: ['-Status'] });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /machine\s+: free -- SaCH-PRO\/KEYFLOWOS issue 273\b/, r.out);
});

test('worker ledger: an explicit -IssueNumber reads that issue alone', opts, () => {
  const r = tick({ 81: [comment(81, { id: 'CG-DIRECTIVE-LEDGER-ONLY-081' })], 80: [], 273: [] }, { extra: ['-IssueNumber', '81'] });
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /DRY RUN: would invoke claude for CG-DIRECTIVE-LEDGER-ONLY-081/, r.out);
  assert.deepEqual([...new Set(r.views)], ['81']);
});
