/**
 * WEB-RUNTIME-ADVISORY-FLOORS (FU-L-093, re-cut of P378a; D-331, P317b;
 * record docs/reconstruction/rnd/RND-H-HYGIENE.md section 6).
 *
 * `pnpm audit --audit-level high` is clean on main because the lockfile
 * resolves tmp 0.2.7 and undici 7.30.2. Two root override floors did not say
 * so: `tmp: ^0.2.6` sits inside GHSA-7c78-jf6q-g5cm (>=0.2.6 <0.2.7), and
 * `undici@>=7.0.0 <7.16.0: ^7.16.0` sits inside nine undici 7 highs. That
 * undici key also never reaches jsdom 29 (`^7.25.0`) or e2b 2.35 (`^7.28.0`):
 * pnpm 9.15 applies a ranged selector only when it intersects the range a
 * dependency declares, and `>=7.0.0 <7.16.0` shares no version with either, so
 * those two copies were held by their own ranges and the lockfile alone. A
 * regenerated lockfile could land on a vulnerable version that every declared
 * range still admits.
 *
 * What it holds, offline, over a committed snapshot of npm's high and critical
 * ranges for the tmp and undici lines (fixtures/dep-web-runtime-p378.snapshot.json):
 *   (a) each snapshot package is held by at least one root `pnpm.overrides` key;
 *   (b) no override for those packages (generic, ranged, aliased or
 *       parent-scoped) has a range that admits a snapshot high, floor or above;
 *   (c) no version the lockfile resolves for them is inside a snapshot high range;
 *   (d) for each lockfile consumer (packages, from a fixture of their declared
 *       ranges that must match the lockfile; workspace importers, from the
 *       lockfile's specifiers, which pnpm records after overrides), every range that can reach it by pnpm's rule
 *       (each override key that applies; the declared range when none surely
 *       does) admits no snapshot high.
 * Negative controls show (b) and (d) fail on the floors main had, and that
 * raising only the value of the old `<7.16.0` undici key does not pass (d).
 *
 * A new advisory needs a new snapshot row (the live audit and RND-F's watchdog
 * find it); this spec pins what the floors claim, it does not read the network.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const LOCK = readFileSync(join(ROOT, 'pnpm-lock.yaml'), 'utf8');
const ROOT_PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
/** The root manifest's override map, as pnpm 9.15 builds it. */
function rootOverrides(pkg) {
  // getOptionsFromRootManifest: { ...manifest.resolutions, ...manifest.pnpm?.overrides }
  return { ...(pkg.resolutions ?? {}), ...(pkg.pnpm?.overrides ?? {}) };
}
const OVERRIDES = rootOverrides(ROOT_PKG);
const SNAP = JSON.parse(
  readFileSync(join(HERE, 'fixtures', 'dep-web-runtime-p378.snapshot.json'), 'utf8'),
);

// ---- minimal semver ranges: exact, ^, <, <=, >, >= and space-joined AND ----

