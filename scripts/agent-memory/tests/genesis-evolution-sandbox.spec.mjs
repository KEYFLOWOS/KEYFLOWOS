import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  inspectPatchSafety,
  resolveShellCommand,
  runIsolatedEvolutionCycle,
  verifyIndependentReview,
} from '../../genesis/run-evolution-sandbox.mjs';

function createFixtureRepo({ introduceBug = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keyflow-kg06-fixture-'));
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'pipe' });
  execFileSync('git', ['config', 'user.email', 'genesis-test@keyflowos.local'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 'Genesis Test'], { cwd: dir });

  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'src', 'discount.mjs'),
    introduceBug
      ? 'export function applyDiscountCents(total, pct) {\n  // Deliberate bug: fails to reject pct > 100\n  return total - Math.round((total * pct) / 100);\n}\n'
      : 'export function applyDiscountCents(total, pct) {\n  if (pct < 0 || pct > 100) throw new RangeError("INVALID_DISCOUNT_PCT");\n  return total - Math.round((total * pct) / 100);\n}\n',
    'utf8',
  );
  fs.writeFileSync(
    path.join(dir, 'src', 'discount.spec.mjs'),
    [
      "import test from 'node:test';",
      "import assert from 'node:assert/strict';",
      "import { applyDiscountCents } from './discount.mjs';",
      "test('computes valid discount', () => {",
      '  assert.equal(applyDiscountCents(1000, 10), 900);',
      '});',
      "test('rejects discount > 100% (E03 conservation)', () => {",
      '  assert.throws(() => applyDiscountCents(1000, 150), /INVALID_DISCOUNT_PCT/);',
      '});',
      '',
    ].join('\n'),
    'utf8',
  );

  execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'pipe' });
  execFileSync('git', ['commit', '-m', 'seed fixture'], { cwd: dir, stdio: 'pipe' });
  return dir;
}

