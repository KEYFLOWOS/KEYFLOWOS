import { logNonFatalError } from '../../core/observability/non-fatal-error';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { BlueprintService } from '../blueprint/blueprint.service';
import type { GenomeFactService } from '../business-genome/key-genome/genome-fact.service';
import { isMoneyLabel, proposalTextStatesMoney } from '../business-genome/key-genome/genome-finance-scope';
import {
  blueprintForReader,
  genomeFactsForReader,
  genomeIntegrityForReader,
} from '../key-cortex/genome-read-projections';
import type { OnboardingConciergeService } from '../onboarding-concierge/onboarding-concierge.service';
import type {
  FlowPageContext,
  FlowToolResult,
  OnboardingCard,
  OnboardingCardType,
} from './flow-orchestrator.types';

export interface FlowOnboardingDeps {
  prisma: PrismaService;
  blueprint: BlueprintService;
  genomeFacts: GenomeFactService;
  readerReadsRevenue: (businessId: string, userId?: string | null) => Promise<boolean>;
  getOnboardingConcierge: () => OnboardingConciergeService;
}

export function extractFlowOnboardingCard(toolResults?: FlowToolResult[]): OnboardingCard | undefined {
  if (!toolResults) return undefined;
  const cardResult = toolResults.find((r) => r.name === 'present_onboarding_card' && r.success);
  if (!cardResult) return undefined;
  const card = cardResult.result as OnboardingCard | undefined;
  if (card && typeof card.type === 'string') return card;
  return undefined;
}

export function flowOnboardingCardTitle(cardType: OnboardingCardType): string {
  switch (cardType) {
    case 'welcome': return 'Welcome to KeyFlowOS';
    case 'genesis-idea': return 'Tell me about your business idea';
    case 'genesis-questions': return 'A few quick questions';
    case 'readiness-dashboard': return 'Your readiness dashboard';
    case 'template-picker': return 'Pick an industry template';
    case 'genome-check': return 'Complete your Business Genome';
    case 'completion-gate': return 'You’re ready to launch';
    case 'profile-identity': return 'Your business profile';
    case 'operating-model': return 'How you operate';
    case 'brand-goals': return 'Brand & goals';
    case 'financials': return 'Financial plan';
    case 'ownership-legal': return 'Ownership & legal';
    case 'operations': return 'Operations';
    case 'market-strategy': return 'Market strategy';
    case 'payments-storefront-contacts': return 'Payments, storefront & contacts';
    case 'risk-compliance-roadmap': return 'Risk, compliance & roadmap';
    default: return 'Next step';
  }
}