function ver(s) {
  assert.ok(!/[-+]/.test(s), `prerelease or build version ${s} is not supported (fails closed)`);
  const core = s.replace(/^v/, '');
  const raw = core.split('.');
  // semver's numeric identifiers: no empty part, no leading zero, digits only.
  assert.ok(
    raw.length >= 1 && raw.length <= 3 && raw.every((n) => /^(0|[1-9]\d*)$/.test(n)),
    `bad version ${s}`,
  );
  const parts = raw.map((n) => Number(n));
  return { v: [parts[0], parts[1] ?? 0, parts[2] ?? 0], given: parts.length };
}
function cmp(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}
function show(v) {
  return v.join('.');
}
/** Interval {lo, loInc, hi, hiInc}; null bound = unbounded. */
function interval(range) {
  let r = range.trim();
  const alias = /^npm:(?:@[^/]+\/)?[^@]+@(.+)$/.exec(r);
  if (alias) r = alias[1];
  const out = { lo: [0, 0, 0], loInc: true, hi: null, hiInc: false };
  const tighten = (lo, loInc, hi, hiInc) => {
    if (lo && (cmp(lo, out.lo) > 0 || (cmp(lo, out.lo) === 0 && !loInc)))
      Object.assign(out, { lo, loInc });
    if (hi && (!out.hi || cmp(hi, out.hi) < 0 || (cmp(hi, out.hi) === 0 && !hiInc)))
      Object.assign(out, { hi, hiInc });
  };
  if (r === '' || r === '*') return out;
  for (const tok of r.split(/\s+/)) {
    const m = /^(\^|<=|>=|<|>|=)?(.+)$/.exec(tok);
    assert.ok(m, `unsupported range token ${tok} in ${range}`);
    const { v, given } = ver(m[2]);
    // Only `^` takes a partial version here (^8, ^0.2); a partial comparator such
    // as `>7` or `<=7` desugars differently in semver and fails closed instead.
    assert.ok(
      m[1] === '^' || given === 3,
      `partial version in ${tok} of ${range} is not supported`,
    );
    switch (m[1]) {
      case '^': {
        const hi =
          v[0] > 0 || given === 1
            ? [v[0] + 1, 0, 0]
            : v[1] > 0 || given === 2
              ? [0, v[1] + 1, 0]
              : [0, 0, v[2] + 1];
        tighten(v, true, hi, false);
        break;
      }
      case '<':
        tighten(null, true, v, false);
        break;
      case '<=':
        tighten(null, true, v, true);
        break;
      case '>':
        tighten(v, false, null, false);
        break;
      case '>=':
        tighten(v, true, null, false);
        break;
      default:
        tighten(v, true, v, true);
    }
  }
  if (out.hi) {
    const c = cmp(out.lo, out.hi);
    assert.ok(
      c < 0 || (c === 0 && out.loInc && out.hiInc),
      `empty range ${range} is not supported`,
    );
  }
  return out;
}
function contains(iv, v) {
  const lo = cmp(v, iv.lo);
  if (lo < 0 || (lo === 0 && !iv.loInc)) return false;
  if (!iv.hi) return true;
  const hi = cmp(v, iv.hi);
  return hi < 0 || (hi === 0 && iv.hiInc);
}
/** a and b share at least one version (semver.intersects for the interval forms used here). */
function intersects(a, b) {
  const below = (x, y) => {
    // x's upper bound lies below y's lower bound: no overlap
    if (!x.hi) return false;
    const c = cmp(x.hi, y.lo);
    return c < 0 || (c === 0 && !(x.hiInc && y.loInc));
  };
  return !below(a, b) && !below(b, a);
}
/** The lowest version a range admits (ranges here always have an inclusive floor). */
function floor(range) {
  const iv = interval(range);
  assert.ok(iv.loInc, `range ${range} has no inclusive floor`);
  return iv.lo;
}

// ---- the checks, as pure functions so the negative controls can call them ----

function highsAt(pkg, v, snap = SNAP) {
  return snap.advisories
    .filter((a) => a.package === pkg && contains(interval(a.vulnerable), v))
    .map((a) => a.id);
}
/** High advisories of `pkg` that share any version with `range`. */
function highsIn(pkg, range, snap = SNAP) {
  const iv = interval(range);
  return snap.advisories
    .filter((a) => a.package === pkg && intersects(interval(a.vulnerable), iv))
    .map((a) => a.id);
}
/** The package a specifier installs: the alias target for `npm:pkg@range`, else `fallback`. */
function packageOf(spec, fallback) {
  const m = /^npm:((?:@[^/]+\/)?[^@]+)@/.exec(spec);
  return m ? m[1] : fallback;
}

/**
 * An override key: `name`, `name@selector`, or parent-scoped `parent[@sel]>name[@sel]`.
 * The parent separator is a `>` that is not part of a `>=`/`>` comparator (those
 * follow `@` or a space).
 */
function parseKey(key) {
  const parts = key.split(/(?<![@\s|])>(?!=)/);
  assert.ok(parts.length <= 2, `unsupported override key ${key}`);
  const one = (s) => {
    const at = s.indexOf('@', 1);
    return at > 0 ? { name: s.slice(0, at), selector: s.slice(at + 1) } : { name: s, selector: '' };
  };
  const child = one(parts[parts.length - 1]);
  return { ...child, parent: parts.length === 2 ? one(parts[0]) : null };
}
/** Generic (not parent-scoped) root override keys that target `name`. */
function overrideKeys(overrides, name) {
  return Object.keys(overrides).filter((k) => {
    const p = parseKey(k);
    return !p.parent && p.name === name;
  });
}

