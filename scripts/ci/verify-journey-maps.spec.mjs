import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

describe('S3-E12-JOURNEY-COMPILER-GATE: deterministic E2E journey maps & module capacity registry', () => {
  it('passes full repository verification across all 3 beta business journey maps and 12-engine module manifest', async () => {
    const { verifyJourneyMaps } = await import('./verify-journey-maps.mjs');
    const result = verifyJourneyMaps(REPO_ROOT);
    assert.equal(result.ok, true, `Expected ok: true, got errors:\n${result.errors.join('\n')}`);
    assert.equal(result.summary.businessMapsChecked, 3);
    assert.equal(result.summary.enginesRegistered, 12);
    assert.ok(result.summary.journeysChecked >= 12, 'expected >= 12 end-to-end journeys across 3 beta businesses');
    assert.ok(result.summary.nonHappyPathsChecked >= 12, 'expected >= 1 non-happy path per journey');
  });

  it('negative controls: fails closed on orphaned webRoute, nonexistent serverModule, unknown Prisma model, missing non-happy path, or unknown business/engine ID', async () => {
    const { validateJourneyArtifacts, loadRepoSurfaceIndex } = await import('./verify-journey-maps.mjs');
    const surface = loadRepoSurfaceIndex(REPO_ROOT);

    const validManifest = {
      schema_version: '1.0.0',
      modules: surface.plan.engines.map((e) => ({
        engineId: e.id,
        name: e.name,
        stage: e.stage,
        serverModules: ['governance'],
        webRoutes: ['/app/governance-flow'],
        prismaModels: ['Business'],
        currentProofLevel: 3,
        targetProofLevel: 6,
      })),
    };

    const validMap = (biz) => ({
      schema_version: '1.0.0',
      businessId: biz.id,
      businessName: biz.name,
      privacyTier: biz.privacy_tier,
      journeys: [
        {
          id: `J-${biz.id.toUpperCase()}-01`,
          name: 'Sample journey',
          engines: [biz.required_engines[0]],
          successVariables: [biz.key_success_variables[0]],
          steps: [
            {
              stepOrder: 1,
              actor: 'owner',
              action: 'Open governance flow',
              webRoute: '/app/governance-flow',
              serverModule: 'governance',
              prismaModels: ['Business'],
            },
          ],
          nonHappyPaths: [
            {
              id: 'NH-01',
              scenario: 'Unauthorized staff denied 403',
              expectedGuard: 'ModuleScopeGuard 403',
            },
          ],
        },
      ],
    });

    const baseMaps = surface.plan.beta_businesses.map(validMap);
    const baseline = validateJourneyArtifacts(surface, validManifest, baseMaps);
    assert.equal(baseline.ok, true, `Baseline should pass, got: ${baseline.errors.join('; ')}`);

    // 1. Orphaned webRoute must FAIL
    const badRouteMaps = structuredClone(baseMaps);
    badRouteMaps[0].journeys[0].steps[0].webRoute = '/app/does-not-exist-anywhere';
    const resRoute = validateJourneyArtifacts(surface, validManifest, badRouteMaps);
    assert.equal(resRoute.ok, false);
    assert.ok(resRoute.errors.some((e) => /webRoute/i.test(e)));

    // 2. Nonexistent serverModule must FAIL
    const badModMaps = structuredClone(baseMaps);
    badModMaps[0].journeys[0].steps[0].serverModule = 'imaginary-phantom-module';
    const resMod = validateJourneyArtifacts(surface, validManifest, badModMaps);
    assert.equal(resMod.ok, false);
    assert.ok(resMod.errors.some((e) => /serverModule/i.test(e)));

    // 3. Unknown Prisma model must FAIL
    const badModelMaps = structuredClone(baseMaps);
    badModelMaps[0].journeys[0].steps[0].prismaModels = ['NonExistentPrismaTable'];
    const resModel = validateJourneyArtifacts(surface, validManifest, badModelMaps);
    assert.equal(resModel.ok, false);
    assert.ok(resModel.errors.some((e) => /prismaModel/i.test(e)));

    // 4. Missing non-happy path must FAIL
    const noNonHappyMaps = structuredClone(baseMaps);
    noNonHappyMaps[0].journeys[0].nonHappyPaths = [];
    const resNh = validateJourneyArtifacts(surface, validManifest, noNonHappyMaps);
    assert.equal(resNh.ok, false);
    assert.ok(resNh.errors.some((e) => /nonHappyPaths/i.test(e)));

    // 5. Undeclared engine in module manifest must FAIL
    const shortManifest = structuredClone(validManifest);
    shortManifest.modules.pop();
    const resMan = validateJourneyArtifacts(surface, shortManifest, baseMaps);
    assert.equal(resMan.ok, false);
    assert.ok(resMan.errors.some((e) => /missing engine/i.test(e)));
  });
});
