/**
 * The tests most worth running were the ones CI never ran.
 *
 * `test:ci` was `pnpm test:unit && pnpm test:smoke`:
 *
 *   test:unit   include: ['src/**\/*.spec.ts']
 *   test:smoke  include: ['test/**\/*.smoke.test.ts']   — 4 files
 *
 * apps/server/test/ holds 45 files. Four end in `.smoke.test.ts` and twelve in
 * `.integration.test.ts`; the remaining twenty-nine end in plain `.test.ts` and
 * matched **no config at all** — not unit (wrong directory), not smoke, not
 * integration. They passed, because `vitest run` with no config picks up
 * everything and that is what anyone runs by hand. Nothing enforced them.
 *
 * Among the ungated: tenant-membership-boundary, connector-credentials-attack,
 * connector-routes-attack, form-webhook-tenancy-attack,
 * business-token-disclosure, webhook-ingress-secret-redaction,
 * social-disconnect-tenant, task-assignment-tenant — and business.guard, which
 * tests the single control standing between two businesses' data.
 *
 * Fourteen of them exercise a REAL database deliberately ("Nothing on the
 * isolation boundary is mocked: Prisma, membership rows, the guard, and DB
 * constraints are all real"), so gating them needed a Postgres service in the
 * workflow, not just a script edit. That is why the fix was not the one-line
 * change it looked like.
 *
 * This spec keeps the coverage total. A new suffix, a new directory, or a
 * narrowing of test:ci fails here.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as ts from 'typescript';

const SERVER = path.resolve(__dirname, '..', '..', '..');
const REPO = path.resolve(SERVER, '..', '..');

const pkg = JSON.parse(fs.readFileSync(path.join(SERVER, 'package.json'), 'utf8'));

describe('CI runs every test that exists', () => {
  it('test:ci is the unfiltered run, not a subset', () => {
    // Any `-c <config>` here reintroduces an include pattern, and an include
    // pattern is what orphaned twenty-nine files.
    const ci = pkg.scripts?.['test:ci'] ?? '';

    expect(ci, 'test:ci is missing').toBeTruthy();
    expect(
      ci.includes('-c ') || ci.includes('--config'),
      `test:ci pins a config ("${ci}"). Every config in this package carries an include ` +
        'pattern, and a file that matches none of them is silently never run. If a subset ' +
        'is genuinely wanted, list the configs so the union is visibly complete.',
    ).toBe(false);
  });

  it('the workflow provides a database, because a third of the suite needs one', () => {
    const wf = fs.readFileSync(path.join(REPO, '.github', 'workflows', 'ci-cd.yml'), 'utf8');
    const start = wf.indexOf('  test-server:');
    const end = wf.indexOf('\n  test:\n', start);
    expect(start, 'test-server job must exist in ci-cd.yml').toBeGreaterThan(-1);
    expect(end, 'test aggregate job must follow test-server in ci-cd.yml').toBeGreaterThan(start);
    const job = wf.slice(start, end);

    expect(job, 'the test-server job has no postgres service — every real-database test will fail').toMatch(
      /services:[\s\S]*postgres:/,
    );
    expect(job, 'no DATABASE_URL for the test-server job').toMatch(/DATABASE_URL:/);
    expect(job, 'schema is never applied, so the database is empty').toMatch(/db:deploy/);
  });

  it('the security suites are files CI will actually pick up', () => {
    // Named individually. If one is renamed or deleted, that should be a
    // decision someone makes, not something that quietly stops being checked.
    const testDir = path.join(SERVER, 'test');
    const present = new Set(fs.readdirSync(testDir));

    for (const f of [
      'tenant-membership-boundary.integration.test.ts',
      'connector-credentials-attack.integration.test.ts',
      'connector-routes-attack.integration.test.ts',
      'form-webhook-tenancy-attack.integration.test.ts',
      'business-token-disclosure.integration.test.ts',
      'webhook-ingress-secret-redaction.integration.test.ts',
      'business.guard.test.ts',
    ]) {
      expect(present.has(f), `${f} is gone — was that deliberate?`).toBe(true);
    }
  });

  it('no test file sits outside every config that exists (and zero overlap between scoped configs)', () => {
    // P318 (FG-SERVER-VACUOUS-NETNEW, D-331): every test file under src/ and
    // test/ matching Vitest's default discovery extensions must be matched by
    // exactly one scoped vitest.*.config.ts (respecting include + exclude),
    // extracted via the TypeScript AST so comments and character classes cannot
    // cause fail-open parsing bugs.
    const compileGlobSegment = (segment: string): string => {
      let out = '';
      for (let i = 0; i < segment.length; i += 1) {
        const ch = segment[i];
        if (ch === '{') {
          const closeIdx = segment.indexOf('}', i + 1);
          if (closeIdx !== -1) {
            const alts = segment
              .slice(i + 1, closeIdx)
              .split(',')
              .map((alt) => compileGlobSegment(alt));
            out += `(?:${alts.join('|')})`;
            i = closeIdx;
            continue;
          }
        }
        if (ch === '*' && segment[i + 1] === '*') {
          if (segment[i + 2] === '/') {
            out += '(?:.*/)?';
            i += 2;
          } else {
            out += '.*';
            i += 1;
          }
          continue;
        }
        if (ch === '*') {
          out += '[^/]*';
        } else if (ch === '?') {
          out += '[^/]';
        } else if (/[.+^$()|[\]\\]/.test(ch)) {
          out += `\\${ch}`;
        } else {
          out += ch;
        }
      }
      return out;
    };

    const globToRegex = (glob: string): RegExp => {
      const normalized = glob.replace(/^\.\//, '');
      return new RegExp(`^${compileGlobSegment(normalized)}$`);
    };

    const propNameOf = (name: ts.PropertyName): string | null => {
      if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) {
        return name.text;
      }
      return null;
    };

    const parseTestPatterns = (
      fileName: string,
      src: string,
    ): { include: RegExp[]; exclude: RegExp[] } => {
      const sf = ts.createSourceFile(fileName, src, ts.ScriptTarget.ES2022, true);
      let include: RegExp[] = [];
      let exclude: RegExp[] = [];

      const extractStrings = (arr: ts.ArrayLiteralExpression, key: string): RegExp[] =>
        arr.elements.map((el) => {
          expect(
            ts.isStringLiteral(el) || ts.isNoSubstitutionTemplateLiteral(el),
            `${fileName} test.${key} must contain static string literals`,
          ).toBe(true);
          return globToRegex((el as ts.StringLiteral | ts.NoSubstitutionTemplateLiteral).text);
        });

      const visit = (node: ts.Node) => {
        if (
          ts.isPropertyAssignment(node) &&
          propNameOf(node.name) === 'test' &&
          ts.isObjectLiteralExpression(node.initializer)
        ) {
          for (const prop of node.initializer.properties) {
            if (ts.isSpreadAssignment(prop)) {
              expect.fail(`${fileName} test config must not use spread assignment (fail-closed coverage gate)`);
            }
            if (
              ts.isShorthandPropertyAssignment(prop) &&
              (prop.name.text === 'include' || prop.name.text === 'exclude')
            ) {
              expect.fail(`${fileName} test.${prop.name.text} must be an inline static array literal`);
            }
            if (!ts.isPropertyAssignment(prop)) continue;
            const key = propNameOf(prop.name);
            if (key === 'include' || key === 'exclude') {
              expect(
                ts.isArrayLiteralExpression(prop.initializer),
                `${fileName} test.${key} must be a static array literal`,
              ).toBe(true);
              const compiled = extractStrings(prop.initializer as ts.ArrayLiteralExpression, key);
              if (key === 'include') include = compiled;
              else exclude = compiled;
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
      return { include, exclude };
    };

    const scopedConfigs = fs
      .readdirSync(SERVER)
      .filter((f) => /^vitest\.(?!transform\.)[^.]+\.config\.ts$/.test(f))
      .map((f) => {
        const src = fs.readFileSync(path.join(SERVER, f), 'utf8');
        const { include, exclude } = parseTestPatterns(f, src);
        return { name: f, include, exclude };
      })
      .filter((c) => c.include.length > 0);

    expect(scopedConfigs.length, 'expected scoped vitest.*.config.ts files').toBeGreaterThanOrEqual(4);

    const allTestFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (['node_modules', 'dist', 'coverage'].includes(entry.name)) continue;
          walk(full);
        } else if (/\.(spec|test)\.[cm]?[jt]sx?$/.test(entry.name)) {
          allTestFiles.push(path.relative(SERVER, full).split(path.sep).join('/'));
        }
      }
    };
    walk(path.join(SERVER, 'src'));
    walk(path.join(SERVER, 'test'));
    allTestFiles.sort();

    expect(allTestFiles.length, 'must discover server test files').toBeGreaterThan(500);

    const matchingConfigs = (rel: string) =>
      scopedConfigs.filter(
        (cfg) => cfg.include.some((re) => re.test(rel)) && !cfg.exclude.some((re) => re.test(rel)),
      );

    const orphans = allTestFiles.filter((rel) => matchingConfigs(rel).length === 0);
    const overlaps = allTestFiles
      .map((rel) => ({ rel, configs: matchingConfigs(rel).map((c) => c.name) }))
      .filter((entry) => entry.configs.length > 1);

    expect(
      orphans,
      `${orphans.length} server test file(s) match no scoped vitest.*.config.ts include pattern: ${orphans.slice(0, 8).join(', ')}`,
    ).toEqual([]);
    expect(
      overlaps,
      `${overlaps.length} server test file(s) match multiple scoped vitest.*.config.ts configs: ${overlaps
        .slice(0, 8)
        .map((o) => `${o.rel} (${o.configs.join(', ')})`)
        .join('; ')}`,
    ).toEqual([]);

    // The real guarantee: whatever the configs do, CI runs everything.
    expect(pkg.scripts['test:ci']).toBe('vitest run');
  });
});
