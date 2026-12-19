#!/usr/bin/env node
/**
 * RD-GATE-01: Deterministic, Zero-Dependency KEYFLOWOS R&D Dossier Validator.
 *
 * Mechanically enforces all 10 accumulated KEYFLOWOS R&D criteria derived from:
 *   - docs/intelligence/14-STANDARDS-RESEARCH-INNOVATION-METHOD.md (H1/H2/H3, L0-L6, 8 Gates)
 *   - docs/rd/EXTERNAL-INTELLIGENCE-AND-CONVERGENCE.md (9 classifications, anti-duplication, rejected paths)
 *   - architecture/rd-atlas/MASTER-SPECIFICATION-v2.0.md (Closure Law, T0-T8 ladder, frozen evaluators)
 *   - Living Constitution (LC-D40a Deterministic-First, D-331 No Fake Greens, D-403 Zero Unapproved Deps)
 *
 * Usage:
 *   node scripts/rd/validate-rd-dossier.mjs                       # validates all dossiers in architecture/rd-atlas/dossiers/
 *   node scripts/rd/validate-rd-dossier.mjs <path/to/dossier.json>
 *   node scripts/rd/validate-rd-dossier.mjs --json
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  countRuntimeCallers,
  loadNonTestRuntimeSources,
} from '../ci/audit-enforcement-truth.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCHEMA_REL = 'architecture/rd-atlas/RD-DOSSIER-SCHEMA.json';
const DOSSIERS_REL = 'architecture/rd-atlas/dossiers';
const MULTI_LENS_REL = 'architecture/rd-atlas/MULTI-LENS-RD-CORPUS.json';

const TEST_PATH_RE = /(\.spec\.|\.test\.|__tests__|\/test\/|\/tests\/|\/e2e\/)/;
const HEX_SHA_RE = /^[0-9a-f]{7,40}$/i;
const IDENTIFIER_RE = /^(doi:|https?:\/\/|arxiv:|rfc|iso\/|w3c|isbn:|nist|owasp|slsa|acm:|repo:|book:)/i;

export function loadRdDossierSchema(rootDir = ROOT) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, SCHEMA_REL), 'utf8'));
}

export function loadWorkflowCorpus(rootDir = ROOT) {
  const wfDir = path.join(rootDir, '.github', 'workflows');
  const workflows = [];
  if (!fs.existsSync(wfDir)) return workflows;
  for (const name of fs.readdirSync(wfDir).sort()) {
    if (!/\.ya?ml$/i.test(name)) continue;
    workflows.push({
      file: `.github/workflows/${name}`,
      content: fs.readFileSync(path.join(wfDir, name), 'utf8'),
    });
  }
  return workflows;
}

/**
 * Checks whether a CI test/script path is executed by at least one workflow in `.github/workflows/`.
 * Supports both exact path citations and single-level wildcard globs like `scripts/agent-memory/tests/*.spec.mjs`.
 */
export function isWiredInWorkflows(relPath, workflows) {
  const normalized = relPath.replace(/\\/g, '/');
  const dir = path.posix.dirname(normalized);
  const ext = normalized.endsWith('.spec.mjs')
    ? '*.spec.mjs'
    : normalized.endsWith('.spec.ts')
      ? '*.spec.ts'
      : null;
  const globCandidate = ext ? `${dir}/${ext}` : null;

  for (const wf of workflows) {
    if (wf.content.includes(normalized)) return wf.file;
    if (globCandidate && wf.content.includes(globCandidate)) return wf.file;
  }
  return null;
}

