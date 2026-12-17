import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Optional,
  Param,
  Post,
  Put,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  allocateLotsFefo,
  CommissionInputError,
  computeCommissionSplit,
  computeSplitPayerAllocation,
  convertUom,
  evaluateCadenceSchedule,
  evaluateMembershipStanding,
  filterCredentialedWorkers,
  filterIntakeFieldsForComplianceMode,
  getCustomOrderSchema,
  getIndustryArchetypePack,
  listCustomOrderSchemas,
  listIndustryArchetypePacks,
  scanLotExpiryAlerts,
  solveDispatchSchedule,
  summarizeContinuingEducation,
  validateCustomOrder,
} from '@keyflow/shared';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { isBusinessOwnerMember, type OwnerActor } from '../../core/auth/business-owner';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { memberModuleLevel, type ModuleLevelActor } from '../../core/auth/member-module-level';
import { LEVEL_RANK } from '../../core/authority/module-vocabulary';
import { RateLimit } from '../../core/decorators/rate-limit.decorator';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { PrismaService } from '../../core/prisma/prisma.service';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { WorkspaceCapabilityStoreService } from './workspace-capability-store.service';
import { validateIteSupplierOrderForm } from './ite-order-validator';
import { extractDecisionsAndRuleProposals } from '../ai/decision-rule-extractor.service';
import { evaluateContractRisk } from '../contracts/contract-risk-evaluator';
import {
  ActivateArchetypePackDto,
  AllocateLotsFefoDto,
  AssociationStandingDto,
  CalculateCommissionDto,
  ConsumeLotsFefoDto,
  ConvertUomDto,
  CredentialGateDispatchDto,
  EvaluateCadenceDto,
  EvaluateContractRiskDto,
  ExtractDecisionsDto,
  FilterIntakeFieldsDto,
  NonPhiCheckDto,
  SaveAssociationDto,
  SaveBillingRulesDto,
  SaveCadenceDto,
  SaveCredentialsDto,
  SaveLotsDto,
  SaveSiteAssetsDto,
  SplitPayerDto,
  ValidateCustomOrderDto,
} from './dto/reusable-capabilities.dto';

function parseDateOrNow(iso?: string): Date {
  if (!iso) return new Date();
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    throw new BadRequestException(`Invalid ISO date: ${iso}`);
  }
  return d;
}

