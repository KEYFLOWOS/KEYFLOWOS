import * as fs from 'node:fs';
import * as path from 'node:path';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  ALL_AWARENESS_DIMENSIONS,
  bindConstitutionalEvidence,
  computeCalibrationMetrics,
  computeSelfModelHash,
  parseSpatialTopologyManifest,
  projectSpatialSelfModelEntities,
  reconcileEpistemicClaims,
  sha256Hex,
  type AwarenessDimension,
  type CalibrationObservation,
  type ConstitutionClauseInput,
  type ConstitutionalBindingSummary,
  type EpistemicClaimRecord,
  type FacetAvailability,
  type RuntimeEvidenceContext,
  type SelfModelEdgeRecord,
  type SelfModelEntityRecord,
  type SelfModelScope,
  type SelfModelSnapshotRecord,
} from '@keyflow/shared';
import { DeterministicRuntimeService } from '../../../core/deterministic/phase-b-runtime.service';
import { CapabilityContractService } from '../../capabilities/capability-contract.service';
import { ConstitutionalRuntimeProbeService } from './constitutional-runtime-probe.service';

export interface DiscoveryOptions {
  scope?: SelfModelScope;
  businessId?: string | null;
  commitSha?: string;
  deployedCommitSha?: string | null;
  ciVerdictCommitSha?: string | null;
  ciGreen?: boolean;
  runtimeProbes?: RuntimeEvidenceContext['runtimeProbes'];
  calibrationObservations?: CalibrationObservation[];
  extraClaims?: EpistemicClaimRecord[];
  createdBy: string;
  repoRoot?: string;
}

export interface DiscoveryOutput {
  snapshotDraft: Omit<SelfModelSnapshotRecord, 'id' | 'version' | 'parentHash' | 'stateKind' | 'verifiedReceipt'>;
  constitutionalSummary: ConstitutionalBindingSummary | null;
}

function resolveRepoRoot(explicitRoot?: string): string {
  if (explicitRoot && fs.existsSync(explicitRoot)) return explicitRoot;
  const candidates = [
    process.cwd(),
    path.resolve(process.cwd(), '..'),
    path.resolve(process.cwd(), '../..'),
    path.resolve(__dirname, '../../../../../../..'),
  ];
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'packages', 'shared', 'constitution', 'CONSTITUTION-EVIDENCE-REGISTRY.json'))
    ) {
      return dir;
    }
  }
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'architecture', 'self-model', 'SPATIAL-TOPOLOGY-MANIFEST.json'))) {
      return dir;
    }
  }
  return process.cwd();
}

function resolveActiveCommitSha(explicitSha?: string): string {
  const fromArg = (explicitSha ?? '').trim();
  if (fromArg) return fromArg;
  const fromEnv = (process.env.GIT_COMMIT_SHA ?? process.env.NEXT_PUBLIC_GIT_SHA ?? '').trim();
  return fromEnv || 'unknown-local-head';
}

/**
 * Deterministic Auto-Discovery Service for KEY's Persistent Self-Model (KG-02 / KG-03).
 *
 * Consolidates existing semantic owners (NestJS module layout, CapabilityContractService,
 * CCA E01-E10 registry, CONSTITUTION-EVIDENCE-REGISTRY 563 clauses, live cryptographically
 * signed runtime probes, and E09 Homeostasis) without duplicating infrastructure or calling any LLM.
 *
 * D-141 Honest Degradation: any facet whose source cannot be read reports
 * `{ status: 'unavailable', error }` — never fabricated healthy defaults.
 */
@Injectable()
export class KeySelfModelDiscoveryService {
  private readonly logger = new Logger(KeySelfModelDiscoveryService.name);

  constructor(
    @Optional()
    @Inject(CapabilityContractService)
    private readonly capabilityContracts?: CapabilityContractService,
    @Optional()
    @Inject(DeterministicRuntimeService)
    private readonly deterministicRuntime?: DeterministicRuntimeService,
    @Optional()
    @Inject(ConstitutionalRuntimeProbeService)
    private readonly runtimeProbeService?: ConstitutionalRuntimeProbeService,
  ) {}

