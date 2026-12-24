#!/usr/bin/env node
/**
 * Hard R&D PR Enforcement Gate (`scripts/ci/rd-pr-enforcement-gate.mjs` — Owner Ruling #2).
 *
 * Hard-fails CI on any PR labeled or claiming R&D (or modifying R&D engine/compute/inference
 * directories) unless a linked or modified dossier in `architecture/rd-atlas/dossiers/*.json`
 * passes `RD-GATE-01` (`scripts/rd/validate-rd-dossier.mjs`) at evidence tier `>= T5`.
 *
 * Pure Node 22 ESM, zero external dependencies (D-403).
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  loadRdDossierSchema,
  loadWorkflowCorpus,
  validateRdDossier,
} from '../rd/validate-rd-dossier.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const RD_LABEL_RE = /^(?:r&d|rd|research|rd-dossier)$/i;
const RD_TITLE_RE = /\b(?:R&D|RD-DOSSIER|RD-GATE|RD-\d{2,}|FED-INF-\d+|EVENT-ORCH-\d+)\b/i;
const RD_TRIGGER_PATH_RES = [
  /^apps\/compute-engine\//,
  /^scripts\/inference\//,
  /^packages\/shared\/src\/math\//,
  /^architecture\/rd-atlas\/dossiers\/.+\.json$/,
];
const DOSSIER_FILE_RE = /^architecture\/rd-atlas\/dossiers\/.+\.json$/;

const TIER_ORDER = new Map([
  ['T0', 0],
  ['T1', 1],
  ['T2', 2],
  ['T3', 3],
  ['T4', 4],
  ['T5', 5],
  ['T6', 6],
  ['T7', 7],
  ['T8', 8],
]);

export function parseTierRank(tier) {
  const m = String(tier || '').trim().toUpperCase().match(/^T([0-8])\b/);
  return m ? (TIER_ORDER.get(`T${m[1]}`) ?? -1) : -1;
}

/**
 * Determine whether a PR claims R&D scope and therefore requires a passing >= T5 dossier.
 */
export function detectRdClaim({ prTitle = '', prLabels = [], changedFiles = [] }) {
  const reasons = [];
  const labels = (prLabels || []).map((l) => String(typeof l === 'string' ? l : l?.name || '').trim());
  for (const label of labels) {
    if (RD_LABEL_RE.test(label)) {
      reasons.push(`label:${label}`);
    }
  }
  if (RD_TITLE_RE.test(String(prTitle || ''))) {
    reasons.push('title_rd_claim');
  }
  const matchedPaths = (changedFiles || []).filter((f) =>
    RD_TRIGGER_PATH_RES.some((re) => re.test(String(f || ''))),
  );
  if (matchedPaths.length > 0) {
    reasons.push(`rd_paths:${matchedPaths.length}`);
  }
  return {
    triggered: reasons.length > 0,
    reasons,
    matchedPaths,
  };
}

/**
 * Extract explicit dossier IDs referenced in PR title or body (e.g. `RD-DOSSIER-003`).
 */
export function extractReferencedDossierIds(text) {
  const matches = String(text || '').match(/\bRD-DOSSIER-\d{3}\b/gi) || [];
  return [...new Set(matches.map((m) => m.toUpperCase()))];
}

function defaultValidateDossierFile(relPath, rootDir) {
  const absPath = path.resolve(rootDir, relPath);
  if (!fs.existsSync(absPath)) {
    return { ok: false, tier: null, errors: [`Dossier file not found: ${relPath}`] };
  }
  const raw = JSON.parse(fs.readFileSync(absPath, 'utf8'));
  const schema = loadRdDossierSchema(rootDir);
  const workflows = loadWorkflowCorpus(rootDir);
  const res = validateRdDossier(raw, { rootDir, schema, workflows });
  return {
    ok: res.ok,
    id: raw.id || null,
    tier: raw.evidenceTier || raw.tier || res.tier || null,
    errors: res.errors || [],
  };
}

/**
 * Evaluate PR against Owner Ruling #2:
 * Any PR claiming R&D MUST pass RD-GATE-01 with at least one verified >= T5 dossier.
 *
 * @param {{
 *   prTitle?: string,
 *   prBody?: string,
 *   prLabels?: Array<string | { name?: string }>,
 *   changedFiles?: string[],
 *   minTier?: string,
 *   rootDir?: string,
 *   availableDossiers?: string[],
 *   validateDossierFile?: (relPath: string, rootDir: string) => { ok: boolean, id?: string | null, tier?: string | null, errors?: string[] }
 * }} input
 */
