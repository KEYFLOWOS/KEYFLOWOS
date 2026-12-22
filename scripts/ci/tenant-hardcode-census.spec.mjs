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
 *   1. No product source names a test business, unless the hit is on the
 *      ALLOW list with a reason. Product source: JS/TS/JSON files under
 *      apps/<app>/src, packages/<pkg>/src, apps/server/scripts,
 *      apps/server/api, plus apps/web/next.config.ts,
 *      apps/web/sentry.*.config.ts and the .js files under apps/web/public;
 *      minus spec/test files, __tests__, __fixtures__ and __mocks__
 *      directories and the two web test-harness directories. Any tracked
 *      apps/ or packages/ JS/TS/JSON file that product code imports by a
 *      relative path, the web `@/` alias or a `@keyflow/*` workspace path
 *      (with `./x.js` reaching `x.ts`) is scanned too (excluded or outside
 *      the roots).
 *      "Names" means: a business name, slug, journey id or test id (with or
 *      without separators, including `.`, `/`, `,`, `@`, `%20` and regex
 *      syntax, doubled escapes included, in strings), or the single
 *      words `chs` / `continental`, on a word boundary or camelCase seam, in
 *      a string literal, template text, a regex-literal body, an identifier
 *      or JSX text. The scanner's header lists the known limits (split
 *      concatenations, character escapes, all-capitals seams, a regex after `)`, `}` or
 *      `<`, and the unscanned non-JS files such as .md and .css).
 *   2. Comments do not count (they are stripped), but comment mentions are
 *      listed as information, so they stay visible.
 *   3. ALLOW may only shrink: every (entry, word) pair must still match a
 *      finding (a stale word fails); each entry lets through exactly its
 *      `count` (so a hit cannot move between entries); a directory entry is
 *      one of the two pinned named-surface directories; the entry count is
 *      pinned by ALLOW_CEILING and the sum of counts by ALLOWED_HITS_CEILING
 *      (both shrink-only gate ledgers); the sorted list of entry paths is
 *      pinned. Protected by review only (see the ALLOW comment in the
 *      scanner): inside one entry, a hit moved to a file it already covers or
 *      one word traded for another; a hit moved between entries with both
 *      counts edited; an exact-file entry re-pointed (which edits the pinned
 *      path list here).
 *   4. The scope cannot be narrowed by editing the scanner alone: this spec
 *      keeps its own literal copy of EXT, ROOTS and EXCLUDE, applies it to
 *      `git ls-files apps packages`, and fails if any file it selects is not
 *      in the census's `scannedFiles`. The scanner's EXT, ROOTS and EXCLUDE
 *      are also pinned (source and flags). There is no file-count window, so
 *      adding or deleting product files needs no edit here. Narrowing the
 *      scope needs an edit to this spec.
 *   5. The census runs in ci-cd.yml's lint-and-typecheck job, before install
 *      (node: builtins only).
 *
 * The scanner is checked against in-memory sources below (negative and
 * positive controls), so the census cannot pass vacuously.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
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
import * as census from './tenant-hardcode-census.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SELF = 'scripts/ci/tenant-hardcode-census.spec.mjs';

const TOKENS = businessTokens(ROOT);

