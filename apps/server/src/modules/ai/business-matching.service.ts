import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AiUsageService } from './ai-usage.service';
import { BusinessMatchingAnalyticsDelegate, type BusinessMatchingAnalyticsHost } from './delegates/business-matching-analytics.delegate';
import { BusinessMatchingOutreachDelegate, type BusinessMatchingOutreachHost } from './delegates/business-matching-outreach.delegate';

export interface MatchResult {
  businessId: string;
  score: number;
  reasons: string[];
  explanation: string;
  matchType: 'complementary_skills' | 'same_industry' | 'referral_partner' | 'collaboration' | 'general';
}

export interface BusinessProfile {
  id: string;
  name: string;
  slug?: string | null;
  logoUrl?: string | null;
  headline?: string | null;
  bio?: string | null;
  industry?: string | null;
  skills: string[];
  businessStage?: string | null;
  city?: string | null;
  country?: string | null;
  tagline?: string | null;
  acceptingWork: boolean;
  currentCapacity?: string | null;
  leadTime?: string | null;
  preferredProjectTypes: string[];
  budgetFit?: string | null;
  positioningStatement?: string | null;
  profileCompleteness: number;
  products?: { id: string; name: string; price: number | { toNumber(): number }; currency: string; category: string }[];
  services?: { id: string; name: string; price: number | { toNumber(): number }; currency?: string }[];
  _count?: { communityPosts: number; cohortMembers: number; networkConnectionsTo: number };
}

export const DB_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export const MAX_RECOMMENDATIONS = 6;

