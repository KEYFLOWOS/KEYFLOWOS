#!/usr/bin/env node
/**
 * Living Constitution Evolution Gate (`scripts/ci/constitution-evolution-gate.mjs` — Owner Ruling #2).
 *
 * Ensures KEYFLOWOS's Living Constitution matures automatically as new architectural surfaces
 * are added:
 *  - Detects any net-new NestJS module (`*.module.ts`), net-new HTTP controller (`*.controller.ts`),
 *    or net-new Prisma model (`+model Foo {` in `packages/db/prisma/schema.prisma`).
 *  - Hard-fails CI unless the PR registers/updates enforcement coverage in at least one
 *    authoritative governance surface (`ENFORCEMENT-AND-RD-LEDGER.json`,
 *    `CONSTITUTION-EVIDENCE-REGISTRY.json`, `packages/db/src/client.ts` for Prisma models,
 *    or a dedicated `*.spec.ts` / `*.spec.mjs` enforcement test).
 *
 * Pure Node 22 ESM, zero external dependencies (D-403).
 */

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const NEW_MODULE_RE = /^apps\/server\/src\/.+\.module\.ts$/;
const NEW_CONTROLLER_RE = /^apps\/server\/src\/.+\.controller\.ts$/;
const GOVERNANCE_LEDGER_FILES = new Set([
  'architecture/ENFORCEMENT-AND-RD-LEDGER.json',
  'packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json',
  'apps/server/src/core/auth/public-surface.spec.ts',
  'apps/server/src/core/prisma/tenant-model-list.spec.ts',
  'apps/server/src/core/prisma/background-tenancy-census.spec.ts',
  'packages/db/src/client.ts',
]);
const SPEC_FILE_RE = /\.(?:spec|test)\.(?:[cm]?[jt]sx?)$/;
const ADDED_PRISMA_MODEL_RE = /^\+model\s+([A-Z][A-Za-z0-9_]*)\s*\{/;

/**
 * Extract net-new Prisma model names from unified diff text of schema.prisma.
 *
 * @param {string} schemaDiffText
 */
export function extractAddedPrismaModels(schemaDiffText) {
  const models = [];
  for (const line of String(schemaDiffText || '').split(/\r?\n/)) {
    const m = line.match(ADDED_PRISMA_MODEL_RE);
    if (m) models.push(m[1]);
  }
  return [...new Set(models)].sort();
}

/**
 * Evaluate whether net-new architectural surfaces include Living Constitution / enforcement registration.
 *
 * @param {{
 *   addedFiles?: string[],
 *   changedFiles?: string[],
 *   schemaDiffText?: string,
 * }} input
 */
export function evaluateConstitutionEvolution({
  addedFiles = [],
  changedFiles = [],
  schemaDiffText = '',
}) {
  const added = (addedFiles || []).map((f) => String(f || '').trim()).filter(Boolean);
  const changed = [...new Set([...added, ...(changedFiles || []).map((f) => String(f || '').trim()).filter(Boolean)])];

  const newModules = added.filter((f) => NEW_MODULE_RE.test(f));
  const newControllers = added.filter((f) => NEW_CONTROLLER_RE.test(f));
  const newPrismaModels = extractAddedPrismaModels(schemaDiffText);

  const triggered = newModules.length > 0 || newControllers.length > 0 || newPrismaModels.length > 0;
  if (!triggered) {
    return {
      ok: true,
      triggered: false,
      newModules: [],
      newControllers: [],
      newPrismaModels: [],
      governanceSignals: [],
      message: 'No net-new NestJS modules, controllers, or Prisma models detected.',
    };
  }

  const governanceSignals = changed.filter(
    (f) => GOVERNANCE_LEDGER_FILES.has(f) || SPEC_FILE_RE.test(f),
  );

  const failures = [];

  if (newPrismaModels.length > 0) {
    const hasTenantRegistration = changed.some(
      (f) =>
        f === 'packages/db/src/client.ts' ||
        f === 'apps/server/src/core/prisma/tenant-model-list.spec.ts' ||
        f === 'architecture/ENFORCEMENT-AND-RD-LEDGER.json',
    );
    if (!hasTenantRegistration) {
      failures.push(
        `CONSTITUTION_NEW_PRISMA_MODEL_UNREGISTERED: added model(s) [${newPrismaModels.join(', ')}] without updating packages/db/src/client.ts, tenant-model-list.spec.ts, or ENFORCEMENT-AND-RD-LEDGER.json.`,
      );
    }
  }

  if ((newModules.length > 0 || newControllers.length > 0) && governanceSignals.length === 0) {
    failures.push(
      `CONSTITUTION_NEW_SURFACE_UNREGISTERED: added module(s) [${newModules.join(', ')}] / controller(s) [${newControllers.join(', ')}] without updating ENFORCEMENT-AND-RD-LEDGER.json, CONSTITUTION-EVIDENCE-REGISTRY.json, or adding an enforcement *.spec.ts test.`,
    );
  }

  return {
    ok: failures.length === 0,
    triggered: true,
    newModules,
    newControllers,
    newPrismaModels,
    governanceSignals,
    failures,
    message:
      failures.length === 0
        ? `Living Constitution Evolution Gate passed (${governanceSignals.length} governance/test file(s) registered).`
        : failures.join(' | '),
  };
}

function runCli() {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const baseRef = getArg('--base') || 'origin/main';
  const headRef = getArg('--head') || 'HEAD';

  const addedOut = execFileSync('git', ['diff', '--diff-filter=A', '--name-only', `${baseRef}...${headRef}`], {
    encoding: 'utf8',
  });
  const changedOut = execFileSync('git', ['diff', '--name-only', `${baseRef}...${headRef}`], {
    encoding: 'utf8',
  });
  let schemaDiffText = '';
  const changedFiles = changedOut.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (changedFiles.includes('packages/db/prisma/schema.prisma')) {
    schemaDiffText = execFileSync(
      'git',
      ['diff', '--unified=0', `${baseRef}...${headRef}`, '--', 'packages/db/prisma/schema.prisma'],
      { encoding: 'utf8' },
    );
  }

  const addedFiles = addedOut.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const res = evaluateConstitutionEvolution({ addedFiles, changedFiles, schemaDiffText });
  process.stdout.write(JSON.stringify(res, null, 2) + '\n');
  if (!res.ok) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
