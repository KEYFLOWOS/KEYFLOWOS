import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { parseNumstatLog, historyNumstat, historyNumstatForPaths } from '../git.mjs';
import {
  parseRulings,
  computeHotspots,
  isGeneratedHotspotPath,
  buildBundle,
} from '../lib.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const SHA = 'c'.repeat(40);

const BASE_RULINGS = parseRulings(
  ['### Owner rulings, 2026-11-22', '| D-222 | Standing owner directive. (`v1standing`) | all |'].join('\n'),
);

test('RR-HOTSPOT-SCANNER: buildBundle surfaces hotspots for existing write-set files with fix_commits and co_changed', () => {
  const X = 'apps/server/src/x.ts';
  const Y = 'apps/server/src/y.ts';
  const historyCommits = [
    { sha: '1'.repeat(40), subject: 'fix: bug 1', files: [{ path: X, added: 10, deleted: 2 }, { path: Y, added: 4, deleted: 1 }] },
    { sha: '2'.repeat(40), subject: 'fix(core): bug 2', files: [{ path: X, added: 5, deleted: 5 }, { path: Y, added: 3, deleted: 0 }] },
    { sha: '3'.repeat(40), subject: 'fix: bug 3', files: [{ path: X, added: 2, deleted: 1 }, { path: Y, added: 1, deleted: 1 }] },
    { sha: '4'.repeat(40), subject: 'feat: feature 1', files: [{ path: X, added: 20, deleted: 0 }, { path: Y, added: 8, deleted: 0 }] },
    { sha: '5'.repeat(40), subject: 'refactor: cleanup', files: [{ path: X, added: 4, deleted: 4 }, { path: Y, added: 2, deleted: 2 }] },
  ];
  const pkt = {
    id: 'HOT-1',
    title: 'Hotspot test packet',
    kind: 'fix',
    step: 3,
    lane: 'server',
    size: 'S',
    priority: 'P1',
    depends_on: [],
    files: [X, 'apps/server/src/new-file.ts'],
    decisions: [],
    scope: 'scope',
    definition_of_done: 'dod',
  };
  const b = buildBundle({
    plan: { packets: [pkt], r0_register: [], fixture_prefix_table: [] },
    packetId: 'HOT-1',
    rulings: BASE_RULINGS,
    statusById: { 'HOT-1': 'todo' },
    fileExists: (p) => p === X,
    mainSha: SHA,
    statusSource: 'test',
    historyCommits,
  });
  assert.equal(b.semantic_context.hotspots.length, 1);
  const h = b.semantic_context.hotspots[0];
  assert.equal(h.path, X);
  assert.equal(h.commits, 5);
  assert.equal(h.fix_commits, 3);
  assert.equal(h.churn, 53);
  assert.deepEqual(h.co_changed, [{ path: Y, together: 5 }]);
  assert.deepEqual(h.often_changes_with, [{ path: Y, together: 5 }]);
  assert.equal('author' in h, false);
});

test('RR-HOTSPOT-SCANNER: 250-file bulk commit excluded from co-change and counted in excluded_bulk', () => {
  const bulkFiles = Array.from({ length: 250 }, (_, i) => ({
    path: `apps/server/src/f${String(i).padStart(3, '0')}.ts`,
    added: 1,
    deleted: 0,
  }));
  const report = computeHotspots([
    { sha: 'a'.repeat(40), subject: 'chore: bulk tie-off', files: bulkFiles },
    {
      sha: 'b'.repeat(40),
      subject: 'fix: real pair',
      files: [
        { path: 'apps/server/src/f000.ts', added: 2, deleted: 1 },
        { path: 'apps/server/src/f001.ts', added: 2, deleted: 1 },
      ],
    },
  ]);
  assert.equal(report.excluded_bulk, 1);
  const f0 = report.files.find((f) => f.path === 'apps/server/src/f000.ts');
  assert.ok(f0);
  assert.deepEqual(f0.co_changed, [{ path: 'apps/server/src/f001.ts', together: 1 }]);
  const f200 = report.files.find((f) => f.path === 'apps/server/src/f200.ts');
  assert.ok(f200);
  assert.deepEqual(f200.co_changed, []);
});

test('RR-HOTSPOT-SCANNER: generated paths excluded, ties ordered by path, no author field anywhere', () => {
  assert.equal(isGeneratedHotspotPath('docs/reconstruction/handoff/V1-STATUS.json'), true);
  assert.equal(isGeneratedHotspotPath('docs/reconstruction/handoff/V1-STATUS.md'), true);
  assert.equal(isGeneratedHotspotPath('architecture/inventory.json'), true);
  assert.equal(isGeneratedHotspotPath('pnpm-lock.yaml'), true);
  assert.equal(isGeneratedHotspotPath('apps/server/src/app.ts'), false);

  const report = computeHotspots([
    {
      sha: '1'.repeat(40),
      subject: 'fix: tie test',
      author: 'must-never-leak@example.com',
      files: [
        { path: 'docs/reconstruction/handoff/V1-STATUS.json', added: 100, deleted: 50 },
        { path: 'architecture/dependencies.json', added: 50, deleted: 10 },
        { path: 'pnpm-lock.yaml', added: 999, deleted: 1 },
        { path: 'src/z.ts', added: 5, deleted: 5 },
        { path: 'src/a.ts', added: 5, deleted: 5 },
      ],
    },
  ]);
  assert.deepEqual(
    report.files.map((f) => f.path),
    ['src/a.ts', 'src/z.ts'],
  );
  const serialized = JSON.stringify(report);
  assert.equal(serialized.includes('author'), false);
  assert.equal(serialized.includes('must-never-leak'), false);
});

