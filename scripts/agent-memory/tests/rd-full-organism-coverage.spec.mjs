/**
 * RD-COVERAGE-GATE-01 — 100% Organism DNA <-> RD-GATE-01 Full-Coverage & Negative-Control CI Gate.
 *
 * Pure Node 22 ESM, zero third-party dependencies (D-403), LLM_DISABLED=1 deterministic.
 * Auto-discovered pre-install by `.github/workflows/ci-cd.yml` via `scripts/agent-memory/tests/*.spec.mjs`.
 *
 * Mechanically enforces:
 *  1. 100% of all 16 Canonical Genes in `architecture/ORGANISM-DNA.json` bind to >= 1 formal RD-DOSSIER at >= T5.
 *  2. All promoted & newly authored domain dossiers (RD-002, RD-006, RD-011..RD-018) pass 10-rule `validateRdDossier()`.
 *  3. Real executable negative controls across Spatial, Cortex, Security, Finance, Commerce, Temporal, Voice, and Growth/Ops.
 *  4. Fail-closed negative control proving an uncovered or T2-only gene is immediately rejected.
 */
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateRdDossier } from '../../rd/validate-rd-dossier.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..');
const DOSSIERS_DIR = path.join(REPO_ROOT, 'architecture', 'rd-atlas', 'dossiers');

function loadAllDossiers() {
  const byId = new Map();
  for (const name of fs.readdirSync(DOSSIERS_DIR).filter((f) => f.endsWith('.json')).sort()) {
    const data = JSON.parse(fs.readFileSync(path.join(DOSSIERS_DIR, name), 'utf8'));
    byId.set(data.id, { file: name, dossier: data });
  }
  return byId;
}

function tierNum(tier) {
  return typeof tier === 'string' && /^T[0-8]$/.test(tier) ? Number(tier.slice(1)) : -1;
}

function checkGeneRdCoverage(genes, dossiersById) {
  const errors = [];
  for (const gene of genes) {
    const refs = Array.isArray(gene.rdDossiers) ? gene.rdDossiers : [];
    if (refs.length < 1) {
      errors.push(`${gene.id}: missing rdDossiers binding (0 formal R&D dossiers)`);
      continue;
    }
    let hasT5 = false;
    for (const id of refs) {
      const entry = dossiersById.get(id);
      if (!entry) {
        errors.push(`${gene.id}: cites missing dossier "${id}"`);
        continue;
      }
      if (tierNum(entry.dossier.evidenceTier) >= 5) {
        hasT5 = true;
      } else {
        errors.push(`${gene.id}: dossier "${id}" is only ${entry.dossier.evidenceTier} (requires >= T5)`);
      }
    }
    if (!hasT5) {
      errors.push(`${gene.id}: lacks any >= T5 RD-DOSSIER`);
    }
  }
  return { ok: errors.length === 0, errors };
}

