/**
 * RR-KEY-CORTEX-SIZE-RATCHET (V1-PLAN-RECUT, D-261, D-262, D-129, D-208):
 * Shrink-only size ratchet for `apps/server/src/modules/key-cortex`.
 *
 * Non-spec source file count and per-file line counts for files exceeding
 * LARGE_FILE_LINE_THRESHOLD (1,000 lines) may only fall, never rise.
 *
 * Measured on origin/main@a717e22599 (2026-12-28):
 * - 224 non-spec .ts source files
 * - 12 files over 1,000 lines
 *
 * Note: future splits of key-cortex into bounded modules must preserve D-129
 * (cortex context owner-only) and D-208 (Deep Think owner-only, read-only).
 */
import * as fs from 'fs';
import * as path from 'path';

const KEY_CORTEX_DIR = path.resolve(__dirname, '../../modules/key-cortex');
const LARGE_FILE_LINE_THRESHOLD = 1000;

/** Shrink-only ceiling on non-spec `.ts` files under `apps/server/src/modules/key-cortex` (2026-12-28). */
export const KEY_CORTEX_NON_SPEC_FILE_CEILING = 224;

/**
 * Shrink-only per-file line ceilings for non-spec `.ts` files in `key-cortex`
 * exceeding 1,000 lines (2026-12-28). Entries must be removed once a file drops
 * to <= 1,000 lines; no unlisted file may exceed 1,000 lines.
 */
export const KEY_CORTEX_LARGE_FILE_CEILINGS: Readonly<Record<string, number>> = {
  'key-cortex.controller.ts': 4189,
  'key-cortex-query-pipeline.service.ts': 2198,
  'key-cortex-document.service.ts': 1341,
  'memory-path-registry-part2.ts': 1272,
  'memory-path-registry-part1.ts': 1218,
  'key-cortex-planner.service.ts': 1162,
  'key-cortex-reasoning-engine.service.ts': 1139,
  'key-cortex-phone.service.ts': 1122,
  'key-cortex-metacognition.service.ts': 1112,
  'key-cortex-sandbox.service.ts': 1071,
  'key-cortex-flow-studio.service.ts': 1032,
  'key-cortex-reflection.service.ts': 1025,
};

interface MeasuredFile {
  relPath: string;
  lineCount: number;
}

function countLines(text: string): number {
  if (text.length === 0) return 0;
  const normalized = text.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  return normalized.endsWith('\n') ? lines.length - 1 : lines.length;
}

function collectNonSpecFiles(dir: string, baseDir: string = dir): MeasuredFile[] {
  const out: MeasuredFile[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectNonSpecFiles(fullPath, baseDir));
      continue;
    }
    if (!entry.name.endsWith('.ts')) continue;
    if (entry.name.endsWith('.spec.ts') || entry.name.endsWith('.test.ts')) continue;
    const relPath = path.relative(baseDir, fullPath).split(path.sep).join('/');
    const lineCount = countLines(fs.readFileSync(fullPath, 'utf8'));
    out.push({ relPath, lineCount });
  }
  return out.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