function isNonEmptyString(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

function sha256File(absPath) {
  return crypto.createHash('sha256').update(fs.readFileSync(absPath)).digest('hex');
}

function tierNumber(tier) {
  if (typeof tier !== 'string' || !/^T[0-8]$/.test(tier)) return -1;
  return Number(tier.slice(1));
}

function checkRuntimeOrWorkflowLiveUse(relPath, rootDir, prodSources, workflows) {
  const normalized = relPath.replace(/\\/g, '/');
  const abs = path.join(rootDir, normalized);
  if (!fs.existsSync(abs)) {
    return { live: false, reason: `missing file: ${normalized}` };
  }
  if (normalized.startsWith('.github/workflows/')) {
    return { live: true, mode: 'workflow' };
  }
  if (normalized.startsWith('scripts/')) {
    const wf = isWiredInWorkflows(normalized, workflows);
    if (wf) return { live: true, mode: `workflow:${wf}` };
    // Check if another script wired in workflows imports this script
    const stem = path.basename(normalized).replace(/\.[^.]+$/, '');
    const scriptsDir = path.join(rootDir, 'scripts');
    if (fs.existsSync(scriptsDir)) {
      const stack = [scriptsDir];
      while (stack.length > 0) {
        const cur = stack.pop();
        for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
          const full = path.join(cur, entry.name);
          if (entry.isDirectory()) {
            if (entry.name === 'node_modules') continue;
            stack.push(full);
          } else if (entry.isFile() && /\.(mjs|js|ts)$/.test(entry.name)) {
            const candidateRel = path.relative(rootDir, full).replace(/\\/g, '/');
            if (candidateRel === normalized) continue;
            const text = fs.readFileSync(full, 'utf8');
            if (text.includes(stem) && isWiredInWorkflows(candidateRel, workflows)) {
              return { live: true, mode: `imported-by-ci-script:${candidateRel}` };
            }
          }
        }
      }
    }
    return { live: false, reason: `script not wired in any .github/workflows/ job: ${normalized}` };
  }
  if (normalized.startsWith('apps/') || normalized.startsWith('packages/')) {
    if (TEST_PATH_RE.test(normalized)) {
      return { live: false, reason: `test/fixture path cannot prove T4 runtime wiring: ${normalized}` };
    }
    if (/\.(prisma|sql|json|yaml|yml|css)$/.test(normalized)) {
      return { live: true, mode: 'declarative-runtime-asset' };
    }
    const callers = countRuntimeCallers(normalized, prodSources);
    if (callers !== 0) {
      return { live: true, mode: callers === -1 ? 'framework-entrypoint' : `live-callers:${callers}` };
    }
    return { live: false, reason: `0 non-test runtime callers for ${normalized}` };
  }
  if (normalized.startsWith('architecture/') || normalized.startsWith('infrastructure/')) {
    // Check if referenced by any CI workflow, gating script, or runtime file
    const base = path.basename(normalized);
    for (const wf of workflows) {
      if (wf.content.includes(normalized) || wf.content.includes(base)) {
        return { live: true, mode: `workflow-asset:${wf.file}` };
      }
    }
    const scriptsDir = path.join(rootDir, 'scripts');
    if (fs.existsSync(scriptsDir)) {
      const stack = [scriptsDir];
      while (stack.length > 0) {
        const cur = stack.pop();
        for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
          const full = path.join(cur, entry.name);
          if (entry.isDirectory()) {
            if (entry.name === 'node_modules') continue;
            stack.push(full);
          } else if (entry.isFile() && /\.(mjs|js|ts|sh)$/.test(entry.name)) {
            const candidateRel = path.relative(rootDir, full).replace(/\\/g, '/');
            const text = fs.readFileSync(full, 'utf8');
            if ((text.includes(normalized) || text.includes(base)) && isWiredInWorkflows(candidateRel, workflows)) {
              return { live: true, mode: `ci-referenced-asset:${candidateRel}` };
            }
          }
        }
      }
    }
    return { live: false, reason: `unreferenced architecture/infra path: ${normalized}` };
  }
  return { live: false, reason: `non-runtime path cannot satisfy T4: ${normalized}` };
}

/**
 * Validates a single R&D Dossier object against all 10 RD-GATE-01 rules.
 */