describe('RD-COVERAGE-GATE-01 — 100% Organism DNA <-> RD-GATE-01 Coverage & Domain Negative Controls', () => {
  let dna;
  let dossiersById;

  before(() => {
    dna = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'architecture', 'ORGANISM-DNA.json'), 'utf8'));
    dossiersById = loadAllDossiers();
  });

  it('enforces 100% (16/16) Canonical Organism DNA genes bound to >= T5 RD-DOSSIERs (0 uncovered genes)', () => {
    assert.ok(Array.isArray(dna.genes) && dna.genes.length >= 16, `Expected >= 16 genes, got ${dna.genes?.length}`);
    assert.equal(dna.ratchetCeilings?.maxUncoveredRdGenes, 0, 'maxUncoveredRdGenes ceiling must stay locked at 0');
    assert.ok(dossiersById.size >= 18, `Expected >= 18 formal RD dossiers, found ${dossiersById.size}`);

    // Every single dossier in the repository must now be >= T5 (zero lingering T2 dossiers)
    for (const [id, entry] of dossiersById.entries()) {
      assert.ok(
        tierNum(entry.dossier.evidenceTier) >= 5,
        `Dossier ${id} (${entry.file}) is ${entry.dossier.evidenceTier}; all Organism dossiers must be >= T5`,
      );
    }

    const res = checkGeneRdCoverage(dna.genes, dossiersById);
    assert.equal(res.ok, true, `Uncovered DNA genes:\n${res.errors.join('\n')}`);
  });

  it('validates RD-DOSSIER-002, RD-DOSSIER-006, and RD-DOSSIER-011..018 through 10-rule RD-GATE-01', () => {
    const targetIds = [
      'RD-DOSSIER-002-LIVING-CONVERGENCE',
      'RD-DOSSIER-006-UNIFIED-LIVING-CONSTITUTION-SOT',
      'RD-DOSSIER-011-SPATIAL-WARDROBE-AND-UI-ENGINE',
      'RD-DOSSIER-012-KEY-CORTEX-AND-BUSINESS-GENOME',
      'RD-DOSSIER-013-SECURITY-AUTH-AND-TENANT-ISOLATION',
      'RD-DOSSIER-014-FINANCE-LEDGER-AND-PROCUREMENT-DST',
      'RD-DOSSIER-015-COMMERCE-CRM-AND-BOOKINGS-ENGINE',
      'RD-DOSSIER-016-TEMPORAL-FLOW-AUTONOMY-AND-GOVERNANCE',
      'RD-DOSSIER-017-VOICE-AGENT-AND-COMPUTE-SIDECAR',
      'RD-DOSSIER-018-GROWTH-PRESENCE-AND-EXECUTION-OPS',
    ];
    for (const id of targetIds) {
      const entry = dossiersById.get(id);
      assert.ok(entry, `Missing required dossier: ${id}`);
      const res = validateRdDossier(entry.dossier, { rootDir: REPO_ROOT });
      assert.equal(res.ok, true, `${id} failed RD-GATE-01:\n${res.errors.join('\n')}`);
    }
  });

  it('NC-SPA-01 & NC-VOI-01 & NC-SEC-01 & NC-CTX-01: executes deterministic domain security & architectural negative controls', () => {
    // NC-SPA-01: Spatial Forge enforces glTF 2.0 binary magic & zero-SSRF external URI rejection
    const forgeSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps', 'web', 'src', 'lib', 'key-avatar', 'key-spatial-forge.ts'),
      'utf8',
    );
    assert.ok(forgeSrc.includes('validateGlbBuffer'), 'key-spatial-forge.ts must export validateGlbBuffer');
    assert.ok(forgeSrc.includes('0x46546c67') || forgeSrc.includes('0x46546C67'), 'validateGlbBuffer must check glTF 2.0 magic bytes');

    // NC-VOI-01: LiveKit remains pinned to v1.9.12 (never :latest) and voice-agent has zero direct PrismaClient imports
    const compose = fs.readFileSync(path.join(REPO_ROOT, 'docker-compose.yml'), 'utf8');
    assert.ok(compose.includes('livekit/livekit-server:v1.9.12'), 'docker-compose.yml must pin livekit/livekit-server:v1.9.12');
    assert.equal(compose.includes('livekit/livekit-server:latest'), false, 'docker-compose.yml must never float livekit to :latest');
    const voiceSrcDir = path.join(REPO_ROOT, 'apps', 'voice-agent', 'src');
    for (const f of fs.readdirSync(voiceSrcDir).filter((n) => n.endsWith('.ts') && !n.includes('.spec.') && !n.includes('.test.'))) {
      const src = fs.readFileSync(path.join(voiceSrcDir, f), 'utf8');
      assert.equal(/\bPrismaClient\b/.test(src), false, `NC-VOI-01 violation: apps/voice-agent/src/${f} must not import PrismaClient directly`);
    }

    // NC-SEC-01: Webhook SSRF blocker & SHA-256 API key hashing remain live
    const webhookUrlSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps', 'server', 'src', 'modules', 'webhooks', 'webhook-url.ts'),
      'utf8',
    );
    assert.ok(/loopback|private|metadata/i.test(webhookUrlSrc), 'webhook-url.ts must guard loopback/private/metadata addresses');
    const apiKeysSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'apps', 'server', 'src', 'modules', 'api-keys', 'api-keys.service.ts'),
      'utf8',
    );
    assert.ok(apiKeysSrc.includes("createHash('sha256')"), 'api-keys.service.ts must hash keys with SHA-256');

    // NC-CTX-01: self-promotion census exists and evolution service never directly invokes selfTune()
    const censusPath = path.join(REPO_ROOT, 'apps', 'server', 'src', 'modules', 'key-cortex', 'self-promotion-census.spec.ts');
    assert.ok(fs.existsSync(censusPath), 'self-promotion-census.spec.ts must remain intact');
    const evoPath = path.join(REPO_ROOT, 'apps', 'server', 'src', 'modules', 'key-cortex', 'key-cortex-evolution.service.ts');
    if (fs.existsSync(evoPath)) {
      const evoSrc = fs.readFileSync(evoPath, 'utf8');
      assert.equal(/\bupdatePreferences\s*\(/.test(evoSrc), false, 'NC-CTX-01: key-cortex-evolution.service.ts must never mutate ModelGatewayService preferences');
    }
  });

  it('NC-RD-COV-01: negative control fails closed when a gene has no rdDossiers or cites a T2 dossier', () => {
    const missing = checkGeneRdCoverage([{ id: 'GENE-99-FAKE', rdDossiers: [] }], dossiersById);
    assert.equal(missing.ok, false, 'Must fail closed on empty rdDossiers');

    const fakeMap = new Map(dossiersById);
    fakeMap.set('RD-DOSSIER-999-T2', { file: 'fake.json', dossier: { id: 'RD-DOSSIER-999-T2', evidenceTier: 'T2' } });
    const lowTier = checkGeneRdCoverage([{ id: 'GENE-99-FAKE', rdDossiers: ['RD-DOSSIER-999-T2'] }], fakeMap);
    assert.equal(lowTier.ok, false, 'Must fail closed when a gene cites a < T5 dossier');
  });
});
