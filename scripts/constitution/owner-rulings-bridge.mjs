#!/usr/bin/env node
/**
 * Wave G WG-02 (RD-DOSSIER-006): Deterministic WORK-LEDGER.json D-xxx Ruling Bridge.
 *
 * Ensures no answered owner_queue ruling (D-xxx) in docs/reconstruction/WORK-LEDGER.json
 * can silently drift out of sync with packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json.
 * Every answered D-xxx ruling must be either:
 *   1. Already referenced in CONSTITUTION-EVIDENCE-REGISTRY.json, OR
 *   2. Explicitly dispositioned (with complete ownerQueueIds coverage and non-empty rationale)
 *      in docs/reconstruction/OWNER-RULING-DISPOSITIONS.json.
 *
 * Any unmapped ruling fails closed with `UNMAPPED_OWNER_RULING: <D-xxx>`.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '..', '..');

export const DEFAULT_PATHS = Object.freeze({
  workLedger: path.join(REPO_ROOT, 'docs', 'reconstruction', 'WORK-LEDGER.json'),
  registry: path.join(REPO_ROOT, 'packages', 'shared', 'constitution', 'CONSTITUTION-EVIDENCE-REGISTRY.json'),
  dispositions: path.join(REPO_ROOT, 'docs', 'reconstruction', 'OWNER-RULING-DISPOSITIONS.json'),
});

const RULING_ID_RE = /\bD-\d+[a-z]?\b/g;

export const ALLOWED_DISPOSITION_STATUSES = Object.freeze([
  'PENDING_CONSTITUTION_PROMOTION',
  'SUPERSEDED_BY_REGISTRY_CLAUSE',
  'OPERATIONAL_NON_CONSTITUTIONAL',
]);

function canonicalJson(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

/**
 * Extract all D-xxx ruling IDs referenced in answered owner_queue items.
 * Returns a plain object mapping rulingId -> sorted array of unique owner_queue IDs.
 */
export function extractAnsweredRulings(workLedger) {
  const queue = Array.isArray(workLedger?.owner_queue) ? workLedger.owner_queue : [];
  const byRuling = new Map();
  for (const item of queue) {
    if (!item || item.status !== 'answered') continue;
    const answerText = typeof item.answer === 'string' ? item.answer : '';
    const matches = answerText.match(RULING_ID_RE);
    if (!matches) continue;
    const uniqueIds = new Set(matches);
    const oqId = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '<unknown-oq>';
    for (const rulingId of uniqueIds) {
      if (!byRuling.has(rulingId)) byRuling.set(rulingId, new Set());
      byRuling.get(rulingId).add(oqId);
    }
  }
  const result = {};
  for (const rulingId of Array.from(byRuling.keys()).sort()) {
    result[rulingId] = Array.from(byRuling.get(rulingId)).sort();
  }
  return result;
}

/**
 * Extract all D-xxx ruling IDs referenced anywhere in CONSTITUTION-EVIDENCE-REGISTRY.json.
 */
export function extractRegisteredRulings(registry) {
  const serialized = JSON.stringify(registry ?? {});
  const matches = serialized.match(RULING_ID_RE) ?? [];
  return new Set(matches);
}

/**
 * Verify that every answered owner_queue D-xxx ruling is accounted for in either
 * CONSTITUTION-EVIDENCE-REGISTRY.json or OWNER-RULING-DISPOSITIONS.json.
 */
