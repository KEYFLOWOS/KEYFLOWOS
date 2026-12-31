/**
 * RD-DOSSIER-007 (FSE-01..FSE-04) — Founder Self-Evolution Studio Negative-Control CI Gate.
 *
 * Pure Node 22 ESM, zero third-party dependencies (D-403), LLM_DISABLED=1 deterministic.
 * Auto-discovered pre-install by `.github/workflows/ci-cd.yml` via `scripts/agent-memory/tests/*.spec.mjs`.
 *
 * Proves:
 *  - NC-FSE-01: Every protected `/api/founder-chamber/*` route enforces Dual-Lock `authorizeFounderRequest` fail-closed 403.
 *  - NC-FSE-02: Zero mutating/self-tuning/deploy/git-push calls exist in Founder Chamber routes or libraries (BAN-004 & RR-SELFTUNE-CANDIDATE-ONLY).
 *  - NC-FSE-03: Candidate proposal route is strictly read-only + deterministic-first, and RD-DOSSIER-007 preserves `selfModificationForbidden === true`.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateRdDossier } from '../../rd/validate-rd-dossier.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..');

const FOUNDER_API_DIR = path.join(REPO_ROOT, 'apps', 'web', 'src', 'app', 'api', 'founder-chamber');
const FOUNDER_LIB_DIR = path.join(REPO_ROOT, 'apps', 'web', 'src', 'lib', 'founder-chamber');

function listTsFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const stack = [dir];
  while (stack.length > 0) {
    const cur = stack.pop();
    for (const e of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, e.name);
      if (e.isDirectory()) stack.push(full);
      else if (e.isFile() && /\.(ts|tsx)$/.test(e.name) && !/(\.spec\.|\.test\.)/.test(e.name)) {
        out.push(full);
      }
    }
  }
  return out.sort();
}

describe('RD-DOSSIER-007 — Founder Self-Evolution Studio (NC-FSE-01..03)', () => {
  it('NC-FSE-01: every protected /api/founder-chamber/* route enforces fail-closed authorizeFounderRequest (403)', () => {
    const routes = listTsFiles(FOUNDER_API_DIR).filter((p) => path.basename(p) === 'route.ts');
    assert.ok(routes.length >= 10, `Expected >= 10 founder-chamber routes, found ${routes.length}`);

    const exemptPublicAuthEndpoints = new Set(['unlock', 'lock']);
    for (const file of routes) {
      const parentName = path.basename(path.dirname(file));
      if (exemptPublicAuthEndpoints.has(parentName)) continue;
      const src = fs.readFileSync(file, 'utf8');
      assert.ok(
        src.includes('authorizeFounderRequest'),
        `NC-FSE-01 violation: ${path.relative(REPO_ROOT, file)} missing authorizeFounderRequest gate`,
      );
      assert.ok(
        src.includes('403'),
        `NC-FSE-01 violation: ${path.relative(REPO_ROOT, file)} must fail closed with HTTP 403`,
      );
    }
  });

  it('NC-FSE-02: zero self-tuning, source-writing, git-push, or deploy-triggering paths inside Founder Studio (BAN-004)', () => {
    const forbiddenPatterns = [
      { label: 'ModelGatewayService.updatePreferences / selfTune', re: /\b(updatePreferences|selfTune)\s*\(/ },
      { label: 'deploy-production trigger', re: /deploy-production\.yml/ },
      { label: 'git push / git commit / gh pr merge', re: /\b(git\s+push|git\s+commit|gh\s+pr\s+merge)\b/ },
      { label: 'fs.rmSync / fs.unlinkSync repo mutation', re: /\bfs\.(rmSync|unlinkSync|rmdirSync)\s*\(/ },
    ];

    const files = [...listTsFiles(FOUNDER_API_DIR), ...listTsFiles(FOUNDER_LIB_DIR)];
    assert.ok(files.length >= 15, `Expected >= 15 Founder Studio source files, found ${files.length}`);

    for (const file of files) {
      const src = fs.readFileSync(file, 'utf8');
      for (const rule of forbiddenPatterns) {
        assert.equal(
          rule.re.test(src),
          false,
          `NC-FSE-02 violation (${rule.label}) in ${path.relative(REPO_ROOT, file)}`,
        );
      }
      // Only founder-gate.ts (dev passkey) and evolution-engine.ts (timeline cache) may write to os.tmpdir() — NEVER repo files
      const base = path.basename(file);
      if (base === 'founder-gate.ts' || base === 'evolution-engine.ts') {
        assert.ok(
          src.includes('os.tmpdir()'),
          `NC-FSE-02 violation: ${base} must jail local cache/passkey writes strictly inside os.tmpdir()`,
        );
      } else {
        assert.equal(
          /\bfs\.(writeFileSync|appendFileSync|writeFile)\s*\(/.test(src),
          false,
          `NC-FSE-02 violation (disk write forbidden in read-only Founder Studio) in ${path.relative(REPO_ROOT, file)}`,
        );
      }
    }
  });

  it('NC-FSE-03: candidate proposal endpoint is read-only & deterministic-first, and RD-DOSSIER-007 passes T5 RD-GATE-01 with evaluator separation', () => {
    const proposeSrc = fs.readFileSync(path.join(FOUNDER_API_DIR, 'propose', 'route.ts'), 'utf8');
    assert.ok(proposeSrc.includes('buildDeterministicAnalysis'), 'propose/route.ts must maintain deterministic zero-LLM path (LC-D40a)');
    assert.ok(proposeSrc.includes('zero files were modified'), 'propose/route.ts must emit explicit read-only candidate notice');

    const dossierPath = path.join(
      REPO_ROOT,
      'architecture',
      'rd-atlas',
      'dossiers',
      'RD-DOSSIER-007-FOUNDER-SELF-EVOLUTION-STUDIO.json',
    );
    const dossier = JSON.parse(fs.readFileSync(dossierPath, 'utf8'));
    assert.equal(dossier.evidenceTier, 'T5', 'RD-DOSSIER-007 must be promoted to T5');
    assert.equal(dossier.evaluatorSeparation?.selfModificationForbidden, true);

    const validation = validateRdDossier(dossier, { rootDir: REPO_ROOT });
    assert.equal(
      validation.ok,
      true,
      `RD-DOSSIER-007 failed RD-GATE-01 validation: ${validation.errors.join('; ')}`,
    );

    // Negative control: mutating selfModificationForbidden=false MUST fail closed
    const tampered = structuredClone(dossier);
    tampered.evaluatorSeparation.selfModificationForbidden = false;
    const tamperedResult = validateRdDossier(tampered, { rootDir: REPO_ROOT });
    assert.equal(tamperedResult.ok, false, 'NC-FSE-03 must fail closed when selfModificationForbidden is false');
  });
});
