/**
 * DM-04 Evolutionary Monolith Fitness Function (auto-gated in ci-cd.yml via
 * `scripts/agent-memory/tests/*.spec.mjs`).
 *
 * Research grounding:
 * - Ford, Richards, Sadalage, & Dehghani (2021), "Building Evolutionary Architectures":
 *   automated continuous architectural fitness function preventing monolith regrowth.
 * - Parnas (1972), Baldwin & Clark (2000), Evans (2003), Feathers (2004),
 *   Wiggins (2011), Martin (2017), Fowler (2018), Nygard (2018), Tarjan (1972), Lakos (1996/2019).
 *
 * Enforces:
 * 1. Shrink-only ceilings on `filesOver1000Lines` and `filesOver2000Lines` in both
 *    `apps/server/src` and `apps/web/src` against `architecture/MONOLITH-FITNESS-BASELINE.json`.
 * 2. Hard ban on creating ANY new non-test file exceeding `newFileHardCeilingLines` (2,000 lines)
 *    outside the shrink-only grandfathered list.
 * 3. Every peer-reviewed research entry in `MONOLITH-FITNESS-BASELINE.json` declares a real
 *    citation, architectural principle, executable mechanism, and verification spec.
 * 4. Negative controls proving synthetic god-file creation or monolith regrowth fails closed.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../..');
const BASELINE_PATH = path.join(ROOT, 'architecture/MONOLITH-FITNESS-BASELINE.json');

const IGNORED_DIRS = new Set(['node_modules', '.next', 'dist', '__tests__', 'coverage']);

function scanProductionSources(rootDir, relPrefix) {
  const files = [];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (IGNORED_DIRS.has(ent.name)) continue;
        walk(full);
      } else if (
        /\.(ts|tsx)$/.test(ent.name) &&
        !/\.(spec|test)\.tsx?$/.test(ent.name) &&
        !/\.d\.ts$/.test(ent.name)
      ) {
        const rel = path.relative(rootDir, full).split(path.sep).join('/');
        const lines = fs.readFileSync(full, 'utf8').split('\n').length;
        files.push({ path: rel, lines });
      }
    }
  }
  walk(path.join(rootDir, relPrefix));
  return files;
}

function evaluateFitness(entries, ceiling, grandfatheredSet, hardCeilingLines) {
  const over1000 = entries.filter((f) => f.lines > 1000);
  const over2000 = entries.filter((f) => f.lines > hardCeilingLines);
  const unapprovedNewGodFiles = over2000
    .filter((f) => !grandfatheredSet.has(f.path))
    .map((f) => `${f.path} (${f.lines} lines > ${hardCeilingLines})`);

  const violations = [];
  if (over1000.length > ceiling.filesOver1000Lines) {
    violations.push(
      `filesOver1000Lines regressed: ${over1000.length} > ceiling ${ceiling.filesOver1000Lines}`,
    );
  }
  if (over2000.length > ceiling.filesOver2000Lines) {
    violations.push(
      `filesOver2000Lines regressed: ${over2000.length} > ceiling ${ceiling.filesOver2000Lines}`,
    );
  }
  if (unapprovedNewGodFiles.length > 0) {
    violations.push(`Unapproved new file(s) over ${hardCeilingLines} lines: ${unapprovedNewGodFiles.join(', ')}`);
  }

  return {
    ok: violations.length === 0,
    over1000Count: over1000.length,
    over2000Count: over2000.length,
    unapprovedNewGodFiles,
    violations,
  };
}

describe('DM-04 Evolutionary Monolith Fitness Function (shrink-only ratchet)', () => {
  let baseline;
  let serverEntries;
  let webEntries;

  before(() => {
    baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
    serverEntries = scanProductionSources(ROOT, 'apps/server/src');
    webEntries = scanProductionSources(ROOT, 'apps/web/src');
  });

  it('scans non-empty server and web production source trees (anti-vacuity)', () => {
    assert.ok(serverEntries.length >= 500, `Expected >= 500 server source files, scanned ${serverEntries.length}`);
    assert.ok(webEntries.length >= 500, `Expected >= 500 web source files, scanned ${webEntries.length}`);
  });

  it('enforces shrink-only server monolith ceilings and bans new >2,000-line server files', () => {
    assert.equal(baseline.serverFilesOver1000Lines, baseline.ceilings.server.filesOver1000Lines);
    assert.equal(baseline.serverFilesOver2000Lines, baseline.ceilings.server.filesOver2000Lines);
    const result = evaluateFitness(
      serverEntries,
      baseline.ceilings.server,
      new Set(baseline.grandfatheredFilesOver2000Lines.server),
      baseline.ceilings.newFileHardCeilingLines,
    );
    assert.equal(result.ok, true, `Server monolith fitness violated:\n${result.violations.join('\n')}`);
  });

  it('enforces shrink-only web monolith ceilings and bans new >2,000-line web files', () => {
    assert.equal(baseline.webFilesOver1000Lines, baseline.ceilings.web.filesOver1000Lines);
    assert.equal(baseline.webFilesOver2000Lines, baseline.ceilings.web.filesOver2000Lines);
    const result = evaluateFitness(
      webEntries,
      baseline.ceilings.web,
      new Set(baseline.grandfatheredFilesOver2000Lines.web),
      baseline.ceilings.newFileHardCeilingLines,
    );
    assert.equal(result.ok, true, `Web monolith fitness violated:\n${result.violations.join('\n')}`);
  });

  it('pins peer-reviewed architecture research register entries with executable mechanisms', () => {
    assert.ok(Array.isArray(baseline.researchRegister), 'researchRegister must be an array');
    assert.ok(baseline.researchRegister.length >= 10, `Expected >= 10 research entries, found ${baseline.researchRegister.length}`);
    const ids = new Set();
    for (const entry of baseline.researchRegister) {
      assert.ok(typeof entry.id === 'string' && entry.id.startsWith('ARCH-RES-'), `Invalid research id: ${entry.id}`);
      assert.equal(ids.has(entry.id), false, `Duplicate research id: ${entry.id}`);
      ids.add(entry.id);
      assert.ok(typeof entry.citation === 'string' && entry.citation.length >= 20, `Missing citation for ${entry.id}`);
      assert.ok(typeof entry.principle === 'string' && entry.principle.length >= 15, `Missing principle for ${entry.id}`);
      assert.ok(typeof entry.executableMechanism === 'string' && entry.executableMechanism.length >= 15, `Missing mechanism for ${entry.id}`);
      assert.ok(typeof entry.verificationSpec === 'string' && entry.verificationSpec.length >= 10, `Missing verificationSpec for ${entry.id}`);
    }
  });

  it('negative control: fails closed when a synthetic new file crosses 2,000 lines or monolith count regresses', () => {
    const syntheticEntries = [
      ...serverEntries,
      { path: 'apps/server/src/modules/synthetic/god-file-regression.service.ts', lines: 2050 },
    ];
    const liveCeiling = {
      filesOver1000Lines: serverEntries.filter((e) => e.lines > 1000).length,
      filesOver2000Lines: serverEntries.filter((e) => e.lines > 2000).length,
    };
    const result = evaluateFitness(
      syntheticEntries,
      liveCeiling,
      new Set(baseline.grandfatheredFilesOver2000Lines.server),
      baseline.ceilings.newFileHardCeilingLines,
    );
    assert.equal(result.ok, false, 'Expected synthetic god-file regression to fail closed');
    assert.ok(
      result.violations.some((v) => v.includes('god-file-regression.service.ts')),
      'Expected violation message to name the offending new god file',
    );
    assert.ok(
      result.violations.some((v) => v.includes('filesOver2000Lines regressed')),
      'Expected violation message to flag filesOver2000Lines regression',
    );
  });
});
