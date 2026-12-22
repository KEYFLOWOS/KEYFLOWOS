/**
 * FU-L-005 (MOCK-RESET-CENSUS, RND-F-PIPELINE packet 6):
 *
 * `vitest.unit.config.ts` runs unit specs with `isolate: false` and
 * `sequence.shuffle: true`. Under `isolate: false`, `vi.mock()` is scoped per
 * file, but the module registry is shared across files in the same worker. Any
 * unit spec that mocks a bare package specifier (e.g. `'bullmq'`, `'openai'`,
 * `'resend'`, `'stripe'`, `'@supabase/supabase-js'`) MUST:
 *   1. reset the module registry before its static imports via
 *      `vi.hoisted(() => { ... vi.resetModules(); ... })`, AND
 *   2. reset the module registry in `afterAll(...)` so its mocked copy of
 *      dependent services never leaks into subsequent specs in the same worker.
 *
 * Zero allowlist. Every new spec that mocks a bare package must comply.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';

const SERVER_ROOT = path.resolve(__dirname, '../../..');
const SRC_DIR = path.join(SERVER_ROOT, 'src');
const TEST_DIR = path.join(SERVER_ROOT, 'test');

const EXCLUDED_TEST_SUFFIX_RE = /\.(?:integration|e2e|smoke)\.test\.ts$/;

function walkUnitSpecs(): string[] {
  const out: string[] = [];

  const walk = (dir: string, matcher: (name: string) => boolean) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === 'dist') continue;
        walk(full, matcher);
      } else if (entry.isFile() && matcher(entry.name)) {
        out.push(full);
      }
    }
  };

  walk(SRC_DIR, (name) => name.endsWith('.spec.ts'));
  walk(TEST_DIR, (name) => name.endsWith('.test.ts') && !EXCLUDED_TEST_SUFFIX_RE.test(name));

  return out.sort();
}

function isCallTo(node: ts.CallExpression, objectName: string, methodName: string): boolean {
  const expr = node.expression;
  return (
    ts.isPropertyAccessExpression(expr) &&
    ts.isIdentifier(expr.expression) &&
    expr.expression.text === objectName &&
    expr.name.text === methodName
  );
}

function subtreeContainsResetModules(root: ts.Node): boolean {
  let found = false;
  const visit = (node: ts.Node) => {
    if (found) return;
    if (ts.isCallExpression(node) && isCallTo(node, 'vi', 'resetModules')) {
      found = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(root);
  return found;
}

export interface MockResetInspection {
  file: string;
  bareMockedPackages: string[];
  hasHoistedReset: boolean;
  hasAfterAllReset: boolean;
}

export function inspectSpecMockResets(source: string, relFile: string): MockResetInspection {
  const sf = ts.createSourceFile(
    relFile,
    source,
    ts.ScriptTarget.Latest,
    /* setParentNodes */ false,
    ts.ScriptKind.TS,
  );

  const barePkgs = new Set<string>();
  let hasHoistedReset = false;
  let hasAfterAllReset = false;

  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node)) {
      if (isCallTo(node, 'vi', 'mock') && node.arguments.length >= 1) {
        const arg0 = node.arguments[0];
        if (ts.isStringLiteralLike(arg0)) {
          const spec = arg0.text;
          if (spec && !spec.startsWith('.') && !spec.startsWith('/')) {
            barePkgs.add(spec);
          }
        }
      } else if (isCallTo(node, 'vi', 'hoisted')) {
        if (node.arguments.some((arg) => subtreeContainsResetModules(arg))) {
          hasHoistedReset = true;
        }
      } else if (ts.isIdentifier(node.expression) && node.expression.text === 'afterAll') {
        if (node.arguments.some((arg) => subtreeContainsResetModules(arg))) {
          hasAfterAllReset = true;
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  return {
    file: relFile,
    bareMockedPackages: [...barePkgs].sort(),
    hasHoistedReset,
    hasAfterAllReset,
  };
}

describe('FU-L-005 (MOCK-RESET-CENSUS): unit specs mocking bare packages must reset module registry', () => {
  it('negative control: flags a spec that vi.mocks a bare package without hoisted or afterAll vi.resetModules()', () => {
    const missingBoth = inspectSpecMockResets(
      `
        import { vi } from 'vitest';
        vi.mock('bullmq', () => ({ Queue: class {} }));
      `,
      'synthetic/missing-both.spec.ts',
    );
    expect(missingBoth.bareMockedPackages).toEqual(['bullmq']);
    expect(missingBoth.hasHoistedReset).toBe(false);
    expect(missingBoth.hasAfterAllReset).toBe(false);

    const missingAfterAll = inspectSpecMockResets(
      `
        import { vi } from 'vitest';
        vi.hoisted(() => vi.resetModules());
        vi.mock('@aws-sdk/client-s3', () => ({}));
      `,
      'synthetic/missing-afterall.spec.ts',
    );
    expect(missingAfterAll.bareMockedPackages).toEqual(['@aws-sdk/client-s3']);
    expect(missingAfterAll.hasHoistedReset).toBe(true);
    expect(missingAfterAll.hasAfterAllReset).toBe(false);

    const compliant = inspectSpecMockResets(
      `
        import { afterAll, vi } from 'vitest';
        vi.hoisted(() => { vi.resetModules(); });
        vi.mock('bullmq', () => ({}));
        afterAll(() => { vi.resetModules(); });
      `,
      'synthetic/compliant.spec.ts',
    );
    expect(compliant.hasHoistedReset).toBe(true);
    expect(compliant.hasAfterAllReset).toBe(true);
  });

  it('enforces hoisted + afterAll vi.resetModules() across every bare-package vi.mock unit spec with zero allowlist', () => {
    const unitSpecs = walkUnitSpecs();
    expect(unitSpecs.length).toBeGreaterThanOrEqual(200);

    const bareMockSpecs: MockResetInspection[] = [];
    const violations: string[] = [];

    for (const fullPath of unitSpecs) {
      const source = fs.readFileSync(fullPath, 'utf8');
      if (!source.includes('vi.mock')) continue;
      const relFile = path.relative(SERVER_ROOT, fullPath).split(path.sep).join('/');
      const result = inspectSpecMockResets(source, relFile);
      if (result.bareMockedPackages.length === 0) continue;

      bareMockSpecs.push(result);
      const missing: string[] = [];
      if (!result.hasHoistedReset) missing.push('vi.hoisted(() => vi.resetModules())');
      if (!result.hasAfterAllReset) missing.push('afterAll(() => vi.resetModules())');
      if (missing.length > 0) {
        violations.push(
          `${relFile} mocks [${result.bareMockedPackages.join(', ')}] without ${missing.join(' and ')}`,
        );
      }
    }

    expect(bareMockSpecs.length).toBeGreaterThanOrEqual(15);
    expect(violations).toEqual([]);
  });
});
