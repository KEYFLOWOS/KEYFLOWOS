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
          engines: [...biz.required_engines],
          successVariables: [...biz.key_success_variables],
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
              id: `NH-${biz.id.toUpperCase()}-01`,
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

    // 6. Spoofed businessName must FAIL
    const badBizName = structuredClone(baseMaps);
    badBizName[0].businessName = 'Spoofed Corp';
    const resName = validateJourneyArtifacts(surface, validManifest, badBizName);
    assert.equal(resName.ok, false);
    assert.ok(resName.errors.some((e) => /businessName/i.test(e)));

    // 7. Duplicate nonHappyPaths.id must FAIL
    const dupNh = structuredClone(baseMaps);
    dupNh[1].journeys[0].nonHappyPaths[0].id = dupNh[0].journeys[0].nonHappyPaths[0].id;
    const resDupNh = validateJourneyArtifacts(surface, validManifest, dupNh);
    assert.equal(resDupNh.ok, false);
    assert.ok(resDupNh.errors.some((e) => /Duplicate nonHappyPaths id/i.test(e)));

    // 8. Uncovered required engine & uncovered successVariable must FAIL unconditionally
    const uncoveredMaps = structuredClone(baseMaps);
    uncoveredMaps[0].journeys[0].engines.pop();
    uncoveredMaps[0].journeys[0].successVariables.pop();
    const resUncov = validateJourneyArtifacts(surface, validManifest, uncoveredMaps);
    assert.equal(resUncov.ok, false);
    assert.ok(resUncov.errors.some((e) => /required engine .* is not covered/i.test(e)));
    assert.ok(resUncov.errors.some((e) => /success variable .* is not covered/i.test(e)));

    // 9. Missing beta business map & unknown businessId / engineId must FAIL
    const missingBiz = structuredClone(baseMaps).slice(1);
    const resMissingBiz = validateJourneyArtifacts(surface, validManifest, missingBiz);
    assert.equal(resMissingBiz.ok, false);
    assert.ok(resMissingBiz.errors.some((e) => /Missing journey map/i.test(e)));

    const unknownBiz = structuredClone(baseMaps);
    unknownBiz[0].businessId = 'unknown-tenant';
    const resUnknownBiz = validateJourneyArtifacts(surface, validManifest, unknownBiz);
    assert.equal(resUnknownBiz.ok, false);
    assert.ok(resUnknownBiz.errors.some((e) => /unknown businessId/i.test(e)));

    const unknownEngManifest = structuredClone(validManifest);
    unknownEngManifest.modules[0].engineId = 'E99-UNKNOWN';
    const resUnknownEng = validateJourneyArtifacts(surface, unknownEngManifest, baseMaps);
    assert.equal(resUnknownEng.ok, false);
    assert.ok(resUnknownEng.errors.some((e) => /unknown engineId/i.test(e)));

    // 10. Spoofed engine name and blank journey.name / step.actor / step.action must FAIL
    const badEngNameManifest = structuredClone(validManifest);
    badEngNameManifest.modules[0].name = 'Wrong Engine Name';
    const resEngName = validateJourneyArtifacts(surface, badEngNameManifest, baseMaps);
    assert.equal(resEngName.ok, false);
    assert.ok(resEngName.errors.some((e) => /name .* != canonical/i.test(e)));

    const blankFieldsMaps = structuredClone(baseMaps);
    blankFieldsMaps[0].journeys[0].name = '   ';
    blankFieldsMaps[0].journeys[0].steps[0].actor = '';
    blankFieldsMaps[0].journeys[0].steps[0].action = '  ';
    const resBlanks = validateJourneyArtifacts(surface, validManifest, blankFieldsMaps);
    assert.equal(resBlanks.ok, false);
    assert.ok(resBlanks.errors.some((e) => /missing non-empty name/i.test(e)));
    assert.ok(resBlanks.errors.some((e) => /missing non-empty actor/i.test(e)));
    assert.ok(resBlanks.errors.some((e) => /missing non-empty action/i.test(e)));
  });
});
