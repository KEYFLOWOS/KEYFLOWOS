/**
 * Named-business census (packet GEN-NO-TENANT-HARDCODE, owner ruling D-388).
 *
 * The three beta businesses (Continental HVAC, Med Domain, Caribbean Hearing
 * Solutions) are test businesses. The product must serve any business that
 * runs like them, with business-specific values read from that business's own
 * settings. A named business may appear in fixtures, seed data, journeys, e2e,
 * tests and evidence, never as a branch in product code.
 *
 * What it holds:
 *   1. No product source (apps/server/src, apps/web/src, packages/<pkg>/src,
 *      minus specs, tests, e2e, fixtures and seed files) names a test business
 *      in a string literal, a template literal or an identifier, unless the
 *      hit is on the ALLOW list with a reason.
 *   2. Comments do not count (they are stripped), but comment mentions are
 *      listed as information, so they stay visible.
 *   3. ALLOW may only shrink: every entry must still match a finding (a stale
 *      entry fails), and the list may not grow past ALLOW_CEILING.
 *   4. The census runs in ci-cd.yml's lint-and-typecheck job, before install
 *      (node: builtins only).
 *
 * The scanner is checked against in-memory sources below (negative and
 * positive controls), so the census cannot pass vacuously.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ALLOW,
  ALLOW_CEILING,
  businessTokens,
  isProductPath,
  runCensus,
  scanSource,
  stripToLiterals,
  repoCensus,
} from './tenant-hardcode-census.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SELF = 'scripts/ci/tenant-hardcode-census.spec.mjs';

const TOKENS = businessTokens(ROOT);

function hitsOf(src, file = 'apps/server/src/modules/x/x.service.ts') {
  return scanSource(file, src, TOKENS);
}

describe('scanner: a product branch on a named business is flagged', () => {
  it('flags `if (business.slug === \'continental-hvac\')`', () => {
    const src = [
      "export function pricing(business: { slug: string }) {",
      "  if (business.slug === 'continental-hvac') {",
      "    return 'wholesale';",
      "  }",
      "  return 'retail';",
      "}",
    ].join('\n');
    const { findings } = hitsOf(src);
    assert.equal(findings.length, 1, JSON.stringify(findings));
    assert.equal(findings[0].line, 2);
    assert.equal(findings[0].kind, 'string');
    assert.equal(findings[0].hit, 'continental-hvac');
  });

  it('flags each test business by name, slug and test id, in any quote style', () => {
    const cases = [
      ['"Continental HVAC Imports Ltd."', 'continental hvac'],
      ["'med-domain'", 'med-domain'],
      ['"Med Domain"', 'med domain'],
      ["'meddomain'", 'meddomain'],
      ["'caribbean-hearing-solutions'", 'caribbean-hearing-solutions'],
      ['"Caribbean Hearing Solutions"', 'caribbean hearing'],
      ["'CHS'", 'chs'],
      ["'biz-chs'", 'biz-chs'],
      ["'biz-med'", 'biz-med'],
      ["'biz-hvac'", 'biz-hvac'],
      ['`tenant:${id}:continental`', 'continental'],
    ];
    for (const [lit, hit] of cases) {
      const { findings } = hitsOf(`if (b.name === ${lit}) go();`);
      assert.ok(
        findings.some((f) => f.hit.toLowerCase().includes(hit.split(/[\s-]/)[0]) && f.kind === 'string'),
        `${lit} should be flagged (${hit}); got ${JSON.stringify(findings)}`,
      );
    }
  });

  it('flags a string inside a template expression', () => {
    const { findings } = hitsOf("const k = `a${x === 'med-domain' ? 1 : 2}b`;");
    assert.equal(findings.length, 1);
    assert.equal(findings[0].hit, 'med-domain');
  });

  it('flags an identifier that names a test business', () => {
    const { findings } = hitsOf('if (tenant.isMedDomain || CONTINENTAL_HVAC_ID === id) go();');
    assert.deepEqual(
      findings.map((f) => f.kind),
      ['identifier', 'identifier'],
      JSON.stringify(findings),
    );
  });
});

describe('scanner: what it must not flag', () => {
  it('does not flag words that only contain a token, or a region name alone', () => {
    const src = [
      "const a = 'matches';",
      "const b = 'chsx';",
      "const c = 'Caribbean businesses';",
      "const d = 'HVAC_UNIT';",
      "const e = 'domain';",
      'const f = touchstart;',
    ].join('\n');
    assert.deepEqual(hitsOf(src).findings, []);
  });

  it('strips comments but reports them as information', () => {
    const src = [
      '// Continental HVAC asked for this',
      '/* Med Domain <-> CHS referrals */',
      '/**',
      ' * Caribbean Hearing Solutions intake',
      ' */',
      "const url = 'https://example.com/a//b'; // med-domain",
    ].join('\n');
    const { findings, comments } = hitsOf(src);
    assert.deepEqual(findings, []);
    assert.deepEqual(
      comments.map((c) => `${c.line}:${c.hit}`),
      ['1:continental hvac', '2:med domain', '2:chs', '4:caribbean hearing solutions', '6:med-domain'],
    );
  });

  it('keeps a `//` inside a string from hiding the rest of the line', () => {
    const { findings } = hitsOf("const u = 'http://x'; const s = 'continental-hvac';");
    assert.equal(findings.length, 1);
  });

  it('does not read a regex literal as a string', () => {
    const { findings } = hitsOf("const r = /'/; const s = 'med domain';");
    assert.equal(findings.length, 1);
    assert.equal(findings[0].hit, 'med domain');
  });

  it('stripToLiterals returns literals and code separately', () => {
    const out = stripToLiterals("a('x') /* y */ + `z${b('w')}`");
    assert.deepEqual(
      out.literals.map((l) => l.text),
      ['x', 'z', 'w'],
    );
    assert.deepEqual(out.comments.map((c) => c.text.trim()), ['y']);
  });
});

