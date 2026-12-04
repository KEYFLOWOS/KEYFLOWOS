/**
 * WEB-RUNTIME-ADVISORY-FLOORS (FU-L-093, re-cut of P378a; D-331, P317b;
 * record docs/reconstruction/rnd/RND-H-HYGIENE.md section 6).
 *
 * `pnpm audit --audit-level high` is clean on main because the lockfile
 * resolves tmp 0.2.7 and undici 7.30.2. Two root override floors did not say
 * so: `tmp: ^0.2.6` sits inside GHSA-7c78-jf6q-g5cm (>=0.2.6 <0.2.7), and
 * `undici@>=7.0.0 <7.16.0: ^7.16.0` sits inside nine undici 7 highs. That
 * undici key also never reaches jsdom 29 (`^7.25.0`) or e2b 2.35 (`^7.28.0`):
 * pnpm applies a ranged selector only when the range a dependency declares lies
 * inside it, so those two copies were held by their own ranges and the lockfile
 * alone. A regenerated lockfile could land on a vulnerable version that every
 * declared range still admits.
 *
 * What it holds, offline, over a committed snapshot of npm's high and critical
 * ranges for the tmp and undici lines (fixtures/dep-web-runtime-p378.snapshot.json):
 *   (a) each snapshot package is held by at least one root `pnpm.overrides` key;
 *   (b) no override floor for those packages is inside a snapshot high range;
 *   (c) no version the lockfile resolves for them is inside one;
 *   (d) for each lockfile consumer, the floor that actually reaches it (the
 *       override's floor when an override applies to the declared range, by
 *       pnpm's rule; otherwise the declared range's own minimum) is outside every
 *       snapshot high range, and the consumer list matches the lockfile.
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
const OVERRIDES = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).pnpm.overrides;
const SNAP = JSON.parse(
  readFileSync(join(HERE, 'fixtures', 'dep-web-runtime-p378.snapshot.json'), 'utf8'),
);

// ---- minimal semver ranges: exact, ^, <, <=, >, >= and space-joined AND ----

function ver(s) {
  const core = s.replace(/^v/, '').split(/[-+]/)[0];
  const parts = core.split('.').map((n) => Number(n));
  assert.ok(parts.length >= 1 && parts.length <= 3 && parts.every(Number.isInteger), `bad version ${s}`);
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
    if (lo && (cmp(lo, out.lo) > 0 || (cmp(lo, out.lo) === 0 && !loInc))) Object.assign(out, { lo, loInc });
    if (hi && (!out.hi || cmp(hi, out.hi) < 0 || (cmp(hi, out.hi) === 0 && !hiInc))) Object.assign(out, { hi, hiInc });
  };
  if (r === '' || r === '*') return out;
  for (const tok of r.split(/\s+/)) {
    const m = /^(\^|<=|>=|<|>|=)?(.+)$/.exec(tok);
    assert.ok(m, `unsupported range token ${tok} in ${range}`);
    const { v, given } = ver(m[2]);
    switch (m[1]) {
      case '^': {
        const hi = v[0] > 0 ? [v[0] + 1, 0, 0] : v[1] > 0 || given < 3 ? [0, v[1] + 1, 0] : [0, 0, v[2] + 1];
        tighten(v, true, hi, false);
        break;
      }
      case '<': tighten(null, true, v, false); break;
      case '<=': tighten(null, true, v, true); break;
      case '>': tighten(v, false, null, false); break;
      case '>=': tighten(v, true, null, false); break;
      default:
        assert.equal(given, 3, `partial exact version ${tok} in ${range} is not supported`);
        tighten(v, true, v, true);
    }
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
/** a is a subset of b (semver.subset for the interval forms used here). */
function subset(a, b) {
  const lo = cmp(a.lo, b.lo);
  if (lo < 0 || (lo === 0 && a.loInc && !b.loInc)) return false;
  if (!b.hi) return true;
  if (!a.hi) return false;
  const hi = cmp(a.hi, b.hi);
  return hi < 0 || (hi === 0 && (!a.hiInc || b.hiInc));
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

/** Root override keys that target `name` (the dependency name, alias included). */
function overrideKeys(overrides, name) {
  return Object.keys(overrides).filter((k) => {
    return nameOf(k) === name;
  });
}
/** `name` or `name@selector`; null for a parent-scoped key (`parent>child`). */
function splitKey(key) {
  const at = key.indexOf('@', 1);
  const name = at > 0 ? key.slice(0, at) : key;
  if (name.includes('>')) return null;
  return { name, selector: at > 0 ? key.slice(at + 1) : '' };
}
function nameOf(key) {
  return splitKey(key)?.name ?? null;
}
function selectorOf(key) {
  return splitKey(key).selector;
}

/** (b): every override floor for a snapshot package that sits in a high range. */
function floorFailures(overrides, snap = SNAP) {
  const out = [];
  for (const pkg of snap.packages) {
    for (const key of overrideKeys(overrides, pkg)) {
      const f = floor(overrides[key]);
      const ids = highsAt(pkg, f, snap);
      if (ids.length) out.push(`${key} -> ${overrides[key]}: floor ${show(f)} is inside ${ids.join(', ')}`);
    }
  }
  for (const e of snap.consumers.edges) {
    if (e.dependency === e.package) continue;
    for (const key of overrideKeys(overrides, e.dependency)) {
      const f = floor(overrides[key]);
      const ids = highsAt(e.package, f, snap);
      if (ids.length) out.push(`${key} -> ${overrides[key]}: floor ${show(f)} is inside ${ids.join(', ')}`);
    }
  }
  return out;
}

/** (d): the floor that reaches each consumer, by pnpm's selector rule. */
function consumerFailures(overrides, snap = SNAP, edges = allEdges(snap)) {
  const out = [];
  for (const e of edges) {
    const declared = interval(e.declared);
    const applying = overrideKeys(overrides, e.dependency).filter((k) => {
      const sel = selectorOf(k);
      return sel === '' || subset(declared, interval(sel));
    });
    if (applying.length > 1) {
      out.push(`${e.consumer} -> ${e.dependency} ${e.declared}: more than one override applies (${applying.join(', ')})`);
      continue;
    }
    const f = applying.length ? floor(overrides[applying[0]]) : floor(e.declared);
    const ids = highsAt(e.package, f, snap);
    if (ids.length) {
      out.push(
        `${e.consumer} -> ${e.dependency} ${e.declared}: effective floor ${show(f)}` +
          `${applying.length ? ` (override ${applying[0]})` : ' (no override applies)'} is inside ${ids.join(', ')}`,
      );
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
    if (h) { head = `${h[1]}@${h[2]}`; continue; }
    const d = /^      ('?)((?:@[^/@]+\/)?[^:']+)\1: (?:(\S+)@)?(\d+\.\d+\.\d+)/.exec(line);
    if (!d || !head) continue;
    const pkg = d[3] ?? d[2];
    if (snap.packages.includes(pkg)) out.add(`${head}|${d[2]}`);
  }
  return [...out].sort();
}

/** Workspace importers' direct dependencies on a snapshot package (not yet parsed). */
function importerEdges(snap = SNAP, lock = LOCK) {
  return [];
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

test('(b) no override floor for tmp or undici is inside a snapshot high range', () => {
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

test('(d) the floor that reaches each consumer is outside every snapshot high range', () => {
  const listed = SNAP.consumers.edges.map((e) => `${e.consumer}|${e.dependency}`).sort();
  assert.deepEqual(lockConsumers(), listed, 'the consumer fixture matches the lockfile consumers of tmp and undici');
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
  assert.ok(b.some((s) => s.startsWith('tmp -> ^0.2.6: floor 0.2.6 is inside GHSA-7c78-jf6q-g5cm')), b.join('\n'));
  assert.ok(b.some((s) => s.startsWith('undici@>=7.0.0 <7.16.0 -> ^7.16.0: floor 7.16.0')), b.join('\n'));
  const d = consumerFailures(old);
  for (const c of ['jsdom@29.1.1', 'e2b@2.35.1', 'exceljs@4.4.0']) {
    assert.ok(d.some((s) => s.startsWith(`${c} -> `)), `${c} fails (d) on the old floors:\n${d.join('\n')}`);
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

test('the selector rule: a ranged key applies only when the declared range lies inside it', () => {
  assert.equal(subset(interval('^7.25.0'), interval('>=7.0.0 <7.16.0')), false);
  assert.equal(subset(interval('^7.25.0'), interval('>=7.0.0 <8.0.0')), true);
  assert.equal(subset(interval('5.28.4'), interval('<7.0.0')), true);
  assert.equal(subset(interval('npm:undici@8.8.0'), interval('^8')), true);
  assert.deepEqual(floor('^0.2.7'), [0, 2, 7]);
  assert.deepEqual(interval('^0.2.0').hi, [0, 3, 0]);
});

// ---- review round 1: gaps in the model, each shown by a control ----

test('control: a ranged key that only intersects the declared range still applies (pnpm 9.15 isIntersectingRange)', () => {
  const edges = [{ consumer: 'x@1.0.0', dependency: 'undici', package: 'undici', declared: '^7.30.1' }];
  const d = consumerFailures({ 'undici@>=7.30.0 <7.31.0': '7.16.0' }, SNAP, edges);
  assert.equal(d.length, 1, `an intersecting key with a vulnerable floor must fail (d): ${d.join('; ')}`);
});

test('control: a ranged key never applies to an npm: alias dependency', () => {
  const edges = [{ consumer: 'e2b@2.35.1', dependency: 'undici8', package: 'undici', declared: 'npm:undici@8.8.0' }];
  const d = consumerFailures({ 'undici8@^8': 'npm:undici@8.12.2' }, SNAP, edges);
  assert.equal(d.length, 1, `the alias keeps its declared 8.8.0, which must fail (d): ${d.join('; ')}`);
  assert.equal(consumerFailures({ undici8: 'npm:undici@^8.12.2' }, SNAP, edges).length, 0);
});

test('control: a parent-scoped key with a vulnerable floor fails', () => {
  const o = { ...OVERRIDES, 'exceljs>tmp': '0.2.6' };
  const all = [...floorFailures(o), ...consumerFailures(o)];
  assert.ok(all.some((s) => s.includes('exceljs>tmp')), `exceljs>tmp 0.2.6 must fail (b) or (d): ${all.join('; ')}`);
});

test('control: a high range above an override floor but inside its range fails', () => {
  const snap = {
    ...SNAP,
    advisories: [...SNAP.advisories, { package: 'undici', id: 'GHSA-xxxx-xxxx-xxxx', severity: 'high', vulnerable: '>=7.31.0 <7.32.0' }],
  };
  const b = floorFailures(OVERRIDES, snap);
  assert.ok(b.some((s) => s.includes('GHSA-xxxx-xxxx-xxxx')), `^7.30.1 admits 7.31.x: ${b.join('; ')}`);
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
  "  b@file:../b:",
  '    dependencies:',
  '      tmp: 0.2.7',
  '',
].join('\n');

test('control: a workspace importer is a consumer, checked with its lockfile specifier', () => {
  const edges = importerEdges(SNAP, SAMPLE_LOCK);
  assert.deepEqual(edges, [{ consumer: 'importer apps/x', dependency: 'undici', package: 'undici', declared: '^6.0.0' }]);
  const o = { ...OVERRIDES };
  delete o['undici@<7.0.0'];
  assert.equal(consumerFailures(o, SNAP, edges).length, 1, 'importer ^6.0.0 with no undici 6 override must fail (d)');
});

test('control: an unparsed snapshot header fails closed instead of inheriting the previous consumer', () => {
  assert.throws(() => lockConsumers(SNAP, SAMPLE_LOCK), /b@file/);
});
