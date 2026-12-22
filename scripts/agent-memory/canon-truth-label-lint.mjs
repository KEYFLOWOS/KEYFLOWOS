#!/usr/bin/env node
/**
 * CANON-TRUTH-LABEL-LINT (D-405(a), docs/canon/00-CANON-GOVERNANCE.md):
 *
 * Checks that every canon document (`docs/canon/*.md`) and every tracked product status document
 * carries a recognized truth label from the canon governance vocabulary and an ISO date (`YYYY-MM-DD`)
 * on its `Status:` lines (and that every canon doc declares a compliant header `Status:` line).
 *
 * Usage:
 *   node scripts/agent-memory/canon-truth-label-lint.mjs [--root <dir>]
 */
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Vocabulary pinned in docs/canon/00-CANON-GOVERNANCE.md ("Required status vocabulary"). */
export const TRUTH_LABELS = Object.freeze([
  'IMPLEMENTED',
  'PROVEN',
  'TARGET',
  'HISTORICAL',
  'EXTERNAL',
  'INFERENCE',
  'OPEN',
  'DEPRECATED',
]);

export const CANON_DIR = 'docs/canon';

export const PRODUCT_STATUS_DOCS = Object.freeze([
  'docs/PRODUCTION_STATE.md',
  'docs/PRODUCTION_READINESS.md',
  'docs/reconstruction/handoff/V1-STATUS.md',
  'docs/reconstruction/handoff/PROGRAMME-STATUS.md',
  'docs/reconstruction/handoff/ROADMAP.md',
  'architecture/CANONICAL-STATE.md',
]);

const LABEL_RE = new RegExp(`(?:\\[(?:${TRUTH_LABELS.join('|')})\\]|\\b(?:${TRUTH_LABELS.join('|')})\\b)`);
const ISO_DATE_RE = /\b\d{4}-\d{2}-\d{2}\b/;
const STATUS_LINE_RE = /^\s*Status:\s*(.+)$/i;

/**
 * Lint a single markdown document.
 * - `requireHeaderStatus`: when true (canon docs), requires a `Status:` line in the top 20 lines.
 * - Every `Status:` line anywhere outside fenced code blocks must carry both a recognized truth label
 *   and an ISO date (`YYYY-MM-DD`).
 */
export function lintCanonDocument(relPath, content, { requireHeaderStatus = false } = {}) {
  const errors = [];
  const lines = content.split(/\r?\n/);
  let inFence = false;
  let headerStatusFound = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = STATUS_LINE_RE.exec(line);
    if (!match) continue;
    const lineNo = i + 1;
    if (lineNo <= 20) headerStatusFound = true;
    const value = match[1].trim();
    if (!LABEL_RE.test(value)) {
      errors.push(`${relPath}:${lineNo}: Status line missing recognized truth label (${TRUTH_LABELS.join('|')}): ${line.trim()}`);
    }
    if (!ISO_DATE_RE.test(value)) {
      errors.push(`${relPath}:${lineNo}: Status line missing ISO date (YYYY-MM-DD): ${line.trim()}`);
    }
  }

  if (requireHeaderStatus && !headerStatusFound) {
    errors.push(`${relPath}:1: Canon document missing header "Status:" line with truth label and YYYY-MM-DD date.`);
  }

  return errors;
}

/** Lint all canon documents and tracked product status documents under `root`. */
export function lintCanonRepo(root) {
  const checkedFiles = [];
  const errors = [];

  const canonAbs = join(root, CANON_DIR);
  if (existsSync(canonAbs)) {
    const canonFiles = readdirSync(canonAbs)
      .filter((f) => f.endsWith('.md'))
      .sort();
    for (const file of canonFiles) {
      const rel = `${CANON_DIR}/${file}`;
      checkedFiles.push(rel);
      const text = readFileSync(join(root, rel), 'utf8');
      errors.push(...lintCanonDocument(rel, text, { requireHeaderStatus: true }));
    }
  }

  for (const rel of PRODUCT_STATUS_DOCS) {
    const abs = join(root, rel);
    if (!existsSync(abs)) continue;
    checkedFiles.push(rel);
    const text = readFileSync(abs, 'utf8');
    errors.push(...lintCanonDocument(rel, text, { requireHeaderStatus: false }));
  }

  return { checkedFiles, errors };
}

function main() {
  const args = process.argv.slice(2);
  const rootFlag = args.indexOf('--root');
  const root = rootFlag >= 0 && args[rootFlag + 1]
    ? resolve(args[rootFlag + 1])
    : resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { checkedFiles, errors } = lintCanonRepo(root);
  if (errors.length > 0) {
    for (const err of errors) console.error(err);
    process.exit(1);
  }
  console.log(`canon-truth-label-lint: ${checkedFiles.length} document(s) checked, 0 violations.`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