test('RR-HOTSPOT-SCANNER: parseNumstatLog parses NUL-delimited git numstat output cleanly', () => {
  const sha = 'd'.repeat(40);
  const raw = `\0H:${sha}\0S:fix: touch binary and ts\0\n12\t3\tsrc/a.ts\0-\t-\tassets/logo.png\0`;
  const parsed = parseNumstatLog(raw);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].sha, sha);
  assert.equal(parsed[0].subject, 'fix: touch binary and ts');
  assert.deepEqual(parsed[0].files, [
    { path: 'src/a.ts', added: 12, deleted: 3 },
    { path: 'assets/logo.png', added: 0, deleted: 0 },
  ]);
});

test('RR-HOTSPOT-SCANNER git integration: real git repo proves fix_commits > 0, co_changed, and scoped-vs-full equivalence', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kf-hotspots-'));
  try {
    const g = (args) =>
      execFileSync('git', args, {
        cwd: dir,
        encoding: 'utf8',
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: 'Test',
          GIT_AUTHOR_EMAIL: 'test@example.com',
          GIT_COMMITTER_NAME: 'Test',
          GIT_COMMITTER_EMAIL: 'test@example.com',
        },
      });
    g(['init', '-q']);
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'src/a.ts'), 'export const a = 1;\n');
    writeFileSync(join(dir, 'src/b.ts'), 'export const b = 1;\n');
    g(['add', '.']);
    g(['commit', '-q', '-m', 'feat: initial']);
    writeFileSync(join(dir, 'src/a.ts'), 'export const a = 2;\n');
    writeFileSync(join(dir, 'src/b.ts'), 'export const b = 2;\n');
    g(['add', '.']);
    g(['commit', '-q', '-m', 'fix: first bug']);
    writeFileSync(join(dir, 'src/a.ts'), 'export const a = 3;\n');
    writeFileSync(join(dir, 'src/b.ts'), 'export const b = 3;\n');
    g(['add', '.']);
    g(['commit', '-q', '-m', 'fix(core): second bug']);
    writeFileSync(join(dir, 'src/unrelated.ts'), 'export const u = 1;\n');
    g(['add', '.']);
    g(['commit', '-q', '-m', 'feat: unrelated']);

    const full = computeHotspots(historyNumstat(dir, 'HEAD'));
    const scoped = computeHotspots(historyNumstatForPaths(dir, 'HEAD', ['src/a.ts']));
    const fullA = full.files.find((f) => f.path === 'src/a.ts');
    const scopedA = scoped.files.find((f) => f.path === 'src/a.ts');
    assert.ok(fullA && scopedA);
    assert.deepEqual(scopedA, fullA);
    assert.equal(fullA.commits, 3);
    assert.equal(fullA.fix_commits, 2);
    assert.deepEqual(fullA.co_changed, [{ path: 'src/b.ts', together: 3 }]);
    assert.equal(JSON.stringify(full).includes('test@example.com'), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('RR-HOTSPOT-SCANNER CLI: bundle.mjs KEY-TOOL-ALLOWLIST --json and hotspots.mjs are deterministic and report flow-orchestrator.service.ts', () => {
  const isShallow =
    execFileSync('git', ['rev-parse', '--is-shallow-repository'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    }).trim() === 'true';

  const runBundle = () =>
    execFileSync('node', ['scripts/agent-memory/bundle.mjs', 'KEY-TOOL-ALLOWLIST', '--json', '--ref', 'HEAD'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
  const b1 = runBundle();
  const b2 = runBundle();
  assert.equal(b1, b2);
  const parsed = JSON.parse(b1);
  const flow = parsed.semantic_context.hotspots.find(
    (h) => h.path === 'apps/server/src/modules/ai/flow-orchestrator.service.ts',
  );
  assert.ok(flow, 'expected flow-orchestrator.service.ts in KEY-TOOL-ALLOWLIST hotspots');
  assert.ok(flow.commits >= 1, `expected commits >= 1, got ${flow.commits}`);
  if (!isShallow) {
    assert.ok(flow.fix_commits > 0, `expected fix_commits > 0 on full history, got ${flow.fix_commits}`);
  }

  const h1 = execFileSync('node', ['scripts/agent-memory/hotspots.mjs', '--ref', 'HEAD', '--top', '5'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  const h2 = execFileSync('node', ['scripts/agent-memory/hotspots.mjs', '--ref', 'HEAD', '--top', '5'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  assert.equal(h1, h2);
  const hs = JSON.parse(h1);
  assert.equal(hs.files.length, 5);
  assert.equal(h1.includes('"author"'), false);
});
