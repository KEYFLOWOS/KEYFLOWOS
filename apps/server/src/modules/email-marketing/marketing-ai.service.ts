import { Injectable, Inject, Logger, forwardRef } from '@nestjs/common';
import type { Prisma } from '@keyflow/db';
import {
  analyzeCampaignPerformanceDeterministic,
  recommendAudienceSegmentsDeterministic,
  optimizeSubjectLinesDeterministic,
  analyzeLeadFormsDeterministic,
} from '@keyflow/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AI_USAGE_PORT, type AiUsagePort } from '../../core/ports/ai-usage.port';
import { MarketingStrategyService } from './marketing-strategy.service';

interface MarketingNlSearchFilters {
  search?: string;
  isActive?: boolean | null;
  sortBy?: string;
  minSubmissions?: number | string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  hasRecipients?: boolean;
}

interface MarketingNlSearchPayload {
  type?: string;
  filters?: MarketingNlSearchFilters;
}

interface FormFieldLike {
  name?: string;
  label?: string;
}

@Injectable()
export class MarketingAiService {
  private readonly logger = new Logger(MarketingAiService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AI_USAGE_PORT) private readonly aiUsage: AiUsagePort,
    @Inject(forwardRef(() => MarketingStrategyService)) private readonly strategyService: MarketingStrategyService,
  ) {}

  private get db() {
    return this.prisma.client;
  }

  sanitizeAiInput(input: string, maxLen = 500): string {
    let sanitized = input;
    const injectionPatterns = [
      /<\|system\|>/gi,
      /<\|user\|>/gi,
      /<\|assistant\|>/gi,
      /\[INST\]/gi,
      /\[\/INST\]/gi,
      /<<SYS>>/gi,
      /<<\/SYS>>/gi,
      /<\/s>/gi,
      /^Human:/gim,
      /^Assistant:/gim,
      /^System:/gim,
    ];
    for (const pattern of injectionPatterns) {
      sanitized = sanitized.replace(pattern, '');
    }
    // eslint-disable-next-line no-control-regex
    sanitized = sanitized.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
    return sanitized.slice(0, maxLen);
  }

  async naturalLanguageSearch(businessId: string, query: string) {
    const start = Date.now();
    const sanitized = this.sanitizeAiInput(query, 500);

    const [campaigns] = await Promise.all([
      this.db.emailCampaign.findMany({
        where: { businessId, deletedAt: null },
        select: {
          id: true, name: true, subject: true, status: true,
          totalRecipients: true, sentCount: true, openCount: true, clickCount: true,
          sentAt: true, createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.db.leadForm.findMany({
        where: { businessId, deletedAt: null },
        select: {
          id: true, name: true, isActive: true, createdAt: true,
          _count: { select: { submissions: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    const knownStatuses = [...new Set(campaigns.map(c => c.status))];

    const prompt = `You are a Marketing search translator for a Caribbean service business (TTD currency, Trinidad & Tobago).
Convert a natural language query into structured Marketing filter parameters.

Available data types: campaigns, forms

Campaign filter fields:
- type: "campaigns"
- search: text search across name, subject
- status: campaign status (known: ${knownStatuses.join(', ') || 'DRAFT, SENT, SCHEDULED'})
- dateFrom: ISO date string
- dateTo: ISO date string
- hasRecipients: boolean (only campaigns with recipients)
- sortBy: newest|oldest|openRate|clickRate|recipients

Form filter fields:
- type: "forms"
- search: text search across name, description
- isActive: boolean
- minSubmissions: minimum submission count
- sortBy: newest|oldest|submissions

Respond in valid JSON:
{
  "type": "campaigns|forms",
  "filters": { ... relevant filters only ... },
  "interpretation": "What you understood the user wants",
  "confidence": 0.9
}

Only include filters relevant to the query. Current date: ${new Date().toISOString()}.`;

    const result = await this.aiUsage.callAi({
      businessId,
      feature: 'marketing_nl_search',
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: sanitized },
      ],
      maxTokens: 600,
      temperature: 0.2,
      outputCategory: 'general',
      responseMode: 'structured_json',
    });

    const duration = Date.now() - start;
    if (duration > 1000) this.logger.warn(`Marketing NL search took ${duration}ms`);

    try {
      const parsed = JSON.parse(result.content);
      const resultData = await this.executeNlSearch(businessId, parsed);
      return { ...parsed, results: resultData };
    } catch (err) { this.logger.warn(`[marketing-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return { type: 'campaigns', filters: {}, interpretation: result.content, confidence: 0, results: [] };
    }
  }

  private async executeNlSearch(businessId: string, parsed: MarketingNlSearchPayload) {
    const { type, filters } = parsed;
    if (!filters) return [];

    if (type === 'forms') {
      const where: Prisma.LeadFormWhereInput = { businessId, deletedAt: null };
      if (filters.search) where.name = { contains: filters.search, mode: 'insensitive' };
      if (filters.isActive !== undefined && filters.isActive !== null) where.isActive = filters.isActive;
      const orderBy: Prisma.LeadFormOrderByWithRelationInput = {};
      if (filters.sortBy === 'oldest') orderBy.createdAt = 'asc';
      else if (filters.sortBy === 'submissions') orderBy.submissions = { _count: 'desc' };
      else orderBy.createdAt = 'desc';
      const results = await this.db.leadForm.findMany({
        where,
        orderBy: filters.sortBy === 'submissions' ? undefined : orderBy,
        take: 50,
        include: { _count: { select: { submissions: true } } },
      });
      if (filters.minSubmissions) {
        return results.filter((f) => f._count.submissions >= Number(filters.minSubmissions));
      }
      return results;
    }

    const where: Prisma.EmailCampaignWhereInput = { businessId, deletedAt: null };
    if (filters.search) {
      where.OR = [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { subject: { contains: filters.search, mode: 'insensitive' } },
      ];
    }
    if (filters.status) where.status = filters.status;
    if (filters.dateFrom || filters.dateTo) {
      const createdAtFilter: Prisma.DateTimeFilter = {};
      if (filters.dateFrom) createdAtFilter.gte = new Date(filters.dateFrom);
      if (filters.dateTo) createdAtFilter.lte = new Date(filters.dateTo);
      where.createdAt = createdAtFilter;
    }
    if (filters.hasRecipients) where.totalRecipients = { gt: 0 };
    const orderBy: Prisma.EmailCampaignOrderByWithRelationInput = {};
    if (filters.sortBy === 'oldest') orderBy.createdAt = 'asc';
    else if (filters.sortBy === 'openRate') orderBy.openCount = 'desc';
    else if (filters.sortBy === 'clickRate') orderBy.clickCount = 'desc';
    else if (filters.sortBy === 'recipients') orderBy.totalRecipients = 'desc';
    else orderBy.createdAt = 'desc';

    return this.db.emailCampaign.findMany({
      where,
      orderBy,
      take: 50,
      include: { _count: { select: { recipients: true } } },
    });
  }

  async campaignContentGenerator(businessId: string, query: string) {
    const start = Date.now();
    const sanitized = this.sanitizeAiInput(query, 500);
    const context = await this.strategyService.buildMarketingContext(businessId);

    const prompt = `You are an email marketing content AI for a Caribbean service business (TTD currency, Trinidad & Tobago).
Generate compelling email campaign content based on the user's request and business context.

Business Context:
${context}

Generate professional email content that resonates with Caribbean audiences.
Consider local culture, language nuances, and business practices common in Trinidad & Tobago.

Respond in valid JSON:
{
  "subject": "Email subject line",
  "previewText": "Preview text for email clients",
  "body": "Full HTML email body content",
  "callToAction": "Primary CTA text",
  "ctaUrl": "Suggested CTA URL path",
  "tone": "professional|friendly|urgent|promotional",
  "targetAudience": "Description of ideal audience for this email",
  "suggestedSegment": { "tags": [], "status": null },
  "alternativeSubjects": ["Subject option 2", "Subject option 3"],
  "sendTimeRecommendation": "Best time to send this email",
  "estimatedEngagement": { "openRate": "15-25%", "clickRate": "3-8%" }
}`;

    const result = await this.aiUsage.callAi({
      businessId,
      feature: 'marketing_campaign_content',
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: sanitized },
      ],
      maxTokens: 2000,
      temperature: 0.6,
      outputCategory: 'marketing',
    });

    const duration = Date.now() - start;
    if (duration > 1000) this.logger.warn(`Campaign content generation took ${duration}ms`);

    try {
      return JSON.parse(result.content);
    } catch (err) { this.logger.warn(`[marketing-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return {
        subject: 'Generated Campaign',
        previewText: '',
        body: result.content,
        callToAction: 'Learn More',
        ctaUrl: '/',
        tone: 'professional',
        targetAudience: 'All contacts',
        suggestedSegment: { tags: [], status: null },
        alternativeSubjects: [],
        sendTimeRecommendation: 'Tuesday or Thursday, 10:00 AM AST',
        estimatedEngagement: { openRate: '15-25%', clickRate: '3-8%' },
      };
    }
  }

  async campaignPerformanceAnalyzer(businessId: string, _query: string) {
    // LC-D40a: 100% deterministic Wilson 95% CI, z-test trend detection, and benchmark scoring (0 AI tokens).
    const campaigns = await this.db.emailCampaign.findMany({
      where: { businessId, deletedAt: null, status: 'SENT' },
      select: {
        id: true, name: true, subject: true, sentAt: true,
        totalRecipients: true, sentCount: true, openCount: true, clickCount: true,
      },
      orderBy: { sentAt: 'desc' },
      take: 50,
    });

    return analyzeCampaignPerformanceDeterministic(
      campaigns.map((c) => ({
        id: c.id,
        name: c.name,
        subject: c.subject,
        sentAt: c.sentAt,
        totalRecipients: c.totalRecipients ?? 0,
        sentCount: c.sentCount ?? 0,
        openCount: c.openCount ?? 0,
        clickCount: c.clickCount ?? 0,
      })),
    );
  }

  async audienceSegmentAdvisor(businessId: string, _query: string) {
    // LC-D40a: 100% deterministic lifecycle, recency, and tag-cohort segmentation (0 AI tokens).
    const contacts = await this.db.contact.findMany({
      where: { businessId, deletedAt: null },
      select: {
        id: true, email: true, status: true, tags: true, source: true, createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });

    return recommendAudienceSegmentsDeterministic(contacts);
  }

  async subjectLineOptimizer(businessId: string, query: string) {
    // LC-D40a: 100% deterministic SpamAssassin/RFC-5322 subject linting & historical open-rate lift (0 AI tokens).
    const sanitized = this.sanitizeAiInput(query, 500);
    const sentCampaigns = await this.db.emailCampaign.findMany({
      where: { businessId, deletedAt: null, status: 'SENT' },
      select: { subject: true, openCount: true, sentCount: true },
      orderBy: { sentAt: 'desc' },
      take: 30,
    });

    return optimizeSubjectLinesDeterministic(
      sanitized,
      sentCampaigns.map((c) => ({
        subject: c.subject,
        openCount: c.openCount ?? 0,
        sentCount: c.sentCount ?? 0,
      })),
    );
  }

  async leadFormOptimizer(businessId: string, _query: string) {
    // LC-D40a: 100% deterministic form-friction & monthly velocity scoring (0 AI tokens).
    const forms = await this.db.leadForm.findMany({
      where: { businessId, deletedAt: null },
      select: {
        id: true, name: true, fields: true, isActive: true,
        _count: { select: { submissions: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const submissions = await this.db.leadFormSubmission.findMany({
      where: { businessId },
      select: { formId: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });

    const submissionsByMonth: Record<string, number> = {};
    for (const s of submissions) {
      const month = new Date(s.createdAt).toISOString().slice(0, 7);
      submissionsByMonth[month] = (submissionsByMonth[month] || 0) + 1;
    }

    return analyzeLeadFormsDeterministic(
      forms.map((f) => ({
        id: f.id,
        name: f.name,
        isActive: f.isActive,
        fields: Array.isArray(f.fields) ? (f.fields as unknown as Array<FormFieldLike & { type?: string; required?: boolean }>) : [],
        submissionsCount: f._count.submissions,
      })),
      submissionsByMonth,
    );
  }

}
