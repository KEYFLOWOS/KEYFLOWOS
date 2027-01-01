import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

/**
 * Wave 8 Code-Hygiene & God-File Shrink-Only CI Ratchet (P09).
 *
 * Enforces monotonic non-regression on two major sources of silent operational
 * defects and maintenance rot:
 *   1. Bare `} catch {` blocks that swallow errors without logging/telemetry.
 *   2. Unbounded god-files (> 2,500 LOC) in `apps/server/src/`.
 *
 * Ceilings may ONLY shrink downward as subsequent waves instrument more files
 * and decompose legacy monoliths.
 */

const BARE_CATCH_RE = /\}\s*catch\s*\{/g;
const GOD_FILE_LOC_THRESHOLD = 2_500;
const WEB_GOD_FILE_LOC_THRESHOLD = 2_000;

const SERVER_SRC_DIR = resolve(__dirname, '../..');
const REPO_ROOT = resolve(SERVER_SRC_DIR, '../../..');
const WEB_SRC_DIR = resolve(REPO_ROOT, 'apps/web/src');

// Shrink-only repo-wide ceilings (origin/main pre-Wave-8 baseline: server=473, web=698).
const SERVER_BARE_CATCH_CEILING = 405;
const WEB_BARE_CATCH_CEILING = 660;

// Hardened Wave 8 hotspot files MUST stay at strictly 0 bare catches forever.
const ZERO_BARE_CATCH_FILES: readonly string[] = [
  'apps/server/src/modules/key-cortex/key-cortex-ethics.service.ts',
  'apps/server/src/modules/key-cortex/key-cortex-creativity.service.ts',
  'apps/server/src/modules/key-cortex/key-cortex-reflection.service.ts',
  'apps/server/src/modules/key-cortex/key-cortex-consciousness.service.ts',
  'apps/server/src/modules/commerce/commerce-ai.service.ts',
  'apps/server/src/modules/key-cortex/cognitive-triage.service.ts',
  'apps/server/src/modules/social/social-analytics.service.ts',
  'apps/server/src/modules/email-marketing/marketing-ai.service.ts',
  'apps/web/src/app/app/crm/pipeline/hooks/use-contact-actions.ts',
  'apps/web/src/app/app/key-connect/components/sheets/sheets-manage-drawer.tsx',
  'apps/web/src/app/_lib/presence-sdk.ts',
  'apps/web/src/lib/workspace.ts',
];

// Frozen legacy god-file allowlist (> 2,500 LOC in apps/server/src).
// No NEW file may cross 2,500 LOC, and no allowlisted file may exceed its cap.
// Wave 12 retired commerce.service.ts, payments.service.ts, crm.service.ts, and bookings.service.ts (< 2,000 LOC each).
const LEGACY_GOD_FILE_CAPS: Readonly<Record<string, number>> = {
  'src/modules/ai/flow-orchestrator.service.ts': 9_950,
  'src/modules/ai/flow-tool-registry.ts': 8_400,
  'src/modules/ai/capability-map/capability-map.seed.ts': 4_850,
  'src/modules/key-cortex/key-cortex.controller.ts': 4_300,
  'src/modules/payments/payments.service.ts': 3_650,
  'src/modules/ai/model-gateway.service.ts': 4_150,
  'src/modules/marketplace/marketplace.service.ts': 3_500,
  'src/modules/site/store-order.service.ts': 3_000,
  'src/modules/key-cortex/memory-path-registry.ts': 2_900,
  'src/modules/key-cortex/key-cortex-flow-studio.service.ts': 2_800,
  'src/modules/key-cortex/key-cortex-query-pipeline.service.ts': 2_800,
  'src/modules/identity/identity.service.ts': 2_750,
};

function toPosix(p: string): string {
  return p.split(sep).join('/');
}

function walkNonTestSourceFiles(rootDir: string, acc: string[] = []): string[] {
  if (!existsSync(rootDir)) return acc;
  for (const entry of readdirSync(rootDir, { withFileTypes: true })) {
    const full = join(rootDir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules' || entry.name === 'dist') {
        continue;
      }
      walkNonTestSourceFiles(full, acc);
    } else if (
      (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
      !entry.name.endsWith('.spec.ts') &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.spec.tsx') &&
      !entry.name.endsWith('.test.tsx') &&
      !entry.name.endsWith('.d.ts')
    ) {
      acc.push(full);
    }
  }
  return acc;
}

export function countBareCatchesInText(source: string): number {
  const matches = source.match(BARE_CATCH_RE);
  return matches ? matches.length : 0;
}

export function checkGodFileViolations(
  files: ReadonlyArray<{ readonly relPath: string; readonly loc: number }>,
  caps: Readonly<Record<string, number>> = LEGACY_GOD_FILE_CAPS,
  threshold = GOD_FILE_LOC_THRESHOLD,
): string[] {
  const violations: string[] = [];
  for (const { relPath, loc } of files) {
    if (loc <= threshold) continue;
    const cap = caps[relPath];
    if (cap === undefined) {
      violations.push(`NEW god-file exceeds ${threshold} LOC: ${relPath} (${loc} LOC)`);
    } else if (loc > cap) {
      violations.push(`Legacy god-file grew past cap (${cap} LOC): ${relPath} (${loc} LOC)`);
    }
  }
  return violations;
}

describe('P09 Code-Hygiene & God-File Shrink-Only CI Ratchet', () => {
  it('enforces shrink-only bare catch ceilings across server and web sources', () => {
    const serverFiles = walkNonTestSourceFiles(SERVER_SRC_DIR);
    expect(serverFiles.length).toBeGreaterThan(300);

    let serverCatches = 0;
    for (const f of serverFiles) {
      serverCatches += countBareCatchesInText(readFileSync(f, 'utf8'));
    }
    expect(
      serverCatches,
      `Server bare '} catch {' count (${serverCatches}) exceeded shrink-only ceiling (${SERVER_BARE_CATCH_CEILING})`,
    ).toBeLessThanOrEqual(SERVER_BARE_CATCH_CEILING);

    if (existsSync(WEB_SRC_DIR)) {
      const webFiles = walkNonTestSourceFiles(WEB_SRC_DIR);
      expect(webFiles.length).toBeGreaterThan(200);
      let webCatches = 0;
      for (const f of webFiles) {
        webCatches += countBareCatchesInText(readFileSync(f, 'utf8'));
      }
      expect(
        webCatches,
        `Web bare '} catch {' count (${webCatches}) exceeded shrink-only ceiling (${WEB_BARE_CATCH_CEILING})`,
      ).toBeLessThanOrEqual(WEB_BARE_CATCH_CEILING);
    }
  });

  it('keeps all 12 hardened Wave 8 hotspot files at strictly 0 bare catch blocks', () => {
    const regressions: string[] = [];
    for (const rel of ZERO_BARE_CATCH_FILES) {
      const abs = resolve(REPO_ROOT, rel);
      expect(existsSync(abs), `Expected hardened file to exist: ${rel}`).toBe(true);
      const count = countBareCatchesInText(readFileSync(abs, 'utf8'));
      if (count > 0) {
        regressions.push(`${rel}: ${count} bare catch block(s)`);
      }
    }
    expect(regressions).toEqual([]);
  });

  it('forbids new server god-files (> 2,500 LOC) and caps existing legacy god-files', () => {
    const serverRoot = resolve(SERVER_SRC_DIR, '..');
    const serverFiles = walkNonTestSourceFiles(SERVER_SRC_DIR).map((abs) => ({
      relPath: toPosix(relative(serverRoot, abs)),
      loc: readFileSync(abs, 'utf8').split('\n').length,
    }));
    const violations = checkGodFileViolations(serverFiles);
    expect(violations).toEqual([]);
  });

  it('forbids any web source file exceeding 2,000 LOC (Wave 12 zero-monolith ratchet)', () => {
    if (!existsSync(WEB_SRC_DIR)) return;
    const webFiles = walkNonTestSourceFiles(WEB_SRC_DIR).map((abs) => ({
      relPath: toPosix(relative(REPO_ROOT, abs)),
      loc: readFileSync(abs, 'utf8').split('\n').length,
    }));
    const violations = checkGodFileViolations(webFiles, {}, WEB_GOD_FILE_LOC_THRESHOLD);
    expect(violations).toEqual([]);
  });

  it('negative control: bare-catch and god-file detectors fail closed on synthetic regressions', () => {
    expect(countBareCatchesInText('try { foo(); } catch { return null; }')).toBe(1);
    expect(countBareCatchesInText('try { foo(); } catch (err) { logger.warn(err); }')).toBe(0);

    const godViolations = checkGodFileViolations([
      { relPath: 'src/modules/new-feature/giant.service.ts', loc: 2_501 },
      { relPath: 'src/modules/ai/flow-orchestrator.service.ts', loc: 10_500 },
      { relPath: 'src/modules/clean/small.service.ts', loc: 420 },
    ]);
    expect(godViolations).toHaveLength(2);
    expect(godViolations[0]).toContain('NEW god-file');
    expect(godViolations[1]).toContain('Legacy god-file grew past cap');

    const webViolations = checkGodFileViolations(
      [{ relPath: 'apps/web/src/components/ui/giant-canvas.tsx', loc: 2_001 }],
      {},
      WEB_GOD_FILE_LOC_THRESHOLD,
    );
    expect(webViolations).toHaveLength(1);
    expect(webViolations[0]).toContain('NEW god-file exceeds 2000 LOC');
  });
});
