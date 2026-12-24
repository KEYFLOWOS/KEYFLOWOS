import { Inject, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { TemporalFlowService } from '../temporal-flow/temporal-flow.service';
import { GenomeScoringService } from '../business-genome/key-genome/genome-scoring.service';
import type { GenomeFactData } from '../../core/genome/key-genome.types';
import { DNA_SECTION_CONFIG, KeyGenomeService, isPopulated, readObject } from '../business-genome/key-genome/key-genome.service';
import { GenomeModuleReadinessService } from '../business-genome/key-genome/genome-module-readiness.service';
import { KeyGenomeBackfillService } from '../business-genome/key-genome/key-genome-backfill.service';
import { dnaSectionsForReader } from '../business-genome/key-genome/genome-composites-for-reader';
import { BlueprintBrand, BlueprintComplianceProfile, BlueprintConstraints, BlueprintCustomerModel, BlueprintData, BlueprintDocumentProfile, BlueprintExecutionRoadmap, BlueprintFinancials, BlueprintFounderProfile, BlueprintGoals, BlueprintIdentity, BlueprintIntelligence, BlueprintLegalProfile, BlueprintMarketProfile, BlueprintMarketingSystem, BlueprintOfferArchitecture, BlueprintOperatingModel, BlueprintOperationsSystem, BlueprintOwnershipProfile, BlueprintPatch, BlueprintProjectionProfile, BlueprintRegistrationProfile, BlueprintRiskProfile, BlueprintSalesSystem, BlueprintSectionKey, BlueprintTaxProfile, DnaSectionKey, GenomeIntegrityResult, GenomeRecommendation, GenomeStage, RecommendedSetupStep, SetupStep } from './blueprint.types';
import { BlueprintConstitutionDelegate, type BlueprintConstitutionHost } from './delegates/blueprint-constitution.delegate';
import { BlueprintInferenceSetupDelegate, type BlueprintInferenceSetupHost } from './delegates/blueprint-inference-setup.delegate';

/**
 * Prisma transaction client type used when callers want an operation to run
 * inside an existing transaction.
 */
export type PrismaTx = Parameters<Parameters<PrismaService['client']['$transaction']>[0]>[0];

export const SCHEMA_VERSION = 2;

/**
 * The transaction updateBlueprint opens for itself when its caller passes
 * none. It may wait on the business's blueprint row behind another writer's
 * transaction (a caller's own default lasts up to five seconds), so it is
 * given longer than the default five to wait, read, merge and write.
 */
const BLUEPRINT_WRITE_TX = { maxWait: 5_000, timeout: 15_000 } as const;

/**
 * Original 10 blueprint sections that drive the onboarding completeness
 * guard. Do not change this set without reviewing onboarding gating logic.
 */
const CORE_SECTION_KEYS: BlueprintSectionKey[] = [
  'identity',
  'operatingModel',
  'goals',
  'constraints',
  'brand',
  'customerModel',
  'financials',
  'intelligence',
  'workflowModel',
  'aiPreferences',
];

/**
 * Genesis sections added by Business Genesis Patch 1. They extend the
 * blueprint but do not affect the legacy onboarding completeness score.
 */
const GENESIS_SECTION_KEYS: BlueprintSectionKey[] = [
  'founderProfile',
  'legalProfile',
  'registrationProfile',
  'taxProfile',
  'ownershipProfile',
  'marketProfile',
  'offerArchitecture',
  'salesSystem',
  'marketingSystem',
  'operationsSystem',
  'projectionProfile',
  'riskProfile',
  'complianceProfile',
  'executionRoadmap',
  'documentProfile',
];

export const SECTION_KEYS: BlueprintSectionKey[] = [...CORE_SECTION_KEYS, ...GENESIS_SECTION_KEYS];

/**
 * Per-section weighted fields used to compute the 0-100 completeness score.
 * Each field carries equal weight inside its section, every section carries
 * equal weight in the overall total. Adjust here in one place when the
 * blueprint shape evolves.
 *
 * NOTE: completeness is computed from CORE_SECTION_KEYS only so the existing
 * onboarding guard is not affected by the Genesis expansion.
 */
export const COMPLETENESS_FIELDS: Record<BlueprintSectionKey, string[]> = {
  identity: ['name', 'archetype', 'industry', 'tagline', 'oneLiner', 'mission'],
  operatingModel: ['revenueModel', 'deliveryMode', 'serviceArea', 'channels', 'teamSize'],
  goals: ['northStar', 'ninetyDayGoals', 'twelveMonthGoals', 'priorities'],
  constraints: ['budgetRange', 'timeCommitment', 'riskTolerance'],
  brand: ['voice', 'tone', 'primaryColor', 'valueProps'],
  customerModel: ['idealCustomer', 'segments', 'painPoints'],
  financials: ['currency', 'pricingModel', 'avgTicket', 'monthlyTarget'],
  intelligence: ['topChannels', 'recentMomentumScore'],
  workflowModel: ['primaryWorkflow'],
  aiPreferences: ['autonomyLevel', 'tone', 'outreachStyle', 'reportingCadence'],
  // Genesis completeness fields (not used by core onboarding score yet)
  founderProfile: ['founderName', 'background', 'skills', 'weeklyAvailabilityHours'],
  legalProfile: ['country', 'recommendedEntityType', 'regulatedIndustry'],
  registrationProfile: ['businessNameStatus', 'companiesRegistryStatus', 'vatStatus'],
  taxProfile: ['country', 'taxIdStatus', 'taxReadinessScore'],
  ownershipProfile: ['hasPartners', 'owners'],
  marketProfile: ['targetGeography', 'marketCategory', 'demandSignals'],
  offerArchitecture: ['coreOffer', 'offerLadder'],
  salesSystem: ['salesChannels', 'pipelineStages'],
  marketingSystem: ['channels', 'launchPlan'],
  operationsSystem: ['coreWorkflows', 'fulfillmentProcess'],
  projectionProfile: ['startupCapital', 'monthlyFixedCosts', 'avgTicket'],
  riskProfile: ['financialRisks', 'legalRisks', 'marketRisks', 'operationalRisks', 'founderRisks', 'mitigationPlan'],
  complianceProfile: ['complianceItems', 'complianceScore'],
  executionRoadmap: ['today', 'sevenDayPlan', 'thirtyDayPlan'],
  documentProfile: ['generatedDocuments'],
};

@Injectable()
export class BlueprintService {
  private readonly logger = new Logger(BlueprintService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TemporalFlowService) private readonly temporal: TemporalFlowService,
    @Inject(GenomeScoringService) private readonly genomeScoring: GenomeScoringService,
    @Inject(KeyGenomeService) private readonly keyGenome: KeyGenomeService,
    @Inject(GenomeModuleReadinessService) private readonly moduleReadiness: GenomeModuleReadinessService,
    @Inject(KeyGenomeBackfillService) private readonly genomeBackfill: KeyGenomeBackfillService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
  ) {}

  private _constitutionDelegate?: BlueprintConstitutionDelegate;
  private get constitutionDelegate(): BlueprintConstitutionDelegate {
    return (this._constitutionDelegate ??= new BlueprintConstitutionDelegate(this as unknown as BlueprintConstitutionHost));
  }

  private _inferenceSetupDelegate?: BlueprintInferenceSetupDelegate;
  private get inferenceSetupDelegate(): BlueprintInferenceSetupDelegate {
    return (this._inferenceSetupDelegate ??= new BlueprintInferenceSetupDelegate(this as unknown as BlueprintInferenceSetupHost));
  }

  private emitGenomeUpdated(
    businessId: string,
    type: string,
    title: string,
    payload?: Record<string, unknown>,
    section?: string,
  ) {
    this.temporal
      .emit({
        businessId,
        source: 'KEY',
        type,
        module: 'business-genome',
        entityType: section ? 'dna_section' : 'business_blueprint',
        entityId: section,
        title,
        summary: section ? `${section} DNA was updated` : 'The Business Genome was updated',
        importance: 'NORMAL',
        genomeImpactPotential: true,
        payload: payload ?? {},
      })
      .catch((err) => this.logger.warn(`Temporal emit failed: ${(err as Error).message}`));
  }

  /**
   * Read the blueprint for a business, lazily creating one (seeded from the
   * existing Business profile + onboarding metaData) on first access. This
   * keeps the rest of the codebase able to assume a row always exists.
   */
  async getBlueprint(businessId: string, tx?: PrismaTx): Promise<BlueprintData> {
    const client = tx ?? this.prisma.client;
    const existing = await client.businessBlueprint.findUnique({
      where: { businessId },
    });
    if (existing) {
      // One-time lazy migration: businesses whose blueprint predates the fact
      // kernel get a full reconciliation on first read.
      if (!existing.lastGenomeSyncAt && !tx) {
        this.genomeBackfill.backfill(businessId).catch((err: unknown) => {
          this.logger.warn(
            `Initial genome fact sync failed for ${businessId}: ${err instanceof Error ? err.message : String(err)}`,
          );
        });
      }
      return this.serialize(existing);
    }

    return this.serialize(await this.seedFromBusiness(businessId, tx));
  }

  /**
   * Merge a partial patch into the blueprint, recompute completeness, and
   * persist. Each section is shallow-merged so callers can update a single
   * field without clobbering the rest.
   *
   * The read, the merge and the write are one step per business
   * (V1-FU-BLUEPRINT-LOST-UPDATE). Every section is written back, so a writer
   * that read the row before another writer committed, and wrote afterwards,
   * used to put its stale copy of every section over that commit: the profile
   * PATCH's mirror and onboarding completion dropped each other's change. The
   * business's blueprint row is now locked first (lockBlueprintRecord) and
   * read under that lock, inside the caller's transaction when one is passed
   * and inside a transaction of this call's own otherwise, so a second writer
   * waits for the first to commit and merges over what it stored.
   *
   * A caller must patch only the keys it sets. A whole section copied from an
   * earlier, unlocked read is merged over the locked row like any patch and
   * writes that copy's stale values back.
   *
   * Lock order: the blueprint row is taken after any lock the caller's
   * transaction holds on the business row (auto-configure and onboarding
   * completion take FOR NO KEY UPDATE on it first) and nothing here takes a
   * business-row lock after it, so two writers cannot wait on each other. A
   * seed inside this step takes only FOR KEY SHARE on the business row (the
   * INSERT's foreign-key check), which FOR NO KEY UPDATE does not block.
   *
   * The fact scoring runs before the lock: it reads and writes genome_facts on
   * pooled connections (never on `tx`) and is the slow step, and its result
   * does not depend on the blueprint row. Only the row lock, the read, the
   * in-memory merge and scoring, and the one UPDATE run under the lock; the
   * fact sync, the readiness recomputation and the events follow it (after
   * the commit when this call owns the transaction).
   */
  async updateBlueprint(
    businessId: string,
    patch: BlueprintPatch,
    tx?: PrismaTx,
  ): Promise<BlueprintData> {
    const facts = await this.genomeScoring.computeFactScores(businessId);

    const write = (client: PrismaTx) => this.writeSectionsLocked(client, businessId, patch, facts);
    const { current, updated, genomeResult } = tx
      ? await write(tx)
      : await this.prisma.client.$transaction(write, BLUEPRINT_WRITE_TX);

    // Keep the GenomeFact kernel in sync with the blueprint: every write path
    // (chat tool, onboarding, genome chat) reconciles its changed sections so
    // facts never starve behind the blueprint. Fire-and-forget — a sync
    // failure must never fail the blueprint update itself.
    const patchedColumns = SECTION_KEYS.filter(
      (key) => patch[key] && typeof patch[key] === 'object',
    );
    if (patchedColumns.length > 0) {
      this.genomeBackfill.backfill(businessId, patchedColumns).catch((err: unknown) => {
        this.logger.warn(
          `Genome fact sync failed for ${businessId}: ${err instanceof Error ? err.message : String(err)}`,
        );
      });
    }

    this.emitGenomeUpdated(businessId, 'genome.updated', 'Business Genome updated', {
      executiveReadinessScore: genomeResult.executiveReadinessScore,
      genomeIntegrity: genomeResult.genomeIntegrity,
    });

    // P2-6: keep module and department readiness in sync with the latest DNA.
    await this.moduleReadiness.computeReadiness(businessId, facts).catch((err: unknown) => {
      this.logger.warn(`Module readiness recomputation failed for ${businessId}: ${err instanceof Error ? err.message : String(err)}`);
    });
    // P2-7: auto-version the constitution when the genome moves by >= 1 point.
    const previousIntegrity = current.genomeIntegrity ?? 0;
    if (Math.abs(previousIntegrity - genomeResult.genomeIntegrity) >= 1) {
      this.events.emit('genome.integrity_changed', {
        businessId,
        previousIntegrity,
        currentIntegrity: genomeResult.genomeIntegrity,
        genomeStage: genomeResult.genomeStage,
        executiveReadinessScore: genomeResult.executiveReadinessScore,
      });
    }

    return this.serialize(updated);
  }

  /**
   * The locked step of updateBlueprint: lock and read the business's row,
   * merge the patch, score the merged sections and write them, all on `tx`.
   * Nothing here leaves the transaction or waits on anything but the row.
   */
  private async writeSectionsLocked(
    tx: PrismaTx,
    businessId: string,
    patch: BlueprintPatch,
    facts: GenomeFactData[],
  ) {
    const current = await this.lockBlueprintRecord(businessId, tx);

    const next: Record<BlueprintSectionKey, Record<string, unknown>> = {
      identity: readObject(current.identity),
      operatingModel: readObject(current.operatingModel),
      goals: readObject(current.goals),
      constraints: readObject(current.constraints),
      brand: readObject(current.brand),
      customerModel: readObject(current.customerModel),
      financials: readObject(current.financials),
      intelligence: readObject(current.intelligence),
      workflowModel: readObject(current.workflowModel),
      aiPreferences: readObject(current.aiPreferences),
      founderProfile: readObject(current.founderProfile),
      legalProfile: readObject(current.legalProfile),
      registrationProfile: readObject(current.registrationProfile),
      taxProfile: readObject(current.taxProfile),
      ownershipProfile: readObject(current.ownershipProfile),
      marketProfile: readObject(current.marketProfile),
      offerArchitecture: readObject(current.offerArchitecture),
      salesSystem: readObject(current.salesSystem),
      marketingSystem: readObject(current.marketingSystem),
      operationsSystem: readObject(current.operationsSystem),
      projectionProfile: readObject(current.projectionProfile),
      riskProfile: readObject(current.riskProfile),
      complianceProfile: readObject(current.complianceProfile),
      executionRoadmap: readObject(current.executionRoadmap),
      documentProfile: readObject(current.documentProfile),
    };

    for (const key of SECTION_KEYS) {
      const sectionPatch = patch[key];
      if (sectionPatch && typeof sectionPatch === 'object') {
        next[key] = { ...next[key], ...(sectionPatch as Record<string, unknown>) };
      }
    }

    const completeness = this.calculateCompleteness(next);

    const confidenceScores = this.calculateConfidenceScores(next);

    const genomeResult = this.keyGenome.buildIntegrityResult(businessId, next, facts);

    const updateData: Prisma.BusinessBlueprintUpdateInput = {
      identity: next.identity as Prisma.InputJsonValue,
      operatingModel: next.operatingModel as Prisma.InputJsonValue,
      goals: next.goals as Prisma.InputJsonValue,
      constraints: next.constraints as Prisma.InputJsonValue,
      brand: next.brand as Prisma.InputJsonValue,
      customerModel: next.customerModel as Prisma.InputJsonValue,
      financials: next.financials as Prisma.InputJsonValue,
      intelligence: next.intelligence as Prisma.InputJsonValue,
      workflowModel: next.workflowModel as Prisma.InputJsonValue,
      aiPreferences: next.aiPreferences as Prisma.InputJsonValue,
      founderProfile: next.founderProfile as Prisma.InputJsonValue,
      legalProfile: next.legalProfile as Prisma.InputJsonValue,
      registrationProfile: next.registrationProfile as Prisma.InputJsonValue,
      taxProfile: next.taxProfile as Prisma.InputJsonValue,
      ownershipProfile: next.ownershipProfile as Prisma.InputJsonValue,
      marketProfile: next.marketProfile as Prisma.InputJsonValue,
      offerArchitecture: next.offerArchitecture as Prisma.InputJsonValue,
      salesSystem: next.salesSystem as Prisma.InputJsonValue,
      marketingSystem: next.marketingSystem as Prisma.InputJsonValue,
      operationsSystem: next.operationsSystem as Prisma.InputJsonValue,
      projectionProfile: next.projectionProfile as Prisma.InputJsonValue,
      riskProfile: next.riskProfile as Prisma.InputJsonValue,
      complianceProfile: next.complianceProfile as Prisma.InputJsonValue,
      executionRoadmap: next.executionRoadmap as Prisma.InputJsonValue,
      documentProfile: next.documentProfile as Prisma.InputJsonValue,
      confidenceScores: confidenceScores as unknown as Prisma.InputJsonValue,
      completeness,
      lastAnalyzedAt: new Date(),
      genomeIntegrity: genomeResult.genomeIntegrity,
      genomeDnaScores: genomeResult.genomeDnaScores as unknown as Prisma.InputJsonValue,
      genomeDnaConfidence: genomeResult.genomeDnaConfidence as unknown as Prisma.InputJsonValue,
      genomeStage: genomeResult.genomeStage,
      executiveReadinessScore: genomeResult.executiveReadinessScore,
      genesisCompleted:
        current.genesisCompleted != null ? current.genesisCompleted : genomeResult.threePillarMinimumMet,
    };

    if (typeof patch.readinessScore === 'number') {
      updateData.readinessScore = Math.max(0, Math.min(100, patch.readinessScore));
    }

    const updated = await tx.businessBlueprint.update({
      where: { businessId },
      data: updateData,
    });

    return { current, updated, genomeResult };
  }

  /**
   * Compute the full Business Genome integrity result for a business.
   *
   * This delegates to KeyGenomeService so Blueprint-derived and fact-based
   * scoring are reconciled in a single place.
   */
  async calculateGenomeIntegrity(businessId: string): Promise<GenomeIntegrityResult> {
    return this.keyGenome.getGenomeIntegrity(businessId);
  }

  /**
   * Check whether the Three-Pillar Minimum is satisfied.
   */
  checkThreePillarMinimum(scores: Record<DnaSectionKey, number>): boolean {
    return this.keyGenome.checkThreePillarMinimum(scores);
  }

  /**
   * Determine the business lifecycle stage from integrity and DNA scores.
   */
  determineGenomeStage(integrity: number, scores: Record<DnaSectionKey, number>): GenomeStage {
    return this.keyGenome.determineGenomeStage(integrity, scores);
  }

  /**
   * Return rule-based DNA recommendations for the next highest-value action.
   */
  async getRecommendations(
    businessId: string,
    options: { readsRevenue?: boolean } = {},
  ): Promise<GenomeRecommendation[]> {
    const readsRevenue = options.readsRevenue !== false;
    const { dnaSections: rawSections, threePillarMinimumMet } = await this.calculateGenomeIntegrity(businessId);
    const dnaSections = dnaSectionsForReader(rawSections, readsRevenue);

    const recommendations: GenomeRecommendation[] = [];

    if (!threePillarMinimumMet) {
      const pillars: DnaSectionKey[] = ['founder', 'business', 'market'];
      for (const key of pillars) {
        const section = dnaSections.find((s) => s.key === key);
        if (section && section.integrity < 50) {
          recommendations.push({
            id: `complete-${key}`,
            section: key,
            title: `Complete ${section.label}`,
            reason: `The Three-Pillar Minimum requires ${section.label} to be at least 50%. It is currently ${section.integrity}%.`,
            href: `/app/profile?tab=business-genome&section=dna-sections`,
          });
        }
      }
      return recommendations;
    }

    const weakest = [...dnaSections]
      .filter((s) => s.integrity < 100)
      .sort((a, b) => a.integrity - b.integrity)[0];

    if (weakest) {
      recommendations.push({
        id: `improve-${weakest.key}`,
        section: weakest.key,
        title: `Improve ${weakest.label}`,
        reason: `Your ${weakest.label} is the lowest-scoring section at ${weakest.integrity}%. ${weakest.recommendation}`,
        href: `/app/profile?tab=business-genome&section=dna-sections`,
      });
    }

    return recommendations;
  }

  /**
   * Update a single DNA section by distributing fields to their underlying
   * `BusinessBlueprint` JSONB source columns and recomputing scores.
   */
  async updateDnaSection(
    businessId: string,
    sectionKey: DnaSectionKey,
    data: Record<string, unknown>,
  ): Promise<BlueprintData> {
    const config = DNA_SECTION_CONFIG[sectionKey];
    if (!config) {
      throw new Error(`Unknown DNA section: ${sectionKey}`);
    }

    // Build a reverse lookup: field -> first source section that contains it.
    const fieldToSource: Record<string, BlueprintSectionKey> = {};
    for (const source of config.sources) {
      const sourceFields = COMPLETENESS_FIELDS[source] || [];
      for (const field of sourceFields) {
        if (fieldToSource[field] === undefined) {
          fieldToSource[field] = source;
        }
      }
    }

    const patch: BlueprintPatch = {};
    for (const [field, value] of Object.entries(data)) {
      const source = fieldToSource[field];
      if (!source) continue;
      (patch as Record<string, Record<string, unknown>>)[source] =
        (patch as Record<string, Record<string, unknown>>)[source] || {};
      (patch as Record<string, Record<string, unknown>>)[source][field] = value;
    }

    const result = await this.updateBlueprint(businessId, patch);
    this.emitGenomeUpdated(businessId, 'genome.section_updated', `${sectionKey} DNA updated`, { section: sectionKey, data }, sectionKey);
    return result;
  }

  /**
   * Generate a read-only Business Constitution assembled from the Genome.
   */
  async generateConstitution(businessId: string): Promise<Record<string, unknown>> {
    return this.constitutionDelegate.generateConstitution(businessId);
  }

  private buildExecutiveSummary(blueprint: BlueprintData, genome: GenomeIntegrityResult) {
    return this.constitutionDelegate.buildExecutiveSummary(blueprint, genome);
  }

  private buildBusinessModelSection(blueprint: BlueprintData, genome: GenomeIntegrityResult) {
    return this.constitutionDelegate.buildBusinessModelSection(blueprint, genome);
  }

  private buildGovernanceSection(blueprint: BlueprintData, genome: GenomeIntegrityResult) {
    return this.constitutionDelegate.buildGovernanceSection(blueprint, genome);
  }

  private buildLegalSection(blueprint: BlueprintData, genome: GenomeIntegrityResult) {
    return this.constitutionDelegate.buildLegalSection(blueprint, genome);
  }

  private buildFinancialSection(blueprint: BlueprintData, genome: GenomeIntegrityResult) {
    return this.constitutionDelegate.buildFinancialSection(blueprint, genome);
  }

  private buildMarketingSection(blueprint: BlueprintData, genome: GenomeIntegrityResult) {
    return this.constitutionDelegate.buildMarketingSection(blueprint, genome);
  }

  private buildSalesSection(blueprint: BlueprintData, genome: GenomeIntegrityResult) {
    return this.constitutionDelegate.buildSalesSection(blueprint, genome);
  }

  private buildOperationsSection(blueprint: BlueprintData, genome: GenomeIntegrityResult) {
    return this.constitutionDelegate.buildOperationsSection(blueprint, genome);
  }

  private buildGrowthSection(blueprint: BlueprintData, genome: GenomeIntegrityResult) {
    return this.constitutionDelegate.buildGrowthSection(blueprint, genome);
  }

  private buildRiskSection(blueprint: BlueprintData, genome: GenomeIntegrityResult) {
    return this.constitutionDelegate.buildRiskSection(blueprint, genome);
  }

  private sectionIntegrity(genome: GenomeIntegrityResult, key: string): number {
    return this.constitutionDelegate.sectionIntegrity(genome, key);
  }

  /**
   * Map onboarding-concierge answers into the relevant blueprint sections.
   * Called from the onboarding flow whenever a step is submitted.
   */
  async inferFromOnboarding(
    businessId: string,
    answers: Record<string, unknown>,
    tx?: PrismaTx,
  ): Promise<BlueprintData> {
    return this.inferenceSetupDelegate.inferFromOnboarding(businessId, answers, tx);
  }

  /**
   * Infer blueprint signals from business events and data patterns.
   */
  async inferFromEvents(businessId: string): Promise<BlueprintData> {
    return this.inferenceSetupDelegate.inferFromEvents(businessId);
  }

  /**
   * Build the lightweight blueprint context object that the KEY orchestrator
   * (and any other AI surface) folds into its system prompt. Returns null
   * when the business has no blueprint yet so callers can no-op cleanly.
   */
  async getBlueprintContext(businessId: string): Promise<{
    completeness: number;
    readinessScore?: number;
    summary: string;
    identity: BlueprintIdentity;
    operatingModel: BlueprintOperatingModel;
    goals: BlueprintGoals;
    constraints: BlueprintConstraints;
    brand: BlueprintBrand;
    customerModel: BlueprintCustomerModel;
    financials: BlueprintFinancials;
    founderProfile?: BlueprintFounderProfile;
    legalProfile?: BlueprintLegalProfile;
    registrationProfile?: BlueprintRegistrationProfile;
    taxProfile?: BlueprintTaxProfile;
    ownershipProfile?: BlueprintOwnershipProfile;
    marketProfile?: BlueprintMarketProfile;
    offerArchitecture?: BlueprintOfferArchitecture;
    salesSystem?: BlueprintSalesSystem;
    marketingSystem?: BlueprintMarketingSystem;
    operationsSystem?: BlueprintOperationsSystem;
    projectionProfile?: BlueprintProjectionProfile;
    riskProfile?: BlueprintRiskProfile;
    complianceProfile?: BlueprintComplianceProfile;
    executionRoadmap?: BlueprintExecutionRoadmap;
    documentProfile?: BlueprintDocumentProfile;
  } | null> {
    return this.inferenceSetupDelegate.getBlueprintContext(businessId);
  }

  /**
   * Suggest the next sections to fill, ordered by impact-on-completeness.
   * Used by the Cockpit widget and the blueprint page itself.
   */
  async getRecommendedSetupSteps(businessId: string): Promise<RecommendedSetupStep[]> {
    return this.inferenceSetupDelegate.getRecommendedSetupSteps(businessId);
  }

  /**
   * Return a flat checklist of all blueprint sections with done status.
   * Used by the Cockpit widget to show progress at a glance.
   */
  async getSetupSteps(businessId: string): Promise<SetupStep[]> {
    return this.inferenceSetupDelegate.getSetupSteps(businessId);
  }

  // -- internals -----------------------------------------------------------

  /**
   * The business's blueprint row, locked for the rest of `tx` and read under
   * that lock (seeded first when the business has none yet).
   *
   * The lock is SELECT ... FOR NO KEY UPDATE on the one row keyed by
   * business_id: the lock the UPDATE that follows takes anyway, taken before
   * the read instead of after it, as lockBusinessMeta does for
   * Business.metaData. A concurrent updateBlueprint waits here until this
   * transaction ends, and its read (a new statement, so a new snapshot at
   * READ COMMITTED, the isolation every caller uses) then sees what this one
   * committed. Under REPEATABLE READ or SERIALIZABLE the wait ends in a
   * serialization failure (40001) instead: such a caller must retry.
   */
  private async lockBlueprintRecord(businessId: string, tx: PrismaTx) {
    const lockRow = () =>
      tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM business_blueprints WHERE business_id = ${businessId} FOR NO KEY UPDATE`;
    if ((await lockRow()).length === 0) {
      await this.seedFromBusiness(businessId, tx);
      await lockRow();
    }
    return tx.businessBlueprint.findUniqueOrThrow({ where: { businessId } });
  }

  /**
   * Build a baseline blueprint by mining the existing Business row + meta.
   * Idempotent: an existing blueprint row is returned as it is, unwritten.
   *
   * Safe when several callers seed one business at once, in or out of a
   * transaction (V1-FU-BLUEPRINT-CONCURRENT-SEED). The row is written by one
   * INSERT ... ON CONFLICT DO NOTHING (createMany with skipDuplicates) and then
   * read back, so the caller that loses the race gets the winner's row and no
   * unique violation is raised. That matters inside `tx`: Postgres aborts a
   * transaction on any error, so catching the violation there would leave the
   * caller's later statements refused. The previous
   * `upsert({ where, create, update: {} })` was not atomic: Prisma sends an
   * upsert with an empty `update` as SELECT then INSERT.
   *
   * This holds at READ COMMITTED, the default isolation and the one every
   * caller that passes `tx` uses today. A REPEATABLE READ or SERIALIZABLE
   * caller that loses the race can get a serialization failure (40001) from
   * the INSERT instead, because the winner's row was committed after its
   * snapshot: such a caller must retry its transaction.
   */
  async seedFromBusiness(businessId: string, tx?: PrismaTx) {
    return this.inferenceSetupDelegate.seedFromBusiness(businessId, tx);
  }

  private calculateCompleteness(sections: Record<BlueprintSectionKey, Record<string, unknown>>): number {
    const sectionScores: number[] = [];
    for (const key of CORE_SECTION_KEYS) {
      const fields = COMPLETENESS_FIELDS[key];
      if (!fields.length) continue;
      const section = sections[key] || {};
      const filled = fields.filter((f) => isPopulated(section[f])).length;
      sectionScores.push(filled / fields.length);
    }
    if (!sectionScores.length) return 0;
    const avg = sectionScores.reduce((a, b) => a + b, 0) / sectionScores.length;
    return Math.round(avg * 100);
  }

  private calculateConfidenceScores(sections: Record<BlueprintSectionKey, Record<string, unknown>>): Record<string, number> {
    const scores: Record<string, number> = {};
    for (const key of SECTION_KEYS) {
      const fields = COMPLETENESS_FIELDS[key];
      if (!fields.length) { scores[key] = 0; continue; }
      const section = sections[key] || {};
      const filled = fields.filter((f) => isPopulated(section[f])).length;
      scores[key] = Math.round((filled / fields.length) * 100);
    }
    return scores;
  }

  /**
   * Backwards-compatible wrapper around KeyGenomeService.buildIntegrityResult.
   * Tests and internal callers that already pass a raw blueprint row can keep
   * using this helper while the scoring logic lives in one place.
   */
  private buildGenomeIntegrityResult(
    businessId: string,
    row: Record<string, unknown>,
    facts?: GenomeFactData[],
  ): GenomeIntegrityResult {
    const sections: Record<BlueprintSectionKey, Record<string, unknown>> = {
      identity: readObject(row.identity),
      operatingModel: readObject(row.operatingModel),
      goals: readObject(row.goals),
      constraints: readObject(row.constraints),
      brand: readObject(row.brand),
      customerModel: readObject(row.customerModel),
      financials: readObject(row.financials),
      intelligence: readObject(row.intelligence),
      workflowModel: readObject(row.workflowModel),
      aiPreferences: readObject(row.aiPreferences),
      founderProfile: readObject(row.founderProfile),
      legalProfile: readObject(row.legalProfile),
      registrationProfile: readObject(row.registrationProfile),
      taxProfile: readObject(row.taxProfile),
      ownershipProfile: readObject(row.ownershipProfile),
      marketProfile: readObject(row.marketProfile),
      offerArchitecture: readObject(row.offerArchitecture),
      salesSystem: readObject(row.salesSystem),
      marketingSystem: readObject(row.marketingSystem),
      operationsSystem: readObject(row.operationsSystem),
      projectionProfile: readObject(row.projectionProfile),
      riskProfile: readObject(row.riskProfile),
      complianceProfile: readObject(row.complianceProfile),
      executionRoadmap: readObject(row.executionRoadmap),
      documentProfile: readObject(row.documentProfile),
    };

    return this.keyGenome.buildIntegrityResult(businessId, sections, facts);
  }

  private serialize(row: {
    schemaVersion: number;
    identity: Prisma.JsonValue;
    operatingModel: Prisma.JsonValue;
    goals: Prisma.JsonValue;
    constraints: Prisma.JsonValue;
    brand: Prisma.JsonValue;
    customerModel: Prisma.JsonValue;
    financials: Prisma.JsonValue;
    intelligence: Prisma.JsonValue;
    workflowModel: Prisma.JsonValue;
    aiPreferences: Prisma.JsonValue;
    founderProfile: Prisma.JsonValue;
    legalProfile: Prisma.JsonValue;
    registrationProfile: Prisma.JsonValue;
    taxProfile: Prisma.JsonValue;
    ownershipProfile: Prisma.JsonValue;
    marketProfile: Prisma.JsonValue;
    offerArchitecture: Prisma.JsonValue;
    salesSystem: Prisma.JsonValue;
    marketingSystem: Prisma.JsonValue;
    operationsSystem: Prisma.JsonValue;
    projectionProfile: Prisma.JsonValue;
    riskProfile: Prisma.JsonValue;
    complianceProfile: Prisma.JsonValue;
    executionRoadmap: Prisma.JsonValue;
    documentProfile: Prisma.JsonValue;
    readinessScore: number;
    confidenceScores: Prisma.JsonValue;
    completeness: number;
    lastAnalyzedAt: Date | null;
    updatedAt: Date;
    genomeIntegrity?: number | null;
    genomeDnaScores?: Prisma.JsonValue;
    genomeDnaConfidence?: Prisma.JsonValue;
    genomeStage?: string | null;
    genesisCompleted?: boolean | null;
    constitutionVersion?: number | null;
    constitutionGeneratedAt?: Date | null;
    lastGenomeSyncAt?: Date | null;
    businessAssets?: Prisma.JsonValue;
    executiveReadinessScore?: number | null;
  }): BlueprintData {
    const result: BlueprintData = {
      schemaVersion: row.schemaVersion,
      identity: readObject(row.identity) as BlueprintIdentity,
      operatingModel: readObject(row.operatingModel) as BlueprintOperatingModel,
      goals: readObject(row.goals) as BlueprintGoals,
      constraints: readObject(row.constraints) as BlueprintConstraints,
      brand: readObject(row.brand) as BlueprintBrand,
      customerModel: readObject(row.customerModel) as BlueprintCustomerModel,
      financials: readObject(row.financials) as BlueprintFinancials,
      intelligence: readObject(row.intelligence) as BlueprintIntelligence,
      workflowModel: readObject(row.workflowModel) as any,
      aiPreferences: readObject(row.aiPreferences) as any,
      founderProfile: readObject(row.founderProfile) as BlueprintFounderProfile,
      legalProfile: readObject(row.legalProfile) as BlueprintLegalProfile,
      registrationProfile: readObject(row.registrationProfile) as BlueprintRegistrationProfile,
      taxProfile: readObject(row.taxProfile) as BlueprintTaxProfile,
      ownershipProfile: readObject(row.ownershipProfile) as BlueprintOwnershipProfile,
      marketProfile: readObject(row.marketProfile) as BlueprintMarketProfile,
      offerArchitecture: readObject(row.offerArchitecture) as BlueprintOfferArchitecture,
      salesSystem: readObject(row.salesSystem) as BlueprintSalesSystem,
      marketingSystem: readObject(row.marketingSystem) as BlueprintMarketingSystem,
      operationsSystem: readObject(row.operationsSystem) as BlueprintOperationsSystem,
      projectionProfile: readObject(row.projectionProfile) as BlueprintProjectionProfile,
      riskProfile: readObject(row.riskProfile) as BlueprintRiskProfile,
      complianceProfile: readObject(row.complianceProfile) as BlueprintComplianceProfile,
      executionRoadmap: readObject(row.executionRoadmap) as BlueprintExecutionRoadmap,
      documentProfile: readObject(row.documentProfile) as BlueprintDocumentProfile,
      readinessScore: row.readinessScore,
      confidenceScores: readObject(row.confidenceScores) as any,
      completeness: row.completeness,
      lastAnalyzedAt: row.lastAnalyzedAt?.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };

    if (row.genomeIntegrity != null) result.genomeIntegrity = row.genomeIntegrity;
    if (row.genomeDnaScores) result.genomeDnaScores = readObject(row.genomeDnaScores) as Record<DnaSectionKey, number>;
    if (row.genomeDnaConfidence) {
      result.genomeDnaConfidence = readObject(row.genomeDnaConfidence) as Record<DnaSectionKey, number>;
    }
    if (row.genomeStage) result.genomeStage = row.genomeStage as GenomeStage;
    if (row.genesisCompleted != null) result.genesisCompleted = row.genesisCompleted;
    if (row.constitutionVersion != null) result.constitutionVersion = row.constitutionVersion;
    if (row.constitutionGeneratedAt) {
      result.constitutionGeneratedAt = row.constitutionGeneratedAt.toISOString();
    }
    if (row.lastGenomeSyncAt) result.lastGenomeSyncAt = row.lastGenomeSyncAt.toISOString();
    if (row.businessAssets) result.businessAssets = readObject(row.businessAssets) as Record<string, unknown>;
    if (row.executiveReadinessScore != null) result.executiveReadinessScore = row.executiveReadinessScore;

    return result;
  }
}
