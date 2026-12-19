import { Logger } from '@nestjs/common';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { AiUsageService } from '../ai-usage.service';
import { LISTED_BUSINESS, LIVE_PRODUCT, LIVE_SERVICE } from '../../../core/community/community-listing';
import { DB_CACHE_TTL_MS, MAX_RECOMMENDATIONS, type MatchResult, type BusinessProfile } from '../business-matching.service';

export interface BusinessMatchingAnalyticsHost {
  readonly prisma: PrismaService;
  readonly logger: Logger;
  scoreMatch(source: { industry?: string | null; skills: string[]; city?: string | null; country?: string | null; preferredProjectTypes: string[]; budgetFit?: string | null; currentCapacity?: string | null }, candidate: { industry?: string | null; skills: string[]; city?: string | null; country?: string | null; preferredProjectTypes: string[]; budgetFit?: string | null; acceptingWork: boolean; currentCapacity?: string | null; profileCompleteness: number }): { score: number; reasons: string[]; matchType: MatchResult['matchType'] };
  generateExplanations(source: { name: string; industry?: string | null; skills: string[]; preferredProjectTypes: string[] }, matches: Array<{ candidate: { name: string; industry?: string | null; skills: string[]; preferredProjectTypes: string[] }; reasons: string[]; score: number }>): Promise<string[]>;
  readonly aiUsage: AiUsageService;
}

export class BusinessMatchingAnalyticsDelegate {
  constructor(private readonly host: BusinessMatchingAnalyticsHost) {}