export async function buildFlowOnboardingDirective(
  deps: Pick<FlowOnboardingDeps, 'blueprint' | 'readerReadsRevenue'>,
  businessId: string,
  pageContext?: FlowPageContext,
  userId?: string | null,
): Promise<string> {
  const [ctx, readsRevenue] = await Promise.all([
    deps.blueprint.getBlueprintContext(businessId),
    deps.readerReadsRevenue(businessId, userId),
  ]);
  const isOnboardingRoute = pageContext?.route?.startsWith('/app/onboarding') ?? false;

  if (!ctx || ctx.completeness >= 100) {
    if (isOnboardingRoute) {
      return (
        '\n[PRIORITY DIRECTIVE — ONBOARDING MODE]\n' +
        'The user is on the onboarding page. The Business Genome is already complete. ' +
        'Guide them through template selection, auto-configuration, and the completion gate. ' +
        'Use the present_onboarding_card tool to show the next relevant onboarding card. ' +
        'Keep replies concise, warm, and action-oriented.\n'
      );
    }
    return '';
  }

  const completenessLine = readsRevenue
    ? `The Business Genome is ${ctx.completeness}% complete.`
    : 'The Business Genome is still in progress.';

  if (isOnboardingRoute) {
    return (
      '\n[PRIORITY DIRECTIVE — ONBOARDING MODE]\n' +
      `${completenessLine} You are in the dedicated onboarding chat. ` +
      'When the user shares ANY concrete business fact (industry, revenue model, ideal customer, goals, constraints, brand voice, budget, time commitment, etc.), ' +
      'STOP and call update_business_blueprint FIRST, BEFORE any other tool. ' +
      'If they have not shared a fact, guide them with ONE concise question and then use the present_onboarding_card tool to show the appropriate structured card ' +
      '(profile-identity, genesis-idea, operating-model, brand-goals, financials, ownership-legal, operations, market-strategy, risk-compliance-roadmap, readiness-dashboard, template-picker, payments-storefront-contacts, or completion-gate) based on their onboarding state. ' +
      'Never ask for passwords, API keys, or bank details.\n'
    );
  }

  return (
    '\n[PRIORITY DIRECTIVE — BUSINESS GENOME CONVERSATION]\n' +
    `${completenessLine} This is one continuous conversation that keeps building the genome — never restart it, never re-ask.\n` +
    'HOW TO TALK: You are a sharp, warm co-founder, not an intake form. Acknowledge what the user just said with something specific (a number, a name, why it matters), connect it to what you already know, then ask the ONE next most valuable question in natural language. No rigid field order, no interrogation cadence, no "please tell me X" boilerplate. Vary your phrasing.\n' +
    'WHAT YOU KNOW: The Business Genome facts section below lists everything you already know. NEVER ask about facts that are already there — build on them. If the user corrects an existing fact, update it.\n' +
    'WHEN THE USER SHARES ANY concrete business fact (industry, revenue model, pricing, ideal customer, goals, constraints, brand voice, budget, time commitment, team, etc.), STOP and call the update_business_blueprint tool with a patch containing that fact BEFORE doing anything else. Do NOT use commerce, CRM, marketing, or finance tools when a blueprint fact is present.\n' +
    'Never ask for passwords, API keys, or bank details.\n'
  );
}