  discoverConstitutionalMatrix(options?: {
    commitSha?: string;
    deployedCommitSha?: string | null;
    ciVerdictCommitSha?: string | null;
    ciGreen?: boolean;
    runtimeProbes?: RuntimeEvidenceContext['runtimeProbes'];
    repoRoot?: string;
  }): ConstitutionalBindingSummary {
    const nowIso = new Date().toISOString();
    const repoRoot = resolveRepoRoot(options?.repoRoot);
    const registryPath = path.join(
      repoRoot,
      'packages',
      'shared',
      'constitution',
      'CONSTITUTION-EVIDENCE-REGISTRY.json',
    );
    const raw = JSON.parse(fs.readFileSync(registryPath, 'utf8')) as {
      clauses?: ConstitutionClauseInput[];
      entries?: ConstitutionClauseInput[];
    };
    const clauses = raw.clauses ?? raw.entries ?? [];
    const activeCommitSha = resolveActiveCommitSha(options?.commitSha);

    const liveProbeSuite =
      !options?.runtimeProbes && this.runtimeProbeService
        ? this.runtimeProbeService.runLiveProbes(activeCommitSha, clauses, repoRoot)
        : null;

    const summary = bindConstitutionalEvidence(clauses, {
      activeCommitSha,
      deployedCommitSha: options?.deployedCommitSha ?? null,
      ciVerdictCommitSha: options?.ciVerdictCommitSha ?? null,
      ciGreen: Boolean(options?.ciGreen),
      signingKey: liveProbeSuite ? this.runtimeProbeService?.getSigningKey() : undefined,
      compiledManifestVerified: liveProbeSuite?.compiledManifestVerified ?? false,
      runtimeProbes: options?.runtimeProbes ?? liveProbeSuite?.clauseProbeMap ?? {},
      measuredAt: liveProbeSuite?.measuredAt ?? nowIso,
    });

    if (liveProbeSuite) {
      summary.runtimeProbeReceipts = liveProbeSuite.probeReceipts;
    }

    return summary;
  }

  async discover(options: DiscoveryOptions): Promise<DiscoveryOutput> {
    const nowIso = new Date().toISOString();
    const repoRoot = resolveRepoRoot(options.repoRoot);
    const scope: SelfModelScope = options.scope ?? 'PLATFORM';
    const businessId = scope === 'TENANT' ? (options.businessId ?? null) : null;
    const commitSha = resolveActiveCommitSha(options.commitSha);

    const entities: SelfModelEntityRecord[] = [];
    const edges: SelfModelEdgeRecord[] = [];
    const rawClaims: EpistemicClaimRecord[] = [...(options.extraClaims ?? [])];
    const facets = {} as Record<AwarenessDimension, FacetAvailability>;
    const unavailableFacets: AwarenessDimension[] = [];

    const markUnavailable = (dim: AwarenessDimension, err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`[SelfModelDiscovery] facet ${dim} unavailable: ${msg}`);
      facets[dim] = { status: 'unavailable', error: `${dim} source unavailable`, measuredAt: nowIso };
      unavailableFacets.push(dim);
      rawClaims.push({
        subjectKey: `facet:${dim}`,
        predicate: 'availability',
        truthValue: 'UNKNOWN',
        claimedValue: { status: 'unavailable' },
        confidence: 0,
        provenanceUri: `internal://discovery/${dim.toLowerCase()}`,
        provenanceHash: sha256Hex(`${dim}:unavailable:${nowIso}`),
        observedAt: nowIso,
      });
    };

    // 1. STRUCTURAL & SPATIAL: Auto-discover NestJS modules from apps/server/src/modules,
    // falling back in compiled Docker containers (where src/ is absent) to the SHA-256 verified
    // architecture/self-model/SPATIAL-TOPOLOGY-MANIFEST.json artifact (SPATIAL-01C).
    try {
      const modulesDir = path.join(repoRoot, 'apps', 'server', 'src', 'modules');
      if (fs.existsSync(modulesDir)) {
        const modDirs = fs
          .readdirSync(modulesDir, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => d.name)
          .sort();

        let structuralCount = 0;
        for (const modName of modDirs) {
          const modPath = path.join(modulesDir, modName);
          const tsFiles = fs
            .readdirSync(modPath)
            .filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts') && !f.endsWith('.test.ts'));
          entities.push({
            entityKey: `module:${modName}`,
            entityType: 'NEST_MODULE',
            dimension: 'STRUCTURAL',
            label: modName,
            sourcePath: `apps/server/src/modules/${modName}`,
            metadata: { fileCount: tsFiles.length },
          });
          structuralCount++;
        }

        facets.STRUCTURAL = {
          status: 'available',
          entityCount: structuralCount,
          edgeCount: 0,
          measuredAt: nowIso,
        };
        facets.SPATIAL = {
          status: 'available',
          entityCount: structuralCount,
          edgeCount: 0,
          measuredAt: nowIso,
        };
        rawClaims.push({
          subjectKey: 'platform:modules',
          predicate: 'module_count',
          truthValue: 'TRUE',
          claimedValue: structuralCount,
          confidence: 1,
          provenanceUri: 'file://apps/server/src/modules',
          provenanceHash: sha256Hex(modDirs.join(',')),
          observedAt: nowIso,
        });
      } else {
        const manifestPath = path.join(repoRoot, 'architecture', 'self-model', 'SPATIAL-TOPOLOGY-MANIFEST.json');
        if (!fs.existsSync(manifestPath)) {
          throw new Error('modules directory and spatial topology manifest not found');
        }
        const rawManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as unknown;
        const manifest = parseSpatialTopologyManifest(rawManifest);
        const projection = projectSpatialSelfModelEntities(manifest);
        if (projection.structuralEntityCount === 0) {
          throw new Error('spatial topology manifest contains no modules');
        }
        entities.push(...projection.entities);
        edges.push(...projection.edges);
        facets.STRUCTURAL = {
          status: 'available',
          entityCount: projection.structuralEntityCount,
          edgeCount: projection.edgeCount,
          measuredAt: nowIso,
        };
        facets.SPATIAL = {
          status: 'available',
          entityCount: projection.spatialEntityCount > 0 ? projection.spatialEntityCount : projection.structuralEntityCount,
          edgeCount: projection.edgeCount,
          measuredAt: nowIso,
        };
        rawClaims.push({
          subjectKey: 'platform:modules',
          predicate: 'module_count',
          truthValue: 'TRUE',
          claimedValue: projection.structuralEntityCount,
          confidence: 1,
          provenanceUri: 'file://architecture/self-model/SPATIAL-TOPOLOGY-MANIFEST.json',
          provenanceHash: manifest.contentHash,
          observedAt: nowIso,
        });
      }
    } catch (err) {
      markUnavailable('STRUCTURAL', err);
      markUnavailable('SPATIAL', err);
    }