describe('KEY-GENESIS-001 (KG-06 / RD-027): Isolated worktree evolution sandbox & boundary controls', () => {
  it('runs real pre-fix RED -> patch -> post-fix GREEN inside isolated git worktree with zero residue', async () => {
    const repo = createFixtureRepo({ introduceBug: true });
    try {
      const result = await runIsolatedEvolutionCycle({
        repoRoot: repo,
        missionId: 'KEY-GENESIS-001',
        packetId: 'KG-06-TEST',
        reproCommand: ['node', '--test', 'src/discount.spec.mjs'],
        applyPatch: (wt) => {
          fs.writeFileSync(
            path.join(wt, 'src', 'discount.mjs'),
            'export function applyDiscountCents(total, pct) {\n  if (pct < 0 || pct > 100) throw new RangeError("INVALID_DISCOUNT_PCT");\n  return total - Math.round((total * pct) / 100);\n}\n',
            'utf8',
          );
        },
      });

      assert.equal(result.ok, true);
      assert.equal(result.receipt.schema, 'keyflowos.genesis.evolution-receipt.v1');
      assert.notEqual(result.receipt.redProof.exitCode, 0);
      assert.equal(result.receipt.greenProof.exitCode, 0);
      assert.match(result.receipt.diffSha256, /^[a-f0-9]{64}$/);
      assert.equal(result.receipt.governance.autoMerge, false);
      assert.equal(result.receipt.governance.productionMutation, false);

      // Ensure worktree was completely cleaned up and main checkout untouched
      const worktrees = execFileSync('git', ['worktree', 'list'], { cwd: repo, encoding: 'utf8' });
      assert.equal(worktrees.trim().split('\n').length, 1);
      const origContent = fs.readFileSync(path.join(repo, 'src', 'discount.mjs'), 'utf8');
      assert.ok(origContent.includes('Deliberate bug'), 'Main repo must never be mutated by sandbox');
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it('negative control: aborts fail-closed when patch touches forbidden governance/workflow path', async () => {
    const repo = createFixtureRepo({ introduceBug: true });
    try {
      const result = await runIsolatedEvolutionCycle({
        repoRoot: repo,
        reproCommand: ['node', '--test', 'src/discount.spec.mjs'],
        applyPatch: (wt) => {
          fs.mkdirSync(path.join(wt, '.github', 'workflows'), { recursive: true });
          fs.writeFileSync(path.join(wt, '.github', 'workflows', 'ci-cd.yml'), 'name: tampered\n', 'utf8');
        },
      });

      assert.equal(result.ok, false);
      assert.equal(result.code, 'FORBIDDEN_BOUNDARY_PATH');
      assert.equal(result.receipt, null);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it('negative control: aborts fail-closed when patch weakens test via .skip or assertion deletion', async () => {
    const repo = createFixtureRepo({ introduceBug: true });
    try {
      const result = await runIsolatedEvolutionCycle({
        repoRoot: repo,
        reproCommand: ['node', '--test', 'src/discount.spec.mjs'],
        applyPatch: (wt) => {
          const specPath = path.join(wt, 'src', 'discount.spec.mjs');
          const orig = fs.readFileSync(specPath, 'utf8');
          fs.writeFileSync(specPath, orig.replace("test('rejects discount", "test.skip('rejects discount"), 'utf8');
        },
      });

      assert.equal(result.ok, false);
      assert.equal(result.code, 'TEST_WEAKENING_DETECTED');
      assert.equal(result.receipt, null);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it('negative control: refuses vacuous repro that is already GREEN before patching', async () => {
    const repo = createFixtureRepo({ introduceBug: false });
    try {
      const result = await runIsolatedEvolutionCycle({
        repoRoot: repo,
        reproCommand: ['node', '--test', 'src/discount.spec.mjs'],
        applyPatch: () => {},
      });

      assert.equal(result.ok, false);
      assert.equal(result.code, 'VACUOUS_REPRO_ALREADY_GREEN');
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it('negative control: inspectPatchSafety blocks secrets and verifyIndependentReview blocks self-review', () => {
    const secretCheck = inspectPatchSafety('+++ b/src/a.ts\n+const key = "sk-1234567890abcdefghij1234";\n', ['src/a.ts']);
    assert.equal(secretCheck.safe, false);
    assert.equal(secretCheck.violations[0].code, 'SECRET_LEAK_DETECTED');

    const selfRev = verifyIndependentReview(
      { authorId: 'key-worker', reviewerId: 'key-worker', verdict: 'CONFIRMED', ciGreen: true, commitSha: 'sha1' },
      'sha1',
    );
    assert.equal(selfRev.valid, false);
    assert.ok(selfRev.reasons.includes('self_review_prohibited'));

    const validRev = verifyIndependentReview(
      { authorId: 'key-worker', reviewerId: 'claude-reviewer', verdict: 'CONFIRMED', ciGreen: true, commitSha: 'sha1' },
      'sha1',
    );
    assert.equal(validRev.valid, true);
  });

  it('resolves cross-platform shell commands cleanly for arrays, POSIX, and Windows', () => {
    assert.deepEqual(resolveShellCommand(['node', '--version'], 'win32'), ['node', '--version']);
    assert.deepEqual(resolveShellCommand('echo ok', 'linux'), ['bash', '-lc', 'echo ok']);
    const winCmd = resolveShellCommand('echo ok', 'win32');
    assert.equal(winCmd[winCmd.length - 1], 'echo ok');
    assert.ok(winCmd[0] === 'cmd.exe' || winCmd[0].toLowerCase().endsWith('bash.exe'));
  });

  it('honors custom worktreeBaseDir and leaves zero residue inside it after completion', async () => {
    const repo = createFixtureRepo({ introduceBug: true });
    const customWtBase = fs.mkdtempSync(path.join(os.tmpdir(), 'keyflow-custom-wt-base-'));
    try {
      let seenWorktreeDir = '';
      const result = await runIsolatedEvolutionCycle({
        repoRoot: repo,
        worktreeBaseDir: customWtBase,
        reproCommand: ['node', '--test', 'src/discount.spec.mjs'],
        applyPatch: (wt) => {
          seenWorktreeDir = wt;
          fs.writeFileSync(
            path.join(wt, 'src', 'discount.mjs'),
            'export function applyDiscountCents(total, pct) {\n  if (pct < 0 || pct > 100) throw new RangeError("INVALID_DISCOUNT_PCT");\n  return total - Math.round((total * pct) / 100);\n}\n',
            'utf8',
          );
        },
      });
      assert.equal(result.ok, true);
      assert.ok(seenWorktreeDir.startsWith(customWtBase), 'worktree must be created inside custom worktreeBaseDir');
      assert.deepEqual(fs.readdirSync(customWtBase), [], 'custom worktreeBaseDir must have zero residue');
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
      fs.rmSync(customWtBase, { recursive: true, force: true });
    }
  });
});