export async function buildFlowOnboardingCard(
  deps: FlowOnboardingDeps,
  businessId: string,
  cardType: OnboardingCardType | 'next',
  stepHint?: string,
  userId?: string | null,
): Promise<OnboardingCard> {
  const readsRevenue = await deps.readerReadsRevenue(businessId, userId);
  if (!readsRevenue && cardType === 'financials') {
    return {
      type: cardType,
      title: flowOnboardingCardTitle(cardType),
      data: { restricted: true, stepHint },
    };
  }

  const concierge = deps.getOnboardingConcierge();

  const [rawSetupStatus, rawConciergeState, business, rawBlueprintCtx, rawGenomeIntegrity] = await Promise.all([
    concierge.getSetupStatus(businessId),
    concierge.getConciergeState(businessId),
    deps.prisma.client.business.findUnique({
      where: { id: businessId },
      select: {
        businessIntent: true,
        name: true,
        industry: true,
        archetype: true,
        phone: true,
        email: true,
        logoUrl: true,
        country: true,
        currency: true,
      },
    }),
    deps.blueprint.getBlueprintContext(businessId).catch(() => null),
    deps.blueprint.calculateGenomeIntegrity(businessId).catch(() => null),
  ]);

  const blueprintCtx = rawBlueprintCtx
    ? blueprintForReader(rawBlueprintCtx as unknown as Record<string, unknown>, readsRevenue)
    : null;
  const genomeIntegrity = rawGenomeIntegrity
    ? genomeIntegrityForReader(rawGenomeIntegrity as unknown as Record<string, unknown>, readsRevenue)
    : null;
  const projectSetupStatus = (raw: unknown): unknown => {
    if (readsRevenue || !raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (
        k === 'percentage' ||
        k === 'completedCount' ||
        k === 'totalSteps' ||
        k === 'financeModel' ||
        isMoneyLabel(k)
      ) {
        continue;
      }
      out[k] = v;
    }
    return out;
  };
  const setupStatus = projectSetupStatus(rawSetupStatus);
  const conciergeState =
    readsRevenue || !rawConciergeState || typeof rawConciergeState !== 'object'
      ? rawConciergeState
      : {
          ...rawConciergeState,
          ...('setupStatus' in (rawConciergeState as unknown as Record<string, unknown>)
            ? {
                setupStatus: projectSetupStatus(
                  (rawConciergeState as unknown as Record<string, unknown>).setupStatus,
                ),
              }
            : {}),
        };

  if (cardType !== 'next') {
    return {
      type: cardType,
      title: flowOnboardingCardTitle(cardType),
      data: { setupStatus, conciergeState, business, blueprintCtx, stepHint },
    };
  }

  const baseData = { setupStatus, conciergeState, business, blueprintCtx, genomeIntegrity };

  if (rawConciergeState.onboardingComplete || rawSetupStatus.percentage === 100) {
    return {
      type: 'completion-gate',
      title: flowOnboardingCardTitle('completion-gate'),
      data: baseData,
    };
  }

  const hasIdea = !!business?.businessIntent?.trim();
  const hasName = !!business?.name?.trim();
  const lowCompleteness = (rawBlueprintCtx?.completeness ?? 0) < 25;
  if (!hasIdea || !hasName || lowCompleteness) {
    return {
      type: 'genesis-idea',
      title: flowOnboardingCardTitle('genesis-idea'),
      data: { setupStatus, business, blueprintCtx },
    };
  }

  if (!rawConciergeState.templateId) {
    return {
      type: 'template-picker',
      title: flowOnboardingCardTitle('template-picker'),
      data: { setupStatus, conciergeState, business },
    };
  }

  if (!rawSetupStatus.payments || !rawSetupStatus.storefront || !rawSetupStatus.contacts) {
    return {
      type: 'payments-storefront-contacts',
      title: flowOnboardingCardTitle('payments-storefront-contacts'),
      data: baseData,
    };
  }

  if (!rawGenomeIntegrity?.threePillarMinimumMet) {
    return {
      type: 'genome-check',
      title: flowOnboardingCardTitle('genome-check'),
      data: baseData,
    };
  }

  return {
    type: 'completion-gate',
    title: flowOnboardingCardTitle('completion-gate'),
    data: baseData,
  };
}