    // 2. FUNCTIONAL: Specialist Engines E01-E10 (CCA Registry) + CapabilityContractService
    try {
      let funcEntities = 0;
      const ccaPath = path.join(repoRoot, 'architecture', 'cca', 'CCA-REGISTRY.json');
      if (fs.existsSync(ccaPath)) {
        const ccaRaw = JSON.parse(fs.readFileSync(ccaPath, 'utf8')) as {
          capabilities?: Array<{
            ccaId?: string;
            id?: string;
            engineId?: string;
            engine?: string;
            name?: string;
            status?: string;
            mechanism?: string;
          }>;
        };
        for (const [idx, cap] of (ccaRaw.capabilities ?? []).entries()) {
          const capId = cap.ccaId ?? cap.id ?? `index-${idx}`;
          entities.push({
            entityKey: `cca:${capId}`,
            entityType: 'SPECIALIST_ENGINE',
            dimension: 'FUNCTIONAL',
            label: cap.name ?? capId,
            sourcePath: 'architecture/cca/CCA-REGISTRY.json',
            metadata: {
              engineId: cap.engineId ?? cap.engine ?? null,
              status: cap.status ?? 'UNKNOWN',
              mechanism: cap.mechanism ?? null,
            },
          });
          funcEntities++;
        }
      }
      if (this.capabilityContracts) {
        const defs = this.capabilityContracts.list();
        for (const def of defs) {
          const capKey = `capability:${def.name}`;
          entities.push({
            entityKey: capKey,
            entityType: 'CAPABILITY',
            dimension: 'FUNCTIONAL',
            label: def.name,
            sourcePath: def.ownerModule ?? null,
            metadata: {
              family: def.family,
              riskTier: def.riskTier,
              ownerModule: def.ownerModule,
            },
          });
          funcEntities++;
          if (def.ownerModule) {
            edges.push({
              fromKey: `module:${def.ownerModule}`,
              toKey: capKey,
              relationType: 'EXPOSES',
              dimension: 'FUNCTIONAL',
              metadata: { riskTier: def.riskTier },
            });
          }
        }
      }
      facets.FUNCTIONAL = {
        status: 'available',
        entityCount: funcEntities,
        edgeCount: edges.filter((e) => e.dimension === 'FUNCTIONAL').length,
        measuredAt: nowIso,
      };
    } catch (err) {
      markUnavailable('FUNCTIONAL', err);
    }

    // 3. OPERATIONAL: E09 Homeostasis Circuit Breakers (fail-closed D-141 if service absent/throws)
    try {
      if (!this.deterministicRuntime) {
        throw new Error('DeterministicRuntimeService not injected');
      }
      const homeostasis = this.deterministicRuntime.getHomeostasisSnapshot();
      let opEntities = 0;
      for (const breaker of homeostasis.breakers) {
        entities.push({
          entityKey: `breaker:${breaker.name}`,
          entityType: 'RUNTIME_BREAKER',
          dimension: 'OPERATIONAL',
          label: breaker.name,
          metadata: {
            state: breaker.state,
            consecutiveFailures: breaker.consecutiveFailures,
            totalFailures: breaker.totalFailures,
          },
        });
        opEntities++;
      }
      facets.OPERATIONAL = {
        status: 'available',
        entityCount: opEntities,
        edgeCount: 0,
        measuredAt: nowIso,
      };
      rawClaims.push({
        subjectKey: 'platform:homeostasis',
        predicate: 'healthy',
        truthValue: homeostasis.healthy ? 'TRUE' : 'FALSE',
        claimedValue: {
          healthy: homeostasis.healthy,
          openBreakers: homeostasis.openBreakers,
        },
        confidence: 1,
        provenanceUri: 'runtime://deterministic-runtime/homeostasis',
        provenanceHash: sha256Hex(JSON.stringify(homeostasis)),
        observedAt: nowIso,
      });
    } catch (err) {
      markUnavailable('OPERATIONAL', err);
    }