export function checkOwnerRulingsBridge({ workLedger, registry, dispositions }) {
  const answeredMap = extractAnsweredRulings(workLedger);
  const registeredSet = extractRegisteredRulings(registry);
  const dispMap = dispositions?.dispositions && typeof dispositions.dispositions === 'object'
    ? dispositions.dispositions
    : {};

  const registered = [];
  const dispositioned = [];
  const unmapped = [];
  const invalidDispositions = [];
  const errors = [];

  if (dispositions?.schema !== 'keyflow.owner-ruling-dispositions.v1') {
    errors.push(`INVALID_RULING_DISPOSITION_SCHEMA: expected keyflow.owner-ruling-dispositions.v1, got ${String(dispositions?.schema)}`);
  }

  for (const [rulingId, oqIds] of Object.entries(answeredMap)) {
    if (registeredSet.has(rulingId)) {
      registered.push({ rulingId, ownerQueueIds: oqIds });
      continue;
    }

    const disp = dispMap[rulingId];
    if (!disp || typeof disp !== 'object') {
      unmapped.push({ rulingId, ownerQueueIds: oqIds });
      errors.push(`UNMAPPED_OWNER_RULING: ${rulingId} (referenced by answered owner_queue: ${oqIds.join(', ')})`);
      continue;
    }

    const dispErrors = [];
    if (!ALLOWED_DISPOSITION_STATUSES.includes(disp.status)) {
      dispErrors.push(`invalid status "${String(disp.status)}"`);
    }
    if (typeof disp.rationale !== 'string' || disp.rationale.trim().length < 20) {
      dispErrors.push('rationale must be a non-empty string (>= 20 chars)');
    }
    if (typeof disp.targetPacket !== 'string' || disp.targetPacket.trim().length === 0) {
      dispErrors.push('targetPacket must be a non-empty string');
    }
    if (!Array.isArray(disp.ownerQueueIds) || disp.ownerQueueIds.length === 0) {
      dispErrors.push('ownerQueueIds must be a non-empty array');
    } else {
      const covered = new Set(disp.ownerQueueIds);
      const missingOq = oqIds.filter((id) => !covered.has(id));
      if (missingOq.length > 0) {
        dispErrors.push(`untracked answered owner_queue IDs: ${missingOq.join(', ')}`);
      }
    }

    if (dispErrors.length > 0) {
      invalidDispositions.push({ rulingId, reasons: dispErrors });
      errors.push(`INVALID_RULING_DISPOSITION: ${rulingId} (${dispErrors.join('; ')})`);
    } else {
      dispositioned.push({
        rulingId,
        status: disp.status,
        targetPacket: disp.targetPacket,
        ownerQueueIds: oqIds,
      });
    }
  }

  const bridgeDigestSha256 = crypto
    .createHash('sha256')
    .update(canonicalJson({ registered, dispositioned }))
    .digest('hex');

  return {
    ok: errors.length === 0,
    totalAnsweredRulings: Object.keys(answeredMap).length,
    registered,
    dispositioned,
    unmapped,
    invalidDispositions,
    errors,
    bridgeDigestSha256,
  };
}

export function loadAndCheckOwnerRulingsBridge(paths = {}) {
  const resolved = { ...DEFAULT_PATHS, ...paths };
  const workLedger = JSON.parse(fs.readFileSync(resolved.workLedger, 'utf8'));
  const registry = JSON.parse(fs.readFileSync(resolved.registry, 'utf8'));
  const dispositions = JSON.parse(fs.readFileSync(resolved.dispositions, 'utf8'));
  return checkOwnerRulingsBridge({ workLedger, registry, dispositions });
}

function parseCliArgs(argv) {
  const opts = { check: false, json: false, paths: {} };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--check') opts.check = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--work-ledger' && argv[i + 1]) opts.paths.workLedger = path.resolve(argv[++i]);
    else if (arg === '--registry' && argv[i + 1]) opts.paths.registry = path.resolve(argv[++i]);
    else if (arg === '--dispositions' && argv[i + 1]) opts.paths.dispositions = path.resolve(argv[++i]);
  }
  return opts;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const opts = parseCliArgs(process.argv.slice(2));
  const result = loadAndCheckOwnerRulingsBridge(opts.paths);
  if (opts.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else if (result.ok) {
    process.stdout.write(
      `[owner-rulings-bridge] OK: ${result.totalAnsweredRulings} answered D-xxx rulings accounted for ` +
        `(${result.registered.length} registered, ${result.dispositioned.length} dispositioned, sha256=${result.bridgeDigestSha256.slice(0, 12)})\n`,
    );
  } else {
    for (const err of result.errors) {
      process.stderr.write(`[owner-rulings-bridge] FAIL: ${err}\n`);
    }
  }
  if (opts.check && !result.ok) {
    process.exit(1);
  }
}