/**
 * pnpm 9.15's rule (read-package-hook, isIntersectingRange): a key with a selector
 * applies when the selector and the declared specifier are both valid semver
 * ranges and intersect; a key without one always applies. An `npm:` alias is not
 * a valid range, so only an unselected key (or the identical string) reaches it.
 */
function applies(selector, declared) {
  if (selector === '' || selector === declared) return true;
  if (declared.startsWith('npm:')) return false;
  return intersects(interval(selector), interval(declared));
}

function describeHits(pkg, range, snap) {
  const f = floor(range);
  const atFloor = highsAt(pkg, f, snap);
  const above = highsIn(pkg, range, snap).filter((id) => !atFloor.includes(id));
  const parts = [];
  if (atFloor.length) parts.push(`floor ${show(f)} is inside ${atFloor.join(', ')}`);
  if (above.length) parts.push(`range ${atFloor.length ? 'also ' : ''}admits ${above.join(', ')}`);
  return parts.length ? parts.join('; ') : null;
}

/** (b): every override (generic or parent-scoped) for a snapshot line whose range admits a high. */
function floorFailures(overrides, snap = SNAP, edges = allEdges(snap)) {
  const out = [];
  const aliases = new Map(
    edges.filter((e) => e.dependency !== e.package).map((e) => [e.dependency, e.package]),
  );
  for (const key of Object.keys(overrides)) {
    const { name } = parseKey(key);
    const value = overrides[key];
    // The line a key holds: its own name, an alias an edge names, or the package its value aliases.
    const target = snap.packages.includes(name) ? name : aliases.get(name);
    const pkg = packageOf(value, target);
    if (!pkg || !snap.packages.includes(pkg)) continue;
    const hit = describeHits(pkg, value, snap);
    if (hit) out.push(`${key} -> ${value}: ${hit}`);
  }
  return out;
}

/** (d): every range that can reach each consumer, by pnpm's rule. */
function consumerFailures(overrides, snap = SNAP, edges = allEdges(snap)) {
  const out = [];
  for (const e of edges) {
    const consumerName = e.consumer.replace(/^(@?[^@]+)@.*$/, '$1');
    const generic = [];
    const scoped = [];
    for (const key of Object.keys(overrides)) {
      const p = parseKey(key);
      if (p.name !== e.dependency || !applies(p.selector, e.declared)) continue;
      if (!p.parent) generic.push(key);
      else if (p.parent.name === consumerName) scoped.push(key);
    }
    // Every candidate is checked (pnpm picks one; the spec does not guess which).
    // The declared range is checked too when no key is sure to apply.
    const reach = [...generic, ...scoped].map((k) => ({
      via: `override ${k}`,
      range: overrides[k],
    }));
    if (!generic.length && scoped.every((k) => parseKey(k).parent.selector !== '')) {
      reach.push({
        via:
          generic.length + scoped.length
            ? 'declared, if no scoped key applies'
            : 'no override applies',
        range: e.declared,
      });
    }
    for (const r of reach) {
      const hit = describeHits(packageOf(r.range, e.package), r.range, snap);
      if (hit)
        out.push(`${e.consumer} -> ${e.dependency} ${e.declared}: ${r.range} (${r.via}): ${hit}`);
    }
  }
  return out;
}

// ---- lockfile ----

/** Every resolved version of `name` among the lockfile's packages/snapshots keys. */
function resolved(name) {
  const esc = name.replace(/[/@.-]/g, (c) => `\\${c}`);
  const re = new RegExp(`^  '?${esc}@(\\d+\\.\\d+\\.\\d+[^:('\\s]*)`, 'gm');
  return [...new Set([...LOCK.matchAll(re)].map((m) => m[1]))];
}