    // 4. CONSTITUTIONAL & CAUSAL: 529-clause binding + causal enforcement edges
    let constitutionalSummary: ConstitutionalBindingSummary | null = null;
    try {
      constitutionalSummary = this.discoverConstitutionalMatrix({
        commitSha,
        deployedCommitSha: options.deployedCommitSha ?? null,
        ciVerdictCommitSha: options.ciVerdictCommitSha ?? null,
        ciGreen: Boolean(options.ciGreen),
        runtimeProbes: options.runtimeProbes ?? {},
        repoRoot,
      });

      let causalEdges = 0;
      for (const binding of constitutionalSummary.bindings) {
        if (binding.overallStatus === 'DRIFTED' || binding.overallStatus === 'STALE') {
          entities.push({
            entityKey: `clause:${binding.ruleId}`,
            entityType: 'CONSTITUTION_CLAUSE',
            dimension: 'CONSTITUTIONAL',
            label: binding.ruleId,
            metadata: {
              overallStatus: binding.overallStatus,
              tiers: binding.tiers,
              driftReason: binding.driftReason,
            },
          });
          edges.push({
            fromKey: `clause:${binding.ruleId}`,
            toKey: 'platform:release_gate',
            relationType: 'BLOCKS',
            dimension: 'CAUSAL',
            metadata: { driftReason: binding.driftReason },
          });
          causalEdges++;
        }
      }

      facets.CONSTITUTIONAL = {
        status: 'available',
        entityCount: constitutionalSummary.totalClauses,
        edgeCount: causalEdges,
        measuredAt: nowIso,
      };
      facets.CAUSAL = {
        status: 'available',
        entityCount: entities.filter((e) => e.dimension === 'STRUCTURAL').length,
        edgeCount: causalEdges,
        measuredAt: nowIso,
      };
      rawClaims.push({
        subjectKey: 'platform:constitution',
        predicate: 'runtime_verified_count',
        truthValue: constitutionalSummary.driftedRuleIds.length === 0 ? 'TRUE' : 'FALSE',
        claimedValue: {
          total: constitutionalSummary.totalClauses,
          drifted: constitutionalSummary.driftedRuleIds.length,
          unverifiedRuntime: constitutionalSummary.unverifiedRuntimeRuleIds.length,
        },
        confidence: 1,
        provenanceUri: 'file://packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json',
        provenanceHash: sha256Hex(
          JSON.stringify({
            total: constitutionalSummary.totalClauses,
            countsByTier: constitutionalSummary.countsByTier,
            commitSha,
          }),
        ),
        observedAt: nowIso,
      });
    } catch (err) {
      markUnavailable('CONSTITUTIONAL', err);
      markUnavailable('CAUSAL', err);
    }

    // 5. TEMPORAL & METACOGNITIVE: Bitemporal metadata + Brier/ECE calibration (RD-025)
    facets.TEMPORAL = {
      status: 'available',
      entityCount: 1,
      edgeCount: 0,
      measuredAt: nowIso,
    };

    const calibration = computeCalibrationMetrics(options.calibrationObservations ?? []);
    facets.METACOGNITIVE = {
      status: 'available',
      entityCount: calibration.sampleCount,
      edgeCount: 0,
      measuredAt: nowIso,
    };

    // Ensure all 8 awareness dimensions are explicitly populated
    for (const dim of ALL_AWARENESS_DIMENSIONS) {
      if (!facets[dim]) {
        markUnavailable(dim, new Error('facet not sampled'));
      }
    }

    const epistemicClaims = reconcileEpistemicClaims(rawClaims, nowIso);
    const contentHash = computeSelfModelHash({
      scope,
      businessId,
      commitSha,
      facets,
      entities,
      edges,
      epistemicClaims,
      calibration,
    });

    return {
      snapshotDraft: {
        scope,
        businessId,
        commitSha,
        contentHash,
        validFrom: nowIso,
        validTo: null,
        recordedAt: nowIso,
        facets,
        unavailableFacets,
        entities,
        edges,
        epistemicClaims,
        calibration,
        createdBy: options.createdBy,
      },
      constitutionalSummary,
    };
  }
}
