// SE-08 (Engine 4 — P2): Top-Level E2E Determinism Scanner & Shrink-Only Flake Lock.
// Pure Node 22 ESM, zero third-party dependencies (D-403), linear O(n) comment stripping.
//
// Complements scripts/ci/journey-sleep-ratchet.spec.mjs (which covers apps/web/e2e/journeys/)
// by closing the blind spot across all top-level apps/web/e2e/*.spec.ts files.

import fs from 'node:fs';
import path from 'node:path';

export const E2E_DETERMINISM_SCHEMA = 'keyflowos.e2e-determinism-baseline.v1';

function stripCommentsLinear(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];
    if (ch === "'" || ch === '"' || ch === '`') {
      const q = ch;
      out += ch;
      i += 1;
      while (i < n) {
        const c = src[i];
        out += c;
        if (c === '\\') {
          i += 1;
          if (i < n) out += src[i];
          i += 1;
          continue;
        }
        if (c === q) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && src[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

export function scanE2eSourceDeterminism(relPath, rawSource) {
  const cleaned = stripCommentsLinear(rawSource);
  const waitMatches = cleaned.match(/\bwaitForTimeout\s*\(/g);
  const skipMatches = cleaned.match(/\b(?:test|describe)\s*\.\s*skip\s*\(/g);
  const onlyMatches = cleaned.match(/\b(?:test|describe)\s*\.\s*only\s*\(/g);
  return {
    file: relPath.replace(/\\/g, '/'),
    waitForTimeoutCount: waitMatches ? waitMatches.length : 0,
    skipCount: skipMatches ? skipMatches.length : 0,
    onlyCount: onlyMatches ? onlyMatches.length : 0,
  };
}

export function scanTopLevelE2eDirectory(rootDir) {
  const e2eDir = path.join(rootDir, 'apps', 'web', 'e2e');
  const entries = fs
    .readdirSync(e2eDir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.spec.ts'))
    .sort((a, b) => a.name.localeCompare(b.name));

  const perFile = {};
  let totalWaitForTimeout = 0;
  let totalSkips = 0;
  let totalOnlys = 0;

  for (const entry of entries) {
    const rel = `apps/web/e2e/${entry.name}`;
    const raw = fs.readFileSync(path.join(e2eDir, entry.name), 'utf8');
    const res = scanE2eSourceDeterminism(rel, raw);
    totalWaitForTimeout += res.waitForTimeoutCount;
    totalSkips += res.skipCount;
    totalOnlys += res.onlyCount;
    if (res.waitForTimeoutCount > 0 || res.skipCount > 0 || res.onlyCount > 0) {
      perFile[rel] = {
        waitForTimeoutCount: res.waitForTimeoutCount,
        skipCount: res.skipCount,
        onlyCount: res.onlyCount,
      };
    }
  }

  return {
    schema: E2E_DETERMINISM_SCHEMA,
    version: '1.0.0',
    scope: 'apps/web/e2e/*.spec.ts (top-level E2E specs outside journeys/)',
    specsScanned: entries.length,
    totals: {
      waitForTimeoutCount: totalWaitForTimeout,
      skipCount: totalSkips,
      onlyCount: totalOnlys,
    },
    perFile,
  };
}

export function evaluateE2eDeterminism(liveReport, baseline) {
  const violations = [];
  if (liveReport.totals.onlyCount > 0) {
    violations.push({
      code: 'E2E_FORBIDDEN_ONLY',
      message: `Found ${liveReport.totals.onlyCount} .only() call(s) in top-level E2E specs (strictly forbidden)`,
    });
  }
  if (liveReport.totals.waitForTimeoutCount > baseline.totals.waitForTimeoutCount) {
    violations.push({
      code: 'E2E_WAIT_FOR_TIMEOUT_GREW',
      message: `Top-level E2E waitForTimeout() grew: live=${liveReport.totals.waitForTimeoutCount} > baseline=${baseline.totals.waitForTimeoutCount}. Use apps/web/e2e/helpers/deterministic-wait.ts instead.`,
    });
  }
  if (liveReport.totals.skipCount > baseline.totals.skipCount) {
    violations.push({
      code: 'E2E_SKIP_COUNT_GREW',
      message: `Top-level E2E skip count grew: live=${liveReport.totals.skipCount} > baseline=${baseline.totals.skipCount}`,
    });
  }

  // Per-file shrink-only check so a file cannot add a sleep while another removes one silently
  const basePerFile = baseline.perFile ?? {};
  for (const [file, counts] of Object.entries(liveReport.perFile)) {
    const prev = basePerFile[file] ?? { waitForTimeoutCount: 0, skipCount: 0, onlyCount: 0 };
    if (counts.onlyCount > 0) {
      violations.push({ code: 'E2E_FORBIDDEN_ONLY', file, message: `${file} contains .only()` });
    }
    if (counts.waitForTimeoutCount > prev.waitForTimeoutCount) {
      violations.push({
        code: 'E2E_WAIT_FOR_TIMEOUT_GREW',
        file,
        message: `${file} added waitForTimeout() (${prev.waitForTimeoutCount} -> ${counts.waitForTimeoutCount})`,
      });
    }
    if (counts.skipCount > prev.skipCount) {
      violations.push({
        code: 'E2E_SKIP_COUNT_GREW',
        file,
        message: `${file} added test/describe.skip() (${prev.skipCount} -> ${counts.skipCount})`,
      });
    }
  }

  return {
    ok: violations.length === 0,
    violations,
  };
}