/** The census over the real repository, computed once and shared (GNT-R3-1). */
const REPO = repoCensus(ROOT);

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

  it('excludes tests, test harness dirs, e2e, prisma seed scripts, docs and scripts', () => {
    for (const p of [
      'apps/server/src/modules/crm/crm.service.spec.ts',
      'apps/web/src/lib/x.test.tsx',
      'apps/web/src/__tests__/a.tsx',
      'apps/server/test/a.integration.test.ts',
      'apps/web/src/test/settle.ts',
      'apps/web/src/test-fixtures/release0/journey-responses.json',
      'apps/web/e2e/a.spec.ts',
      'packages/db/prisma/seed.ts',
      'docs/x.ts',
      'scripts/ci/x.mjs',
      'architecture/journeys/continental-hvac.journey.json',
    ]) {
      assert.equal(isProductPath(p), false, p);
    }
  });

  it('(round 2, GNT-C4/D5) scans product code that runs in production outside apps/{server,web}/src', () => {
    for (const p of [
      'apps/voice-agent/src/index.ts',
      'apps/server/scripts/v1-module-usage-count.ts',
      'apps/server/api/index.ts',
      'apps/web/next.config.ts',
      'apps/web/public/sw.js',
      'apps/web/public/widgets/v1/loader.js',
    ]) {
      assert.equal(isProductPath(p), true, p);
    }
  });

  it('(round 2, GNT-D6) a file name or directory name alone does not take product code out of scope', () => {
    for (const p of [
      'apps/server/src/modules/ai/capability-map/capability-map.seed.ts',
      'apps/server/src/modules/x/x.fixture.ts',
      'apps/server/src/fixtures/a.ts',
      'apps/server/src/modules/plumbing/fixtures/fixture-catalogue.service.ts',
      'apps/server/src/test/helpers.ts',
      'apps/server/src/modules/seeds/seeds.service.ts',
    ]) {
      assert.equal(isProductPath(p), true, p);
    }
  });

  it('(round 2, GNT-D6) an excluded file that product code imports is scanned', () => {
    const tree = {
      'apps/web/src/lib/pricing.ts': "import { SPECIAL } from '../test/special';\nexport const x = SPECIAL;\n",
      'apps/web/src/test/special.ts': "export const SPECIAL = 'med-domain';\n",
      'apps/web/src/test/unused.ts': "export const U = 'med-domain';\n",
      'apps/web/src/app/page.tsx': "import data from '@/test-fixtures/data.json';\nexport default data;\n",
      'apps/web/src/test-fixtures/data.json': '{ "slug": "caribbean-hearing-solutions" }\n',
    };
    const r = runCensus(Object.keys(tree), (p) => tree[p], TOKENS, []);
    assert.deepEqual(
      r.violations.map((f) => `${f.file}:${f.line}:${f.hit}`).sort(),
      [
        'apps/web/src/test-fixtures/data.json:1:caribbean-hearing-solutions',
        'apps/web/src/test/special.ts:1:med-domain',
      ],
    );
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
  const result = REPO;

  it('has no product code that names a test business outside ALLOW', (t) => {
    t.diagnostic(`files scanned: ${result.scanned}`);
    t.diagnostic(`allowed (named surfaces, rename pending): ${result.allowed.length}`);
    t.diagnostic(`comment mentions (information): ${result.comments.length}`);
    for (const c of result.comments) t.diagnostic(`  comment ${c.file}:${c.line}: ${c.hit}`);
    assert.deepEqual(
      result.violations.map((f) => `${f.file}:${f.line} ${f.kind} "${f.hit}"`),
      [],
      census.explainViolations(result.violations),
    );
  });

  it('scans a real tree, not an empty one', () => {
    assert.ok(result.scanned > 1000, `scanned ${result.scanned}`);
    assert.ok(result.allowed.length > 0);
  });

  it('every word of every ALLOW entry still matches something (the list only shrinks)', () => {
    assert.deepEqual(
      result.stale.map((e) => `${e.path} ${e.kind} ${e.hit}`),
      [],
      'Stale ALLOW word: remove the word from the entry (or the entry, when it has no word left), then lower ALLOWED_HITS_CEILING and, for a removed entry, ALLOW_CEILING.',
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

// ---------------------------------------------------------------------------
// Round 2 (reviews GNT-C1..C7, GNT-D1..D10)

const TSX = 'apps/web/src/app/app/x/page.tsx';

describe('(round 2, GNT-C1) a JSX closing tag does not hide the rest of the line', () => {
  for (const [src, hit] of [
    ["<p>a</p>{b.slug === 'continental-hvac' && <X/>}", 'continental-hvac'],
    ["<b>x</b>{s === 'chs' ? <A/> : null}", 'chs'],
    ["<>a</>{x === 'med-domain' && <Y/>}", 'med-domain'],
    ['<div><span>Hi</span>{isMedDomain && <Z/>}</div>', 'ismeddomain'],
  ]) {
    it(`flags ${JSON.stringify(src)}`, () => {
      const { findings } = scanSource(TSX, src, TOKENS);
      assert.ok(
        findings.some((f) => f.hit === hit),
        `${hit} should be flagged; got ${JSON.stringify(findings)}`,
      );
    });
  }

  it('still reads a real regex literal after `(` or `=`', () => {
    const { findings } = hitsOf("const r = /'/; const s = (/\"/).test(x) ? 'med domain' : '';");
    assert.deepEqual(findings.map((f) => f.hit), ['med domain']);
  });
});

describe('(round 2, GNT-C2/D1) regex literal bodies are scanned', () => {
  for (const [src, word] of [
    ['if (/continental[\\s-]*hvac/i.test(b.name)) go();', 'continental'],
    ['if (/chs/i.test(b.slug)) go();', 'chs'],
    ['if (/med.?domain/.test(slug)) go();', 'med'],
    ["const ok = /continental[- ]hvac/i.test(name);", 'continental'],
    ['const re = /^(caribbean)\\s+(hearing)/i;', 'caribbean'],
    ['const re = new RegExp(/biz-chs/);', 'biz-chs'],
  ]) {
    it(`flags ${src}`, () => {
      const { findings } = hitsOf(src);
      assert.ok(
        findings.some((f) => f.kind === 'regex' && f.hit.includes(word)),
        `${src} should give a regex finding with ${word}; got ${JSON.stringify(findings)}`,
      );
    });
  }

  it('does not flag an ordinary regex', () => {
    const src = [
      'const a = /^[a-z0-9-]+$/i;',
      'const b = /matches|touchstart/;',
      'const c = /\\bdomain\\b/;',
      'const d = /hvac|hearing/i;',
    ].join('\n');
    assert.deepEqual(hitsOf(src).findings, []);
  });
});

describe('(round 2, GNT-D2) single-word tokens and collapsed names are found in identifiers and JSX text', () => {
  for (const [src, file] of [
    ['if (CHS_ID === id) go();', undefined],
    ['if (isCHS) go();', undefined],
    ['if (FLAGS.chsMode) go();', undefined],
    ['if (biz.isContinental) go();', undefined],
    ['if (tenant.isMeddomain) go();', undefined],
    ['const CARIBBEANHEARING_PLAN = 1;', undefined],
    ['const continentalhvacId = 1;', undefined],
    ['export const P = () => <p>CHS dispatch</p>;', TSX],
    ['export const P = () => <h1>Continental</h1>;', TSX],
  ]) {
    it(`flags ${src}`, () => {
      const { findings } = scanSource(file ?? 'apps/server/src/modules/x/x.service.ts', src, TOKENS);
      assert.ok(
        findings.some((f) => f.kind === 'identifier'),
        `${src} should give an identifier finding; got ${JSON.stringify(findings)}`,
      );
    });
  }

  it('does not flag ordinary words that contain a token, or trade words alone', () => {
    const src = [
      'const Intercontinental = 1;',
      'const intercontinentalRate = matches.length;',
      'el.addEventListener(touchstart, h);',
      'const domain = searchTerms;',
      'const hvac = hearingAid;',
      'const medDosage = HVAC_UNIT;',
    ].join('\n');
    assert.deepEqual(hitsOf(src).findings, []);
    const jsx = 'export const P = () => <p>HVAC service and hearing tests for any domain</p>;';
    assert.deepEqual(scanSource(TSX, jsx, TOKENS).findings, []);
  });
});

describe('(round 2, GNT-D2) ALLOW entries can cover identifiers, and only the kind they name', () => {
  const tree = {
    'apps/server/src/modules/continental-ops/continental-ops.module.ts':
      "export class ContinentalOpsModule {}\nexport const k = 'ContinentalOpsModule';\n",
  };
  const read = (p) => tree[p];

  it('an identifier entry allows the identifier and not the same word in a string', () => {
    const r = runCensus(Object.keys(tree), read, TOKENS, [
      {
        path: 'apps/server/src/modules/continental-ops/continental-ops.module.ts',
        kind: 'identifier',
        hits: ['continentalopsmodule'],
        reason: 'rename pending owner decision (D-388)',
      },
    ]);
    assert.deepEqual(r.allowed.map((f) => `${f.line}:${f.kind}`), ['1:identifier']);
    assert.deepEqual(r.violations.map((f) => `${f.line}:${f.kind}`), ['2:string']);
  });

  it('a string entry (the default kind) does not allow an identifier', () => {
    const r = runCensus(Object.keys(tree), read, TOKENS, [
      {
        path: 'apps/server/src/modules/continental-ops/',
        hits: ['continentalopsmodule'],
        reason: 'rename pending owner decision (D-388)',
      },
    ]);
    assert.deepEqual(r.violations.map((f) => `${f.line}:${f.kind}`), ['1:identifier']);
  });
});

describe('(round 2, GNT-C3/D3) the allow-list is shrink-only per entry and per word', () => {
  it('reports each unused (entry, word) pair as stale', () => {
    const tree = {
      'apps/server/src/modules/continental-ops/a.controller.ts': "@Controller('continental-ops/x')\n",
    };
    const r = runCensus(Object.keys(tree), (p) => tree[p], TOKENS, [
      {
        path: 'apps/server/src/modules/continental-ops/',
        hits: ['continental-ops', 'continental_ops'],
        reason: 'rename pending owner decision (D-388)',
      },
    ]);
    assert.deepEqual(
      r.stale.map((s) => `${s.path} ${s.hit}`),
      ['apps/server/src/modules/continental-ops/ continental_ops'],
    );
  });

  it('the v1-modules label entry is narrowed to the literal `Continental operations`', () => {
    const v1 = ALLOW.filter((e) => e.path === 'packages/shared/src/v1-modules.ts' && e.hits.includes('continental'));
    assert.ok(v1.length >= 1, 'expected a v1-modules entry for the label');
    for (const e of v1) assert.equal(e.literalIncludes, 'Continental operations', JSON.stringify(e));
  });

  it('`continental_ops` is allowed only in the two files where it occurs', () => {
    const paths = ALLOW.filter((e) => e.hits.includes('continental_ops')).map((e) => e.path).sort();
    assert.deepEqual(paths, [
      'apps/server/src/modules/continental-ops/receipt.controller.ts',
      'packages/shared/src/v1-modules.ts',
    ]);
  });

  // Round 4 (GNT-R3D-1): the scan-floor ledger is gone; the scope is checked exactly in the round-4 block.
  it('the allowed-hit count is pinned as a gate ledger', async () => {
    assert.equal(typeof census.ALLOWED_HITS_CEILING, 'number');
    const { LEDGERS } = await import('../os/ledger-sizes.mjs');
    const byName = Object.fromEntries(LEDGERS.map((l) => [l.name, l]));
    assert.deepEqual(
      byName['tenant.named_business_allowed_hits'] &&
        (({ file, constant, kind, direction }) => ({ file, constant, kind, direction }))(
          byName['tenant.named_business_allowed_hits'],
        ),
      { file: 'scripts/ci/tenant-hardcode-census.mjs', constant: 'ALLOWED_HITS_CEILING', kind: 'number', direction: 'shrink' },
    );
  });
});

describe('(round 2) the repository against the pinned ledgers', () => {
  const result = REPO;

  it('the allowed-hit count equals ALLOWED_HITS_CEILING (a broadened entry moves it)', () => {
    assert.equal(
      result.allowed.length,
      census.ALLOWED_HITS_CEILING,
      `allowed hits ${result.allowed.length}, ALLOWED_HITS_CEILING ${census.ALLOWED_HITS_CEILING}`,
    );
  });

  it('scans the module class name as an allowed identifier, not a violation', () => {
    assert.ok(
      result.allowed.some((f) => f.kind === 'identifier' && f.hit === 'continentalopsmodule'),
      JSON.stringify(result.allowed.filter((f) => f.kind === 'identifier')),
    );
  });
});

describe('(round 2, GNT-D7) the failure message says what to do', () => {
  it('names each hit and gives the fix and the false-positive route', () => {
    const msg = census.explainViolations([
      { file: 'apps/web/src/a.tsx', line: 3, kind: 'identifier', hit: 'ischs', literal: '' },
      { file: 'apps/server/src/b.ts', line: 9, kind: 'string', hit: 'med-domain', literal: "slug === 'med-domain'" },
    ]);
    assert.match(msg, /apps\/web\/src\/a\.tsx:3 identifier "ischs"/);
    assert.match(msg, /apps\/server\/src\/b\.ts:9 string "med-domain"/);
    assert.match(msg, /setting/i);
    assert.match(msg, /false positive/i);
    assert.match(msg, /ALLOW/);
    assert.match(msg, /reason/);
    assert.match(msg, /ALLOW_CEILING/);
    assert.match(msg, /ALLOWED_HITS_CEILING/);
    assert.match(msg, /gate-ledger/);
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

// ---------------------------------------------------------------------------
// Round 3 (delta review GNT-R2-1..7)

const CENSUS_SRC = fs.readFileSync(path.join(ROOT, 'scripts', 'ci', 'tenant-hardcode-census.mjs'), 'utf8');
const CENSUS_HEADER = CENSUS_SRC.slice(0, CENSUS_SRC.indexOf('*/'));

describe('(round 3, GNT-R2-1) the scan scope is pinned, so narrowing it fails the spec', () => {
  it('EXT, ROOTS and EXCLUDE are exported and pinned regex by regex', () => {
    assert.equal(census.EXT?.source, '\\.(ts|tsx|js|jsx|mjs|cjs|json)$', 'EXT changed: a scope change needs review');
    assert.deepEqual(
      census.ROOTS?.map((r) => r.source),
      [
        '^apps\\/[^/]+\\/src\\/',
        '^packages\\/[^/]+\\/src\\/',
        '^apps\\/server\\/scripts\\/',
        '^apps\\/server\\/api\\/',
        '^apps\\/web\\/next\\.config\\.ts$',
        '^apps\\/web\\/sentry\\.[a-z]+\\.config\\.ts$',
        '^apps\\/web\\/public\\/.+\\.js$',
      ],
      'ROOTS changed: a scope change needs review',
    );
    assert.deepEqual(
      census.EXCLUDE?.map((r) => r.source),
      [
        '\\.(spec|test)\\.[a-z]+$',
        '(^|\\/)__(tests|fixtures|mocks)__\\/',
        '^apps\\/web\\/src\\/test\\/',
        '^apps\\/web\\/src\\/test-fixtures\\/',
      ],
      'EXCLUDE changed: a scope change needs review',
    );
  });

  // Round 4 (GNT-R3D-1): the 5-file window on SCANNED_FLOOR is replaced by the exact scope check in the round-4 block.
});

describe('(round 3, GNT-R2-2) a string literal is also read with `.` and `/` (and regex syntax) as separators', () => {
  for (const [src, word] of [
    ["const re = new RegExp('med.?domain', 'i');", 'med'],
    ["const re = new RegExp('caribbean.*hearing');", 'caribbean'],
    ["const host = 'med.domain.bb';", 'med'],
    ["const k = 'caribbean.hearing';", 'caribbean'],
    ["const p = 'med/domain';", 'med'],
    ['const t = `x/med.domain/y`;', 'med'],
  ]) {
    it(`flags ${src}`, () => {
      const { findings } = hitsOf(src);
      assert.ok(
        findings.some((f) => f.kind === 'string' && f.hit.includes(word)),
        `${src} should give a string finding with ${word}; got ${JSON.stringify(findings)}`,
      );
    });
  }
});

describe('(round 3, GNT-R2-3) each ALLOW entry pins its own hit count', () => {
  it('runCensus reports an entry whose hit count differs from its count', () => {
    const tree = {
      'apps/web/src/lib/routes.ts': "export const a = '/app/continental-ops/a';\nexport const b = '/app/continental-ops/b';\n",
    };
    const r = runCensus(Object.keys(tree), (p) => tree[p], TOKENS, [
      { path: 'apps/web/src/lib/routes.ts', hits: ['continental-ops'], count: 1, reason: 'rename pending owner decision (D-388)' },
    ]);
    assert.deepEqual(
      (r.miscounted ?? []).map((e) => `${e.path} ${e.kind} ${e.count} ${e.actual}`),
      ['apps/web/src/lib/routes.ts string 1 2'],
    );
  });

  it('a one-for-one swap between two entries fails', () => {
    const tree = {
      'apps/web/src/lib/a.ts': "export const a = '/app/continental-ops/a';\n",
      'apps/web/src/lib/b.ts': "export const b = '/app/continental-ops/b';\nexport const c = '/app/continental-ops/c';\n",
    };
    const r = runCensus(Object.keys(tree), (p) => tree[p], TOKENS, [
      { path: 'apps/web/src/lib/a.ts', hits: ['continental-ops'], count: 2, reason: 'rename pending owner decision (D-388)' },
      { path: 'apps/web/src/lib/b.ts', hits: ['continental-ops'], count: 1, reason: 'rename pending owner decision (D-388)' },
    ]);
    assert.equal(r.allowed.length, 3);
    assert.deepEqual(
      (r.miscounted ?? []).map((e) => `${e.path} ${e.count} ${e.actual}`),
      ['apps/web/src/lib/a.ts 2 1', 'apps/web/src/lib/b.ts 1 2'],
    );
  });

  it('every ALLOW entry has a count, and the counts add up to ALLOWED_HITS_CEILING', () => {
    for (const e of ALLOW) assert.ok(Number.isInteger(e.count) && e.count >= 1, `${e.path}: count ${e.count}`);
    assert.equal(
      ALLOW.reduce((s, e) => s + (e.count ?? 0), 0),
      census.ALLOWED_HITS_CEILING,
    );
  });

  it('on the repository, every ALLOW entry lets through exactly its count', () => {
    assert.deepEqual(
      REPO.miscounted?.map((e) => `${e.path} ${e.kind} count ${e.count}, actual ${e.actual}`),
      [],
    );
  });
});

describe('(round 3, GNT-R2-4) imports are followed to any tracked apps/ or packages/ file', () => {
  it('a JSON file outside the roots that product code imports is scanned', () => {
    const tree = {
      'apps/server/src/tenants.ts': "import data from '../data/tenants.json';\nexport default data;\n",
      'apps/server/data/tenants.json': '{ "slug": "med-domain" }\n',
      'apps/server/data/unused.json': '{ "slug": "med-domain" }\n',
    };
    const r = runCensus(Object.keys(tree), (p) => tree[p], TOKENS, []);
    assert.deepEqual(
      r.violations.map((f) => `${f.file}:${f.line}:${f.hit}`),
      ['apps/server/data/tenants.json:1:med-domain'],
    );
  });

  it('the known limits name the unscanned .md and .css files', () => {
    assert.match(CENSUS_HEADER, /\.md/);
    assert.match(CENSUS_HEADER, /\.css/);
  });
});

describe('(round 3, GNT-R2-5) every finding kind collapses whitespace in its hit text', () => {
  it('JSX text over two lines', () => {
    const { findings } = scanSource(TSX, 'export const P = () => <p>Med\n  Domain</p>;', TOKENS);
    assert.deepEqual(findings.map((f) => `${f.kind}:${f.hit}`), ['identifier:med domain']);
  });

  it('a string with several spaces', () => {
    const { findings } = hitsOf("const n = 'Med   Domain';");
    assert.deepEqual(findings.map((f) => `${f.kind}:${f.hit}`), ['string:med domain']);
  });
});

describe('(round 3, GNT-R2-6) identifier and JSX-text findings carry their source line, so literalIncludes can narrow them', () => {
  it('the literal of an identifier finding is the trimmed source line', () => {
    const { findings } = scanSource(TSX, 'const a = 1;\n    <p>Continental breakfast included</p>\n', TOKENS);
    assert.equal(findings.length, 1, JSON.stringify(findings));
    assert.equal(findings[0].literal, '<p>Continental breakfast included</p>');
  });

  it('an identifier entry with literalIncludes allows only that line', () => {
    const tree = {
      [TSX]: 'export const P = () => (\n  <div>\n    <p>Continental breakfast included</p>\n    <p>Continental</p>\n  </div>\n);\n',
    };
    const r = runCensus(Object.keys(tree), (p) => tree[p], TOKENS, [
      { path: TSX, kind: 'identifier', hits: ['continental'], literalIncludes: 'Continental breakfast', reason: 'Not a business: a hotel term.' },
    ]);
    assert.deepEqual(r.allowed.map((f) => f.line), [3]);
    assert.deepEqual(r.violations.map((f) => f.line), [4]);
  });

  it('the failure message says what literalIncludes is matched against', () => {
    const msg = census.explainViolations([{ file: TSX, line: 4, kind: 'identifier', hit: 'continental', literal: '<p>Continental</p>' }]);
    assert.match(msg, /source line/);
  });
});

describe('(round 3, FIX guards) controls for the round-3 changes', () => {
  it('(GNT-R2-2) ordinary dotted and slashed strings are not flagged', () => {
    const src = [
      "const a = 'api.domain.com';",
      "const b = '/med/records';",
      "const c = 'hearing.aid/v2';",
      "const d = 'hvac.unit.matches';",
      "const e = new RegExp('^[a-z]+\\\\.domain$');",
    ].join('\n');
    assert.deepEqual(hitsOf(src).findings, []);
  });

  it('(GNT-R2-2) a name found as written is reported once, not again by the separator pass', () => {
    const { findings } = hitsOf("const k = 'continental.hvac';");
    assert.deepEqual(findings.map((f) => `${f.kind}:${f.hit}`), ['string:continental']);
  });

  it('(GNT-R2-3) a directory ALLOW path is one of the pinned module and page directories', () => {
    const dirs = ALLOW.filter((e) => e.path.endsWith('/')).map((e) => e.path);
    for (const d of dirs) {
      assert.ok(
        ['apps/server/src/modules/continental-ops/', 'apps/web/src/app/app/continental-ops/'].includes(d),
        `ALLOW directory path ${d} is not a pinned named-surface directory: list exact files instead`,
      );
    }
  });

  it('(GNT-R2-4) an imported file with an unscanned extension (.css) is not followed', () => {
    const tree = {
      'apps/web/src/app/page.tsx': "import './styles.css';\nexport default 1;\n",
      'apps/web/src/app/styles.css': '[data-biz="med-domain"] { color: red; }\n',
    };
    const r = runCensus(Object.keys(tree), (p) => tree[p], TOKENS, []);
    assert.equal(r.scanned, 1);
    assert.deepEqual(r.violations, []);
  });
});

describe('(round 3, GNT-R2-7) the known limits name a regex directly after `<`', () => {
  it('the header says a regex after `<` is read as division', () => {
    assert.match(CENSUS_HEADER, /after `<`/);
  });
});

// ---------------------------------------------------------------------------
// Round 4 (delta-3 reviews GNT-R3-1..3, GNT-R3D-1..4)

/**
 * The spec's OWN copy of the scan scope. It is written out here, not imported,
 * so an edit to the scanner's EXT, ROOTS, EXCLUDE or isProductPath cannot
 * narrow what this spec expects to be scanned.
 */
const SPEC_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|json)$/;
const SPEC_ROOTS = [
  /^apps\/[^/]+\/src\//,
  /^packages\/[^/]+\/src\//,
  /^apps\/server\/scripts\//,
  /^apps\/server\/api\//,
  /^apps\/web\/next\.config\.ts$/,
  /^apps\/web\/sentry\.[a-z]+\.config\.ts$/,
  /^apps\/web\/public\/.+\.js$/,
];
const SPEC_EXCLUDE = [
  /\.(spec|test)\.[a-z]+$/,
  /(^|\/)__(tests|fixtures|mocks)__\//,
  /^apps\/web\/src\/test\//,
  /^apps\/web\/src\/test-fixtures\//,
];
const specIsProduct = (p) => SPEC_EXT.test(p) && SPEC_ROOTS.some((r) => r.test(p)) && !SPEC_EXCLUDE.some((r) => r.test(p));

function expectedProductFiles() {
  const out = execFileSync('git', ['ls-files', '-z', 'apps', 'packages'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return out.split('\0').filter(Boolean).filter(specIsProduct);
}

describe('(round 4, GNT-R3D-1) the scope check is exact and does not depend on the size of the repository', () => {
  it('runCensus returns the files it scanned, imported ones included', () => {
    const tree = {
      'apps/web/src/lib/a.ts': "import { B } from '../test/b';\nexport const A = B;\n",
      'apps/web/src/test/b.ts': 'export const B = 1;\n',
      'apps/web/src/test/c.ts': 'export const C = 1;\n',
      'apps/server/src/x.ts': 'export const X = 1;\n',
    };
    const r = runCensus(Object.keys(tree), (p) => tree[p], TOKENS, []);
    assert.deepEqual(
      [...(r.scannedFiles ?? [])].sort(),
      ['apps/server/src/x.ts', 'apps/web/src/lib/a.ts', 'apps/web/src/test/b.ts'],
    );
  });

  it("every tracked file the spec's own scope copy selects is scanned", () => {
    const expected = expectedProductFiles();
    assert.ok(expected.length > 1000, `expected ${expected.length}`);
    const scanned = new Set(REPO.scannedFiles ?? []);
    const missing = expected.filter((p) => !scanned.has(p));
    assert.deepEqual(missing.slice(0, 20), [], `${missing.length} product file(s) not scanned: the scan scope was narrowed`);
  });

  it('there is no file-count window: SCANNED_FLOOR and its gate ledger are gone', async () => {
    assert.equal(census.SCANNED_FLOOR, undefined, 'SCANNED_FLOOR still exported');
    const { LEDGERS } = await import('../os/ledger-sizes.mjs');
    assert.equal(
      LEDGERS.find((l) => l.name === 'tenant.named_business_scan_floor'),
      undefined,
      'tenant.named_business_scan_floor still registered',
    );
  });
});

describe('(round 4, GNT-R3D-2) a regex written as a JS string, with its escapes doubled, is caught', () => {
  for (const src of [
    "const re = new RegExp('med\\\\sdomain');",
    "const re = new RegExp('med\\\\s+domain', 'i');",
    "const re = new RegExp('med\\\\W?domain');",
    'const re = new RegExp(`caribbean\\\\s*hearing`);',
  ]) {
    it(`flags ${src}`, () => {
      const { findings } = hitsOf(src);
      assert.ok(
        findings.some((f) => f.kind === 'string' && /^(med|caribbean)/.test(f.hit)),
        `${src} should give a string finding; got ${JSON.stringify(findings)}`,
      );
    });
  }
});

describe('(round 4, GNT-R3-3) `,`, `@` and URL-encoded characters separate a name in a string', () => {
  for (const src of [
    "const k = 'med,domain';",
    "const k = 'med@domain';",
    "const k = 'med%20domain';",
    "const k = 'caribbean%2Dhearing';",
  ]) {
    it(`flags ${src}`, () => {
      const { findings } = hitsOf(src);
      assert.ok(
        findings.some((f) => f.kind === 'string' && /^(med|caribbean) /.test(f.hit)),
        `${src} should give a string finding naming the business; got ${JSON.stringify(findings)}`,
      );
    });
  }
});

describe('(round 4, GNT-R3D-3) imports are resolved the way TypeScript and the workspace resolve them', () => {
  const cases = [
    [
      'a `./x.js` specifier reaches `x.ts`',
      {
        'apps/server/src/a.ts': "import { X } from './__fixtures__/x.js';\nexport const A = X;\n",
        'apps/server/src/__fixtures__/x.ts': "export const X = 'med-domain';\n",
      },
      'apps/server/src/__fixtures__/x.ts',
    ],
    [
      'a `./x.js` specifier reaches `x.tsx`',
      {
        'apps/web/src/a.tsx': "import { X } from './__fixtures__/x.js';\nexport const A = X;\n",
        'apps/web/src/__fixtures__/x.tsx': "export const X = 'med-domain';\n",
      },
      'apps/web/src/__fixtures__/x.tsx',
    ],
    [
      'a directory reaches `index.jsx`',
      {
        'apps/web/src/a.tsx': "import X from './__fixtures__/d';\nexport const A = X;\n",
        'apps/web/src/__fixtures__/d/index.jsx': "export default 'med-domain';\n",
      },
      'apps/web/src/__fixtures__/d/index.jsx',
    ],
    [
      'a directory reaches `index.mjs`',
      {
        'apps/server/scripts/a.mjs': "import X from './__fixtures__/d';\nexport const A = X;\n",
        'apps/server/scripts/__fixtures__/d/index.mjs': "export default 'med-domain';\n",
      },
      'apps/server/scripts/__fixtures__/d/index.mjs',
    ],
    [
      'a `@keyflow/<pkg>/<path>` workspace import reaches `packages/<pkg>/src/<path>`',
      {
        'apps/server/src/a.ts': "import { H } from '@keyflow/shared/__fixtures__/h';\nexport const A = H;\n",
        'packages/shared/src/__fixtures__/h.ts': "export const H = 'med-domain';\n",
      },
      'packages/shared/src/__fixtures__/h.ts',
    ],
  ];
  for (const [name, tree, target] of cases) {
    it(name, () => {
      const r = runCensus(Object.keys(tree), (p) => tree[p], TOKENS, []);
      assert.deepEqual(
        r.violations.map((f) => `${f.file}:${f.hit}`),
        [`${target}:med-domain`],
      );
    });
  }
});

const ALLOW_COMMENT = CENSUS_SRC.slice(CENSUS_SRC.indexOf('Named surfaces and known false positives'), CENSUS_SRC.indexOf('export const ALLOW ='));
const DOC = fs.readFileSync(path.join(ROOT, 'docs', 'reconstruction', 'programme-designs', 'TENANT-NAMED-SURFACES.md'), 'utf8');

describe('(round 4, GNT-R3D-4 / GNT-R3-2) the ALLOW comment and the doc name every move that review, not a ledger, protects', () => {
  for (const [name, text] of [
    ['the ALLOW comment', ALLOW_COMMENT],
    ['TENANT-NAMED-SURFACES.md', DOC],
  ]) {
    it(`${name} names a hit moved between entries with both counts edited, and a re-pointed exact-file entry`, () => {
      assert.match(text, /between (two )?entries[^.]*both counts/i);
      assert.match(text, /re-?point/i);
    });
  }

  it('the doc does not claim the scope cannot be narrowed, or a file-count window', () => {
    assert.doesNotMatch(DOC, /cannot be narrowed without a spec change/);
    assert.doesNotMatch(DOC, /within 5 files/);
    assert.doesNotMatch(DOC, /scan_floor/);
  });
});

describe('(round 4, FIX guards) controls for the round-4 changes', () => {
  it("(GNT-R3D-1) the spec's scope copy matches the scanner's pinned regexes, flags included", () => {
    const shape = (rs) => rs.map((r) => `${r.source}/${r.flags}`);
    assert.deepEqual(shape([census.EXT]), shape([SPEC_EXT]));
    assert.deepEqual(shape(census.ROOTS), shape(SPEC_ROOTS));
    assert.deepEqual(shape(census.EXCLUDE), shape(SPEC_EXCLUDE));
  });

  it('(GNT-R3D-1) a file whose read fails is not counted as scanned', () => {
    const tree = { 'apps/server/src/a.ts': 'export const A = 1;\n', 'apps/server/src/b.ts': undefined };
    const r = runCensus(Object.keys(tree), (p) => tree[p], TOKENS, []);
    assert.deepEqual(r.scannedFiles, ['apps/server/src/a.ts']);
    assert.equal(r.scanned, 1);
  });

  it('(GNT-R3D-4) the sorted list of ALLOW paths is pinned', () => {
    assert.deepEqual(
      ALLOW.map((e) => `${e.path} ${e.kind ?? 'string'}`).sort(),
      [
        'apps/server/src/app.module.ts identifier',
        'apps/server/src/app.module.ts string',
        'apps/server/src/modules/continental-ops/ string',
        'apps/server/src/modules/continental-ops/continental-ops.module.ts identifier',
        'apps/server/src/modules/continental-ops/receipt.controller.ts string',
        'apps/web/src/app/app/continental-ops/ string',
        'apps/web/src/app/app/financial-flow/page.tsx string',
        'apps/web/src/components/ui/share-link-modal.tsx string',
        'apps/web/src/lib/api/continental-ops.ts string',
        'apps/web/src/lib/app-page-routes.ts string',
        'packages/shared/src/v1-modules.ts string',
        'packages/shared/src/v1-modules.ts string',
      ],
    );
  });

  it('(GNT-R3D-2 / GNT-R3-3) ordinary strings with escapes, commas, @ and URL encoding are not flagged', () => {
    const src = [
      "const a = new RegExp('^\\\\s*domain\\\\s*$');",
      "const b = 'user@example.com';",
      "const c = 'a,b,med,records';",
      "const d = 'https://x.com/?q=hearing%20aid&domain=1';",
      "const e = '50%';",
      "const f = 'C:\\\\med\\\\records';",
    ].join('\n');
    assert.deepEqual(hitsOf(src).findings, []);
  });

  it('(GNT-R3D-2) undoing one level of escaping keeps the line of a later hit', () => {
    const { findings } = hitsOf('const t = `a\\\\s\nb\nmed\\\\sdomain`;');
    assert.deepEqual(findings.map((f) => `${f.line}:${f.hit}`), ['3:med domain']);
  });

  it('(GNT-R3D-3) a bare third-party package and an unknown alias are not followed', () => {
    const tree = {
      'apps/server/src/a.ts': "import x from 'lodash';\nimport y from '~/b';\nexport const A = [x, y];\n",
      'apps/server/src/__fixtures__/b.ts': "export default 'med-domain';\n",
    };
    const r = runCensus(Object.keys(tree), (p) => tree[p], TOKENS, []);
    assert.deepEqual(r.scannedFiles, ['apps/server/src/a.ts']);
  });
});

describe('(round 5, FU-L-081 / TENANT-CENSUS-R5) doubled-backslash strings and @keyflow package exports maps', () => {
  it("(GNT-R4-1) a string joined by a doubled backslash ('med\\\\domain') is found", () => {
    const { findings } = hitsOf("const p = 'med\\\\domain';");
    assert.deepEqual(
      findings.map((f) => `${f.line}:${f.kind}:${f.hit}`),
      ['1:string:med domain'],
    );
  });

  it('(GNT-R4-1) a template string with a doubled backslash preserves the line number of a later hit', () => {
    const { findings } = hitsOf('const t = `a\\\\b\nc\nmed\\\\domain`;');
    assert.deepEqual(findings.map((f) => `${f.line}:${f.hit}`), ['3:med domain']);
  });

  it('(GNT-R4-2) a @keyflow/api import follows package.json exports (dist mapped back to src)', () => {
    const tree = {
      'apps/server/src/a.ts': "import { appRouter } from '@keyflow/api';\nexport const A = appRouter;\n",
      'packages/api/package.json': JSON.stringify({
        name: '@keyflow/api',
        exports: {
          '.': {
            types: './dist/src/__fixtures__/root.d.ts',
            default: './dist/src/__fixtures__/root.js',
          },
        },
      }),
      'packages/api/src/__fixtures__/root.ts': "export const appRouter = 'med-domain';\n",
    };
    const r = runCensus(Object.keys(tree), (p) => tree[p], TOKENS, []);
    assert.deepEqual(
      r.violations.map((f) => `${f.file}:${f.hit}`),
      ['packages/api/src/__fixtures__/root.ts:med-domain'],
    );
  });

  it('(GNT-R4-2) a @keyflow/<pkg>/<subpath> import follows package.json subpath exports', () => {
    const tree = {
      'apps/web/src/a.tsx': "import { Button } from '@keyflow/ui/button';\nexport const A = Button;\n",
      'packages/ui/package.json': JSON.stringify({
        name: '@keyflow/ui',
        exports: {
          './button': {
            types: './src/__fixtures__/button.tsx',
            default: './src/__fixtures__/button.tsx',
          },
        },
      }),
      'packages/ui/src/__fixtures__/button.tsx': "export const Button = 'med-domain';\n",
    };
    const r = runCensus(Object.keys(tree), (p) => tree[p], TOKENS, []);
    assert.deepEqual(
      r.violations.map((f) => `${f.file}:${f.hit}`),
      ['packages/ui/src/__fixtures__/button.tsx:med-domain'],
    );
  });
});