/** Lockfile snapshot entries that depend on a snapshot package: "consumer@ver|dependency". */
function lockConsumers(snap = SNAP, lock = LOCK) {
  const body = lock.slice(lock.indexOf('\nsnapshots:\n'));
  assert.ok(body.length > 20, 'lockfile has a snapshots section');
  const out = new Set();
  let head = null;
  for (const line of body.split('\n')) {
    const h = /^  '?((?:@[^/@\s]+\/)?[^@'(\s]+)@(\d+\.\d+\.\d+[^:('\s]*)/.exec(line);
    if (h) {
      head = `${h[1]}@${h[2]}`;
      continue;
    }
    if (/^  \S/.test(line)) throw new Error(`unparsed lockfile snapshots header: ${line.trim()}`);
    const d = /^      ('?)((?:@[^/@\s]+\/)?[^:'\s]+)\1: (.+)$/.exec(line);
    if (!d || !head) continue;
    // `version`, `alias@version`, each with an optional `(peer@x)` suffix.
    const v = /^'?(?:((?:@[^/@\s]+\/)?[^@\s('"]+)@)?\d+\.\d+\.\d+[^(\s']*(?:\(.*\))?'?$/.exec(d[3]);
    if (!v) {
      const mentions = snap.packages.some((p) => d[2] === p || d[3].includes(p));
      if (mentions)
        throw new Error(`unparsed lockfile dependency line under ${head}: ${line.trim()}`);
      continue;
    }
    const pkg = v[1] ?? d[2];
    if (snap.packages.includes(pkg)) out.add(`${head}|${d[2]}`);
  }
  return [...out].sort();
}

/**
 * Workspace importers' direct dependencies on a snapshot package. pnpm writes the
 * specifier after overrides, so this is the effective range, not package.json's.
 */
function importerEdges(snap = SNAP, lock = LOCK) {
  const start = lock.indexOf('\nimporters:\n');
  assert.ok(start >= 0, 'lockfile has an importers section');
  const end = lock.indexOf('\npackages:\n', start);
  const lines = lock.slice(start, end < 0 ? undefined : end).split('\n');
  const out = [];
  let importer = null;
  let dep = null;
  for (const line of lines) {
    let m;
    if ((m = /^  (\S[^:]*):$/.exec(line))) {
      importer = m[1].replace(/^'|'$/g, '');
      dep = null;
      continue;
    }
    if ((m = /^      '?([^:']+)'?:$/.exec(line))) {
      dep = m[1];
      continue;
    }
    if (dep && importer && (m = /^        specifier: '?([^']+?)'?$/.exec(line))) {
      const pkg = packageOf(m[1], dep);
      if (snap.packages.includes(pkg))
        out.push({
          consumer: `importer ${importer}`,
          dependency: dep,
          package: pkg,
          declared: m[1],
        });
      dep = null;
    }
  }
  return out;
}
function allEdges(snap = SNAP) {
  return [...snap.consumers.edges, ...importerEdges(snap)];
}

// ---- tests ----

test('the snapshot is well formed and covers tmp and undici', () => {
  assert.deepEqual([...SNAP.packages].sort(), ['tmp', 'undici']);
  assert.ok(SNAP.advisories.length > 0);
  for (const a of SNAP.advisories) {
    assert.ok(SNAP.packages.includes(a.package), `${a.id} is for a snapshot package`);
    assert.match(a.id, /^GHSA(-[23456789cfghjmpqrvwx]{4}){3}$/);
    assert.ok(['high', 'critical'].includes(a.severity), `${a.id} is high or critical`);
    interval(a.vulnerable);
  }
  // The two advisories the old floors sat inside are in the snapshot.
  assert.deepEqual(highsAt('tmp', [0, 2, 6]), ['GHSA-7c78-jf6q-g5cm']);
  assert.equal(highsAt('undici', [7, 16, 0]).length, 9);
});

test('(a) each snapshot package is held by a root override', () => {
  for (const pkg of SNAP.packages) {
    assert.ok(overrideKeys(OVERRIDES, pkg).length > 0, `no root pnpm.overrides key for ${pkg}`);
  }
});

test('(b) no override range for tmp or undici admits a snapshot high', () => {
  assert.deepEqual(floorFailures(OVERRIDES), []);
});