export function validateRdDossier(dossier, options = {}) {
  const rootDir = options.rootDir ?? ROOT;
  const schema = options.schema ?? loadRdDossierSchema(rootDir);
  const prodSources = options.prodSources ?? loadNonTestRuntimeSources(rootDir);
  const workflows = options.workflows ?? loadWorkflowCorpus(rootDir);
  const errors = [];

  if (!dossier || typeof dossier !== 'object') {
    return { ok: false, errors: ['RD-R00: dossier must be a JSON object'] };
  }
  if (dossier.schema !== schema.schema) {
    errors.push(`RD-R00: invalid schema "${dossier.schema}" (expected "${schema.schema}")`);
  }
  if (!isNonEmptyString(dossier.id) || !/^RD-DOSSIER-\d{3,}-[A-Z0-9-]+$/.test(dossier.id)) {
    errors.push(`RD-R00: invalid dossier id "${dossier.id}" (expected RD-DOSSIER-NNN-SLUG)`);
  }
  if (!isNonEmptyString(dossier.title)) {
    errors.push('RD-R00: missing non-empty title');
  }

  // Rule 1: Exact commit anchor & L0 reality
  if (!isNonEmptyString(dossier.anchorCommit) || !HEX_SHA_RE.test(dossier.anchorCommit)) {
    errors.push(`RD-R01: anchorCommit must be a 7-40 hex git SHA (got "${dossier.anchorCommit}")`);
  }
  const l0 = dossier.l0Reality;
  if (!l0 || !isNonEmptyString(l0.summary)) {
    errors.push('RD-R01: l0Reality.summary must be a non-empty string');
  }
  if (!l0 || !Array.isArray(l0.checkedPaths) || l0.checkedPaths.length < 1) {
    errors.push('RD-R01: l0Reality.checkedPaths must list >= 1 verified repo path');
  } else {
    for (const rel of l0.checkedPaths) {
      if (!isNonEmptyString(rel) || !fs.existsSync(path.join(rootDir, rel))) {
        errors.push(`RD-R01: l0Reality.checkedPaths cites missing file: ${rel}`);
      }
    }
  }

  // Rule 2: Anti-duplication seam scan
  const seam = dossier.antiDuplicationSeamScan;
  if (!seam || typeof seam !== 'object') {
    errors.push('RD-R02: antiDuplicationSeamScan object is required');
  } else {
    if (!Array.isArray(seam.ccaEnginesChecked) || seam.ccaEnginesChecked.length < 1) {
      errors.push('RD-R02: antiDuplicationSeamScan.ccaEnginesChecked must list >= 1 engine (E01-E10)');
    }
    if (!Array.isArray(seam.ontologyConceptsChecked) || seam.ontologyConceptsChecked.length < 1) {
      errors.push('RD-R02: antiDuplicationSeamScan.ontologyConceptsChecked must list >= 1 ONTOLOGY.json concept');
    }
    if (!Array.isArray(seam.existingSeamsEvaluated) || seam.existingSeamsEvaluated.length < 1) {
      errors.push('RD-R02: antiDuplicationSeamScan.existingSeamsEvaluated must list >= 1 existing seam');
    }
    if (!isNonEmptyString(seam.reuseDecision)) {
      errors.push('RD-R02: antiDuplicationSeamScan.reuseDecision must explain extend vs new primitive');
    }
  }

  // Rule 3: Primary source provenance & review-depth lock
  const validReviewDepths = new Set(schema.enums.reviewDepth);
  const qualifiedDepths = new Set(schema.enums.promotionQualifiedReviewDepths);
  const validRepro = new Set(schema.enums.reproducibilityStatus);
  const validReplic = new Set(schema.enums.replicabilityStatus);
  const sources = dossier.primarySources;
  let qualifiedSourceCount = 0;

  if (!Array.isArray(sources) || sources.length < 2) {
    errors.push('RD-R03: primarySources must contain >= 2 primary literature/standard sources');
  } else {
    const seenSrcIds = new Set();
    for (const src of sources) {
      if (!isNonEmptyString(src?.id)) {
        errors.push('RD-R03: source missing id');
        continue;
      }
      if (seenSrcIds.has(src.id)) errors.push(`RD-R03: duplicate source id "${src.id}"`);
      seenSrcIds.add(src.id);

      if (!isNonEmptyString(src.citation)) errors.push(`RD-R03: ${src.id} missing citation`);
      if (!isNonEmptyString(src.identifier) || !IDENTIFIER_RE.test(src.identifier)) {
        errors.push(`RD-R03: ${src.id} identifier "${src.identifier}" must start with DOI/arXiv/URL/RFC/ISO/W3C/ISBN/REPO/BOOK/etc.`);
      }
      if (!Number.isInteger(src.evidenceTier) || src.evidenceTier < 1 || src.evidenceTier > 7) {
        errors.push(`RD-R03: ${src.id} evidenceTier must be integer 1..7`);
      }
      if (!isNonEmptyString(src.license)) errors.push(`RD-R03: ${src.id} missing license/provenance note`);
      if (!validReviewDepths.has(src.reviewDepth)) {
        errors.push(`RD-R03: ${src.id} invalid reviewDepth "${src.reviewDepth}"`);
      } else if (qualifiedDepths.has(src.reviewDepth)) {
        qualifiedSourceCount += 1;
      }
      if (!validRepro.has(src.reproducibilityStatus)) {
        errors.push(`RD-R03: ${src.id} invalid reproducibilityStatus "${src.reproducibilityStatus}"`);
      }
      if (!validReplic.has(src.replicabilityStatus)) {
        errors.push(`RD-R03: ${src.id} invalid replicabilityStatus "${src.replicabilityStatus}"`);
      }
    }
  }

  // Rule 4: Three-horizon anti-normalization (H1/H2/H3) & L0-L6 layers
  const hz = dossier.horizons;
  if (!hz || typeof hz !== 'object') {
    errors.push('RD-R04: horizons (h1Floor, h2Frontier, h3KeyflowSynthesis) required');
  } else {
    if (!hz.h1Floor || !isNonEmptyString(hz.h1Floor.pattern) || !isNonEmptyString(hz.h1Floor.whyInsufficient)) {
      errors.push('RD-R04: horizons.h1Floor requires non-empty pattern and whyInsufficient');
    }
    if (!isNonEmptyString(hz.h2Frontier)) errors.push('RD-R04: horizons.h2Frontier is required');
    if (!isNonEmptyString(hz.h3KeyflowSynthesis)) errors.push('RD-R04: horizons.h3KeyflowSynthesis is required');
  }
  const layers = dossier.layeredAssessment;
  if (!layers || typeof layers !== 'object') {
    errors.push('RD-R04: layeredAssessment (L0..L6) required');
  } else {
    for (const key of schema.enums.layeredAssessmentKeys) {
      if (!isNonEmptyString(layers[key])) {
        errors.push(`RD-R04: layeredAssessment.${key} must be a non-empty string`);
      }
    }
  }

  // Rule 5: Convergence classification, disposition, verdict & rejected-path memory
  const validClasses = new Set(schema.enums.convergenceClassification);
  const validDisps = new Set(schema.enums.disposition);
  const validVerdicts = new Set(schema.enums.verdict);
  const conv = dossier.convergence;
  if (!conv || typeof conv !== 'object') {
    errors.push('RD-R05: convergence object is required');
  } else {
    if (!validClasses.has(conv.classification)) {
      errors.push(`RD-R05: invalid convergence.classification "${conv.classification}"`);
    }
    if (!validDisps.has(conv.disposition)) {
      errors.push(`RD-R05: invalid convergence.disposition "${conv.disposition}"`);
    }
    if (!validVerdicts.has(conv.verdict)) {
      errors.push(`RD-R05: invalid convergence.verdict "${conv.verdict}"`);
    }
  }
  if (!Array.isArray(dossier.rejectedPaths) || dossier.rejectedPaths.length < 1) {
    errors.push('RD-R05: rejectedPaths must record >= 1 rejected alternative (Promotion Law #3)');
  } else {
    for (const [idx, rp] of dossier.rejectedPaths.entries()) {
      if (!isNonEmptyString(rp?.option) || !isNonEmptyString(rp?.reason)) {
        errors.push(`RD-R05: rejectedPaths[${idx}] requires non-empty option and reason`);
      }
    }
  }

  // Rule 6: All 8 Innovation Quality Gates
  const gates = dossier.innovationQualityGates;
  let allGatesPass = true;
  if (!gates || typeof gates !== 'object') {
    errors.push('RD-R06: innovationQualityGates object is required');
    allGatesPass = false;
  } else {
    for (const g of schema.enums.innovationQualityGates) {
      const entry = gates[g];
      if (!entry || typeof entry.passed !== 'boolean' || !isNonEmptyString(entry.rationale)) {
        errors.push(`RD-R06: innovationQualityGates.${g} requires boolean passed and non-empty rationale`);
        allGatesPass = false;
      } else if (!entry.passed) {
        allGatesPass = false;
      }
    }
  }
  if (conv?.verdict === 'ACCEPTED-DIRECTION' && !allGatesPass) {
    errors.push('RD-R06: verdict=ACCEPTED-DIRECTION is forbidden when any of the 8 innovationQualityGates fails');
  }

  // Rule 7: Deterministic-First (LC-D40a), invariants & failure modes
  const df = dossier.deterministicFirst;
  if (!df || typeof df !== 'object') {
    errors.push('RD-R07: deterministicFirst object is required (LC-D40a)');
  } else {
    if (!isNonEmptyString(df.zeroLlmPath)) errors.push('RD-R07: deterministicFirst.zeroLlmPath is required');
    if (!isNonEmptyString(df.llmEscalationCondition)) {
      errors.push('RD-R07: deterministicFirst.llmEscalationCondition is required (use "NONE" if purely deterministic)');
    }
    if (!Array.isArray(df.invariants) || df.invariants.length < 1) {
      errors.push('RD-R07: deterministicFirst.invariants must list >= 1 formal invariant');
    }
    if (!Array.isArray(df.failureModes) || df.failureModes.length < 1) {
      errors.push('RD-R07: deterministicFirst.failureModes must list >= 1 failure mode');
    }
  }

  // Rule 8: Pre-coding negative & bypass controls
  const negs = dossier.negativeAndBypassControls;
  if (!Array.isArray(negs) || negs.length < 2) {
    errors.push('RD-R08: negativeAndBypassControls must define >= 2 adversarial/bypass controls');
  } else {
    for (const [idx, nc] of negs.entries()) {
      if (!isNonEmptyString(nc?.id) || !isNonEmptyString(nc?.attackOrMutation) || !isNonEmptyString(nc?.expectedFailure)) {
        errors.push(`RD-R08: negativeAndBypassControls[${idx}] requires id, attackOrMutation, and expectedFailure`);
      }
    }
  }

  // Rule 9: Honest T0-T8 evidence tier live cross-check
  const tNum = tierNumber(dossier.evidenceTier);
  if (tNum < 0) {
    errors.push(`RD-R09: invalid evidenceTier "${dossier.evidenceTier}" (expected T0..T8)`);
  } else {
    const codePaths = Array.isArray(dossier.codePaths) ? dossier.codePaths : [];
    const ciGatePaths = Array.isArray(dossier.ciGatePaths) ? dossier.ciGatePaths : [];

    if (tNum >= 3) {
      if (codePaths.length < 1) {
        errors.push(`RD-R09: ${dossier.evidenceTier} requires >= 1 codePaths entry`);
      }
      for (const rel of codePaths) {
        if (!isNonEmptyString(rel) || !fs.existsSync(path.join(rootDir, rel))) {
          errors.push(`RD-R09: codePaths cites missing file: ${rel}`);
        }
      }
    }
    if (tNum >= 4) {
      if (qualifiedSourceCount < 1) {
        errors.push(
          `RD-R03/R09: ${dossier.evidenceTier} promotion blocked — at least 1 primary source must have promotion-qualified reviewDepth (${schema.enums.promotionQualifiedReviewDepths.join(', ')})`,
        );
      }
      let anyLive = false;
      const liveReasons = [];
      for (const rel of codePaths) {
        const res = checkRuntimeOrWorkflowLiveUse(rel, rootDir, prodSources, workflows);
        if (res.live) {
          anyLive = true;
          break;
        }
        liveReasons.push(res.reason);
      }
      if (!anyLive) {
        errors.push(`RD-R09: ${dossier.evidenceTier} requires >= 1 live-wired non-test codePath (${liveReasons.join('; ')})`);
      }
    }
    if (tNum >= 5) {
      if (ciGatePaths.length < 1) {
        errors.push(`RD-R09: ${dossier.evidenceTier} requires >= 1 ciGatePaths entry wired in .github/workflows/`);
      }
      for (const rel of ciGatePaths) {
        if (!isNonEmptyString(rel) || !fs.existsSync(path.join(rootDir, rel))) {
          errors.push(`RD-R09: ciGatePaths cites missing file: ${rel}`);
        } else if (!isWiredInWorkflows(rel, workflows)) {
          errors.push(`RD-R09: ciGatePaths file is NOT executed by any .github/workflows/ file: ${rel}`);
        }
      }
    }
    if (tNum >= 6) {
      if (!isNonEmptyString(dossier.independentAuditRef)) {
        errors.push(`RD-R09: ${dossier.evidenceTier} requires independentAuditRef`);
      }
      const nTests = Array.isArray(dossier.negativeControlTestPaths) ? dossier.negativeControlTestPaths : [];
      if (nTests.length < 1) {
        errors.push(`RD-R09: ${dossier.evidenceTier} requires >= 1 negativeControlTestPaths`);
      }
      for (const rel of nTests) {
        if (!isNonEmptyString(rel) || !fs.existsSync(path.join(rootDir, rel))) {
          errors.push(`RD-R09: negativeControlTestPaths cites missing file: ${rel}`);
        }
      }
    }
    if (tNum >= 7) {
      const receipt = dossier.humanSignedProdReceipt;
      if (
        !receipt ||
        !isNonEmptyString(receipt.signedBy) ||
        !isNonEmptyString(receipt.deployedSha) ||
        !HEX_SHA_RE.test(receipt.deployedSha) ||
        !isNonEmptyString(receipt.verifiedUtc)
      ) {
        errors.push(
          `RD-R09: ${dossier.evidenceTier} requires humanSignedProdReceipt (signedBy, deployedSha, verifiedUtc) — agents may never self-certify T7/T8`,
        );
      }
    }
  }

  // Rule 10: Evaluator separation & SHA-256 integrity
  const ev = dossier.evaluatorSeparation;
  if (!ev || typeof ev !== 'object') {
    errors.push('RD-R10: evaluatorSeparation object is required');
  } else {
    if (ev.selfModificationForbidden !== true) {
      errors.push('RD-R10: evaluatorSeparation.selfModificationForbidden must be strictly true');
    }
    if (!Array.isArray(ev.evaluatorPaths) || ev.evaluatorPaths.length < 1) {
      errors.push('RD-R10: evaluatorSeparation.evaluatorPaths must list >= 1 existing evaluator file');
    } else {
      for (const rel of ev.evaluatorPaths) {
        if (!isNonEmptyString(rel) || !fs.existsSync(path.join(rootDir, rel))) {
          errors.push(`RD-R10: evaluatorPaths cites missing file: ${rel}`);
        }
      }
    }
    if (ev.evaluatorSha256 && typeof ev.evaluatorSha256 === 'object') {
      for (const [rel, expectedHash] of Object.entries(ev.evaluatorSha256)) {
        const abs = path.join(rootDir, rel);
        if (!fs.existsSync(abs)) {
          errors.push(`RD-R10: evaluatorSha256 cites missing file: ${rel}`);
          continue;
        }
        const actualHash = sha256File(abs);
        if (actualHash !== expectedHash) {
          errors.push(`RD-R10: evaluatorSha256 mismatch on ${rel} (expected ${expectedHash}, got ${actualHash})`);
        }
      }
    }
  }

  return { ok: errors.length === 0, id: dossier.id, evidenceTier: dossier.evidenceTier, errors };
}