@Injectable()
export class BusinessMatchingService {
  private readonly logger = new Logger(BusinessMatchingService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AiUsageService) private readonly aiUsage: AiUsageService,
  ) {}

  private _analyticsDelegate?: BusinessMatchingAnalyticsDelegate;
  private get analyticsDelegate(): BusinessMatchingAnalyticsDelegate {
    return (this._analyticsDelegate ??= new BusinessMatchingAnalyticsDelegate(this as unknown as BusinessMatchingAnalyticsHost));
  }

  private _outreachDelegate?: BusinessMatchingOutreachDelegate;
  private get outreachDelegate(): BusinessMatchingOutreachDelegate {
    return (this._outreachDelegate ??= new BusinessMatchingOutreachDelegate(this as unknown as BusinessMatchingOutreachHost));
  }

  async getRecommendations(businessId: string, forceRefresh = false): Promise<(MatchResult & { business: BusinessProfile })[]> {
    if (!forceRefresh) {
      const dbCached = await this.loadFromDb(businessId);
      if (dbCached) return dbCached;
    }

    const matches = await this.computeMatches(businessId);
    await this.persistToDb(businessId, matches);
    return matches;
  }

  async refreshStaleMatches(stalenessMs = DB_CACHE_TTL_MS): Promise<number> {
    const cutoff = new Date(Date.now() - stalenessMs);

    const businessesWithStaleMatches = await this.prisma.client.business.findMany({
      where: {
        deletedAt: null,
        profileCompleteness: { gte: 20 },
        OR: [
          { matchesAsSource: { none: {} } },
          { matchesAsSource: { every: { computedAt: { lt: cutoff } } } },
        ],
      },
      select: { id: true },
      take: 50,
    });

    let refreshed = 0;
    for (const biz of businessesWithStaleMatches) {
      try {
        const matches = await this.computeMatches(biz.id);
        await this.persistToDb(biz.id, matches);
        refreshed++;
      } catch (err: any) {
        this.logger.warn(`Failed to refresh matches for ${biz.id}: ${(err as Error).message}`);
      }
    }

    return refreshed;
  }

  async getMatchHistory(businessId: string, limit = 50): Promise<{
    id: string;
    targetBusinessId: string;
    targetBusinessName: string;
    score: number;
    matchType: string;
    computedAt: Date;
  }[]> {
    const rows = await this.prisma.client.businessMatch.findMany({
      where: { businessId },
      orderBy: { computedAt: 'desc' },
      take: limit,
      select: {
        id: true,
        targetBusinessId: true,
        score: true,
        matchType: true,
        computedAt: true,
        targetBusiness: { select: { name: true } },
      },
    });

    return rows.map((r) => ({
      id: r.id,
      targetBusinessId: r.targetBusinessId,
      targetBusinessName: r.targetBusiness.name,
      score: r.score,
      matchType: r.matchType,
      computedAt: r.computedAt,
    }));
  }

  // ==========================================
  // AI SUGGESTION EVENT TRACKING
  // Captures the funnel: shown -> clicked -> message/quote -> connection.
  // ==========================================

  async recordSuggestionEvent(
    businessId: string,
    input: {
      eventType: string;
      source: string;
      targetBusinessId?: string | null;
      score?: number | null;
      matchType?: string | null;
      metadata?: Record<string, unknown> | null;
    },
  ): Promise<{ id: string } | null> {
    try {
      const allowedTypes = new Set([
        'SUGGESTION_CLICKED',
        'INTRO_DRAFT_GENERATED',
        'INTRO_DRAFT_USED',
        'MESSAGE_SENT',
        'CONNECTION_MADE',
        'QUOTE_REQUESTED',
        'COLLAB_CREATED',
        'DEAL_WON',
      ]);
      if (!allowedTypes.has(input.eventType)) {
        return null;
      }
      if (input.targetBusinessId && input.targetBusinessId === businessId) {
        return null;
      }
      const created = await this.prisma.client.aiSuggestionEvent.create({
        data: {
          businessId,
          targetBusinessId: input.targetBusinessId ?? null,
          eventType: input.eventType,
          source: input.source.slice(0, 64),
          score: input.score ?? null,
          matchType: input.matchType?.slice(0, 64) ?? null,
          metadata: (input.metadata ?? {}) as any,
        },
        select: { id: true },
      });
      return created;
    } catch (err: any) {
      this.logger.warn(`Failed to record AI suggestion event: ${(err as Error).message}`);
      return null;
    }
  }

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
    return this.analyticsDelegate.getSuggestionFunnel(businessId);
  }

  async submitFeedback(businessId: string, targetBusinessId: string, feedback: 'HELPFUL' | 'DISMISSED', matchScore?: number, matchType?: string) {
    const result = await this.prisma.client.matchFeedback.upsert({
      where: { businessId_targetBusinessId: { businessId, targetBusinessId } },
      create: { businessId, targetBusinessId, feedback, matchScore, matchType },
      update: { feedback, matchScore, matchType },
    });
    try {
      await this.prisma.client.businessMatch.deleteMany({ where: { businessId } });
    } catch (err: any) {
      this.logger.warn(`Failed to invalidate match cache for ${businessId}: ${(err as Error).message}`);
    }
    return result;
  }

  async getFeedback(businessId: string) {
    return this.prisma.client.matchFeedback.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getMatchAnalytics(businessId: string) {
    const feedback = await this.prisma.client.matchFeedback.findMany({
      where: { businessId },
    });
    const total = feedback.length;
    const helpful = feedback.filter((f) => f.feedback === 'HELPFUL').length;
    const dismissed = feedback.filter((f) => f.feedback === 'DISMISSED').length;
    const helpfulRate = total > 0 ? Math.round((helpful / total) * 100) : 0;

    const byType: Record<string, { helpful: number; dismissed: number; total: number }> = {};
    for (const f of feedback) {
      const type = f.matchType || 'unknown';
      if (!byType[type]) byType[type] = { helpful: 0, dismissed: 0, total: 0 };
      byType[type].total++;
      if (f.feedback === 'HELPFUL') byType[type].helpful++;
      else byType[type].dismissed++;
    }

    const avgScoreHelpful = helpful > 0
      ? Math.round(feedback.filter((f) => f.feedback === 'HELPFUL' && f.matchScore).reduce((sum, f) => sum + (f.matchScore || 0), 0) / helpful)
      : null;
    const avgScoreDismissed = dismissed > 0
      ? Math.round(feedback.filter((f) => f.feedback === 'DISMISSED' && f.matchScore).reduce((sum, f) => sum + (f.matchScore || 0), 0) / dismissed)
      : null;

    return { total, helpful, dismissed, helpfulRate, avgScoreHelpful, avgScoreDismissed, byType };
  }

  private async loadFromDb(businessId: string): Promise<(MatchResult & { business: BusinessProfile })[] | null> {
    return this.analyticsDelegate.loadFromDb(businessId);
  }

  private async persistToDb(businessId: string, matches: (MatchResult & { business: BusinessProfile })[]): Promise<void> {
    return this.analyticsDelegate.persistToDb(businessId, matches);
  }

  private async computeMatches(businessId: string): Promise<(MatchResult & { business: BusinessProfile })[]> {
    return this.analyticsDelegate.computeMatches(businessId);
  }

  private scoreMatch(
    source: { industry?: string | null; skills: string[]; city?: string | null; country?: string | null; preferredProjectTypes: string[]; budgetFit?: string | null; currentCapacity?: string | null },
    candidate: { industry?: string | null; skills: string[]; city?: string | null; country?: string | null; preferredProjectTypes: string[]; budgetFit?: string | null; acceptingWork: boolean; currentCapacity?: string | null; profileCompleteness: number },
  ): { score: number; reasons: string[]; matchType: MatchResult['matchType'] } {
    return this.analyticsDelegate.scoreMatch(source, candidate);
  }

  private async generateExplanations(
    source: { name: string; industry?: string | null; skills: string[]; preferredProjectTypes: string[] },
    matches: Array<{ candidate: { name: string; industry?: string | null; skills: string[]; preferredProjectTypes: string[] }; reasons: string[]; score: number }>,
  ): Promise<string[]> {
    return this.analyticsDelegate.generateExplanations(source, matches);
  }

  // ==========================================
  // SMART INTRO MESSAGE DRAFTING
  // ==========================================

  async draftIntroMessage(
    fromBusinessId: string,
    toBusinessId: string,
    options?: { context?: string; goal?: 'introduce' | 'collaborate' | 'quote' | 'referral'; source?: string },
  ): Promise<{ draft: string; tone: string; suggestedFollowUp?: string }> {
    return this.outreachDelegate.draftIntroMessage(fromBusinessId, toBusinessId, options);
  }

  // ==========================================
  // NEED -> PROVIDER MATCHING
  // ==========================================

  async matchProvidersForNeed(
    businessId: string,
    need: { title?: string; description: string; budgetMin?: number; budgetMax?: number; timeline?: string; projectType?: string; categoryHint?: string },
    limit = 5,
  ): Promise<Array<MatchResult & { business: BusinessProfile; relevanceReason: string }>> {
    return this.outreachDelegate.matchProvidersForNeed(businessId, need, limit);
  }

  /**
   * Triggered when a community post (QUESTION/OPPORTUNITY) is created.
   * Notifies top-matched providers about a relevant post.
   * Returns the matched provider IDs (used by caller for notifications).
   */
  async matchProvidersForPost(args: {
    fromBusinessId: string;
    postId: string;
    title?: string;
    content: string;
    type?: string;
    tags?: string[];
  }, limit = 3): Promise<Array<{ businessId: string; score: number; explanation: string }>> {
    return this.outreachDelegate.matchProvidersForPost(args, limit);
  }

  // ==========================================
  // RELATIONSHIP INSIGHTS
  // ==========================================

  async getRelationshipInsights(businessId: string): Promise<{
    underutilized: Array<{
      businessId: string;
      name: string;
      logoUrl?: string | null;
      headline?: string | null;
      industry?: string | null;
      lastInteractionAt?: string | null;
      reason: string;
      suggestedAction: 'reconnect' | 'collaborate' | 'review' | 'follow_up';
    }>;
    suggestions: string[];
  }> {
    return this.outreachDelegate.getRelationshipInsights(businessId);
  }

  /**
   * Dismiss or snooze a relationship insight suggestion.
   * - snoozeDays > 0  -> hide for that many days, then resurface
   * - snoozeDays = 0 / undefined -> permanent dismissal (snoozedUntil = null)
   */
  async dismissRelationshipInsight(
    businessId: string,
    targetBusinessId: string,
    snoozeDays?: number,
  ): Promise<{ businessId: string; targetBusinessId: string; snoozedUntil: string | null; dismissedAt: string }> {
    if (!targetBusinessId) {
      throw new BadRequestException('targetBusinessId is required');
    }
    if (businessId === targetBusinessId) {
      throw new BadRequestException('Cannot dismiss your own business');
    }

    const snoozedUntil = snoozeDays && snoozeDays > 0
      ? new Date(Date.now() + snoozeDays * 24 * 60 * 60 * 1000)
      : null;
    const dismissedAt = new Date();

    const row = await this.prisma.client.relationshipInsightDismissal.upsert({
      where: { businessId_targetBusinessId: { businessId, targetBusinessId } },
      create: { businessId, targetBusinessId, dismissedAt, snoozedUntil },
      update: { dismissedAt, snoozedUntil },
    });

    return {
      businessId: row.businessId,
      targetBusinessId: row.targetBusinessId,
      dismissedAt: row.dismissedAt.toISOString(),
      snoozedUntil: row.snoozedUntil ? row.snoozedUntil.toISOString() : null,
    };
  }

  /**
   * Restore (un-dismiss) a previously dismissed/snoozed relationship insight.
   */
  async restoreRelationshipInsight(businessId: string, targetBusinessId: string): Promise<{ removed: boolean }> {
    const result = await this.prisma.client.relationshipInsightDismissal.deleteMany({
      where: { businessId, targetBusinessId },
    });
    return { removed: result.count > 0 };
  }
}