test('(c) no version the lockfile resolves for tmp or undici is inside a snapshot high range', () => {
  const bad = [];
  for (const pkg of SNAP.packages) {
    const versions = resolved(pkg);
    assert.ok(versions.length > 0, `${pkg} is resolved in the lockfile`);
    for (const v of versions) {
      const ids = highsAt(pkg, ver(v).v);
      if (ids.length) bad.push(`${pkg}@${v} is inside ${ids.join(', ')}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('(d) no range that can reach a consumer (packages and workspace importers) admits a snapshot high', () => {
  const listed = SNAP.consumers.edges.map((e) => `${e.consumer}|${e.dependency}`).sort();
  assert.deepEqual(
    lockConsumers(),
    listed,
    'the consumer fixture matches the lockfile consumers of tmp and undici',
  );
  assert.ok(
    importerEdges().some((e) => e.consumer === 'importer apps/server' && e.dependency === 'undici'),
    'apps/server declares undici',
  );
  assert.deepEqual(consumerFailures(OVERRIDES), []);
});

test('negative controls: the floors main had fail (b) and (d); a value-only undici raise fails (d)', () => {
  const old = {
    'undici@<7.0.0': '^6.29.1',
    'undici@>=7.0.0 <7.16.0': '^7.16.0',
    'undici@^8': '^8.12.2',
    undici8: 'npm:undici@^8.12.2',
    tmp: '^0.2.6',
  };
  const b = floorFailures(old);
  assert.ok(
    b.some((s) => s.startsWith('tmp -> ^0.2.6: floor 0.2.6 is inside GHSA-7c78-jf6q-g5cm')),
    b.join('\n'),
  );
  assert.ok(
    b.some((s) => s.startsWith('undici@>=7.0.0 <7.16.0 -> ^7.16.0: floor 7.16.0')),
    b.join('\n'),
  );
  const d = consumerFailures(old);
  for (const c of ['jsdom@29.1.1', 'e2b@2.35.1', 'exceljs@4.4.0']) {
    assert.ok(
      d.some((s) => s.startsWith(`${c} -> `)),
      `${c} fails (d) on the old floors:\n${d.join('\n')}`,
    );
  }

  const valueOnly = { ...old, tmp: '^0.2.7', 'undici@>=7.0.0 <7.16.0': '^7.30.1' };
  assert.deepEqual(floorFailures(valueOnly), [], 'the value-only raise passes (b)');
  const dv = consumerFailures(valueOnly);
  assert.deepEqual(
    dv.map((s) => s.split(' -> ')[0]).sort(),
    ['e2b@2.35.1', 'jsdom@29.1.1'],
    `the value-only raise must still fail (d) for jsdom and e2b:\n${dv.join('\n')}`,
  );
});

test('the selector rule: a ranged key applies when it intersects the declared range; never to an npm: alias', () => {
  assert.equal(applies('>=7.0.0 <7.16.0', '^7.25.0'), false);
  assert.equal(applies('>=7.0.0 <8.0.0', '^7.25.0'), true);
  assert.equal(applies('>=7.0.0 <8.0.0', '^7.28.0'), true);
  assert.equal(applies('>=7.20.0 <7.26.0', '^7.25.0'), true, 'overlap without containment applies');
  assert.equal(applies('<7.0.0', '5.28.4'), true);
  assert.equal(applies('<7.0.0', '^6.29.1'), true);
  assert.equal(applies('^8', '^7.28.0'), false);
  assert.equal(applies('^8', 'npm:undici@8.8.0'), false);
  assert.equal(applies('', 'npm:undici@8.8.0'), true);
  assert.equal(intersects(interval('<7.0.0'), interval('>=7.0.0')), false);
  assert.equal(intersects(interval('<=7.0.0'), interval('>=7.0.0')), true);
  assert.deepEqual(parseKey('undici@>=7.0.0 <8.0.0'), {
    name: 'undici',
    selector: '>=7.0.0 <8.0.0',
    parent: null,
  });
  assert.deepEqual(parseKey('@eslint/eslintrc>ajv'), {
    name: 'ajv',
    selector: '',
    parent: { name: '@eslint/eslintrc', selector: '' },
  });
  assert.deepEqual(parseKey('foo@1>undici@^7'), {
    name: 'undici',
    selector: '^7',
    parent: { name: 'foo', selector: '1' },
  });
  assert.deepEqual(floor('^0.2.7'), [0, 2, 7]);
  assert.deepEqual(interval('^0.2.0').hi, [0, 3, 0]);
});

// ---- review round 1: gaps in the model, each shown by a control ----

test('control: a ranged key that only intersects the declared range still applies (pnpm 9.15 isIntersectingRange)', () => {
  const edges = [
    { consumer: 'x@1.0.0', dependency: 'undici', package: 'undici', declared: '^7.30.1' },
  ];
  const d = consumerFailures({ 'undici@>=7.30.0 <7.31.0': '7.16.0' }, SNAP, edges);
  assert.equal(
    d.length,
    1,
    `an intersecting key with a vulnerable floor must fail (d): ${d.join('; ')}`,
  );
});

test('control: a ranged key never applies to an npm: alias dependency', () => {
  const edges = [
    {
      consumer: 'e2b@2.35.1',
      dependency: 'undici8',
      package: 'undici',
      declared: 'npm:undici@8.8.0',
    },
  ];
  const d = consumerFailures({ 'undici8@^8': 'npm:undici@8.12.2' }, SNAP, edges);
  assert.equal(
    d.length,
    1,
    `the alias keeps its declared 8.8.0, which must fail (d): ${d.join('; ')}`,
  );
  assert.equal(consumerFailures({ undici8: 'npm:undici@^8.12.2' }, SNAP, edges).length, 0);
});

test('control: a parent-scoped key with a vulnerable floor fails', () => {
  const o = { ...OVERRIDES, 'exceljs>tmp': '0.2.6' };
  const all = [...floorFailures(o), ...consumerFailures(o)];
  assert.ok(
    all.some((s) => s.includes('exceljs>tmp')),
    `exceljs>tmp 0.2.6 must fail (b) or (d): ${all.join('; ')}`,
  );
});

test('control: a high range above an override floor but inside its range fails', () => {
  const snap = {
    ...SNAP,
    advisories: [
      ...SNAP.advisories,
      {
        package: 'undici',
        id: 'GHSA-xxxx-xxxx-xxxx',
        severity: 'high',
        vulnerable: '>=7.31.0 <7.32.0',
      },
    ],
  };
  const b = floorFailures({ 'undici@>=7.0.0 <8.0.0': '^7.30.1' }, snap);
  assert.deepEqual(
    b,
    ['undici@>=7.0.0 <8.0.0 -> ^7.30.1: range admits GHSA-xxxx-xxxx-xxxx'],
    '^7.30.1 admits 7.31.x',
  );
});

const SAMPLE_LOCK = [
  "lockfileVersion: '9.0'",
  'importers:',
  '  apps/x:',
  '    dependencies:',
  '      undici:',
  '        specifier: ^6.0.0',
  '        version: 6.29.1',
  '      left-pad:',
  '        specifier: ^1.0.0',
  '        version: 1.3.0',
  'packages:',
  '  undici@6.29.1:',
  '    resolution: {integrity: sha512-x}',
  'snapshots:',
  '  a@1.0.0:',
  '    dependencies:',
  '      tmp: 0.2.7',
  '  b@file:../b:',
  '    dependencies:',
  '      tmp: 0.2.7',
  '',
].join('\n');

test('control: a workspace importer is a consumer, checked with its lockfile specifier', () => {
  const edges = importerEdges(SNAP, SAMPLE_LOCK);
  assert.deepEqual(edges, [
    { consumer: 'importer apps/x', dependency: 'undici', package: 'undici', declared: '^6.0.0' },
  ]);
  const o = { ...OVERRIDES };
  delete o['undici@<7.0.0'];
  assert.equal(
    consumerFailures(o, SNAP, edges).length,
    1,
    'importer ^6.0.0 with no undici 6 override must fail (d)',
  );
});

test('control: an unparsed snapshot header fails closed instead of inheriting the previous consumer', () => {
  assert.throws(() => lockConsumers(SNAP, SAMPLE_LOCK), /b@file/);
});

// ---- review round 2: partial versions, prereleases, peer-suffixed lines, alias values ----

function failsOrThrows(fn) {
  try {
    return fn().length > 0;
  } catch {
    return true;
  }
}

test('control: partial-version comparators are not misread (>7 is >=8.0.0, <=7 is <8.0.0, ^0 is <1.0.0)', () => {
  const jsdom = [
    { consumer: 'jsdom@29.1.1', dependency: 'undici', package: 'undici', declared: '^7.25.0' },
  ];
  assert.ok(
    failsOrThrows(() => consumerFailures({ 'undici@>7': '^8.12.2' }, SNAP, jsdom)),
    'a >7 key does not reach ^7.25.0 in pnpm; jsdom must not pass on it',
  );
  // semver reads <=7 as <8.0.0: the honest outcomes are "applies" or "throws", never "does not apply".
  assert.throws(() => interval('<=7'), /partial version/);
  assert.deepEqual(interval('^0').hi, [1, 0, 0]);
});

test('control: prerelease versions fail closed', () => {
  assert.throws(() => ver('7.30.1-rc.1'), /prerelease/);
});

const PEER_LOCK = [
  "lockfileVersion: '9.0'",
  'snapshots:',
  '  a@1.0.0:',
  '    dependencies:',
  '      undici: 7.30.2(foo@1.0.0)',
  '  b@1.0.0:',
  '    optionalDependencies:',
  '      undici8: undici@8.14.0(foo@1.0.0)',
  '    transitivePeerDependencies:',
  '      - foo',
  '',
].join('\n');

test('control: dependency lines with a peer suffix are parsed, and unparsed ones fail closed', () => {
  assert.deepEqual(lockConsumers(SNAP, PEER_LOCK), ['a@1.0.0|undici', 'b@1.0.0|undici8']);
  const linked = PEER_LOCK.replace('undici: 7.30.2(foo@1.0.0)', 'tmp: link:../tmp');
  assert.throws(() => lockConsumers(SNAP, linked), /tmp: link/);
});

test('control: an override whose value aliases a snapshot package is checked under any key', () => {
  const b = floorFailures({ undici7: 'npm:undici@7.16.0' }, SNAP, []);
  assert.equal(b.length, 1, `undici7 -> npm:undici@7.16.0 must fail (b): ${b.join('; ')}`);
});

// ---- review round 3: root resolutions, empty ranges, `|>` in keys ----

/** The lockfile's `overrides:` block, which pnpm writes from every override source. */
function lockOverrides(lock = LOCK) {
  const start = lock.indexOf('\noverrides:\n');
  assert.ok(start >= 0, 'lockfile has an overrides block');
  const out = {};
  for (const line of lock.slice(start + '\noverrides:\n'.length).split('\n')) {
    if (!/^  \S/.test(line)) break;
    const m = /^  ('?)(.+?)\1: ('?)(.+?)\3$/.exec(line);
    assert.ok(m, `unparsed lockfile overrides line: ${line}`);
    out[m[2]] = m[4];
  }
  return out;
}

test('the overrides the spec checks are exactly the ones the lockfile records', () => {
  assert.deepEqual(lockOverrides(), OVERRIDES);
});

test('control: root resolutions are overrides too (pnpm merges them under pnpm.overrides)', () => {
  const merged = rootOverrides({
    resolutions: { 'undici@>=7.25.0 <7.26.0': '^7.25.0' },
    pnpm: { overrides: { tmp: '^0.2.7' } },
  });
  assert.deepEqual(merged, { 'undici@>=7.25.0 <7.26.0': '^7.25.0', tmp: '^0.2.7' });
});

test('control: an empty range fails closed (it intersects nothing in semver)', () => {
  assert.throws(() => interval('>=7.30.0 <7.26.0'), /empty/);
});

test('control: a `>` after `|` is not a parent separator (pnpm DELIMITER_REGEX /[^ |@]>/)', () => {
  assert.deepEqual(parseKey('undici@<6||>7.1.0'), {
    name: 'undici',
    selector: '<6||>7.1.0',
    parent: null,
  });
});

// ---- review round 4: malformed versions ----

test('control: malformed versions fail closed (semver.validRange rejects them, so pnpm skips the key)', () => {
  for (const bad of ['<8.0.', '8..0', '07.30.1', '7.1e1.0', '>=7.0.0 <8.0.']) {
    assert.throws(() => interval(bad), /bad version/, bad);
  }
});