export function evaluateRdPrEnforcement({
  prTitle = '',
  prBody = '',
  prLabels = [],
  changedFiles = [],
  minTier = 'T5',
  rootDir = ROOT,
  availableDossiers,
  validateDossierFile = defaultValidateDossierFile,
}) {
  const claim = detectRdClaim({ prTitle, prLabels, changedFiles });
  if (!claim.triggered) {
    return {
      ok: true,
      triggered: false,
      reasons: [],
      checkedDossiers: [],
      message: 'PR does not claim R&D scope; RD-PR-ENFORCEMENT-GATE skipped cleanly.',
    };
  }

  const minRank = parseTierRank(minTier);
  const touchedDossiers = (changedFiles || []).filter((f) => DOSSIER_FILE_RE.test(String(f || '')));
  const referencedIds = extractReferencedDossierIds(`${prTitle}\n${prBody}`);

  let candidateDossiers = [...touchedDossiers];
  if (candidateDossiers.length === 0 && referencedIds.length > 0) {
    const allFiles =
      availableDossiers ??
      (fs.existsSync(path.join(rootDir, 'architecture', 'rd-atlas', 'dossiers'))
        ? fs
            .readdirSync(path.join(rootDir, 'architecture', 'rd-atlas', 'dossiers'))
            .filter((f) => f.endsWith('.json'))
            .map((f) => `architecture/rd-atlas/dossiers/${f}`)
        : []);
    for (const rel of allFiles) {
      const upper = rel.toUpperCase();
      if (referencedIds.some((id) => upper.includes(id))) {
        candidateDossiers.push(rel);
      }
    }
  }

  candidateDossiers = [...new Set(candidateDossiers)].sort();

  if (candidateDossiers.length === 0) {
    return {
      ok: false,
      triggered: true,
      reasons: claim.reasons,
      checkedDossiers: [],
      message:
        `RD_PR_GATE_NO_DOSSIER: PR claims R&D (${claim.reasons.join(', ')}) but neither modifies nor references a valid >= ${minTier} dossier in architecture/rd-atlas/dossiers/*.json.`,
    };
  }

  const checkedDossiers = candidateDossiers.map((file) => {
    const verdict = validateDossierFile(file, rootDir);
    const tierRank = parseTierRank(verdict.tier);
    const meetsTier = verdict.ok && tierRank >= minRank;
    return {
      file,
      id: verdict.id || null,
      tier: verdict.tier || null,
      validatorOk: Boolean(verdict.ok),
      meetsTier,
      errors: verdict.errors || [],
    };
  });

  const allTouchedValid = touchedDossiers.every((f) => {
    const c = checkedDossiers.find((x) => x.file === f);
    return Boolean(c?.meetsTier);
  });
  const hasPassingT5 = checkedDossiers.some((c) => c.meetsTier);

  if (!hasPassingT5 || !allTouchedValid) {
    return {
      ok: false,
      triggered: true,
      reasons: claim.reasons,
      checkedDossiers,
      message:
        `RD_PR_GATE_BELOW_T5: R&D PR failed RD-GATE-01 >= ${minTier} requirement (${checkedDossiers.map((c) => `${c.file}: ok=${c.validatorOk}, tier=${c.tier}`).join('; ')}).`,
    };
  }

  return {
    ok: true,
    triggered: true,
    reasons: claim.reasons,
    checkedDossiers,
    message: `RD-PR-ENFORCEMENT-GATE passed (${checkedDossiers.map((c) => `${c.file}@${c.tier}`).join(', ')}).`,
  };
}

function runCli() {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const prTitle = getArg('--pr-title') || process.env.PR_TITLE || '';
  const prBody = getArg('--pr-body') || process.env.PR_BODY || '';
  const prLabels = (getArg('--pr-labels') || process.env.PR_LABELS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const baseRef = getArg('--base') || 'origin/main';
  const headRef = getArg('--head') || 'HEAD';
  let changedFiles = [];
  const filesArg = getArg('--files');
  if (filesArg) {
    changedFiles = filesArg.split(',').map((s) => s.trim()).filter(Boolean);
  } else {
    const out = execFileSync('git', ['diff', '--name-only', `${baseRef}...${headRef}`], {
      encoding: 'utf8',
    });
    changedFiles = out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  }

  const res = evaluateRdPrEnforcement({ prTitle, prBody, prLabels, changedFiles, rootDir: ROOT });
  process.stdout.write(JSON.stringify(res, null, 2) + '\n');
  if (!res.ok) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
