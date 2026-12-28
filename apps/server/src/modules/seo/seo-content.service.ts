import { Injectable, Inject, Logger } from '@nestjs/common';
import { compileSeoBriefDeterministic } from '@keyflow/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AI_USAGE_PORT, AiUsagePort } from '../../core/ports/ai-usage.port';
import { EventEmitter2 } from '@nestjs/event-emitter';

@Injectable()
export class SeoContentService {
  private readonly logger = new Logger(SeoContentService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AI_USAGE_PORT) private readonly aiUsage: AiUsagePort,
    private readonly events: EventEmitter2,
  ) {}

  async detectContentGaps(businessId: string) {
    const trackedKeywords = await this.prisma.client.seoKeyword.findMany({
      where: { businessId, isTracked: true },
      include: { page: true },
    });

    const gaps: Array<{
      keyword: string;
      currentPosition: number | null;
      hasPage: boolean;
      pageId?: string;
      opportunityScore: number;
      reason: string;
    }> = [];

    for (const kw of trackedKeywords) {
      let opportunityScore = 0;
      let reason = '';
      const hasPage = !!kw.pageId;

      if (!hasPage) {
        opportunityScore = 80;
        reason = 'No dedicated page targeting this keyword';
      } else if (kw.currentPosition && kw.currentPosition > 10 && kw.currentPosition <= 30) {
        opportunityScore = 70;
        reason = `Ranking on page 2-3 (position ${kw.currentPosition}). Improve to reach page 1.`;
      } else if (kw.currentPosition && kw.currentPosition > 3 && kw.currentPosition <= 10) {
        opportunityScore = 60;
        reason = `Ranking on page 1 (position ${kw.currentPosition}). Push to top 3 for major traffic gain.`;
      } else if (kw.impressions > 100 && kw.ctr < 0.02) {
        opportunityScore = 50;
        reason = 'High impressions, low CTR — meta description and title need optimization';
      }

      if (opportunityScore > 0) {
        gaps.push({
          keyword: kw.keyword,
          currentPosition: kw.currentPosition,
          hasPage,
          pageId: kw.pageId ?? undefined,
          opportunityScore,
          reason,
        });
      }
    }

    return gaps.sort((a, b) => b.opportunityScore - a.opportunityScore);
  }

  async generateBrief(businessId: string, data: {
    targetKeyword: string;
    targetPath?: string;
    contentType?: string;
    notes?: string;
    useAiCreative?: boolean;
  }) {
    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId, deletedAt: null },
      select: { name: true, industry: true, country: true, currency: true },
    });

    const relatedKeywords = await this.prisma.client.seoKeyword.findMany({
      where: { businessId, isTracked: true },
      select: { keyword: true, currentPosition: true },
      take: 20,
    });

    // LC-D40a: Compile the full SEO brief deterministically first (0 AI tokens, global D-388).
    const deterministic = compileSeoBriefDeterministic({
      targetKeyword: data.targetKeyword,
      businessName: business?.name,
      industry: business?.industry,
      country: business?.country,
      targetPath: data.targetPath,
      contentType: data.contentType,
      relatedKeywords: relatedKeywords.map((k) => k.keyword),
      notes: data.notes,
    });

    interface ParsedContentBrief {
      title: string;
      primaryKeyword: string;
      secondaryKeywords: string[];
      searchIntent: string;
      recommendedWordCount: number;
      outline: Array<{ heading: string; level: string; talkingPoints: string[] }>;
      metaTitle: string;
      metaDescription: string;
      callToAction: string;
      competitorAngle: string;
      internalLinkSuggestions: string[];
    }
    let parsed: ParsedContentBrief = {
      title: deterministic.title,
      primaryKeyword: deterministic.primaryKeyword,
      secondaryKeywords: deterministic.secondaryKeywords,
      searchIntent: deterministic.searchIntent,
      recommendedWordCount: deterministic.recommendedWordCount,
      outline: deterministic.outline,
      metaTitle: deterministic.metaTitle,
      metaDescription: deterministic.metaDescription,
      callToAction: deterministic.callToAction,
      competitorAngle: deterministic.competitorAngle,
      internalLinkSuggestions: deterministic.internalLinkSuggestions,
    };

    // Only escalate to AI when caller explicitly opts in for creative expansion.
    if (data.useAiCreative === true) {
      const locationClause = business?.country ? `based in ${business.country}` : 'serving a global audience';
      const currencyClause = business?.currency ? `Workspace currency: ${business.currency}.` : '';
      const systemPrompt =
        `You are an SEO content strategist for ${business?.name ?? 'a business'} ` +
        `(${business?.industry ?? 'general'} industry, ${locationClause}). ${currencyClause} ` +
        `Refine the content brief in valid JSON with exact keys: ` +
        `{"title": string, "primaryKeyword": string, "secondaryKeywords": string[], ` +
        `"searchIntent": "informational"|"navigational"|"commercial"|"transactional", ` +
        `"recommendedWordCount": number, "outline": [{"heading": string, "level": "h2"|"h3", "talkingPoints": string[]}], ` +
        `"metaTitle": string, "metaDescription": string, "callToAction": string, ` +
        `"competitorAngle": string, "internalLinkSuggestions": string[]}`;
      try {
        const aiResult = await this.aiUsage.callAi({
          businessId,
          feature: 'seo_content_brief',
          messages: [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: `Keyword: "${data.targetKeyword}"\nContent type: ${data.contentType ?? 'landing page'}\n${data.notes ? `Notes: ${data.notes}` : ''}`,
            },
          ],
          maxTokens: 1500,
          temperature: 0.5,
          responseMode: 'structured_json',
        });
        if (aiResult?.content) {
          const cleaned = aiResult.content
            .replace(/^```json\s*/i, '')
            .replace(/^```\s*/i, '')
            .replace(/\s*```$/i, '')
            .trim();
          parsed = { ...parsed, ...(JSON.parse(cleaned) as Partial<ParsedContentBrief>) };
        }
      } catch (err: unknown) {
        this.logger.warn(`AI creative SEO expansion skipped, keeping deterministic brief: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    let pageId: string | undefined;
    if (data.targetPath) {
      const page = await this.prisma.client.seoPage.findUnique({
        where: { businessId_path: { businessId, path: data.targetPath } },
      });
      pageId = page?.id;
    }

    const brief = await this.prisma.client.contentBrief.create({
      data: {
        businessId,
        pageId,
        title: parsed.title,
        targetKeyword: data.targetKeyword,
        secondaryKeywords: parsed.secondaryKeywords ?? [],
        contentType: data.contentType ?? 'article',
        searchIntent: parsed.searchIntent,
        recommendedWordCount: parsed.recommendedWordCount ?? 1200,
        outline: parsed.outline ?? [],
        suggestedMetaTitle: parsed.metaTitle,
        suggestedMetaDescription: parsed.metaDescription,
        callToAction: parsed.callToAction,
        competitorAngle: parsed.competitorAngle,
        internalLinkSuggestions: parsed.internalLinkSuggestions ?? [],
        status: 'draft',
        priority: 'medium',
        approvalStatus: 'pending',
      },
    });

    this.events.emit('seo.content_brief_created', {
      businessId,
      briefId: brief.id,
      targetKeyword: brief.targetKeyword,
      title: brief.title,
    });

    return brief;
  }

  async generateBriefsForGaps(businessId: string, limit = 3) {
    const gaps = await this.detectContentGaps(businessId);
    const topGaps = gaps.slice(0, limit);

    const briefs = [];
    for (const gap of topGaps) {
      try {
        const brief = await this.generateBrief(businessId, {
          targetKeyword: gap.keyword,
          notes: `Content gap detected: ${gap.reason} (opportunity score: ${gap.opportunityScore})`,
        });
        briefs.push(brief);
      } catch (err: unknown) {
        this.logger.warn(`Failed to generate brief for ${gap.keyword}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    return { generated: briefs.length, briefs };
  }
}