  async getSuggestionFunnel(businessId: string): Promise<{
    totals: {
      clicked: number;
      introDraftsGenerated: number;
      introDraftsUsed: number;
      messagesSent: number;
      connectionsMade: number;
      quotesRequested: number;
      collabsCreated: number;
      dealsWon: number;
    };
    bySource: Record<string, { clicked: number; messagesSent: number; quotesRequested: number; connectionsMade: number; dealsWon: number }>;
    conversionRates: {
      clickToMessage: number;
      clickToQuote: number;
      clickToConnection: number;
      clickToDeal: number;
      draftUsageRate: number;
    };
    convertedSuggestions: Array<{
      targetBusinessId: string;
      targetBusinessName: string;
      source: string;
      score: number | null;
      clickedAt: string;
      outcomeType: string;
      outcomeAt: string;
    }>;
    recent: Array<{
      id: string;
      eventType: string;
      source: string;
      score: number | null;
      matchType: string | null;
      targetBusinessId: string | null;
      targetBusinessName: string | null;
      createdAt: string;
    }>;
  }> {
    const events = await this.host.prisma.client.aiSuggestionEvent.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
      take: 1000,
      include: {
        targetBusiness: { select: { id: true, name: true } },
      },
    });

    const rankOutcome = (t: string) => {
      switch (t) {
        case 'MESSAGE_SENT': return 1;
        case 'CONNECTION_MADE': return 2;
        case 'QUOTE_REQUESTED': return 3;
        case 'COLLAB_CREATED': return 4;
        case 'DEAL_WON': return 5;
        default: return 0;
      }
    };

    const totals = {
      clicked: 0,
      introDraftsGenerated: 0,
      introDraftsUsed: 0,
      messagesSent: 0,
      connectionsMade: 0,
      quotesRequested: 0,
      collabsCreated: 0,
      dealsWon: 0,
    };
    const bySource: Record<string, { clicked: number; messagesSent: number; quotesRequested: number; connectionsMade: number; dealsWon: number }> = {};
    const ensureSource = (s: string) => {
      if (!bySource[s]) bySource[s] = { clicked: 0, messagesSent: 0, quotesRequested: 0, connectionsMade: 0, dealsWon: 0 };
      return bySource[s];
    };

    // Track first click per (target, source) so we can compute conversion per suggestion.
    const firstClick = new Map<string, { source: string; score: number | null; createdAt: Date; targetName: string }>();
    const targetOutcomes = new Map<string, { outcomeType: string; outcomeAt: Date }>();

    for (const e of events) {
      const src = e.source;
      switch (e.eventType) {
        case 'SUGGESTION_CLICKED':
          totals.clicked++;
          ensureSource(src).clicked++;
          if (e.targetBusinessId) {
            const key = `${e.targetBusinessId}::${src}`;
            const existing = firstClick.get(key);
            if (!existing || e.createdAt < existing.createdAt) {
              firstClick.set(key, {
                source: src,
                score: e.score,
                createdAt: e.createdAt,
                targetName: e.targetBusiness?.name ?? 'Unknown',
              });
            }
          }
          break;
        case 'INTRO_DRAFT_GENERATED':
          totals.introDraftsGenerated++;
          break;
        case 'INTRO_DRAFT_USED':
          totals.introDraftsUsed++;
          break;
        case 'MESSAGE_SENT':
          totals.messagesSent++;
          ensureSource(src).messagesSent++;
          if (e.targetBusinessId) {
            const existing = targetOutcomes.get(e.targetBusinessId);
            if (!existing || rankOutcome('MESSAGE_SENT') > rankOutcome(existing.outcomeType)) {
              targetOutcomes.set(e.targetBusinessId, { outcomeType: 'MESSAGE_SENT', outcomeAt: e.createdAt });
            }
          }
          break;
        case 'CONNECTION_MADE':
          totals.connectionsMade++;
          ensureSource(src).connectionsMade++;
          if (e.targetBusinessId) {
            const existing = targetOutcomes.get(e.targetBusinessId);
            if (!existing || rankOutcome('CONNECTION_MADE') > rankOutcome(existing.outcomeType)) {
              targetOutcomes.set(e.targetBusinessId, { outcomeType: 'CONNECTION_MADE', outcomeAt: e.createdAt });
            }
          }
          break;
        case 'QUOTE_REQUESTED':
          totals.quotesRequested++;
          ensureSource(src).quotesRequested++;
          if (e.targetBusinessId) {
            const existing = targetOutcomes.get(e.targetBusinessId);
            if (!existing || rankOutcome('QUOTE_REQUESTED') > rankOutcome(existing.outcomeType)) {
              targetOutcomes.set(e.targetBusinessId, { outcomeType: 'QUOTE_REQUESTED', outcomeAt: e.createdAt });
            }
          }
          break;
        case 'COLLAB_CREATED':
          totals.collabsCreated++;
          if (e.targetBusinessId) {
            const existing = targetOutcomes.get(e.targetBusinessId);
            if (!existing || rankOutcome('COLLAB_CREATED') > rankOutcome(existing.outcomeType)) {
              targetOutcomes.set(e.targetBusinessId, { outcomeType: 'COLLAB_CREATED', outcomeAt: e.createdAt });
            }
          }
          break;
        case 'DEAL_WON':
          totals.dealsWon++;
          ensureSource(src).dealsWon++;
          if (e.targetBusinessId) {
            targetOutcomes.set(e.targetBusinessId, { outcomeType: 'DEAL_WON', outcomeAt: e.createdAt });
          }
          break;
      }
    }

    const convertedSuggestions: Array<{
      targetBusinessId: string;
      targetBusinessName: string;
      source: string;
      score: number | null;
      clickedAt: string;
      outcomeType: string;
      outcomeAt: string;
    }> = [];
    for (const [key, click] of firstClick.entries()) {
      const [targetId] = key.split('::');
      const outcome = targetOutcomes.get(targetId);
      if (outcome && outcome.outcomeAt >= click.createdAt) {
        convertedSuggestions.push({
          targetBusinessId: targetId,
          targetBusinessName: click.targetName,
          source: click.source,
          score: click.score,
          clickedAt: click.createdAt.toISOString(),
          outcomeType: outcome.outcomeType,
          outcomeAt: outcome.outcomeAt.toISOString(),
        });
      }
    }
    convertedSuggestions.sort((a, b) => new Date(b.outcomeAt).getTime() - new Date(a.outcomeAt).getTime());

    const safeRate = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);
    const conversionRates = {
      clickToMessage: safeRate(totals.messagesSent, totals.clicked),
      clickToQuote: safeRate(totals.quotesRequested, totals.clicked),
      clickToConnection: safeRate(totals.connectionsMade, totals.clicked),
      clickToDeal: safeRate(totals.dealsWon, totals.clicked),
      draftUsageRate: safeRate(totals.introDraftsUsed, totals.introDraftsGenerated),
    };

    const recent = events.slice(0, 25).map((e) => ({
      id: e.id,
      eventType: e.eventType,
      source: e.source,
      score: e.score,
      matchType: e.matchType,
      targetBusinessId: e.targetBusinessId,
      targetBusinessName: e.targetBusiness?.name ?? null,
      createdAt: e.createdAt.toISOString(),
    }));

    return {
      totals,
      bySource,
      conversionRates,
      convertedSuggestions: convertedSuggestions.slice(0, 25),
      recent,
    };
  }

  async loadFromDb(businessId: string): Promise<(MatchResult & { business: BusinessProfile })[] | null> {
    const cutoff = new Date(Date.now() - DB_CACHE_TTL_MS);

    const rows = await this.host.prisma.client.businessMatch.findMany({
      where: {
        businessId,
        computedAt: { gte: cutoff },
      },
      orderBy: { score: 'desc' },
      take: MAX_RECOMMENDATIONS,
    });

    if (rows.length === 0) return null;

    const targetIds = rows.map((r) => r.targetBusinessId);
    const targets = await this.host.prisma.client.business.findMany({
      // V1-AR-ACCESS-2 (D-376): a stored match is shown only while its business is listed and live.
      where: { id: { in: targetIds }, ...LISTED_BUSINESS },
      select: {
        id: true, name: true, slug: true, logoUrl: true,
        headline: true, bio: true, industry: true, skills: true,
        businessStage: true, city: true, country: true, tagline: true,
        acceptingWork: true, currentCapacity: true, leadTime: true,
        preferredProjectTypes: true, budgetFit: true,
        positioningStatement: true, profileCompleteness: true,
        products: {
          where: { ...LIVE_PRODUCT },
          select: { id: true, name: true, price: true, currency: true, category: true },
          take: 3,
          orderBy: { createdAt: 'desc' },
        },
        services: {
          where: { ...LIVE_SERVICE },
          select: { id: true, name: true, price: true },
          take: 3,
          orderBy: { createdAt: 'desc' },
        },
        _count: {
          select: { communityPosts: true, cohortMembers: true, networkConnectionsTo: true },
        },
      },
    });

    const targetMap = new Map(targets.map((t) => [t.id, t]));

    return rows
      .filter((r) => targetMap.has(r.targetBusinessId))
      .map((r) => {
        const target = targetMap.get(r.targetBusinessId)!;
        return {
          businessId: r.targetBusinessId,
          score: r.score,
          reasons: r.reasons,
          explanation: r.explanation,
          matchType: r.matchType as MatchResult['matchType'],
          business: target as BusinessProfile,
        };
      });
  }

  async persistToDb(businessId: string, matches: (MatchResult & { business: BusinessProfile })[]): Promise<void> {
    try {
      await this.host.prisma.client.$transaction(async (tx) => {
        await tx.businessMatch.deleteMany({ where: { businessId } });

        if (matches.length > 0) {
          await tx.businessMatch.createMany({
            data: matches.map((m) => ({
              businessId,
              targetBusinessId: m.businessId,
              score: m.score,
              reasons: m.reasons,
              explanation: m.explanation,
              matchType: m.matchType,
              computedAt: new Date(),
            })),
          });
        }
      });
    } catch (err: any) {
      this.host.logger.warn(`Failed to persist matches for ${businessId}: ${(err as Error).message}`);
    }
  }

  async computeMatches(businessId: string): Promise<(MatchResult & { business: BusinessProfile })[]> {
    const sourceBusiness = await this.host.prisma.client.business.findUnique({
      where: { id: businessId },
      select: {
        id: true, name: true, industry: true, skills: true,
        businessStage: true, city: true, country: true,
        acceptingWork: true, currentCapacity: true,
        preferredProjectTypes: true, budgetFit: true,
        positioningStatement: true, headline: true, bio: true,
      },
    });

    if (!sourceBusiness) return [];

    const dismissedFeedback = await this.host.prisma.client.matchFeedback.findMany({
      where: { businessId, feedback: 'DISMISSED' },
      select: { targetBusinessId: true },
    });
    const dismissedIds = dismissedFeedback.map((f) => f.targetBusinessId);

    const candidates = await this.host.prisma.client.business.findMany({
      where: {
        id: { notIn: [businessId, ...dismissedIds] },
        // V1-AR-ACCESS-2 (D-376): only businesses that opted in to the public listing, never a deleted one.
        ...LISTED_BUSINESS,
        profileCompleteness: { gte: 20 },
      },
      select: {
        id: true, name: true, slug: true, logoUrl: true,
        headline: true, bio: true, industry: true, skills: true,
        businessStage: true, city: true, country: true, tagline: true,
        acceptingWork: true, currentCapacity: true, leadTime: true,
        preferredProjectTypes: true, budgetFit: true,
        positioningStatement: true, profileCompleteness: true,
        products: {
          where: { ...LIVE_PRODUCT },
          select: { id: true, name: true, price: true, currency: true, category: true },
          take: 3,
          orderBy: { createdAt: 'desc' },
        },
        services: {
          where: { ...LIVE_SERVICE },
          select: { id: true, name: true, price: true },
          take: 3,
          orderBy: { createdAt: 'desc' },
        },
        _count: {
          select: { communityPosts: true, cohortMembers: true, networkConnectionsTo: true },
        },
      },
      take: 100,
      orderBy: { profileCompleteness: 'desc' },
    });

    const scored = candidates.map((candidate) => {
      const { score, reasons, matchType } = this.host.scoreMatch(sourceBusiness, candidate);
      return { candidate, score, reasons, matchType };
    });

    scored.sort((a, b) => b.score - a.score);
    const topMatches = scored.slice(0, MAX_RECOMMENDATIONS).filter((m) => m.score > 0);

    if (topMatches.length === 0) return [];

    let explanations: string[] = [];
    try {
      explanations = await this.host.generateExplanations(sourceBusiness, topMatches);
    } catch (err: any) {
      this.host.logger.warn(`AI explanation generation failed: ${(err as Error).message}`);
      explanations = topMatches.map((m) => m.reasons.join('. '));
    }

    return topMatches.map((m, i) => ({
      businessId: m.candidate.id,
      score: Math.round(m.score),
      reasons: m.reasons,
      explanation: explanations[i] || m.reasons.join('. '),
      matchType: m.matchType,
      business: m.candidate as BusinessProfile,
    }));
  }

  scoreMatch(
    source: { industry?: string | null; skills: string[]; city?: string | null; country?: string | null; preferredProjectTypes: string[]; budgetFit?: string | null; currentCapacity?: string | null },
    candidate: { industry?: string | null; skills: string[]; city?: string | null; country?: string | null; preferredProjectTypes: string[]; budgetFit?: string | null; acceptingWork: boolean; currentCapacity?: string | null; profileCompleteness: number },
  ): { score: number; reasons: string[]; matchType: MatchResult['matchType'] } {
    let score = 0;
    const reasons: string[] = [];
    let matchType: MatchResult['matchType'] = 'general';

    const sourceSkills = new Set(source.skills.map((s) => s.toLowerCase()));
    const candidateSkills = new Set(candidate.skills.map((s) => s.toLowerCase()));

    const commonSkills = [...sourceSkills].filter((s) => candidateSkills.has(s));
    const complementarySkills = [...candidateSkills].filter((s) => !sourceSkills.has(s));

    if (complementarySkills.length > 0 && commonSkills.length > 0) {
      score += Math.min(complementarySkills.length * 8, 30);
      score += Math.min(commonSkills.length * 3, 10);
      reasons.push('Complementary skills with shared expertise');
      matchType = 'complementary_skills';
    } else if (complementarySkills.length > 0) {
      score += Math.min(complementarySkills.length * 6, 25);
      reasons.push('Offers different skills that could complement yours');
      matchType = 'complementary_skills';
    } else if (commonSkills.length > 0) {
      score += Math.min(commonSkills.length * 4, 15);
      reasons.push('Shared skill set');
    }

    if (source.industry && candidate.industry) {
      const sameIndustry = source.industry.toLowerCase() === candidate.industry.toLowerCase();
      if (sameIndustry) {
        const hasDifferentSkills = complementarySkills.length > 0;
        if (hasDifferentSkills) {
          score += 20;
          reasons.push('Same industry, different specialties');
          matchType = matchType === 'general' ? 'same_industry' : matchType;
        } else {
          score += 10;
          reasons.push('Same industry');
          matchType = matchType === 'general' ? 'same_industry' : matchType;
        }
      }
    }

    const sourceProjectTypes = new Set(source.preferredProjectTypes.map((p) => p.toLowerCase()));
    const candidateProjectTypes = new Set(candidate.preferredProjectTypes.map((p) => p.toLowerCase()));
    const complementaryProjects = [...candidateProjectTypes].filter((p) => !sourceProjectTypes.has(p));
    const sharedProjects = [...sourceProjectTypes].filter((p) => candidateProjectTypes.has(p));

    if (complementaryProjects.length > 0) {
      score += Math.min(complementaryProjects.length * 5, 15);
      reasons.push('Works on different project types');
      if (matchType === 'general') matchType = 'referral_partner';
    }
    if (sharedProjects.length > 0) {
      score += Math.min(sharedProjects.length * 3, 10);
    }

    if (source.country && candidate.country &&
        source.country.toLowerCase() === candidate.country.toLowerCase()) {
      score += 8;
      if (source.city && candidate.city &&
          source.city.toLowerCase() === candidate.city.toLowerCase()) {
        score += 7;
        reasons.push('Located in the same city');
      } else {
        reasons.push('In the same country');
      }
    }

    if (candidate.acceptingWork) {
      score += 5;
      if (candidate.currentCapacity === 'OPEN') {
        score += 3;
        reasons.push('Currently accepting work');
      }
    }

    if (source.budgetFit && candidate.budgetFit &&
        source.budgetFit === candidate.budgetFit) {
      score += 5;
      reasons.push('Similar budget range');
    }

    score += Math.min(Math.floor(candidate.profileCompleteness / 10), 5);

    if (matchType === 'general' && reasons.length > 1) {
      matchType = 'collaboration';
    }

    return { score, reasons, matchType };
  }

  async generateExplanations(
    source: { name: string; industry?: string | null; skills: string[]; preferredProjectTypes: string[] },
    matches: Array<{ candidate: { name: string; industry?: string | null; skills: string[]; preferredProjectTypes: string[] }; reasons: string[]; score: number }>,
  ): Promise<string[]> {
    const matchSummaries = matches.map((m, i) =>
      `${i + 1}. "${m.candidate.name}" (Industry: ${m.candidate.industry || 'N/A'}, Skills: ${m.candidate.skills.slice(0, 5).join(', ') || 'N/A'}, Project Types: ${m.candidate.preferredProjectTypes.slice(0, 3).join(', ') || 'N/A'}, Score: ${m.score}, Reasons: ${m.reasons.join('; ')})`
    ).join('\n');

    const result = await this.host.aiUsage.callAi({
      businessId: source.name,
      feature: 'business_matching',
      model: 'gpt-4o-mini',
      maxTokens: 600,
      temperature: 0.6,
      responseMode: 'structured_json',
      messages: [
        {
          role: 'system',
          content: `You generate short, helpful match explanations for a business networking platform for Caribbean entrepreneurs. Given a source business and its recommended matches, write a brief 1-sentence explanation for EACH match explaining why they are a good fit. Be specific and actionable. Return ONLY a JSON array of strings, one explanation per match, in order. No markdown, no extra text.`,
        },
        {
          role: 'user',
          content: `Source business: "${source.name}" (Industry: ${source.industry || 'N/A'}, Skills: ${source.skills.slice(0, 5).join(', ') || 'N/A'}, Project Types: ${source.preferredProjectTypes.slice(0, 3).join(', ') || 'N/A'})\n\nRecommended matches:\n${matchSummaries}`,
        },
      ],
    });

    try {
      const cleaned = result.content.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
      const parsed = JSON.parse(cleaned);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      this.host.logger.warn('Failed to parse AI explanation response');
    }

    return matches.map((m) => m.reasons.join('. '));
  }
}