describe('scope: product code only', () => {
  it('includes product sources', () => {
    for (const p of [
      'apps/server/src/modules/crm/crm.service.ts',
      'apps/web/src/app/app/page.tsx',
      'packages/shared/src/v1-modules.ts',
      'packages/db/src/index.ts',
      'apps/server/src/core/seed/seed.service.ts',
    ]) {
      assert.equal(isProductPath(p), true, p);
    }
  });

  it('excludes tests, fixtures, e2e, seed data, docs and scripts', () => {
    for (const p of [
      'apps/server/src/modules/crm/crm.service.spec.ts',
      'apps/web/src/lib/x.test.tsx',
      'apps/web/src/__tests__/a.tsx',
      'apps/server/test/a.integration.test.ts',
      'apps/server/src/test/helpers.ts',
      'apps/web/e2e/a.spec.ts',
      'apps/web/src/e2e/a.ts',
      'apps/server/src/fixtures/a.ts',
      'apps/server/src/modules/x/x.fixture.ts',
      'packages/db/prisma/seed.ts',
      'apps/server/src/modules/ai/capability-map/capability-map.seed.ts',
      'docs/x.ts',
      'scripts/ci/x.mjs',
      'architecture/journeys/continental-hvac.journey.json',
    ]) {
      assert.equal(isProductPath(p), false, p);
    }
  });
});

