#!/usr/bin/env node
/**
 * Wave G (WG-05 / RD-DOSSIER-006 G5):
 * Canonical Unified R&D Index Compiler & Verifier.
 *
 * Unifies KEYFLOWOS's two R&D tracks under one deterministic, SHA-256-attested index:
 *   1. Structured RD-GATE-01 dossiers: architecture/rd-atlas/dossiers/RD-DOSSIER-*.json
 *   2. D-398 gap R&D records:         docs/reconstruction/rnd/RND-*.md
 *
 * Fail-closed invariants enforced by verifyUnifiedRdIndex / --check:
 *   - Zero duplicate canonical IDs across both R&D tracks
 *   - Every RD-DOSSIER-*.json parses cleanly, has id/title/evidenceTier/horizons, and >= 2 negative controls
 *   - Every RND-*.md has an H1 heading matching its canonical stem and non-trivial engineering body (>= 200 chars)
 *   - Deterministic manifestSha256 digest over canonical sorted records (identical across repeated runs)
 *
 * Zero LLM calls. Pure deterministic filesystem inspection.
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '../..');

const VALID_EVIDENCE_TIERS = new Set(['T0', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']);
const MIN_RND_MARKDOWN_BYTES = 200;

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function toPosixRelative(repoRoot, absPath) {
  return path.relative(repoRoot, absPath).split(path.sep).join('/');
}

function parseRdDossierFile(absPath, repoRoot) {
  const relPath = toPosixRelative(repoRoot, absPath);
  const raw = fs.readFileSync(absPath, 'utf8');
  const fileSha256 = sha256(raw);
  const issues = [];

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return {
      record: null,
      issues: [`${relPath}: invalid JSON (${err instanceof Error ? err.message : String(err)})`],
    };
  }

  const id = typeof parsed.id === 'string' ? parsed.id.trim() : '';
  const title = typeof parsed.title === 'string' ? parsed.title.trim() : '';
  const evidenceTier = typeof parsed.evidenceTier === 'string' ? parsed.evidenceTier.trim() : '';
  const createdUtc = typeof parsed.createdUtc === 'string' ? parsed.createdUtc.trim() : null;
  const negativeControls = Array.isArray(parsed.negativeAndBypassControls)
    ? parsed.negativeAndBypassControls
    : [];
  const horizons = parsed.horizons && typeof parsed.horizons === 'object' ? parsed.horizons : null;

  if (!id) issues.push(`${relPath}: missing non-empty "id"`);
  if (!title) issues.push(`${relPath}: missing non-empty "title"`);
  if (!VALID_EVIDENCE_TIERS.has(evidenceTier)) {
    issues.push(`${relPath}: invalid or missing "evidenceTier" (${evidenceTier || 'empty'})`);
  }
  if (!horizons || !horizons.h1Floor || !horizons.h2Frontier || !horizons.h3KeyflowSynthesis) {
    issues.push(`${relPath}: missing required horizons (h1Floor, h2Frontier, h3KeyflowSynthesis)`);
  }
  if (negativeControls.length < 2) {
    issues.push(
      `${relPath}: requires at least 2 negativeAndBypassControls (found ${negativeControls.length})`,
    );
  }

  return {
    record: {
      id: id || path.basename(absPath, '.json'),
      track: 'RD_GATE_01_DOSSIER',
      title: title || '(untitled)',
      path: relPath,
      evidenceTier: evidenceTier || 'UNKNOWN',
      createdUtc,
      negativeControlCount: negativeControls.length,
      sha256: fileSha256,
    },
    issues,
  };
}

function parseRndMarkdownFile(absPath, repoRoot) {
  const relPath = toPosixRelative(repoRoot, absPath);
  const raw = fs.readFileSync(absPath, 'utf8');
  const fileSha256 = sha256(raw);
  const stem = path.basename(absPath, '.md');
  const issues = [];

  const h1Match = raw.match(/^#\s+(.+)$/m);
  const h1 = h1Match ? h1Match[1].trim() : '';
  if (!h1) {
    issues.push(`${relPath}: missing top-level "# ..." heading`);
  } else if (!h1.toUpperCase().startsWith(stem.toUpperCase())) {
    issues.push(`${relPath}: H1 heading "${h1.slice(0, 60)}" must begin with canonical ID "${stem}"`);
  }

  const trimmedLen = raw.trim().length;
  if (trimmedLen < MIN_RND_MARKDOWN_BYTES) {
    issues.push(
      `${relPath}: markdown body too short (${trimmedLen} chars < ${MIN_RND_MARKDOWN_BYTES} min)`,
    );
  }

  const title = h1.includes(':') ? h1.slice(h1.indexOf(':') + 1).trim() : h1 || stem;
  const d398Referenced = /\bD-398\b/.test(raw);

  return {
    record: {
      id: stem,
      track: 'D398_GAP_RND_RECORD',
      title,
      path: relPath,
      evidenceTier: d398Referenced ? 'D398_RECORD' : 'UNCLASSIFIED_MD',
      createdUtc: null,
      negativeControlCount: null,
      sha256: fileSha256,
    },
    issues,
  };
}

export function buildUnifiedRdIndex(options = {}) {
  const repoRoot = path.resolve(options.repoRoot ?? DEFAULT_REPO_ROOT);
  const dossiersDir = path.resolve(
    options.dossiersDir ?? path.join(repoRoot, 'architecture/rd-atlas/dossiers'),
  );
  const rndDir = path.resolve(
    options.rndDir ?? path.join(repoRoot, 'docs/reconstruction/rnd'),
  );

  const records = [];
  const issues = [];

  if (fs.existsSync(dossiersDir)) {
    const dossierFiles = fs
      .readdirSync(dossiersDir)
      .filter((f) => /^RD-DOSSIER-.*\.json$/i.test(f))
      .sort((a, b) => a.localeCompare(b));

    for (const file of dossierFiles) {
      const { record, issues: fileIssues } = parseRdDossierFile(
        path.join(dossiersDir, file),
        repoRoot,
      );
      if (record) records.push(record);
      issues.push(...fileIssues);
    }
  } else {
    issues.push(`Dossiers directory not found: ${toPosixRelative(repoRoot, dossiersDir)}`);
  }

  if (fs.existsSync(rndDir)) {
    const rndFiles = fs
      .readdirSync(rndDir)
      .filter((f) => /^RND-.*\.md$/i.test(f))
      .sort((a, b) => a.localeCompare(b));

    for (const file of rndFiles) {
      const { record, issues: fileIssues } = parseRndMarkdownFile(
        path.join(rndDir, file),
        repoRoot,
      );
      if (record) records.push(record);
      issues.push(...fileIssues);
    }
  } else {
    issues.push(`RND records directory not found: ${toPosixRelative(repoRoot, rndDir)}`);
  }

  // Deterministic canonical ordering by (id, path)
  records.sort((a, b) => a.id.localeCompare(b.id) || a.path.localeCompare(b.path));

  // Duplicate canonical ID detection across both tracks
  const seen = new Map();
  const duplicateIds = [];
  for (const rec of records) {
    const key = rec.id.toUpperCase();
    if (seen.has(key)) {
      duplicateIds.push(rec.id);
      issues.push(`DUPLICATE_RD_ID: "${rec.id}" appears in both ${seen.get(key)} and ${rec.path}`);
    } else {
      seen.set(key, rec.path);
    }
  }

  const canonicalPayload = JSON.stringify(records);
  const manifestSha256 = sha256(canonicalPayload);

  const dossiersCount = records.filter((r) => r.track === 'RD_GATE_01_DOSSIER').length;
  const rndMarkdownCount = records.filter((r) => r.track === 'D398_GAP_RND_RECORD').length;

  return {
    schemaVersion: 'keyflow.unified-rd-index.v1',
    manifestSha256,
    totalRecords: records.length,
    dossiersCount,
    rndMarkdownCount,
    duplicateIds,
    issues,
    ok: issues.length === 0 && dossiersCount > 0 && rndMarkdownCount > 0,
    records,
  };
}

export function verifyUnifiedRdIndex(options = {}) {
  const first = buildUnifiedRdIndex(options);
  const second = buildUnifiedRdIndex(options);

  const issues = [...first.issues];
  if (first.manifestSha256 !== second.manifestSha256) {
    issues.push('NONDETERMINISTIC_MANIFEST_DIGEST: consecutive builds produced different hashes');
  }
  if (first.dossiersCount === 0) {
    issues.push('EMPTY_DOSSIER_TRACK: expected at least 1 RD-DOSSIER-*.json');
  }
  if (first.rndMarkdownCount === 0) {
    issues.push('EMPTY_RND_TRACK: expected at least 1 docs/reconstruction/rnd/RND-*.md');
  }

  return {
    ...first,
    issues,
    ok: issues.length === 0,
  };
}

// CLI execution when invoked directly
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const args = new Set(process.argv.slice(2));
  const checkMode = args.has('--check');
  const writeIdx = process.argv.indexOf('--write');
  const writeTarget = writeIdx !== -1 ? process.argv[writeIdx + 1] : null;

  const result = verifyUnifiedRdIndex();

  if (writeTarget) {
    const outPath = path.resolve(writeTarget);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  }

  if (checkMode) {
    if (!result.ok) {
      console.error(
        `[WG-05 unified-rd-index] FAIL (${result.issues.length} issue(s)):\n` +
          result.issues.map((i) => `  - ${i}`).join('\n'),
      );
      process.exit(1);
    }
    console.log(
      `[WG-05 unified-rd-index] PASS: ${result.totalRecords} unified R&D records ` +
        `(${result.dossiersCount} RD-GATE-01 dossiers + ${result.rndMarkdownCount} D-398 RND records), ` +
        `manifestSha256=${result.manifestSha256.slice(0, 16)}…`,
    );
    process.exit(0);
  }

  console.log(JSON.stringify(result, null, 2));
}