function evaluateKeyCortexRatchet(
  files: readonly MeasuredFile[],
  fileCountCeiling: number,
  largeFileCeilings: Readonly<Record<string, number>>,
): {
  fileCountExceeded: string | null;
  unlistedLargeFiles: string[];
  grownLargeFiles: string[];
  staleLargeEntries: string[];
} {
  const fileCountExceeded =
    files.length > fileCountCeiling
      ? `key-cortex has ${files.length} non-spec .ts files, exceeding ceiling ${fileCountCeiling}`
      : null;

  const byPath = new Map(files.map((f) => [f.relPath, f.lineCount]));
  const unlistedLargeFiles: string[] = [];
  const grownLargeFiles: string[] = [];
  const staleLargeEntries: string[] = [];

  for (const f of files) {
    const ceiling = largeFileCeilings[f.relPath];
    if (f.lineCount > LARGE_FILE_LINE_THRESHOLD) {
      if (ceiling === undefined) {
        unlistedLargeFiles.push(`${f.relPath} (${f.lineCount} lines > ${LARGE_FILE_LINE_THRESHOLD})`);
      } else if (f.lineCount > ceiling) {
        grownLargeFiles.push(`${f.relPath} (${f.lineCount} lines > ceiling ${ceiling})`);
      }
    }
  }

  for (const [relPath, ceiling] of Object.entries(largeFileCeilings)) {
    const actual = byPath.get(relPath);
    if (actual === undefined) {
      staleLargeEntries.push(`${relPath} (deleted — shrink KEY_CORTEX_LARGE_FILE_CEILINGS)`);
    } else if (actual <= LARGE_FILE_LINE_THRESHOLD) {
      staleLargeEntries.push(
        `${relPath} (${actual} lines <= ${LARGE_FILE_LINE_THRESHOLD}, ceiling was ${ceiling} — shrink KEY_CORTEX_LARGE_FILE_CEILINGS)`,
      );
    }
  }

  return { fileCountExceeded, unlistedLargeFiles, grownLargeFiles, staleLargeEntries };
}

describe('RR-KEY-CORTEX-SIZE-RATCHET (D-261/D-262)', () => {
  const measured = collectNonSpecFiles(KEY_CORTEX_DIR);

  it('non-spec .ts file count in key-cortex does not exceed KEY_CORTEX_NON_SPEC_FILE_CEILING', () => {
    expect(measured.length).toBeGreaterThan(0);
    const result = evaluateKeyCortexRatchet(
      measured,
      KEY_CORTEX_NON_SPEC_FILE_CEILING,
      KEY_CORTEX_LARGE_FILE_CEILINGS,
    );
    expect(result.fileCountExceeded).toBeNull();
  });

  it('no file over 1,000 lines is unlisted, no listed file exceeds its line ceiling, and no stale ceiling remains', () => {
    const result = evaluateKeyCortexRatchet(
      measured,
      KEY_CORTEX_NON_SPEC_FILE_CEILING,
      KEY_CORTEX_LARGE_FILE_CEILINGS,
    );
    expect(result.unlistedLargeFiles).toEqual([]);
    expect(result.grownLargeFiles).toEqual([]);
    expect(result.staleLargeEntries).toEqual([]);
  });

  it('negative control: adding a fixture non-spec file above the ceiling fails the ratchet', () => {
    const withFixture: MeasuredFile[] = [
      ...measured,
      { relPath: 'fixture-unapproved-growth.service.ts', lineCount: 42 },
    ];
    const result = evaluateKeyCortexRatchet(
      withFixture,
      measured.length,
      KEY_CORTEX_LARGE_FILE_CEILINGS,
    );
    expect(result.fileCountExceeded).toContain(`${measured.length + 1}`);
  });

  it('negative control: an unlisted file > 1,000 lines, a grown listed file, and a shrunk listed file are all flagged', () => {
    const sample: MeasuredFile[] = [
      { relPath: 'listed-grown.ts', lineCount: 1205 },
      { relPath: 'listed-shrunk.ts', lineCount: 950 },
      { relPath: 'new-large.ts', lineCount: 1001 },
    ];
    const ceilings = {
      'listed-grown.ts': 1200,
      'listed-shrunk.ts': 1100,
      'deleted-large.ts': 1050,
    };
    const result = evaluateKeyCortexRatchet(sample, 10, ceilings);
    expect(result.fileCountExceeded).toBeNull();
    expect(result.unlistedLargeFiles).toEqual(['new-large.ts (1001 lines > 1000)']);
    expect(result.grownLargeFiles).toEqual(['listed-grown.ts (1205 lines > ceiling 1200)']);
    expect(result.staleLargeEntries).toEqual([
      'listed-shrunk.ts (950 lines <= 1000, ceiling was 1100 — shrink KEY_CORTEX_LARGE_FILE_CEILINGS)',
      'deleted-large.ts (deleted — shrink KEY_CORTEX_LARGE_FILE_CEILINGS)',
    ]);
  });
});
