import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Hard Shrink-Only CI Enforcement Gate for:
 *   1. 100% Canonical Organism DNA Coverage (`architecture/ORGANISM-DNA.json`)
 *   2. Culture-As-Code Anti-Repeat Immune Memory (`architecture/MISTAKE-AND-DRIFT-LEDGER.json`)
 *   3. Zero-Test Server Module Monotonic Ratchet (shrink-only)
 *
 * Pure Node 22 ESM, zero external dependencies (D-403), fail-closed (LC-D40a).
 */

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
const DNA_PATH = path.join(REPO_ROOT, 'architecture', 'ORGANISM-DNA.json');
const LEDGER_PATH = path.join(REPO_ROOT, 'architecture', 'MISTAKE-AND-DRIFT-LEDGER.json');

function loadJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function listFilesRecursive(dirAbs, relPrefix = '') {
  if (!fs.existsSync(dirAbs)) return [];
  const out = [];
  for (const ent of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name === '.next' || ent.name === 'dist') continue;
    const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
    const abs = path.join(dirAbs, ent.name);
    if (ent.isDirectory()) out.push(...listFilesRecursive(abs, rel));
    else out.push({ rel, abs });
  }
  return out;
}

describe('DNA-GATE & CULTURE-GATE: Single Source of Truth + Anti-Repeat Immune Enforcement', () => {
  let dna;
  let ledger;

  before(() => {
    dna = loadJson(DNA_PATH);
    ledger = loadJson(LEDGER_PATH);
  });

  it('DNA-GATE-01: every declared ownedPath in architecture/ORGANISM-DNA.json exists on disk (0 missing roots)', () => {
    const missing = [];
    for (const gene of dna.genes) {
      assert.ok(gene.id && gene.ownedPaths.length > 0, `Gene ${gene.id} must declare ownedPaths`);
      for (const owned of gene.ownedPaths) {
        if (!fs.existsSync(path.join(REPO_ROOT, owned))) {
          missing.push(`${gene.id} -> ${owned}`);
        }
      }
    }
    assert.deepEqual(missing, [], `Missing DNA roots found:\n${missing.join('\n')}`);
  });

  it('DNA-GATE-02: 100% of NestJS server modules (apps/server/src/modules/*) are mapped in ORGANISM-DNA.json (0 unmapped)', () => {
    const ownedPaths = dna.genes.flatMap((g) => g.ownedPaths.map((p) => p.replace(/\/+$/, '')));
    const modulesDir = path.join(REPO_ROOT, 'apps', 'server', 'src', 'modules');
    const allModules = fs
      .readdirSync(modulesDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => `apps/server/src/modules/${d.name}`);

    const unmapped = allModules.filter(
      (m) => !ownedPaths.some((p) => m === p || m.startsWith(`${p}/`)),
    );
    assert.equal(
      unmapped.length,
      dna.ratchetCeilings.maxUnmappedServerModules,
      `Unmapped server modules (must register in architecture/ORGANISM-DNA.json): ${unmapped.join(', ')}`,
    );
  });

  it('DNA-GATE-03: zero-test server module count obeys shrink-only monotonic ratchet ceiling', () => {
    const modulesDir = path.join(REPO_ROOT, 'apps', 'server', 'src', 'modules');
    const zeroTest = [];
    for (const d of fs.readdirSync(modulesDir, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      const files = listFilesRecursive(path.join(modulesDir, d.name));
      const tsFiles = files.filter((f) => /\.ts$/i.test(f.rel));
      const tests = tsFiles.filter((f) => /(\.spec\.|\.test\.)/i.test(f.rel));
      const runtime = tsFiles.filter((f) => !/(\.spec\.|\.test\.)/i.test(f.rel));
      if (runtime.length > 0 && tests.length === 0) {
        zeroTest.push(d.name);
      }
    }
    const ceiling = dna.ratchetCeilings.maxZeroTestServerModules;
    assert.ok(
      zeroTest.length <= ceiling,
      `Zero-test server modules (${zeroTest.length}) exceeded shrink-only ceiling (${ceiling}): ${zeroTest.join(', ')}`,
    );
  });

  it('CULTURE-GATE-01: every ENFORCED Culture-As-Code lesson cites a real guard file on disk (zero paper-green culture)', () => {
    assert.ok(Array.isArray(ledger.cultureLessons) && ledger.cultureLessons.length >= 10);
    for (const lesson of ledger.cultureLessons) {
      assert.ok(lesson.id && lesson.incident && lesson.rootCause && lesson.solution && lesson.preventiveInvariant);
      if (lesson.status === 'ENFORCED') {
        const guardAbs = path.join(REPO_ROOT, lesson.guardFile);
        assert.ok(
          fs.existsSync(guardAbs),
          `Culture lesson ${lesson.id} claims ENFORCED but guardFile does not exist: ${lesson.guardFile}`,
        );
      }
    }
  });

  it('CULTURE-GATE-02: enforces live anti-repeat invariants (RSC boundary, Founder Gate, linear regex, watcher unref, Next 16 page exports)', () => {
    // 1. No apps/web/src/app/api/**/route.ts has runtime value imports from client-only modules
    const apiRoutes = listFilesRecursive(path.join(REPO_ROOT, 'apps', 'web', 'src', 'app', 'api'))
      .filter((f) => f.rel.endsWith('route.ts'));
    for (const route of apiRoutes) {
      const src = fs.readFileSync(route.abs, 'utf8');
      const valueImports = src
        .split(/\r?\n/)
        .filter((l) => /^\s*import\s+(?!type\b)/.test(l))
        .join('\n');
      assert.doesNotMatch(
        valueImports,
        /from\s+["']@\/lib\/key-avatar\/key-avatar-config["']|from\s+["']@\/lib\/ui-preferences\/ui-presentation-store["']/,
        `CULTURE-001 violation: server API route ${route.rel} has runtime value import from a 'use client' module`,
      );
    }

    // 2. Every protected /api/founder-chamber/*/route.ts calls authorizeFounderRequest
    const fcRoutes = listFilesRecursive(
      path.join(REPO_ROOT, 'apps', 'web', 'src', 'app', 'api', 'founder-chamber'),
    ).filter((f) => f.rel.endsWith('route.ts'));
    for (const route of fcRoutes) {
      if (route.rel.startsWith('unlock/') || route.rel.startsWith('lock/')) continue;
      const src = fs.readFileSync(route.abs, 'utf8');
      assert.match(
        src,
        /\bauthorizeFounderRequest\s*\(/,
        `CULTURE-003 violation: protected route api/founder-chamber/${route.rel} must enforce authorizeFounderRequest()`,
      );
    }

    // 3. Zero catastrophic [\s\S]*? backtracking regexes in founder-chamber scanners (excluding comments)
    const fcLibs = listFilesRecursive(path.join(REPO_ROOT, 'apps', 'web', 'src', 'lib', 'founder-chamber'))
      .filter((f) => f.rel.endsWith('.ts') && !f.rel.includes('__tests__'));
    for (const lib of fcLibs) {
      const codeOnly = fs
        .readFileSync(lib.abs, 'utf8')
        .split(/\r?\n/)
        .filter((l) => !/^\s*(\/\/|\*)/.test(l))
        .join('\n');
      assert.doesNotMatch(
        codeOnly,
        /\[\\s\\S\]\*\?/,
        `CULTURE-004 violation: catastrophic [\\s\\S]*? regex found in ${lib.rel}`,
      );
    }

    // 4. evolution-engine.ts unrefs fs.watch handles
    const evoSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps', 'web', 'src', 'lib', 'founder-chamber', 'evolution-engine.ts'),
      'utf8',
    );
    assert.match(evoSrc, /\.unref\(\)/, 'CULTURE-005 violation: evolution-engine.ts must call .unref() on fs.watch handles');

    // 5. Guarded Next.js 16 page.tsx files never re-introduce non-Next named helper exports
    const guardedPages = [
      'apps/web/src/app/auth/callback/page.tsx',
      'apps/web/src/app/auth/reset-password/page.tsx',
      'apps/web/src/app/app/key/page.tsx',
      'apps/web/src/app/e2e-fixtures/expense-receipt-upload/page.tsx',
    ];
    for (const rel of guardedPages) {
      const src = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
      assert.doesNotMatch(
        src,
        /export\s+(?:function\s+(?:deriveOAuthName|parseRecoveryHash|KeyWorkerPageContent)|const\s+TEST_BUSINESS_ID)\b/,
        `CULTURE-002 violation: non-Next named export re-introduced in ${rel}`,
      );
    }

    // 6. CULTURE-011: Founder Chamber UI components stay strictly <= 500 LOC (anti-monolith lock)
    const fcComponents = listFilesRecursive(
      path.join(REPO_ROOT, 'apps', 'web', 'src', 'components', 'founder-chamber'),
    ).filter((f) => /\.(ts|tsx)$/.test(f.rel) && !/(\.spec\.|\.test\.)/.test(f.rel));
    assert.ok(fcComponents.length >= 5, 'Expected decomposed Founder Chamber components');
    for (const comp of fcComponents) {
      const lineCount = fs.readFileSync(comp.abs, 'utf8').split(/\r?\n/).length;
      assert.ok(
        lineCount <= 500,
        `CULTURE-011 violation: apps/web/src/components/founder-chamber/${comp.rel} is ${lineCount}L (max 500L)`,
      );
    }
  });
});