/**
 * Closes the MULTI-LENS-RD-CORPUS.json >= T4 paper-green loophole:
 * every item claiming >= T4 must have at least one live-wired runtime file or workflow-wired CI gate.
 */
export function validateMultiLensLiveCallers(rootDir = ROOT, shared = {}) {
  const prodSources = shared.prodSources ?? loadNonTestRuntimeSources(rootDir);
  const workflows = shared.workflows ?? loadWorkflowCorpus(rootDir);
  const corpus = JSON.parse(fs.readFileSync(path.join(rootDir, MULTI_LENS_REL), 'utf8'));
  const failures = [];
  let checkedCount = 0;

  for (const item of corpus.items ?? []) {
    const tNum = tierNumber(item.evidenceTier);
    if (tNum < 4) continue;
    checkedCount += 1;
    const paths = Array.isArray(item.codePaths) ? item.codePaths : [];
    let anyLive = false;
    const reasons = [];
    for (const rel of paths) {
      const res = checkRuntimeOrWorkflowLiveUse(rel, rootDir, prodSources, workflows);
      if (res.live) {
        anyLive = true;
        break;
      }
      reasons.push(res.reason);
    }
    if (!anyLive) {
      failures.push({ id: item.id, evidenceTier: item.evidenceTier, reasons });
    }
  }
  return { ok: failures.length === 0, checkedCount, failures };
}