export async function buildFlowBlueprintSection(
  deps: Pick<FlowOnboardingDeps, 'blueprint' | 'genomeFacts' | 'readerReadsRevenue'>,
  businessId: string,
  userId?: string | null,
): Promise<string> {
  const ctx = await deps.blueprint.getBlueprintContext(businessId);
  if (!ctx) return '';
  const readsRevenue = await deps.readerReadsRevenue(businessId, userId);
  const isSafeText = (s: string) => readsRevenue || (!isMoneyLabel(s) && !proposalTextStatesMoney(s));
  const asStringList = (v: unknown): string | null => {
    if (Array.isArray(v) && v.length > 0) {
      const filtered = v.map(String).filter((item) => item.trim().length > 0 && isSafeText(item));
      return filtered.length > 0 ? filtered.join('; ') : null;
    }
    if (typeof v === 'string' && v.trim() && isSafeText(v)) return v;
    return null;
  };
  const lines: string[] = ['', 'Business Blueprint (operating DNA):'];
  if (readsRevenue) lines.push(`- Completeness: ${ctx.completeness}%`);
  if (readsRevenue) {
    if (ctx.summary) lines.push(`- Summary: ${ctx.summary}`);
  } else {
    const safeSummaryParts = [ctx.identity.name, ctx.identity.archetype, ctx.identity.oneLiner].filter(
      (part): part is string => typeof part === 'string' && part.trim().length > 0 && isSafeText(part),
    );
    if (safeSummaryParts.length > 0) {
      lines.push(`- Summary: ${safeSummaryParts.join(' — ')}`);
    }
  }
  if (ctx.identity.archetype) lines.push(`- Archetype: ${ctx.identity.archetype}`);
  if (ctx.identity.industry) lines.push(`- Industry: ${ctx.identity.industry}`);
  if (readsRevenue && ctx.operatingModel.revenueModel) {
    lines.push(`- Revenue model: ${ctx.operatingModel.revenueModel}`);
  }
  if (ctx.operatingModel.deliveryMode && isSafeText(ctx.operatingModel.deliveryMode)) {
    lines.push(`- Delivery mode: ${ctx.operatingModel.deliveryMode}`);
  }
  if (ctx.goals.northStar && isSafeText(ctx.goals.northStar)) lines.push(`- North star: ${ctx.goals.northStar}`);
  const ninetyDayGoals = asStringList(ctx.goals.ninetyDayGoals);
  if (ninetyDayGoals) lines.push(`- 90-day goals: ${ninetyDayGoals}`);
  if (readsRevenue && ctx.constraints.budgetRange) lines.push(`- Budget: ${ctx.constraints.budgetRange}`);
  if (ctx.constraints.timeCommitment && isSafeText(ctx.constraints.timeCommitment)) {
    lines.push(`- Time commitment: ${ctx.constraints.timeCommitment}`);
  }
  if (ctx.brand.voice && isSafeText(ctx.brand.voice)) lines.push(`- Brand voice: ${ctx.brand.voice}`);
  if (ctx.customerModel.idealCustomer && isSafeText(ctx.customerModel.idealCustomer)) {
    lines.push(`- Ideal customer: ${ctx.customerModel.idealCustomer}`);
  }
  if (readsRevenue && ctx.financials.avgTicket) lines.push(`- Avg ticket: ${ctx.financials.avgTicket}`);
  if (ctx.legalProfile?.recommendedEntityType) {
    lines.push(`- Recommended entity type: ${ctx.legalProfile.recommendedEntityType}`);
  }
  const missingSteps = asStringList(ctx.registrationProfile?.missingRegistrationSteps);
  if (missingSteps) {
    lines.push(`- Missing registration steps: ${missingSteps}`);
  }
  if (readsRevenue && ctx.projectionProfile?.runwayMonths) {
    lines.push(`- Cash runway: ${ctx.projectionProfile.runwayMonths} months`);
  }
  if (readsRevenue && ctx.riskProfile?.riskScore) {
    lines.push(`- Business risk score: ${ctx.riskProfile.riskScore}/100`);
  }
  const today = asStringList(ctx.executionRoadmap?.today);
  if (today) {
    lines.push(`- Today's priorities: ${today}`);
  }
  if (readsRevenue && ctx.complianceProfile?.complianceScore !== undefined) {
    lines.push(`- Compliance score: ${ctx.complianceProfile.complianceScore}%`);
  }

  try {
    const rawFacts = await deps.genomeFacts.listTopFacts(businessId, readsRevenue ? 30 : 60);
    const facts = genomeFactsForReader(rawFacts, readsRevenue).slice(0, 30);
    if (facts.length > 0) {
      const factLines = facts.map((f) => {
        const raw = typeof f.value?.raw === 'string' ? f.value.raw : JSON.stringify(f.value?.raw ?? '');
        const value = raw.length > 80 ? `${raw.slice(0, 77)}…` : raw;
        const statusLabel =
          String(f.verificationStatus) === 'USER_VERIFIED'
            ? 'verified'
            : String(f.verificationStatus) === 'STALE'
              ? 'stale'
              : 'unverified';
        return `- [${f.section}] ${f.domain}.${f.field}: ${value} (${statusLabel})`;
      });
      return '\n' + lines.join('\n') + '\n\nBusiness Genome facts (working knowledge):\n' + factLines.join('\n');
    }
  } catch (__nfErr) {
    logNonFatalError('flow-orchestrator.service', __nfErr);
  }
  return '\n' + lines.join('\n');
}