/**
 * Reusable Horizontal Capability API (LC-D57 / D-388).
 *
 * Exposes all 6 zero-dependency deterministic horizontal engines across all
 * business workspaces without vertical code silos or tenant hardcoding
 * (numbered as LC-D57d numbers them):
 *   - E1: Non-PHI Compliance Boundary
 *   - E2: Recall, Preventive Maintenance, Calibration, Rebooking & Dues Cadences
 *   - E3: Credential-Gated Constraint Dispatch & Exact Minor-Unit Commission Splits
 *   - E4: Exact Minor-Unit Split-Payer Allocation & Association Dues / CE Standing
 *   - E5: FEFO Lot Allocation, Expiry Alerts & Multi-Hop UOM Conversion
 *   - E6: Declarative D-388 Industry Archetype Pack Discovery & Activation
 */
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, RateLimitGuard)
@Controller('businesses/:businessId/reusable-capabilities')
export class ReusableCapabilitiesController {
  private readonly store: WorkspaceCapabilityStoreService;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(NonPhiBoundaryService) private readonly nonPhiBoundary: NonPhiBoundaryService,
    @Optional() @Inject(WorkspaceCapabilityStoreService) store?: WorkspaceCapabilityStoreService,
  ) {
    this.store = store ?? new WorkspaceCapabilityStoreService(prisma, nonPhiBoundary);
  }

  private async assertCapabilitiesOwner(businessId: string, actor: OwnerActor): Promise<void> {
    if (!actor?.id) throw new UnauthorizedException('Authentication required');
    if (actor.role === 'SUPER_ADMIN') return;
    if (await isBusinessOwnerMember(this.prisma.client, businessId, actor.id)) return;
    throw new ForbiddenException({
      code: 'BUSINESS_PROFILE_OWNER_ONLY',
      message: 'Only the business owner can activate industry capability packs or change compliance mode.',
    });
  }

  @Get('archetypes')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  async listArchetypes(@Param('businessId') businessId: string) {
    const activeComplianceMode = await this.nonPhiBoundary.resolveBusinessComplianceMode(
      this.prisma.client,
      businessId,
    );
    const biz = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { archetype: true, complianceData: true },
    });
    const meta =
      biz?.complianceData && typeof biz.complianceData === 'object' && !Array.isArray(biz.complianceData)
        ? (biz.complianceData as Record<string, unknown>)
        : {};
    return {
      businessId,
      activeArchetypePackId:
        typeof meta.archetypePackId === 'string' ? meta.archetypePackId : (biz?.archetype ?? null),
      activeComplianceMode,
      packs: listIndustryArchetypePacks(),
    };
  }

  @Post('archetypes/activate')
  @RequireModuleScope('settings', 'write')
  @RateLimit(20, 60_000)
  async activateArchetype(
    @Param('businessId') businessId: string,
    @Body() dto: ActivateArchetypePackDto,
    @Req() req: { user?: OwnerActor },
  ) {
    await this.assertCapabilitiesOwner(businessId, req?.user);
    const pack = getIndustryArchetypePack(dto.packId);
    if (!pack) {
      throw new BadRequestException(`Unknown industry archetype pack: ${dto.packId}`);
    }
    // Fail-safe: a pack requiring NON_PHI_PRACTICE cannot be downgraded to STANDARD via activate.
    const effectiveMode =
      pack.complianceMode === 'NON_PHI_PRACTICE'
        ? 'NON_PHI_PRACTICE'
        : (dto.complianceMode ?? pack.complianceMode);

    const existing = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { complianceData: true },
    });
    const prev =
      existing?.complianceData &&
      typeof existing.complianceData === 'object' &&
      !Array.isArray(existing.complianceData)
        ? (existing.complianceData as Record<string, unknown>)
        : {};

    const nextComplianceData = {
      ...prev,
      archetypePackId: pack.packId,
      complianceMode: effectiveMode,
      enabledCapabilities: [...pack.enabledCapabilities],
      activatedAt: new Date().toISOString(),
    };

    await this.prisma.client.business.update({
      where: { id: businessId },
      data: {
        archetype: pack.packId,
        complianceData: nextComplianceData,
      },
    });

    return {
      businessId,
      activated: true,
      pack,
      complianceMode: effectiveMode,
    };
  }

  @Post('non-phi/check')
  @RequireModuleScope('operations', 'read')
  @RateLimit(120, 60_000)
  async checkNonPhi(
    @Param('businessId') businessId: string,
    @Body() dto: NonPhiCheckDto,
  ) {
    const mode =
      dto.mode ??
      (await this.nonPhiBoundary.resolveBusinessComplianceMode(this.prisma.client, businessId));
    return this.nonPhiBoundary.inspect(dto.payload, mode);
  }

  @Post('lots/allocate-fefo')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  allocateFefo(@Body() dto: AllocateLotsFefoDto) {
    const asOf = parseDateOrNow(dto.asOfIso);
    const allocation = allocateLotsFefo(dto.lots, dto.sku, dto.requestedQty, asOf);
    const expiryAlerts = scanLotExpiryAlerts(dto.lots, asOf, {
      warningDays: dto.warningDays,
      criticalDays: dto.criticalDays,
    });
    return { allocation, expiryAlerts };
  }

  @Post('uom/convert')
  @RequireModuleScope('operations', 'read')
  @RateLimit(120, 60_000)
  convertUnits(@Body() dto: ConvertUomDto) {
    try {
      return convertUom(dto.quantity, dto.fromUnit, dto.toUnit, dto.rules);
    } catch (err: unknown) {
      throw new BadRequestException(err instanceof Error ? err.message : String(err));
    }
  }

  @Post('cadence/evaluate')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  evaluateCadence(@Body() dto: EvaluateCadenceDto) {
    const asOf = parseDateOrNow(dto.asOfIso);
    const actions = evaluateCadenceSchedule(dto.records, dto.rules, asOf);
    return { asOf: asOf.toISOString(), count: actions.length, actions };
  }

  @Post('credentials/gate-dispatch')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  gateDispatch(@Body() dto: CredentialGateDispatchDto) {
    const asOf = parseDateOrNow(dto.asOfIso);
    const gated = filterCredentialedWorkers(dto.workers, dto.credentials, dto.requiredCodes, asOf);
    const schedule = solveDispatchSchedule(gated.eligibleWorkers, dto.jobs);
    return {
      asOf: asOf.toISOString(),
      excludedWorkers: gated.excluded,
      schedule,
    };
  }

  @Post('commissions/calculate')
  @RequireModuleScope('revenue', 'read')
  @RateLimit(60, 60_000)
  calculateCommission(@Body() dto: CalculateCommissionDto) {
    try {
      return computeCommissionSplit({
        grossAmountMinor: dto.grossAmountMinor,
        deductionMinor: dto.deductionMinor,
        flatRateBps: dto.flatRateBps,
        tiers: dto.tiers,
        priorPeriodNetMinor: dto.priorPeriodNetMinor,
      });
    } catch (err) {
      // ATLAS-E3 EC5: the engine refuses non-integer amounts and out-of-range rates instead of truncating.
      if (err instanceof CommissionInputError) throw new BadRequestException(err.message);
      throw err;
    }
  }

  @Post('billing/split-payer')
  @RequireModuleScope('revenue', 'read')
  @RateLimit(60, 60_000)
  splitPayer(@Body() dto: SplitPayerDto) {
    return computeSplitPayerAllocation(dto.totalMinor, dto.rule);
  }

  @Post('association/standing')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  associationStanding(@Body() dto: AssociationStandingDto) {
    const asOf = parseDateOrNow(dto.asOfIso);
    const standing = evaluateMembershipStanding(dto.member, asOf, dto.graceDays ?? 30);
    let continuingEducation = null;
    if (dto.includeContinuingEd && dto.continuingEdRecords && dto.cycleStartIso && dto.cycleEndIso) {
      continuingEducation = summarizeContinuingEducation(
        dto.member.memberId,
        dto.continuingEdRecords,
        parseDateOrNow(dto.cycleStartIso),
        parseDateOrNow(dto.cycleEndIso),
        dto.requiredCredits ?? 0,
      );
    }
    return { asOf: asOf.toISOString(), standing, continuingEducation };
  }

  @Get('state')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  async getWorkspaceState(@Param('businessId') businessId: string, @Req() req?: { user?: ModuleLevelActor }) {
    const summary = await this.store.getDashboardSummary(businessId);
    // ATLAS-E3 (G6, AC10): operations:read admits STAFF, but staff credential records and
    // commission defaults are team data; a member without team:read gets the state without them.
    const teamLevel = await memberModuleLevel(this.prisma, businessId, req?.user, 'team');
    if (LEVEL_RANK[teamLevel] >= LEVEL_RANK.read) return summary;
    const state: Partial<typeof summary.state> = { ...summary.state };
    delete state.staffCredentials;
    delete state.commissionDefaults;
    return { ...summary, state };
  }

  @Post('intake/filter-fields')
  @RequireModuleScope('operations', 'read')
  @RateLimit(120, 60_000)
  async filterIntakeFields(
    @Param('businessId') businessId: string,
    @Body() dto: FilterIntakeFieldsDto,
  ) {
    const mode =
      dto.mode ??
      (await this.nonPhiBoundary.resolveBusinessComplianceMode(this.prisma.client, businessId));
    return filterIntakeFieldsForComplianceMode(dto.fields, mode);
  }

  @Put('lots')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  async saveLots(
    @Param('businessId') businessId: string,
    @Body() dto: SaveLotsDto,
    @Req() req: { user?: OwnerActor },
  ) {
    await this.assertCapabilitiesOwner(businessId, req?.user);
    return this.store.patchState(
      businessId,
      {
        inventoryLots: dto.inventoryLots,
        ...(dto.uomRules ? { uomRules: dto.uomRules } : {}),
      },
      'reusable_capabilities.save_lots',
    );
  }

  @Post('lots/consume-fefo')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  async consumeFefo(
    @Param('businessId') businessId: string,
    @Body() dto: ConsumeLotsFefoDto,
    @Req() req: { user?: OwnerActor },
  ) {
    await this.assertCapabilitiesOwner(businessId, req?.user);
    return this.store.consumeLotsFefo(
      businessId,
      dto.sku,
      dto.requestedQty,
      parseDateOrNow(dto.asOfIso),
    );
  }

  @Put('cadence')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  async saveCadence(
    @Param('businessId') businessId: string,
    @Body() dto: SaveCadenceDto,
    @Req() req: { user?: OwnerActor },
  ) {
    await this.assertCapabilitiesOwner(businessId, req?.user);
    return this.store.patchState(
      businessId,
      {
        cadenceRules: dto.cadenceRules,
        cadenceRecords: dto.cadenceRecords,
      },
      'reusable_capabilities.save_cadence',
    );
  }

  @Put('credentials')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  async saveCredentials(
    @Param('businessId') businessId: string,
    @Body() dto: SaveCredentialsDto,
    @Req() req: { user?: OwnerActor },
  ) {
    await this.assertCapabilitiesOwner(businessId, req?.user);
    return this.store.patchState(
      businessId,
      {
        staffCredentials: dto.staffCredentials,
        ...(dto.commissionDefaults ? { commissionDefaults: dto.commissionDefaults } : {}),
      },
      'reusable_capabilities.save_credentials',
    );
  }

  @Put('billing-rules')
  @RequireModuleScope('revenue', 'write')
  @RateLimit(30, 60_000)
  async saveBillingRules(
    @Param('businessId') businessId: string,
    @Body() dto: SaveBillingRulesDto,
    @Req() req: { user?: OwnerActor },
  ) {
    await this.assertCapabilitiesOwner(businessId, req?.user);
    return this.store.patchState(
      businessId,
      {
        splitPayerRules: dto.splitPayerRules,
        ...(dto.commissionDefaults ? { commissionDefaults: dto.commissionDefaults } : {}),
      },
      'reusable_capabilities.save_billing_rules',
    );
  }

  @Put('association')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  async saveAssociation(
    @Param('businessId') businessId: string,
    @Body() dto: SaveAssociationDto,
    @Req() req: { user?: OwnerActor },
  ) {
    await this.assertCapabilitiesOwner(businessId, req?.user);
    return this.store.patchState(
      businessId,
      {
        associationMembers: dto.associationMembers,
        ...(dto.continuingEdRecords ? { continuingEdRecords: dto.continuingEdRecords } : {}),
      },
      'reusable_capabilities.save_association',
    );
  }

  @Put('assets')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  async saveSiteAssets(
    @Param('businessId') businessId: string,
    @Body() dto: SaveSiteAssetsDto,
    @Req() req: { user?: OwnerActor },
  ) {
    await this.assertCapabilitiesOwner(businessId, req?.user);
    return this.store.patchState(
      businessId,
      { siteAssets: dto.siteAssets },
      'reusable_capabilities.save_site_assets',
    );
  }

  @Get('custom-order-schemas')
  @RequireModuleScope('operations', 'read')
  listCustomOrderSchemas() {
    return {
      schemas: listCustomOrderSchemas(),
      llmCalls: 0,
    };
  }

  @Post('validate-custom-order')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  validateCustomOrder(@Body() dto: ValidateCustomOrderDto) {
    const schema = dto.customSchema ?? (dto.schemaId ? getCustomOrderSchema(dto.schemaId) : null);
    if (!schema) {
      throw new BadRequestException(
        `Unknown custom order schema "${dto.schemaId ?? ''}". Provide a registered schemaId or customSchema.`,
      );
    }
    if (!dto.customSchema && schema.schemaId === 'custom_acoustic_device') {
      const ite = validateIteSupplierOrderForm(dto.payload ?? {});
      return {
        schemaId: schema.schemaId,
        title: schema.title,
        complete: ite.complete,
        readyForSubmission: ite.readyForSupplierSubmission,
        missingFields: ite.missingFields,
        missingApprovals: ite.missingApprovals,
        phiViolations: ite.phiViolations,
        llmCalls: ite.llmCalls,
      };
    }
    return validateCustomOrder(schema, dto.payload ?? {});
  }

  @Post('governance/extract-decisions')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  extractGovernanceDecisions(
    @Param('businessId') businessId: string,
    @Body() dto: ExtractDecisionsDto,
  ) {
    return extractDecisionsAndRuleProposals({
      businessId,
      threadId: dto.threadId,
      messages: dto.messages,
      startingRuleVersion: dto.startingRuleVersion,
    });
  }

  @Post('governance/evaluate-contract-risk')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  evaluateGovernanceContractRisk(@Body() dto: EvaluateContractRiskDto) {
    return evaluateContractRisk({
      contractId: dto.contractId,
      clauses: dto.clauses,
    });
  }
}