export function validateAllDossiers(rootDir = ROOT) {
  const schema = loadRdDossierSchema(rootDir);
  const prodSources = loadNonTestRuntimeSources(rootDir);
  const workflows = loadWorkflowCorpus(rootDir);
  const dir = path.join(rootDir, DOSSIERS_REL);
  if (!fs.existsSync(dir)) {
    return { ok: false, results: [], multiLens: { ok: false, checkedCount: 0, failures: [] }, error: `missing ${DOSSIERS_REL}` };
  }
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  const results = files.map((file) => {
    const rel = `${DOSSIERS_REL}/${file}`;
    const raw = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    const res = validateRdDossier(raw, { rootDir, schema, prodSources, workflows });
    return { file: rel, ...res };
  });
  const multiLens = validateMultiLensLiveCallers(rootDir, { prodSources, workflows });
  const ok = results.length > 0 && results.every((r) => r.ok) && multiLens.ok;
  return { ok, results, multiLens };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const targets = args.filter((a) => !a.startsWith('--'));

  if (targets.length > 0) {
    const schema = loadRdDossierSchema(ROOT);
    const prodSources = loadNonTestRuntimeSources(ROOT);
    const workflows = loadWorkflowCorpus(ROOT);
    const results = targets.map((t) => {
      const abs = path.resolve(ROOT, t);
      const raw = JSON.parse(fs.readFileSync(abs, 'utf8'));
      return { file: t, ...validateRdDossier(raw, { rootDir: ROOT, schema, prodSources, workflows }) };
    });
    const ok = results.every((r) => r.ok);
    if (asJson) {
      console.log(JSON.stringify({ ok, results }, null, 2));
    } else {
      for (const r of results) {
        console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.file} (${r.id} | ${r.evidenceTier})`);
        for (const e of r.errors) console.log(`  - ${e}`);
      }
    }
    process.exit(ok ? 0 : 1);
  } else {
    const report = validateAllDossiers(ROOT);
    if (asJson) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`=== RD-GATE-01 Dossier & Multi-Lens Verification ===`);
      for (const r of report.results) {
        console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.file} (${r.id} | ${r.evidenceTier})`);
        for (const e of r.errors) console.log(`  - ${e}`);
      }
      console.log(
        `Multi-Lens >= T4 live-caller audit: ${report.multiLens.checkedCount} checked | ${report.multiLens.failures.length} failures`,
      );
      for (const f of report.multiLens.failures) {
        console.log(`  - ${f.id} (${f.evidenceTier}): ${f.reasons.join('; ')}`);
      }
    }
    process.exit(report.ok ? 0 : 1);
  }
}
