#!/usr/bin/env node
/**
 * S3-E12-JOURNEY-COMPILER-GATE: Deterministic End-to-End User Journey Maps &
 * Modular Capacity Registry verifier.
 *
 * Cross-checks architecture/journeys/*.journey.json and
 * architecture/journeys/module-manifest.json against:
 *   1. Live Next.js App Router pages under apps/web/src/app/
 *   2. Live NestJS modules under apps/server/src/modules/
 *   3. Live Prisma models in packages/db/prisma/schema.prisma
 *   4. Canonical V2-BETA-CONVERGENCE-PLAN.json (3 beta businesses, 12 engines, KPIs)
 *
 * Fails closed on any orphaned route, nonexistent server module, unknown Prisma
 * model, missing non-happy path, uncovered success variable, or missing engine.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '..', '..');

function collectWebRoutes(appDir) {
  const routes = new Set();
  const walk = (dir, segments) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        const nextSegs = entry.name.startsWith('(') && entry.name.endsWith(')')
          ? segments
          : [...segments, entry.name];
        walk(path.join(dir, entry.name), nextSegs);
      } else if (entry.isFile() && /^page\.(tsx|ts|jsx|js)$/.test(entry.name)) {
        const route = segments.length === 0 ? '/' : `/${segments.join('/')}`;
        routes.add(route);
      }
    }
  };
  if (fs.existsSync(appDir)) {
    walk(appDir, []);
  }
  return routes;
}

function collectServerModules(modulesDir) {
  const mods = new Set();
  if (!fs.existsSync(modulesDir)) return mods;
  for (const entry of fs.readdirSync(modulesDir, { withFileTypes: true })) {
    if (entry.isDirectory()) mods.add(entry.name);
  }
  return mods;
}

function collectPrismaModels(schemaPath) {
  const models = new Set();
  if (!fs.existsSync(schemaPath)) return models;
  const content = fs.readFileSync(schemaPath, 'utf8');
  for (const match of content.matchAll(/^model\s+([A-Za-z0-9_]+)\s+\{/gm)) {
    models.add(match[1]);
  }
  return models;
}

export function loadRepoSurfaceIndex(repoRoot = DEFAULT_REPO_ROOT) {
  const planPath = path.join(repoRoot, 'docs/reconstruction/V2-BETA-CONVERGENCE-PLAN.json');
  const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
  const webRoutes = collectWebRoutes(path.join(repoRoot, 'apps/web/src/app'));
  const serverModules = collectServerModules(path.join(repoRoot, 'apps/server/src/modules'));
  const prismaModels = collectPrismaModels(path.join(repoRoot, 'packages/db/prisma/schema.prisma'));
  return { plan, webRoutes, serverModules, prismaModels };
}

export function validateJourneyArtifacts(surface, manifest, journeyMaps) {
  const errors = [];
  const { plan, webRoutes, serverModules, prismaModels } = surface;

  const engineById = new Map(plan.engines.map((e) => [e.id, e]));
  const bizById = new Map(plan.beta_businesses.map((b) => [b.id, b]));

  // 1. Validate module-manifest.json
  if (!manifest || typeof manifest !== 'object' || !Array.isArray(manifest.modules)) {
    errors.push('module-manifest.json must be an object with a modules array');
  } else {
    const seenEngines = new Set();
    for (let i = 0; i < manifest.modules.length; i += 1) {
      const m = manifest.modules[i];
      if (!m || typeof m !== 'object') {
        errors.push(`module-manifest.modules[${i}] must be an object`);
        continue;
      }
      const canonical = engineById.get(m.engineId);
      if (!canonical) {
        errors.push(`module-manifest.modules[${i}] references unknown engineId "${m.engineId}"`);
        continue;
      }
      if (seenEngines.has(m.engineId)) {
        errors.push(`module-manifest duplicates engineId "${m.engineId}"`);
      }
      seenEngines.add(m.engineId);

      if (m.name !== canonical.name) {
        errors.push(`module-manifest engine "${m.engineId}" name "${m.name}" != canonical "${canonical.name}"`);
      }
      if (m.stage !== canonical.stage) {
        errors.push(`module-manifest engine "${m.engineId}" stage "${m.stage}" != canonical "${canonical.stage}"`);
      }
      if (!Number.isInteger(m.currentProofLevel) || m.currentProofLevel < 1 || m.currentProofLevel > 6) {
        errors.push(`module-manifest engine "${m.engineId}" currentProofLevel must be integer 1..6`);
      }
      if (m.targetProofLevel !== 6 || (Number.isInteger(m.currentProofLevel) && m.currentProofLevel > m.targetProofLevel)) {
        errors.push(`module-manifest engine "${m.engineId}" targetProofLevel must be 6 and >= currentProofLevel`);
      }
      if (!Array.isArray(m.serverModules) || m.serverModules.length === 0) {
        errors.push(`module-manifest engine "${m.engineId}" must declare >= 1 serverModule`);
      } else {
        for (const mod of m.serverModules) {
          if (!serverModules.has(mod)) {
            errors.push(`module-manifest engine "${m.engineId}" references nonexistent serverModule "${mod}"`);
          }
        }
      }
      if (!Array.isArray(m.webRoutes) || m.webRoutes.length === 0) {
        errors.push(`module-manifest engine "${m.engineId}" must declare >= 1 webRoute`);
      } else {
        for (const route of m.webRoutes) {
          if (!webRoutes.has(route)) {
            errors.push(`module-manifest engine "${m.engineId}" references orphaned webRoute "${route}"`);
          }
        }
      }
      if (!Array.isArray(m.prismaModels) || m.prismaModels.length === 0) {
        errors.push(`module-manifest engine "${m.engineId}" must declare >= 1 prismaModel`);
      } else {
        for (const model of m.prismaModels) {
          if (!prismaModels.has(model)) {
            errors.push(`module-manifest engine "${m.engineId}" references unknown prismaModel "${model}"`);
          }
        }
      }
    }

    for (const engine of plan.engines) {
      if (!seenEngines.has(engine.id)) {
        errors.push(`module-manifest is missing engine "${engine.id}"`);
      }
    }
  }

  // 2. Validate per-business journey maps (unconditional full engine + KPI coverage)
  const seenBusinesses = new Set();
  const seenJourneyIds = new Set();
  const seenNonHappyPathIds = new Set();
  let journeysChecked = 0;
  let nonHappyPathsChecked = 0;

  for (const map of journeyMaps) {
    if (!map || typeof map !== 'object') {
      errors.push('Journey map must be an object');
      continue;
    }
    const biz = bizById.get(map.businessId);
    if (!biz) {
      errors.push(`Journey map references unknown businessId "${map.businessId}"`);
      continue;
    }
    if (seenBusinesses.has(map.businessId)) {
      errors.push(`Duplicate journey map for businessId "${map.businessId}"`);
    }
    seenBusinesses.add(map.businessId);

    if (map.businessName !== biz.name) {
      errors.push(`Journey map "${map.businessId}" businessName "${map.businessName}" != canonical "${biz.name}"`);
    }
    if (map.privacyTier !== biz.privacy_tier) {
      errors.push(`Journey map "${map.businessId}" privacyTier "${map.privacyTier}" != canonical "${biz.privacy_tier}"`);
    }

    if (!Array.isArray(map.journeys) || map.journeys.length === 0) {
      errors.push(`Journey map "${map.businessId}" must declare >= 1 journey`);
      continue;
    }

    const allowedEngines = new Set(biz.required_engines);
    const allowedKpis = new Set(biz.key_success_variables);
    const coveredEngines = new Set();
    const coveredKpis = new Set();

    for (const j of map.journeys) {
      journeysChecked += 1;
      if (!j || typeof j !== 'object' || typeof j.id !== 'string' || !j.id.trim()) {
        errors.push(`Journey in "${map.businessId}" missing valid id`);
        continue;
      }
      if (typeof j.name !== 'string' || !j.name.trim()) {
        errors.push(`Journey "${j.id}" missing non-empty name`);
      }
      if (seenJourneyIds.has(j.id)) {
        errors.push(`Duplicate journey id "${j.id}"`);
      }
      seenJourneyIds.add(j.id);

      if (!Array.isArray(j.engines) || j.engines.length === 0) {
        errors.push(`Journey "${j.id}" must reference >= 1 engine`);
      } else {
        for (const eng of j.engines) {
          if (!allowedEngines.has(eng)) {
            errors.push(`Journey "${j.id}" references engine "${eng}" not required by "${map.businessId}"`);
          } else {
            coveredEngines.add(eng);
          }
        }
      }

      if (!Array.isArray(j.successVariables) || j.successVariables.length === 0) {
        errors.push(`Journey "${j.id}" must bind >= 1 successVariable`);
      } else {
        for (const kpi of j.successVariables) {
          if (!allowedKpis.has(kpi)) {
            errors.push(`Journey "${j.id}" references unknown successVariable "${kpi}" for "${map.businessId}"`);
          } else {
            coveredKpis.add(kpi);
          }
        }
      }

      if (!Array.isArray(j.steps) || j.steps.length === 0) {
        errors.push(`Journey "${j.id}" must declare >= 1 deterministic step`);
      } else {
        for (let idx = 0; idx < j.steps.length; idx += 1) {
          const step = j.steps[idx];
          if (!step || typeof step !== 'object') {
            errors.push(`Journey "${j.id}" step[${idx}] must be an object`);
            continue;
          }
          if (step.stepOrder !== idx + 1) {
            errors.push(`Journey "${j.id}" step[${idx}].stepOrder must be ${idx + 1}, got ${step.stepOrder}`);
          }
          if (typeof step.actor !== 'string' || !step.actor.trim()) {
            errors.push(`Journey "${j.id}" step ${step.stepOrder} missing non-empty actor`);
          }
          if (typeof step.action !== 'string' || !step.action.trim()) {
            errors.push(`Journey "${j.id}" step ${step.stepOrder} missing non-empty action`);
          }
          if (!webRoutes.has(step.webRoute)) {
            errors.push(`Journey "${j.id}" step ${step.stepOrder} references orphaned webRoute "${step.webRoute}"`);
          }
          if (!serverModules.has(step.serverModule)) {
            errors.push(`Journey "${j.id}" step ${step.stepOrder} references nonexistent serverModule "${step.serverModule}"`);
          }
          if (!Array.isArray(step.prismaModels) || step.prismaModels.length === 0) {
            errors.push(`Journey "${j.id}" step ${step.stepOrder} must declare >= 1 prismaModel`);
          } else {
            for (const model of step.prismaModels) {
              if (!prismaModels.has(model)) {
                errors.push(`Journey "${j.id}" step ${step.stepOrder} references unknown prismaModel "${model}"`);
              }
            }
          }
        }
      }

      if (!Array.isArray(j.nonHappyPaths) || j.nonHappyPaths.length === 0) {
        errors.push(`Journey "${j.id}" must declare >= 1 nonHappyPaths entry`);
      } else {
        for (const nh of j.nonHappyPaths) {
          nonHappyPathsChecked += 1;
          if (!nh || typeof nh.id !== 'string' || !nh.id.trim() || typeof nh.scenario !== 'string' || !nh.scenario.trim() || typeof nh.expectedGuard !== 'string' || !nh.expectedGuard.trim()) {
            errors.push(`Journey "${j.id}" contains an incomplete nonHappyPaths entry`);
            continue;
          }
          if (seenNonHappyPathIds.has(nh.id)) {
            errors.push(`Duplicate nonHappyPaths id "${nh.id}"`);
          }
          seenNonHappyPathIds.add(nh.id);
        }
      }
    }

    for (const reqEng of biz.required_engines) {
      if (!coveredEngines.has(reqEng)) {
        errors.push(`Business "${map.businessId}" required engine "${reqEng}" is not covered by any journey`);
      }
    }
    for (const kpi of biz.key_success_variables) {
      if (!coveredKpis.has(kpi)) {
        errors.push(`Business "${map.businessId}" success variable "${kpi}" is not covered by any journey`);
      }
    }
  }

  for (const biz of plan.beta_businesses) {
    if (!seenBusinesses.has(biz.id)) {
      errors.push(`Missing journey map for beta business "${biz.id}"`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    summary: {
      businessMapsChecked: seenBusinesses.size,
      enginesRegistered: Array.isArray(manifest?.modules) ? manifest.modules.length : 0,
      journeysChecked,
      nonHappyPathsChecked,
    },
  };
}

export function verifyJourneyMaps(repoRoot = DEFAULT_REPO_ROOT) {
  const surface = loadRepoSurfaceIndex(repoRoot);
  const journeysDir = path.join(repoRoot, 'architecture/journeys');
  const manifestPath = path.join(journeysDir, 'module-manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  const mapFiles = fs
    .readdirSync(journeysDir)
    .filter((f) => f.endsWith('.journey.json'))
    .sort();
  const maps = mapFiles.map((f) => JSON.parse(fs.readFileSync(path.join(journeysDir, f), 'utf8')));

  return validateJourneyArtifacts(surface, manifest, maps);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const result = verifyJourneyMaps(DEFAULT_REPO_ROOT);
  if (!result.ok) {
    console.error('Journey compiler gate FAILED:\n' + result.errors.map((e) => `  - ${e}`).join('\n'));
    process.exit(1);
  }
  console.log(JSON.stringify(result, null, 2));
}