describe('census over a tree', () => {
  const tree = {
    'apps/server/src/modules/pricing/pricing.service.ts':
      "export const tier = (b) => (b.slug === 'continental-hvac' ? 'w' : 'r');\n",
    'apps/server/src/modules/pricing/pricing.service.spec.ts':
      "expect(tier({ slug: 'continental-hvac' })).toBe('w');\n",
    'apps/server/src/modules/continental-ops/a.controller.ts':
      "@Controller('continental-ops/businesses')\nif (b.slug === 'continental-hvac') x();\n",
  };
  const read = (p) => tree[p];
  const allow = [
    {
      path: 'apps/server/src/modules/continental-ops/',
      hits: ['continental-ops'],
      reason: 'rename pending owner decision (D-388)',
    },
  ];

  it('flags the product branch, ignores the spec, and allows only the listed hit', () => {
    const r = runCensus(Object.keys(tree), read, TOKENS, allow);
    assert.deepEqual(
      r.violations.map((f) => `${f.file}:${f.line}:${f.hit}`),
      [
        'apps/server/src/modules/pricing/pricing.service.ts:1:continental-hvac',
        'apps/server/src/modules/continental-ops/a.controller.ts:2:continental-hvac',
      ],
    );
    assert.equal(r.allowed.length, 1);
    assert.deepEqual(r.stale, []);
  });

  it('reports an allow entry that matches nothing as stale', () => {
    const r = runCensus(Object.keys(tree), read, TOKENS, [
      ...allow,
      { path: 'apps/web/src/gone.ts', hits: ['continental'], reason: 'x' },
    ]);
    assert.deepEqual(
      r.stale.map((e) => e.path),
      ['apps/web/src/gone.ts'],
    );
  });
});

describe('business tokens', () => {
  it('include every journey business id and name', () => {
    const dir = path.join(ROOT, 'architecture', 'journeys');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.journey.json'));
    assert.ok(files.length >= 3, 'expected the three beta journey files');
    for (const f of files) {
      const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      for (const v of [j.businessId, j.businessName]) {
        const { findings } = hitsOf(`x === ${JSON.stringify(v)};`);
        assert.ok(findings.length >= 1, `${f}: ${v} must be a token`);
      }
    }
  });
});

describe('the repository', () => {
  const result = repoCensus(ROOT);

  it('has no product code that names a test business outside ALLOW', (t) => {
    t.diagnostic(`files scanned: ${result.scanned}`);
    t.diagnostic(`allowed (named surfaces, rename pending): ${result.allowed.length}`);
    t.diagnostic(`comment mentions (information): ${result.comments.length}`);
    for (const c of result.comments) t.diagnostic(`  comment ${c.file}:${c.line}: ${c.hit}`);
    assert.deepEqual(
      result.violations.map((f) => `${f.file}:${f.line} ${f.kind} "${f.hit}"`),
      [],
      'Product code names a test business (D-388). Read the value from the business settings instead; a named business belongs in fixtures, seed data, journeys, e2e and tests only.',
    );
  });

  it('scans a real tree, not an empty one', () => {
    assert.ok(result.scanned > 1000, `scanned ${result.scanned}`);
    assert.ok(result.allowed.length > 0);
  });

  it('every ALLOW entry still matches something (the list only shrinks)', () => {
    assert.deepEqual(
      result.stale.map((e) => `${e.path} ${e.hits.join(',')}`),
      [],
      'Stale ALLOW entry: remove it and lower ALLOW_CEILING.',
    );
  });

  it('ALLOW does not grow past its ceiling, and the ceiling is tight', () => {
    assert.ok(ALLOW.length <= ALLOW_CEILING, `${ALLOW.length} > ${ALLOW_CEILING}`);
    assert.equal(ALLOW.length, ALLOW_CEILING, 'ALLOW shrank: lower ALLOW_CEILING to match');
  });

  it('every ALLOW entry has a reason, and named surfaces cite D-388', () => {
    for (const e of ALLOW) {
      assert.ok(typeof e.reason === 'string' && e.reason.length > 10, e.path);
      assert.ok(Array.isArray(e.hits) && e.hits.length > 0, e.path);
      if (e.hits.some((h) => /continental/.test(h))) {
        assert.match(e.reason, /rename pending owner decision \(D-388\)/, e.path);
      }
    }
  });
});

describe('wiring', () => {
  it('ci-cd.yml runs this census before install', () => {
    const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci-cd.yml'), 'utf8');
    const runLine = yml
      .split('\n')
      .findIndex((l) => /^\s*run: node --test /.test(l) && l.includes(SELF));
    assert.ok(runLine >= 0, `${SELF} is not named by a node --test run line in ci-cd.yml`);
    const install = yml.split('\n').findIndex((l) => l.includes('pnpm install --frozen-lockfile'));
    assert.ok(runLine < install, 'the census must run before pnpm install');
  });
});
