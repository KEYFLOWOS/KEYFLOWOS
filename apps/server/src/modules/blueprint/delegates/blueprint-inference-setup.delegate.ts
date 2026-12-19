import { Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { isPopulated, readObject } from '../../business-genome/key-genome/key-genome.service';
import { BlueprintBrand, BlueprintComplianceProfile, BlueprintConstraints, BlueprintConversionAssumptions, BlueprintCustomerModel, BlueprintData, BlueprintDocumentProfile, BlueprintExecutionRoadmap, BlueprintFinancials, BlueprintFollowUpStep, BlueprintFounderProfile, BlueprintGoals, BlueprintIdentity, BlueprintIntelligence, BlueprintLegalProfile, BlueprintMarketProfile, BlueprintMarketingChannel, BlueprintMarketingSystem, BlueprintOffer, BlueprintOfferArchitecture, BlueprintOwner, BlueprintOperatingModel, BlueprintOperationsSystem, BlueprintOwnershipProfile, BlueprintPatch, BlueprintPipelineStage, BlueprintProjectionProfile, BlueprintRegistrationProfile, BlueprintRiskItem, BlueprintRiskProfile, BlueprintSalesChannel, BlueprintSalesSystem, BlueprintSectionKey, BlueprintTaxProfile, BlueprintWorkflowStep, ComplianceItem, RecommendedSetupStep, SetupStep } from '../blueprint.types';
import { normalizeRecommendedEntityType } from '../entity-type.helpers';
import { SCHEMA_VERSION, SECTION_KEYS, COMPLETENESS_FIELDS, type PrismaTx } from '../blueprint.service';

export interface BlueprintInferenceSetupHost {
  updateBlueprint(businessId: string, patch: BlueprintPatch, tx?: PrismaTx): Promise<BlueprintData>;
  readonly prisma: PrismaService;
  getBlueprint(businessId: string, tx?: PrismaTx): Promise<BlueprintData>;
  readonly logger: Logger;
  calculateCompleteness(sections: Record<BlueprintSectionKey, Record<string, unknown>>): number;
  calculateConfidenceScores(sections: Record<BlueprintSectionKey, Record<string, unknown>>): Record<string, number>;
}

export class BlueprintInferenceSetupDelegate {
  constructor(private readonly host: BlueprintInferenceSetupHost) {}

  /**
   * Map onboarding-concierge answers into the relevant blueprint sections.
   * Called from the onboarding flow whenever a step is submitted.
   */
  async inferFromOnboarding(
    businessId: string,
    answers: Record<string, unknown>,
    tx?: PrismaTx,
  ): Promise<BlueprintData> {
    const patch: BlueprintPatch = {};

    // Support nested keys like legalProfile.hasPhysicalLocation by splitting on '.'
    for (const [key, value] of Object.entries(answers)) {
      if (!key.includes('.') || value === undefined || value === null) continue;
      const [section, ...rest] = key.split('.');
      if (!SECTION_KEYS.includes(section as BlueprintSectionKey)) continue;
      const field = rest.join('.');
      if (!field) continue;
      (patch as Record<string, Record<string, unknown>>)[section] =
        (patch as Record<string, Record<string, unknown>>)[section] || {};
      (patch as Record<string, Record<string, unknown>>)[section][field] = value;
    }

    const identity: Partial<BlueprintIdentity> = (patch.identity as any) || {};
    if (typeof answers.businessName === 'string') identity.name = answers.businessName;
    if (typeof answers.businessIntent === 'string') identity.oneLiner = answers.businessIntent;
    if (typeof answers.archetype === 'string') identity.archetype = answers.archetype;
    if (typeof answers.industry === 'string') identity.industry = answers.industry;
    if (typeof answers.tagline === 'string') identity.tagline = answers.tagline;
    if (typeof answers.country === 'string') identity.country = answers.country;
    if (Object.keys(identity).length) patch.identity = identity;

    const operating: Partial<BlueprintOperatingModel> = (patch.operatingModel as any) || {};
    if (typeof answers.revenueModel === 'string') operating.revenueModel = answers.revenueModel;
    if (typeof answers.deliveryMode === 'string') operating.deliveryMode = answers.deliveryMode;
    if (typeof answers.serviceArea === 'string') operating.serviceArea = answers.serviceArea;
    if (typeof answers.teamSize === 'string') operating.teamSize = answers.teamSize;
    if (Array.isArray(answers.channels)) {
      operating.channels = answers.channels.filter((c): c is string => typeof c === 'string');
    }
    if (Object.keys(operating).length) patch.operatingModel = operating;

    const constraints: Partial<BlueprintConstraints> = (patch.constraints as any) || {};
    if (typeof answers.budgetRange === 'string') constraints.budgetRange = answers.budgetRange;
    if (typeof answers.timeCommitment === 'string') constraints.timeCommitment = answers.timeCommitment;
    if (typeof answers.riskTolerance === 'string') constraints.riskTolerance = answers.riskTolerance;
    if (Object.keys(constraints).length) patch.constraints = constraints;

    const goals: Partial<BlueprintGoals> = (patch.goals as any) || {};
    if (typeof answers.northStar === 'string') goals.northStar = answers.northStar;
    if (Array.isArray(answers.ninetyDayGoals)) {
      goals.ninetyDayGoals = answers.ninetyDayGoals.filter((g): g is string => typeof g === 'string');
    }
    if (Array.isArray(answers.twelveMonthGoals)) {
      goals.twelveMonthGoals = answers.twelveMonthGoals.filter((g): g is string => typeof g === 'string');
    }
    if (Object.keys(goals).length) patch.goals = goals;

    const brand: Partial<BlueprintBrand> = (patch.brand as any) || {};
    if (typeof answers.brandVoice === 'string') brand.voice = answers.brandVoice;
    if (typeof answers.brandTone === 'string') brand.tone = answers.brandTone;
    if (typeof answers.primaryColor === 'string') brand.primaryColor = answers.primaryColor;
    if (typeof answers.secondaryColor === 'string') brand.secondaryColor = answers.secondaryColor;
    if (typeof answers.logoUrl === 'string') brand.logoUrl = answers.logoUrl;
    if (Array.isArray(answers.valueProps)) {
      brand.valueProps = answers.valueProps.filter((v): v is string => typeof v === 'string');
    }
    if (Object.keys(brand).length) patch.brand = brand;

    const customer: Partial<BlueprintCustomerModel> = (patch.customerModel as any) || {};
    if (typeof answers.idealCustomer === 'string') customer.idealCustomer = answers.idealCustomer;
    if (typeof answers.targetCustomer === 'string') customer.idealCustomer = answers.targetCustomer;
    if (Array.isArray(answers.segments)) {
      customer.segments = answers.segments.filter((s): s is string => typeof s === 'string');
    }
    if (Array.isArray(answers.painPoints)) {
      customer.painPoints = answers.painPoints.filter((s): s is string => typeof s === 'string');
    }
    if (Array.isArray(answers.jobsToBeDone)) {
      customer.jobsToBeDone = answers.jobsToBeDone.filter((s): s is string => typeof s === 'string');
    }
    if (Object.keys(customer).length) patch.customerModel = customer;

    const financials: Partial<BlueprintFinancials> = (patch.financials as any) || {};
    if (typeof answers.currency === 'string') financials.currency = answers.currency;
    if (typeof answers.pricingModel === 'string') financials.pricingModel = answers.pricingModel;
    if (typeof answers.avgTicket === 'number') financials.avgTicket = answers.avgTicket;
    if (typeof answers.monthlyTarget === 'number') financials.monthlyTarget = answers.monthlyTarget;
    if (Object.keys(financials).length) patch.financials = financials;

    // Genesis section mappings
    const founderProfile: Partial<BlueprintFounderProfile> = (patch.founderProfile as any) || {};
    if (typeof answers.founderName === 'string') founderProfile.founderName = answers.founderName;
    if (typeof answers.background === 'string') founderProfile.background = answers.background;
    if (Array.isArray(answers.skills)) {
      founderProfile.skills = answers.skills.filter((s): s is string => typeof s === 'string');
    }
    if (Array.isArray(answers.weaknesses)) {
      founderProfile.weaknesses = answers.weaknesses.filter((s): s is string => typeof s === 'string');
    }
    if (typeof answers.riskTolerance === 'string') founderProfile.riskTolerance = answers.riskTolerance;
    if (typeof answers.weeklyAvailabilityHours === 'number') {
      founderProfile.weeklyAvailabilityHours = answers.weeklyAvailabilityHours;
    }
    if (typeof answers.visionStatement === 'string') founderProfile.visionStatement = answers.visionStatement;
    if (Object.keys(founderProfile).length) patch.founderProfile = founderProfile;

    const legalProfile: Partial<BlueprintLegalProfile> = (patch.legalProfile as any) || {};
    if (typeof answers.hasPhysicalLocation === 'boolean') {
      legalProfile.hasPhysicalLocation = answers.hasPhysicalLocation;
    }
    if (typeof answers.hasRegulatedActivity === 'boolean') {
      legalProfile.regulatedIndustry = answers.hasRegulatedActivity;
    }
    if (typeof answers.regulatedIndustry === 'boolean') {
      legalProfile.regulatedIndustry = answers.regulatedIndustry;
    }
    const rawEntityType =
      answers.recommendedEntityType ??
      answers.entityType ??
      answers.legalStructurePreference;
    if (typeof rawEntityType === 'string') {
      legalProfile.recommendedEntityType = normalizeRecommendedEntityType(rawEntityType);
    }
    if (typeof answers.entityTypeReason === 'string') {
      legalProfile.entityTypeReason = answers.entityTypeReason;
    }
    if (typeof answers.disclaimerAcceptedAt === 'string') {
      legalProfile.disclaimerAcceptedAt = answers.disclaimerAcceptedAt;
    }
    if (Array.isArray(answers.regulatedIndustryNotes)) {
      legalProfile.regulatedIndustryNotes = answers.regulatedIndustryNotes.filter(
        (n): n is string => typeof n === 'string',
      );
    }
    if (Object.keys(legalProfile).length) patch.legalProfile = legalProfile;

    const registrationProfile: Partial<BlueprintRegistrationProfile> =
      (patch.registrationProfile as any) || {};
    if (typeof answers.registrationStatus === 'string') {
      registrationProfile.businessNameStatus = answers.registrationStatus;
    }
    if (typeof answers.hasEmployees === 'boolean') {
      registrationProfile.hasEmployees = answers.hasEmployees;
      registrationProfile.nisEmployerStatus = answers.hasEmployees ? 'NOT_STARTED' : 'NOT_NEEDED';
    }
    if (typeof answers.estimatedAnnualRevenue === 'number') {
      registrationProfile.vatStatus = answers.estimatedAnnualRevenue > 500000 ? 'REQUIRED' : 'NOT_REQUIRED';
    }
    if (Object.keys(registrationProfile).length) patch.registrationProfile = registrationProfile;

    const taxProfile: Partial<BlueprintTaxProfile> = (patch.taxProfile as any) || {};
    if (typeof answers.country === 'string') taxProfile.country = answers.country;
    if (typeof answers.estimatedAnnualRevenue === 'number') {
      taxProfile.estimatedAnnualRevenue = answers.estimatedAnnualRevenue;
    }
    if (typeof answers.payrollExpected === 'boolean') taxProfile.payrollExpected = answers.payrollExpected;
    if (typeof answers.contractorPaymentsExpected === 'boolean') {
      taxProfile.contractorPaymentsExpected = answers.contractorPaymentsExpected;
    }
    if (Object.keys(taxProfile).length) patch.taxProfile = taxProfile;

    const ownershipProfile: Partial<BlueprintOwnershipProfile> = (patch.ownershipProfile as any) || {};
    if (typeof answers.hasPartners === 'boolean') ownershipProfile.hasPartners = answers.hasPartners;
    if (Array.isArray(answers.owners)) ownershipProfile.owners = answers.owners as BlueprintOwner[];
    if (Object.keys(ownershipProfile).length) patch.ownershipProfile = ownershipProfile;

    const marketProfile: Partial<BlueprintMarketProfile> = (patch.marketProfile as any) || {};
    if (typeof answers.targetGeography === 'string') marketProfile.targetGeography = answers.targetGeography;
    if (typeof answers.marketCategory === 'string') marketProfile.marketCategory = answers.marketCategory;
    if (typeof answers.marketStage === 'string') marketProfile.marketStage = answers.marketStage;
    if (Array.isArray(answers.trends)) {
      marketProfile.trends = answers.trends.filter((s): s is string => typeof s === 'string');
    }
    if (Array.isArray(answers.barriersToEntry)) {
      marketProfile.barriersToEntry = answers.barriersToEntry.filter(
        (s): s is string => typeof s === 'string',
      );
    }
    if (Array.isArray(answers.demandSignals)) {
      marketProfile.demandSignals = answers.demandSignals.filter(
        (s): s is string => typeof s === 'string',
      );
    }
    if (Object.keys(marketProfile).length) patch.marketProfile = marketProfile;

    const offerArchitecture: Partial<BlueprintOfferArchitecture> = (patch.offerArchitecture as any) || {};
    if (answers.coreOffer && typeof answers.coreOffer === 'object') {
      offerArchitecture.coreOffer = answers.coreOffer as BlueprintOffer;
    }
    if (Array.isArray(answers.offerLadder)) {
      offerArchitecture.offerLadder = answers.offerLadder as BlueprintOffer[];
    }
    if (Array.isArray(answers.pricingTiers)) {
      offerArchitecture.pricingTiers = answers.pricingTiers as BlueprintOffer[];
    }
    if (Array.isArray(answers.upsells)) {
      offerArchitecture.upsells = answers.upsells as BlueprintOffer[];
    }
    if (Array.isArray(answers.recurringRevenueOpportunities)) {
      offerArchitecture.recurringRevenueOpportunities =
        answers.recurringRevenueOpportunities.filter((s): s is string => typeof s === 'string');
    }
    if (Object.keys(offerArchitecture).length) patch.offerArchitecture = offerArchitecture;

    const salesSystem: Partial<BlueprintSalesSystem> = (patch.salesSystem as any) || {};
    if (Array.isArray(answers.salesChannels)) {
      salesSystem.salesChannels = answers.salesChannels.map((c) => {
        if (typeof c === 'string') return { channel: c, priority: 'MEDIUM' as const };
        return c as BlueprintSalesChannel;
      });
    }
    if (Array.isArray(answers.pipelineStages)) {
      salesSystem.pipelineStages = answers.pipelineStages as BlueprintPipelineStage[];
    }
    if (Array.isArray(answers.leadSources)) {
      salesSystem.leadSources = answers.leadSources.filter((s): s is string => typeof s === 'string');
    }
    if (answers.conversionAssumptions && typeof answers.conversionAssumptions === 'object') {
      salesSystem.conversionAssumptions = answers.conversionAssumptions as BlueprintConversionAssumptions;
    }
    if (Array.isArray(answers.followUpCadence)) {
      salesSystem.followUpCadence = answers.followUpCadence as BlueprintFollowUpStep[];
    }
    if (Object.keys(salesSystem).length) patch.salesSystem = salesSystem;

    const marketingSystem: Partial<BlueprintMarketingSystem> = (patch.marketingSystem as any) || {};
    if (Array.isArray(answers.channels)) {
      marketingSystem.channels = answers.channels.map((c) => {
        if (typeof c === 'string') return { channel: c, priority: 'MEDIUM' as const };
        return c as BlueprintMarketingChannel;
      });
    }
    if (Array.isArray(answers.contentPillars)) {
      marketingSystem.contentPillars = answers.contentPillars.filter(
        (s): s is string => typeof s === 'string',
      );
    }
    if (Array.isArray(answers.campaignIdeas)) {
      marketingSystem.campaignIdeas = answers.campaignIdeas.filter(
        (s): s is string => typeof s === 'string',
      );
    }
    if (typeof answers.brandNarrative === 'string') {
      marketingSystem.brandNarrative = answers.brandNarrative;
    }
    if (Array.isArray(answers.launchPlan)) {
      marketingSystem.launchPlan = answers.launchPlan.filter((s): s is string => typeof s === 'string');
    }
    if (Object.keys(marketingSystem).length) patch.marketingSystem = marketingSystem;

    const operationsSystem: Partial<BlueprintOperationsSystem> = (patch.operationsSystem as any) || {};
    if (Array.isArray(answers.coreWorkflows)) {
      operationsSystem.coreWorkflows = answers.coreWorkflows as BlueprintWorkflowStep[];
    }
    if (Array.isArray(answers.dailyChecklist)) {
      operationsSystem.dailyChecklist = answers.dailyChecklist.filter(
        (s): s is string => typeof s === 'string',
      );
    }
    if (Array.isArray(answers.weeklyChecklist)) {
      operationsSystem.weeklyChecklist = answers.weeklyChecklist.filter(
        (s): s is string => typeof s === 'string',
      );
    }
    if (Array.isArray(answers.fulfillmentProcess)) {
      operationsSystem.fulfillmentProcess = answers.fulfillmentProcess as BlueprintWorkflowStep[];
    }
    if (Array.isArray(answers.customerSupportProcess)) {
      operationsSystem.customerSupportProcess = answers.customerSupportProcess as BlueprintWorkflowStep[];
    }
    if (Array.isArray(answers.vendorProcess)) {
      operationsSystem.vendorProcess = answers.vendorProcess as BlueprintWorkflowStep[];
    }
    if (Object.keys(operationsSystem).length) patch.operationsSystem = operationsSystem;

    const projectionProfile: Partial<BlueprintProjectionProfile> = (patch.projectionProfile as any) || {};
    if (typeof answers.startupCapital === 'number') projectionProfile.startupCapital = answers.startupCapital;
    if (typeof answers.startupCosts === 'number') projectionProfile.startupCosts = answers.startupCosts;
    if (typeof answers.monthlyFixedCosts === 'number') {
      projectionProfile.monthlyFixedCosts = answers.monthlyFixedCosts;
    }
    if (typeof answers.variableCostPercent === 'number') {
      projectionProfile.variableCostPercent = answers.variableCostPercent;
    }
    if (typeof answers.expectedMonthlyUnits === 'number') {
      projectionProfile.expectedMonthlyUnits = answers.expectedMonthlyUnits;
    }
    if (typeof answers.conservativeMonthlyUnits === 'number') {
      projectionProfile.conservativeMonthlyUnits = answers.conservativeMonthlyUnits;
    }
    if (typeof answers.aggressiveMonthlyUnits === 'number') {
      projectionProfile.aggressiveMonthlyUnits = answers.aggressiveMonthlyUnits;
    }
    if (Object.keys(projectionProfile).length) patch.projectionProfile = projectionProfile;

    const riskProfile: Partial<BlueprintRiskProfile> = (patch.riskProfile as any) || {};
    if (Array.isArray(answers.financialRisks)) {
      riskProfile.financialRisks = answers.financialRisks as BlueprintRiskItem[];
    }
    if (Array.isArray(answers.legalRisks)) {
      riskProfile.legalRisks = answers.legalRisks as BlueprintRiskItem[];
    }
    if (Array.isArray(answers.marketRisks)) {
      riskProfile.marketRisks = answers.marketRisks as BlueprintRiskItem[];
    }
    if (Array.isArray(answers.operationalRisks)) {
      riskProfile.operationalRisks = answers.operationalRisks as BlueprintRiskItem[];
    }
    if (Array.isArray(answers.founderRisks)) {
      riskProfile.founderRisks = answers.founderRisks as BlueprintRiskItem[];
    }
    if (Array.isArray(answers.mitigationPlan)) {
      riskProfile.mitigationPlan = answers.mitigationPlan.filter((s): s is string => typeof s === 'string');
    }
    if (Object.keys(riskProfile).length) patch.riskProfile = riskProfile;

    const complianceProfile: Partial<BlueprintComplianceProfile> = (patch.complianceProfile as any) || {};
    if (Array.isArray(answers.complianceItems)) {
      complianceProfile.complianceItems = answers.complianceItems as ComplianceItem[];
    }
    if (typeof answers.complianceScore === 'number') {
      complianceProfile.complianceScore = answers.complianceScore;
    }
    if (Object.keys(complianceProfile).length) patch.complianceProfile = complianceProfile;

    const executionRoadmap: Partial<BlueprintExecutionRoadmap> = (patch.executionRoadmap as any) || {};
    if (Array.isArray(answers.today)) {
      executionRoadmap.today = answers.today.filter((s): s is string => typeof s === 'string');
    }
    if (Array.isArray(answers.sevenDayPlan)) {
      executionRoadmap.sevenDayPlan = answers.sevenDayPlan.filter((s): s is string => typeof s === 'string');
    }
    if (Array.isArray(answers.thirtyDayPlan)) {
      executionRoadmap.thirtyDayPlan = answers.thirtyDayPlan.filter((s): s is string => typeof s === 'string');
    }
    if (Array.isArray(answers.ninetyDayPlan)) {
      executionRoadmap.ninetyDayPlan = answers.ninetyDayPlan.filter(
        (s): s is string => typeof s === 'string',
      );
    }
    if (Array.isArray(answers.twelveMonthMilestones)) {
      executionRoadmap.twelveMonthMilestones = answers.twelveMonthMilestones.filter(
        (s): s is string => typeof s === 'string',
      );
    }
    if (Object.keys(executionRoadmap).length) patch.executionRoadmap = executionRoadmap;

    return this.host.updateBlueprint(businessId, patch, tx);
  }

  /**
   * Infer blueprint signals from business events and data patterns.
   */
  async inferFromEvents(businessId: string): Promise<BlueprintData> {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);

    const [
      productCategories,
      monthlyRevenue,
      bookingCount,
      cancelledBookingCount,
      projectCount,
      quoteTotal,
      quoteAccepted,
      ecommerceOrders,
      walkInCount,
      retainerInvoices,
      topChannels,
      activityCount,
      monthlyExpenses,
      bookingsByDay,
      campaignMetrics,
    ] = await Promise.all([
      this.host.prisma.client.product.groupBy({
        by: ['category'],
        where: { businessId, deletedAt: null, category: { not: null } } as unknown as Prisma.ProductWhereInput,
        _count: { _all: true },
        orderBy: { _count: { category: 'desc' } },
        take: 3,
      }) as Promise<Array<{ category: string | null }>>,
      this.host.prisma.client.invoice
        .aggregate({
          where: { businessId, deletedAt: null, status: 'PAID', paidAt: { gte: thirtyDaysAgo } },
          _sum: { total: true },
        })
        .catch(() => null),
      this.host.prisma.client.booking.count({ where: { businessId, deletedAt: null } }),
      this.host.prisma.client.booking.count({ where: { businessId, deletedAt: null, status: 'CANCELLED' } }),
      this.host.prisma.client.project.count({ where: { businessId, deletedAt: null } }),
      this.host.prisma.client.quote.count({ where: { businessId, deletedAt: null, status: { in: ['SENT', 'ACCEPTED', 'REJECTED'] } } }).catch(() => 0),
      this.host.prisma.client.quote.count({ where: { businessId, deletedAt: null, status: 'ACCEPTED' } }).catch(() => 0),
      this.host.prisma.client.invoice.count({
        where: { businessId, deletedAt: null },
      }).catch(() => 0),
      Promise.resolve(0),
      this.host.prisma.client.invoice.count({
        where: { businessId, deletedAt: null, status: 'PAID', recurringInvoiceId: { not: null } },
      }).catch(() => 0),
      this.host.prisma.client.activity.groupBy({
        by: ['module'],
        where: { businessId, occurredAt: { gte: thirtyDaysAgo } },
        _count: { _all: true },
        orderBy: { _count: { module: 'desc' } },
        take: 3,
      }).catch(() => [] as any),
      this.host.prisma.client.activity.count({
        where: { businessId, occurredAt: { gte: thirtyDaysAgo } },
      }).catch(() => 0),
      this.host.prisma.client.expense.aggregate({
        where: { businessId, deletedAt: null, date: { gte: thirtyDaysAgo } },
        _sum: { amount: true },
      }).catch(() => null),
      this.host.prisma.client.booking.findMany({
        where: { businessId, deletedAt: null, startTime: { gte: ninetyDaysAgo } },
        select: { startTime: true },
      }).catch(() => []),
      this.host.prisma.client.emailCampaign.aggregate({
        where: { businessId, deletedAt: null, status: 'SENT' },
        _sum: { openCount: true, clickCount: true, totalRecipients: true },
      }).catch(() => null),
    ]);

    const noShowRate = bookingCount > 0 ? Math.round((cancelledBookingCount / bookingCount) * 1000) / 10 : 0;
    const quoteConversionRate = quoteTotal > 0 ? Math.round((quoteAccepted / quoteTotal) * 1000) / 10 : 0;
    const expenseRatio = (monthlyRevenue?._sum?.total && monthlyExpenses?._sum?.amount)
      ? Math.round((Number(monthlyExpenses._sum.amount) / Number(monthlyRevenue._sum.total)) * 1000) / 10
      : 0;

    // Seasonal pattern: count bookings by day of week
    const dayCounts = [0, 0, 0, 0, 0, 0, 0];
    for (const b of bookingsByDay as Array<{ startTime: Date }>) {
      dayCounts[new Date(b.startTime).getDay()]++;
    }
    const peakDayIndex = dayCounts.indexOf(Math.max(...dayCounts));
    const peakDayLabel = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][peakDayIndex] ?? 'Unknown';
    const seasonalPattern = peakDayLabel;

    const campaignOpenRate = campaignMetrics?._sum?.totalRecipients
      ? Math.round((Number(campaignMetrics._sum.openCount) / Number(campaignMetrics._sum.totalRecipients)) * 1000) / 10
      : 0;
    const campaignClickRate = campaignMetrics?._sum?.totalRecipients
      ? Math.round((Number(campaignMetrics._sum.clickCount) / Number(campaignMetrics._sum.totalRecipients)) * 1000) / 10
      : 0;

    const intelligence: Partial<BlueprintIntelligence> = {
      topProductCategories: productCategories
        .map((p) => p.category)
        .filter((c): c is string => typeof c === 'string'),
      topChannels: (topChannels as any[])
        ?.map((c: any) => c.module)
        ?.filter((m: string) => typeof m === 'string') ?? [],
      recentMomentumScore: monthlyRevenue?._sum?.total
        ? Math.min(100, Math.round(Number(monthlyRevenue._sum.total) / 100))
        : activityCount > 0 ? Math.min(100, Math.round(activityCount * 2)) : 0,
      quoteConversionRate,
      noShowRate,
      expenseRatio,
      seasonalPattern,
      campaignOpenRate,
      campaignClickRate,
      inferredAt: new Date().toISOString(),
    };

    // Infer workflow model from data patterns
    const workflowModel: Partial<any> = {};
    if (bookingCount > 0) workflowModel.appointmentBooking = true;
    if (projectCount > 0) workflowModel.projectManagement = true;
    if (retainerInvoices > 0) workflowModel.retainerCycle = true;
    if (walkInCount > 0) workflowModel.walkInQueue = true;
    if (ecommerceOrders > 0) workflowModel.ecommerceFulfillment = true;
    if (quoteTotal > 0) workflowModel.quoteDrivenSales = true;
    if (noShowRate > 15) workflowModel.highNoShowRate = true;
    if (seasonalPattern && dayCounts.some((c) => c > 0)) workflowModel.seasonalBusiness = true;
    if (bookingCount === 0 && projectCount === 0 && ecommerceOrders === 0) {
      workflowModel.customInquiryFlow = true;
    }

    return this.host.updateBlueprint(businessId, { intelligence, workflowModel: workflowModel as any });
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
    try {
      const bp = await this.host.getBlueprint(businessId);
      const summaryParts: string[] = [];
      if (bp.identity.name) summaryParts.push(bp.identity.name);
      if (bp.identity.archetype) summaryParts.push(`(${bp.identity.archetype})`);
      if (bp.identity.oneLiner) summaryParts.push(`— ${bp.identity.oneLiner}`);
      if (bp.operatingModel.revenueModel) summaryParts.push(`revenue: ${bp.operatingModel.revenueModel}`);
      if (bp.goals.northStar) summaryParts.push(`north star: ${bp.goals.northStar}`);

      return {
        completeness: bp.completeness,
        readinessScore: bp.readinessScore,
        summary: summaryParts.join(' ').trim() || 'Blueprint is empty — recommendations will be generic.',
        identity: bp.identity,
        operatingModel: bp.operatingModel,
        goals: bp.goals,
        constraints: bp.constraints,
        brand: bp.brand,
        customerModel: bp.customerModel,
        financials: bp.financials,
        founderProfile: bp.founderProfile,
        legalProfile: bp.legalProfile,
        registrationProfile: bp.registrationProfile,
        taxProfile: bp.taxProfile,
        ownershipProfile: bp.ownershipProfile,
        marketProfile: bp.marketProfile,
        offerArchitecture: bp.offerArchitecture,
        salesSystem: bp.salesSystem,
        marketingSystem: bp.marketingSystem,
        operationsSystem: bp.operationsSystem,
        projectionProfile: bp.projectionProfile,
        riskProfile: bp.riskProfile,
        complianceProfile: bp.complianceProfile,
        executionRoadmap: bp.executionRoadmap,
        documentProfile: bp.documentProfile,
      };
    } catch (err: any) {
      this.host.logger.debug(`getBlueprintContext failed for ${businessId}: ${(err as Error).message}`);
      return null;
    }
  }

  /**
   * Suggest the next sections to fill, ordered by impact-on-completeness.
   * Used by the Cockpit widget and the blueprint page itself.
   */
  async getRecommendedSetupSteps(businessId: string): Promise<RecommendedSetupStep[]> {
    const bp = await this.host.getBlueprint(businessId);
    const steps: RecommendedSetupStep[] = [];

    const SECTION_LABELS: Record<BlueprintSectionKey, { title: string; reason: string }> = {
      identity: {
        title: 'Tell us who you are',
        reason: 'KEY needs your name, archetype, and one-liner to ground every recommendation.',
      },
      operatingModel: {
        title: 'Describe how you operate',
        reason: 'Revenue model, delivery mode, and channels shape every playbook we suggest.',
      },
      goals: {
        title: 'Set your north star and 90-day goals',
        reason: 'Without goals, the AI cannot prioritise tasks or measure progress.',
      },
      constraints: {
        title: 'Share your budget, time, and risk constraints',
        reason: 'Lets KEY recommend tactics that actually fit your week and wallet.',
      },
      brand: {
        title: 'Define your brand voice',
        reason: 'Generated content (emails, posts, quotes) will sound like you, not a template.',
      },
      customerModel: {
        title: 'Sketch your ideal customer',
        reason: 'Storefront copy, lead scoring, and outreach all reference this segment.',
      },
      financials: {
        title: 'Set pricing and revenue targets',
        reason: 'Required for forecasting, profitability advice, and quote generation.',
      },
      intelligence: {
        title: 'Connect data sources',
        reason: 'Inferred signals come from events; the more we see, the smarter KEY gets.',
      },
      workflowModel: {
        title: 'Define your workflow model',
        reason: 'Appointment, project, retainer, or ecommerce — KEY needs to know how you deliver.',
      },
      aiPreferences: {
        title: 'Set your AI preferences',
        reason: 'Autonomy level, tone, and notifications let KEY work the way you want.',
      },
      founderProfile: {
        title: 'Document the founder profile',
        reason: 'Background, availability, and skills determine what KEY can safely automate.',
      },
      legalProfile: {
        title: 'Clarify legal structure',
        reason: 'Entity type and jurisdiction shape compliance and contract recommendations.',
      },
      registrationProfile: {
        title: 'Track business registrations',
        reason: 'Licences, tax IDs, and bank accounts must be in place before trading.',
      },
      taxProfile: {
        title: 'Set up the tax profile',
        reason: 'Payroll, VAT, and contractor expectations drive finance workflows.',
      },
      ownershipProfile: {
        title: 'Confirm ownership structure',
        reason: 'Partners and shareholder agreements affect authority and risk routing.',
      },
      marketProfile: {
        title: 'Map the market opportunity',
        reason: 'Trends, barriers, and demand signals focus go-to-market planning.',
      },
      offerArchitecture: {
        title: 'Design your offer architecture',
        reason: 'Core offer, tiers, and upsells determine pricing and revenue playbooks.',
      },
      salesSystem: {
        title: 'Build the sales system',
        reason: 'Channels, pipeline stages, and cadence turn leads into customers.',
      },
      marketingSystem: {
        title: 'Build the marketing system',
        reason: 'Channels, content pillars, and launch plan generate repeatable reach.',
      },
      operationsSystem: {
        title: 'Document operating workflows',
        reason: 'Daily, weekly, and fulfilment processes keep delivery predictable.',
      },
      projectionProfile: {
        title: 'Create financial projections',
        reason: 'Runway, break-even, and month-by-month forecasts guide capital decisions.',
      },
      riskProfile: {
        title: 'Review business risks',
        reason: 'Financial, legal, market, and operational risks need mitigation plans.',
      },
      complianceProfile: {
        title: 'Track compliance obligations',
        reason: 'Licences, filings, and regulator deadlines keep the business legal.',
      },
      executionRoadmap: {
        title: 'Plan the execution roadmap',
        reason: '7-day, 30-day, 90-day, and 12-month milestones turn strategy into action.',
      },
      documentProfile: {
        title: 'Generate your legal document pack',
        reason: 'The document pack creates the core legal, privacy, and HR documents for your business.',
      },
    };

    for (const key of SECTION_KEYS) {
      const fields = COMPLETENESS_FIELDS[key];
      const section = (bp[key] as unknown as Record<string, unknown>) || {};
      const filled = fields.filter((f) => isPopulated(section[f])).length;
      if (filled < Math.ceil(fields.length / 2)) {
        steps.push({
          id: key,
          section: key,
          title: SECTION_LABELS[key].title,
          reason: SECTION_LABELS[key].reason,
          href: `/app/blueprint#${key}`,
        });
      }
    }

    return steps;
  }

  /**
   * Return a flat checklist of all blueprint sections with done status.
   * Used by the Cockpit widget to show progress at a glance.
   */
  async getSetupSteps(businessId: string): Promise<SetupStep[]> {
    const bp = await this.host.getBlueprint(businessId);

    const SECTION_LABELS: Record<BlueprintSectionKey, string> = {
      identity: 'Identity',
      operatingModel: 'Operating Model',
      goals: 'Goals',
      constraints: 'Constraints',
      brand: 'Brand',
      customerModel: 'Customer Model',
      financials: 'Financials',
      intelligence: 'Intelligence',
      workflowModel: 'Workflow Model',
      aiPreferences: 'AI Preferences',
      founderProfile: 'Founder Profile',
      legalProfile: 'Legal Profile',
      registrationProfile: 'Registration Profile',
      taxProfile: 'Tax Profile',
      ownershipProfile: 'Ownership Profile',
      marketProfile: 'Market Profile',
      offerArchitecture: 'Offer Architecture',
      salesSystem: 'Sales System',
      marketingSystem: 'Marketing System',
      operationsSystem: 'Operations System',
      projectionProfile: 'Projection Profile',
      riskProfile: 'Risk Profile',
      complianceProfile: 'Compliance Profile',
      executionRoadmap: 'Execution Roadmap',
      documentProfile: 'Legal Document Pack',
    };

    return SECTION_KEYS.map((key) => {
      const fields = COMPLETENESS_FIELDS[key];
      const section = (bp[key] as unknown as Record<string, unknown>) || {};
      const filled = fields.filter((f) => isPopulated(section[f])).length;
      return {
        id: key,
        label: SECTION_LABELS[key],
        done: filled >= Math.ceil(fields.length / 2),
      };
    });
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
    const client = tx ?? this.host.prisma.client;
    const business = await client.business.findUnique({
      where: { id: businessId },
    });
    if (!business) {
      throw new NotFoundException(`Business ${businessId} not found`);
    }

    const meta = readObject(business.metaData);

    const identity: BlueprintIdentity = {
      name: business.name || undefined,
      archetype: business.archetype || undefined,
      industry: business.industry || undefined,
      tagline: business.tagline || undefined,
      oneLiner: business.businessIntent || undefined,
      mission: undefined,
      country: business.country || undefined,
    };

    const operatingModel: BlueprintOperatingModel = {
      revenueModel: business.revenueModel || undefined,
      teamSize: business.teamSize || undefined,
      capacity: business.currentCapacity || undefined,
      channels: undefined,
    };

    const constraints: BlueprintConstraints = {
      budgetRange: business.budgetRange || undefined,
      timeCommitment: business.timeCommitment || undefined,
    };

    const brand: BlueprintBrand = {
      primaryColor: business.primaryColor || undefined,
      secondaryColor: business.secondaryColor || undefined,
      logoUrl: business.logoUrl || undefined,
    };

    const financials: BlueprintFinancials = {
      currency: business.currency || 'TTD',
    };

    const customerModel: BlueprintCustomerModel = {
      idealCustomer: typeof meta.idealCustomer === 'string' ? meta.idealCustomer : undefined,
    };

    const goals: BlueprintGoals = {};
    const intelligence: BlueprintIntelligence = {};
    const workflowModel: any = {};
    const aiPreferences: any = {};

    // Genesis sections are seeded as empty objects until the operator or an
    // inference engine fills them in.
    const founderProfile: BlueprintFounderProfile = {};
    const legalProfile: BlueprintLegalProfile = {};
    const registrationProfile: BlueprintRegistrationProfile = {};
    const taxProfile: BlueprintTaxProfile = {};
    const ownershipProfile: BlueprintOwnershipProfile = {};
    const marketProfile: BlueprintMarketProfile = {};
    const offerArchitecture: BlueprintOfferArchitecture = {};
    const salesSystem: BlueprintSalesSystem = {};
    const marketingSystem: BlueprintMarketingSystem = {};
    const operationsSystem: BlueprintOperationsSystem = {};
    const projectionProfile: BlueprintProjectionProfile = {};
    const riskProfile: BlueprintRiskProfile = {};
    const complianceProfile: BlueprintComplianceProfile = {};
    const executionRoadmap: BlueprintExecutionRoadmap = {};
    const documentProfile: BlueprintDocumentProfile = {};

    const seed = {
      identity,
      operatingModel,
      goals,
      constraints,
      brand,
      customerModel,
      financials,
      intelligence,
      workflowModel,
      aiPreferences,
      founderProfile,
      legalProfile,
      registrationProfile,
      taxProfile,
      ownershipProfile,
      marketProfile,
      offerArchitecture,
      salesSystem,
      marketingSystem,
      operationsSystem,
      projectionProfile,
      riskProfile,
      complianceProfile,
      executionRoadmap,
      documentProfile,
    };

    const completeness = this.host.calculateCompleteness(seed as any);
    const confidenceScores = this.host.calculateConfidenceScores(seed as any);

    await client.businessBlueprint.createMany({
      skipDuplicates: true,
      data: [{
        businessId,
        schemaVersion: SCHEMA_VERSION,
        identity: identity as unknown as Prisma.InputJsonValue,
        operatingModel: operatingModel as unknown as Prisma.InputJsonValue,
        goals: goals as unknown as Prisma.InputJsonValue,
        constraints: constraints as unknown as Prisma.InputJsonValue,
        brand: brand as unknown as Prisma.InputJsonValue,
        customerModel: customerModel as unknown as Prisma.InputJsonValue,
        financials: financials as unknown as Prisma.InputJsonValue,
        intelligence: intelligence as unknown as Prisma.InputJsonValue,
        workflowModel: workflowModel as unknown as Prisma.InputJsonValue,
        aiPreferences: aiPreferences as unknown as Prisma.InputJsonValue,
        founderProfile: founderProfile as unknown as Prisma.InputJsonValue,
        legalProfile: legalProfile as unknown as Prisma.InputJsonValue,
        registrationProfile: registrationProfile as unknown as Prisma.InputJsonValue,
        taxProfile: taxProfile as unknown as Prisma.InputJsonValue,
        ownershipProfile: ownershipProfile as unknown as Prisma.InputJsonValue,
        marketProfile: marketProfile as unknown as Prisma.InputJsonValue,
        offerArchitecture: offerArchitecture as unknown as Prisma.InputJsonValue,
        salesSystem: salesSystem as unknown as Prisma.InputJsonValue,
        marketingSystem: marketingSystem as unknown as Prisma.InputJsonValue,
        operationsSystem: operationsSystem as unknown as Prisma.InputJsonValue,
        projectionProfile: projectionProfile as unknown as Prisma.InputJsonValue,
        riskProfile: riskProfile as unknown as Prisma.InputJsonValue,
        complianceProfile: complianceProfile as unknown as Prisma.InputJsonValue,
        executionRoadmap: executionRoadmap as unknown as Prisma.InputJsonValue,
        // documentProfile is intentionally left empty on seed; it is populated
        // by GenesisDocumentPackService once the legal disclaimer is accepted.
        documentProfile: documentProfile as unknown as Prisma.InputJsonValue,
        readinessScore: 0,
        executiveReadinessScore: 0,
        confidenceScores: confidenceScores as unknown as Prisma.InputJsonValue,
        completeness,
      }],
    });

    // Ours, or the row a concurrent seed committed first (left untouched).
    return client.businessBlueprint.findUniqueOrThrow({ where: { businessId } });
  }
}
