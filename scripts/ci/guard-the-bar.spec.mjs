import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateGuardTheBarDiff, isGatePath, parseUnifiedDiffAddedLines } from './guard-the-bar.mjs';

describe('ML-22 Guard-the-Bar anti-loosening diff gate', () => {
  it('passes cleanly on normal production and test additions with no suppressions, skips, or stubs', () => {
    const cleanDiff = [
      'diff --git a/apps/server/src/modules/demo/demo.service.ts b/apps/server/src/modules/demo/demo.service.ts',
      '--- a/apps/server/src/modules/demo/demo.service.ts',
      '+++ b/apps/server/src/modules/demo/demo.service.ts',
      '@@ -10,0 +11,3 @@',
      '+export function add(a: number, b: number): number {',
      '+  return a + b;',
      '+}',
      'diff --git a/apps/server/src/modules/demo/demo.service.spec.ts b/apps/server/src/modules/demo/demo.service.spec.ts',
      '--- a/apps/server/src/modules/demo/demo.service.spec.ts',
      '+++ b/apps/server/src/modules/demo/demo.service.spec.ts',
      '@@ -1,0 +2,3 @@',
      "+it('adds two numbers', () => {",
      '+  expect(add(1, 2)).toBe(3);',
      '+});',
    ].join('\n');

    const res = evaluateGuardTheBarDiff(cleanDiff);
    assert.equal(res.ok, true);
    assert.equal(res.findings.length, 0);
    assert.equal(res.gateFilesModified.length, 0);
  });

  it('NEGATIVE CONTROL: rejects unexplained suppression pragmas while permitting pragmas with explicit inline rationale or ruling ID', () => {
    const dirtyDiff = [
      'diff --git a/apps/server/src/modules/demo/demo.service.ts b/apps/server/src/modules/demo/demo.service.ts',
      '+++ b/apps/server/src/modules/demo/demo.service.ts',
      '@@ -20,0 +21,4 @@',
      '+// eslint-disable-next-line @typescript-eslint/no-explicit-any',
      '+// @ts-ignore',
      '+// eslint-disable-next-line @typescript-eslint/no-explicit-any -- D-414: external SDK payload validated below',
      '+// @ts-expect-error reason: verifying negative type boundary in harness',
    ].join('\n');

    const res = evaluateGuardTheBarDiff(dirtyDiff);
    assert.equal(res.ok, false);
    assert.equal(res.findings.length, 2);
    assert.deepEqual(
      res.findings.map((f) => [f.rule, f.line]),
      [
        ['UNEXPLAINED_SUPPRESSION', 21],
        ['UNEXPLAINED_SUPPRESSION', 22],
      ],
    );
  });

  it('NEGATIVE CONTROL: rejects newly added test .skip, .only, .todo, xit, and fdescribe calls', () => {
    const skipDiff = [
      'diff --git a/apps/server/src/modules/demo/demo.service.spec.ts b/apps/server/src/modules/demo/demo.service.spec.ts',
      '+++ b/apps/server/src/modules/demo/demo.service.spec.ts',
      '@@ -5,0 +6,3 @@',
      "+it.skip('broken test silenced to go green', () => {});",
      "+describe.only('focused suite left behind', () => {});",
      "+xit('legacy xit skip', () => {});",
    ].join('\n');

    const res = evaluateGuardTheBarDiff(skipDiff);
    assert.equal(res.ok, false);
    assert.equal(res.findings.length, 3);
    assert.ok(res.findings.every((f) => f.rule === 'TEST_SKIP_OR_ONLY' && f.severity === 'CRITICAL'));
  });

  it('NEGATIVE CONTROL: rejects production TODO / Not implemented stub throws while allowing normal domain errors', () => {
    const stubDiff = [
      'diff --git a/apps/server/src/modules/demo/demo.service.ts b/apps/server/src/modules/demo/demo.service.ts',
      '+++ b/apps/server/src/modules/demo/demo.service.ts',
      '@@ -30,0 +31,3 @@',
      "+throw new Error('TODO: implement billing check later');",
      "+throw new Error('Not implemented yet');",
      "+throw new Error('Invoice amount must be positive');",
    ].join('\n');

    const res = evaluateGuardTheBarDiff(stubDiff);
    assert.equal(res.ok, false);
    assert.equal(res.findings.length, 2);
    assert.ok(res.findings.every((f) => f.rule === 'PRODUCTION_STUB_THROW'));
  });

  it('flags CI gate, workflow, and Release 0 manifest edits loudly and fails when --fail-on-gate-edit is enabled', () => {
    const gateDiff = [
      'diff --git a/.github/workflows/ci-cd.yml b/.github/workflows/ci-cd.yml',
      '+++ b/.github/workflows/ci-cd.yml',
      '@@ -10,0 +11,1 @@',
      '+# workflow touch',
      'diff --git a/scripts/proof-admission/manifests/shadowed-routes-live.json b/scripts/proof-admission/manifests/shadowed-routes-live.json',
      '+++ b/scripts/proof-admission/manifests/shadowed-routes-live.json',
      '@@ -1,0 +2,1 @@',
      '+"note": "test"',
    ].join('\n');

    assert.equal(isGatePath('.github/workflows/ci-cd.yml'), true);
    assert.equal(isGatePath('apps/server/src/app.module.ts'), false);

    const warnMode = evaluateGuardTheBarDiff(gateDiff);
    assert.equal(warnMode.ok, true);
    assert.deepEqual(warnMode.gateFilesModified, [
      '.github/workflows/ci-cd.yml',
      'scripts/proof-admission/manifests/shadowed-routes-live.json',
    ]);

    const strictMode = evaluateGuardTheBarDiff(gateDiff, { failOnGateEdit: true });
    assert.equal(strictMode.ok, false);
    assert.equal(strictMode.findings.length, 2);
    assert.ok(strictMode.findings.every((f) => f.rule === 'GATE_FILES_MODIFIED'));
  });

  it('tracks accurate target line numbers across multi-hunk diffs', () => {
    const parsed = parseUnifiedDiffAddedLines(
      [
        '+++ b/packages/shared/src/example.ts',
        '@@ -1,0 +42,2 @@',
        '+const a = 1;',
        '+const b = 2;',
      ].join('\n'),
    );
    assert.deepEqual(parsed.get('packages/shared/src/example.ts'), [
      { line: 42, text: 'const a = 1;' },
      { line: 43, text: 'const b = 2;' },
    ]);
  });
});
