import { PrismaService } from '../../../core/prisma/prisma.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { ReputationService } from '../reputation.service';
import { BusinessMatchingService } from '../../ai/business-matching.service';
import { LISTED_BUSINESS, LIVE_PRODUCT, LIVE_SERVICE } from '../community-listing';
import { computeBadgesAndReputation } from '../community.service';

export interface CommunityDirectoryCommerceHost {
  readonly prisma: PrismaService;
  assertMayContact(callerBusinessId: string, targetBusinessId: string): Promise<any>;
  readonly businessSelect: Record<string, boolean>;
  readonly notifications: NotificationsService;
  readonly matching: BusinessMatchingService;
  readonly reputation: ReputationService;
}

export class CommunityDirectoryCommerceDelegate {
  constructor(private readonly host: CommunityDirectoryCommerceHost) {}

  async searchDirectory(filters: {
    search?: string;
    industry?: string;
    city?: string;
    country?: string;
    skills?: string[];
    businessStage?: string;
    acceptingWork?: boolean;
    currentCapacity?: string;
    budgetFit?: string;
    serviceType?: string;
    priceMin?: number;
    priceMax?: number;
    page?: number;
    limit?: number;
    sort?: string;
  }) {
    // V1-AR-ACCESS-2 (D-376): only businesses that opted in to the public listing, never a deleted one.
    const where: any = { ...LISTED_BUSINESS };
    const andClauses: any[] = [];

    if (filters.search) {
      andClauses.push({
        OR: [
          { name: { contains: filters.search, mode: 'insensitive' } },
          { headline: { contains: filters.search, mode: 'insensitive' } },
          { bio: { contains: filters.search, mode: 'insensitive' } },
          { positioningStatement: { contains: filters.search, mode: 'insensitive' } },
          { skills: { hasSome: [filters.search] } },
        ],
      });
    }

    if (filters.industry) where.industry = { contains: filters.industry, mode: 'insensitive' };
    if (filters.city) where.city = { contains: filters.city, mode: 'insensitive' };
    if (filters.country) where.country = { contains: filters.country, mode: 'insensitive' };
    if (filters.businessStage) where.businessStage = filters.businessStage;
    if (filters.acceptingWork !== undefined) where.acceptingWork = filters.acceptingWork;
    if (filters.currentCapacity) where.currentCapacity = filters.currentCapacity;
    if (filters.budgetFit) where.budgetFit = filters.budgetFit;
    if (filters.skills?.length) where.skills = { hasSome: filters.skills };

    if (filters.serviceType) {
      andClauses.push({
        OR: [
          { products: { some: { category: { contains: filters.serviceType, mode: 'insensitive' }, ...LIVE_PRODUCT } } },
          { services: { some: { name: { contains: filters.serviceType, mode: 'insensitive' }, ...LIVE_SERVICE } } },
          { preferredProjectTypes: { hasSome: [filters.serviceType] } },
        ],
      });
    }

    if (filters.priceMin !== undefined || filters.priceMax !== undefined) {
      const priceWhere: any = {};
      if (filters.priceMin !== undefined) priceWhere.price = { ...priceWhere.price, gte: filters.priceMin };
      if (filters.priceMax !== undefined) priceWhere.price = { ...priceWhere.price, lte: filters.priceMax };
      andClauses.push({
        OR: [
          { products: { some: { ...priceWhere, ...LIVE_PRODUCT } } },
          { services: { some: { ...priceWhere, ...LIVE_SERVICE } } },
        ],
      });
    }

    if (andClauses.length > 0) {
      where.AND = andClauses;
    }

    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;
    const skip = (page - 1) * limit;

    const orderBy =
      filters.sort === 'newest'
        ? [{ createdAt: 'desc' as const }, { id: 'desc' as const }]
        : filters.sort === 'name'
          ? [{ name: 'asc' as const }, { id: 'asc' as const }]
          : filters.sort
            ? [{ profileCompleteness: 'desc' as const }, { id: 'desc' as const }]
            : [{ profileCompleteness: 'desc' as const }, { createdAt: 'desc' as const }, { id: 'desc' as const }];

    const [data, total] = await Promise.all([
      this.host.prisma.client.business.findMany({
        where,
        select: {
          id: true,
          name: true,
          slug: true,
          logoUrl: true,
          headline: true,
          bio: true,
          industry: true,
          skills: true,
          businessStage: true,
          city: true,
          country: true,
          tagline: true,
          acceptingWork: true,
          currentCapacity: true,
          leadTime: true,
          preferredProjectTypes: true,
          budgetFit: true,
          positioningStatement: true,
          profileCompleteness: true,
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
            select: {
              communityPosts: true,
              cohortMembers: true,
              networkConnectionsTo: true,
              endorsementsReceived: true,
            },
          },
          reputation: {
            select: {
              averageRating: true,
              totalReviews: true,
              totalCompleted: true,
              isVerified: true,
              reputationScore: true,
              onTimeRate: true,
            },
          },
          createdAt: true,
        },
        skip,
        take: limit,
        orderBy,
      }),
      this.host.prisma.client.business.count({ where }),
    ]);

    const enriched = data.map((biz) => {
      const { badges, reputationScore: badgeRep } = computeBadgesAndReputation({
        profileCompleteness: biz.profileCompleteness,
        productCount: biz.products?.length ?? 0,
        serviceCount: biz.services?.length ?? 0,
        postCount: biz._count.communityPosts,
        followerCount: biz._count.networkConnectionsTo,
        endorsementCount: biz._count.endorsementsReceived ?? 0,
        cohortCount: biz._count.cohortMembers,
      });
      const rep = biz.reputation;
      if (rep?.isVerified && !badges.some((b) => b.id === 'verified_provider')) {
        badges.push({ id: 'verified_provider', label: 'Verified Provider', icon: 'shield-check' });
      }
      const reputationScore = rep && (rep.totalReviews > 0 || rep.totalCompleted > 0)
        ? rep.reputationScore
        : badgeRep;
      const { reputation, ...rest } = biz as any;
      return {
        ...rest,
        reputationScore,
        badges,
        averageRating: rep?.averageRating ?? 0,
        totalReviews: rep?.totalReviews ?? 0,
        totalCompleted: rep?.totalCompleted ?? 0,
        isVerified: rep?.isVerified ?? false,
        onTimeRate: rep?.onTimeRate ?? 0,
      };
    });

    return { data: enriched, total, page, limit };
  }

  async createQuoteRequest(fromBusinessId: string, input: {
    toBusinessId: string;
    title: string;
    description: string;
    budgetMin?: number;
    budgetMax?: number;
    currency?: string;
    timeline?: string;
    attachments?: string[];
    aiSuggestionSource?: string;
    aiSuggestionScore?: number;
  }) {
    await this.host.assertMayContact(fromBusinessId, input.toBusinessId);
    const request = await this.host.prisma.client.communityQuoteRequest.create({
      data: {
        fromBusinessId,
        toBusinessId: input.toBusinessId,
        title: input.title,
        description: input.description,
        budgetMin: input.budgetMin ?? null,
        budgetMax: input.budgetMax ?? null,
        currency: input.currency ?? 'TTD',
        timeline: input.timeline ?? null,
        attachments: input.attachments ?? [],
      },
      include: {
        fromBusiness: { select: this.host.businessSelect },
        toBusiness: { select: this.host.businessSelect },
      },
    });

    await this.host.notifications.create({
      businessId: input.toBusinessId,
      type: 'community_quote_request',
      title: 'New Quote Request',
      body: `${request.fromBusiness.name} sent you a quote request: "${input.title}"`,
      data: { quoteRequestId: request.id, fromBusinessId },
    });

    if (input.aiSuggestionSource) {
      void this.host.matching.recordSuggestionEvent(fromBusinessId, {
        eventType: 'QUOTE_REQUESTED',
        source: input.aiSuggestionSource,
        targetBusinessId: input.toBusinessId,
        score: input.aiSuggestionScore,
        metadata: { quoteRequestId: request.id, title: input.title },
      });
    }

    return request;
  }

  async listQuoteRequests(businessId: string, direction: 'sent' | 'received' = 'received') {
    const where = direction === 'sent'
      ? { fromBusinessId: businessId }
      : { toBusinessId: businessId };

    return this.host.prisma.client.communityQuoteRequest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        fromBusiness: { select: this.host.businessSelect },
        toBusiness: { select: this.host.businessSelect },
      },
    });
  }

  async respondToQuoteRequest(businessId: string, requestId: string, input: {
    status: 'RESPONDED' | 'DECLINED';
    responseNote?: string;
  }) {
    const request = await this.host.prisma.client.communityQuoteRequest.update({
      where: { id: requestId, toBusinessId: businessId },
      data: {
        status: input.status,
        responseNote: input.responseNote ?? null,
        respondedAt: new Date(),
      },
      include: {
        fromBusiness: { select: this.host.businessSelect },
        toBusiness: { select: this.host.businessSelect },
      },
    });

    const action = input.status === 'RESPONDED' ? 'responded to' : 'declined';
    await this.host.notifications.create({
      businessId: request.fromBusinessId,
      type: 'community_quote_response',
      title: `Quote Request ${input.status === 'RESPONDED' ? 'Response' : 'Declined'}`,
      body: `${request.toBusiness.name} ${action} your quote request: "${request.title}"`,
      data: { quoteRequestId: request.id, toBusinessId: businessId },
    });

    if (input.status === 'RESPONDED') {
      void this.host.matching.recordSuggestionEvent(request.fromBusinessId, {
        eventType: 'CONNECTION_MADE',
        source: 'quote_request',
        targetBusinessId: businessId,
        metadata: { quoteRequestId: request.id, title: request.title },
      });
    }

    await this.host.reputation.recalculate(businessId).catch(() => {});

    return request;
  }

  // ==========================================
  // REFERRALS
  // ==========================================

  async createReferral(fromBusinessId: string, input: {
    toBusinessId: string;
    referredToName: string;
    referredToEmail?: string;
    referredToPhone?: string;
    opportunity: string;
    context?: string;
  }) {
    await this.host.assertMayContact(fromBusinessId, input.toBusinessId);
    const referral = await this.host.prisma.client.communityReferral.create({
      data: {
        fromBusinessId,
        toBusinessId: input.toBusinessId,
        referredToName: input.referredToName,
        referredToEmail: input.referredToEmail ?? null,
        referredToPhone: input.referredToPhone ?? null,
        opportunity: input.opportunity,
        context: input.context ?? null,
      },
      include: {
        fromBusiness: { select: this.host.businessSelect },
        toBusiness: { select: this.host.businessSelect },
      },
    });

    await this.host.notifications.create({
      businessId: input.toBusinessId,
      type: 'community_referral',
      title: 'New Referral',
      body: `${referral.fromBusiness.name} referred you to ${input.referredToName} for: "${input.opportunity}"`,
      data: { referralId: referral.id, fromBusinessId },
    });

    return referral;
  }

  async listReferrals(businessId: string, direction: 'sent' | 'received' = 'received') {
    const where = direction === 'sent'
      ? { fromBusinessId: businessId }
      : { toBusinessId: businessId };

    return this.host.prisma.client.communityReferral.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        fromBusiness: { select: this.host.businessSelect },
        toBusiness: { select: this.host.businessSelect },
      },
    });
  }

  async updateReferralStatus(businessId: string, referralId: string, input: {
    status: 'VIEWED' | 'ACCEPTED' | 'COMPLETED' | 'DECLINED';
    statusNote?: string;
  }) {
    const referral = await this.host.prisma.client.communityReferral.update({
      where: { id: referralId, toBusinessId: businessId },
      data: {
        status: input.status,
        statusNote: input.statusNote ?? null,
      },
      include: {
        fromBusiness: { select: this.host.businessSelect },
        toBusiness: { select: this.host.businessSelect },
      },
    });

    if (['ACCEPTED', 'COMPLETED', 'DECLINED'].includes(input.status)) {
      await this.host.notifications.create({
        businessId: referral.fromBusinessId,
        type: 'community_referral_update',
        title: `Referral ${input.status.toLowerCase()}`,
        body: `${referral.toBusiness.name} ${input.status.toLowerCase()} your referral for "${referral.opportunity}"`,
        data: { referralId: referral.id },
      });
    }

    await Promise.all([
      this.host.reputation.recalculate(referral.fromBusinessId).catch(() => {}),
      this.host.reputation.recalculate(referral.toBusinessId).catch(() => {}),
    ]);

    return referral;
  }

  // ==========================================
  // COLLABORATION REQUESTS
  // ==========================================

  async createCollaboration(fromBusinessId: string, input: {
    toBusinessId: string;
    type?: string;
    title: string;
    scope: string;
    proposedTerms?: string;
    timeline?: string;
  }) {
    await this.host.assertMayContact(fromBusinessId, input.toBusinessId);
    const collab = await this.host.prisma.client.communityCollaboration.create({
      data: {
        fromBusinessId,
        toBusinessId: input.toBusinessId,
        type: input.type ?? 'SUBCONTRACTING',
        title: input.title,
        scope: input.scope,
        proposedTerms: input.proposedTerms ?? null,
        timeline: input.timeline ?? null,
      },
      include: {
        fromBusiness: { select: this.host.businessSelect },
        toBusiness: { select: this.host.businessSelect },
      },
    });

    await this.host.notifications.create({
      businessId: input.toBusinessId,
      type: 'community_collaboration',
      title: 'New Collaboration Proposal',
      body: `${collab.fromBusiness.name} proposed a collaboration: "${input.title}"`,
      data: { collaborationId: collab.id, fromBusinessId, type: input.type ?? 'SUBCONTRACTING' },
    });

    return collab;
  }

  async listCollaborations(businessId: string, direction: 'sent' | 'received' = 'received') {
    const where = direction === 'sent'
      ? { fromBusinessId: businessId }
      : { toBusinessId: businessId };

    return this.host.prisma.client.communityCollaboration.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        fromBusiness: { select: this.host.businessSelect },
        toBusiness: { select: this.host.businessSelect },
      },
    });
  }

  async respondToCollaboration(businessId: string, collabId: string, input: {
    status: 'ACCEPTED' | 'DECLINED';
    responseNote?: string;
  }) {
    const collab = await this.host.prisma.client.communityCollaboration.update({
      where: { id: collabId, toBusinessId: businessId },
      data: {
        status: input.status,
        responseNote: input.responseNote ?? null,
        respondedAt: new Date(),
      },
      include: {
        fromBusiness: { select: this.host.businessSelect },
        toBusiness: { select: this.host.businessSelect },
      },
    });

    const action = input.status === 'ACCEPTED' ? 'accepted' : 'declined';
    await this.host.notifications.create({
      businessId: collab.fromBusinessId,
      type: 'community_collaboration_response',
      title: `Collaboration ${input.status === 'ACCEPTED' ? 'Accepted' : 'Declined'}`,
      body: `${collab.toBusiness.name} ${action} your collaboration proposal: "${collab.title}"`,
      data: { collaborationId: collab.id },
    });

    await Promise.all([
      this.host.reputation.recalculate(collab.fromBusinessId).catch(() => {}),
      this.host.reputation.recalculate(collab.toBusinessId).catch(() => {}),
    ]);

    return collab;
  }

  // ==========================================
  // DIRECTORY LISTING
  // ==========================================

  async listDirectory(filters?: { search?: string; industry?: string; stage?: string; skill?: string; page?: number; limit?: number }) {
    // V1-AR-ACCESS-2 (D-376): only businesses that opted in to the public listing, never a deleted one.
    const where: any = { ...LISTED_BUSINESS };
    if (filters?.industry) where.industry = filters.industry;
    if (filters?.stage) where.businessStage = filters.stage;
    if (filters?.skill) where.skills = { has: filters.skill };
    if (filters?.search) {
      where.OR = [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { headline: { contains: filters.search, mode: 'insensitive' } },
        { industry: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    const page = filters?.page ?? 1;
    const limit = filters?.limit ?? 20;
    const skip = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.host.prisma.client.business.findMany({
        where,
        select: {
          id: true,
          name: true,
          slug: true,
          logoUrl: true,
          headline: true,
          bio: true,
          industry: true,
          skills: true,
          businessStage: true,
          city: true,
          country: true,
          tagline: true,
          acceptingWork: true,
          currentCapacity: true,
          leadTime: true,
          preferredProjectTypes: true,
          budgetFit: true,
          positioningStatement: true,
          profileCompleteness: true,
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
            select: {
              communityPosts: true,
              cohortMembers: true,
              networkConnectionsTo: true,
              endorsementsReceived: true,
            },
          },
          reputation: {
            select: {
              averageRating: true,
              totalReviews: true,
              totalCompleted: true,
              isVerified: true,
              reputationScore: true,
              onTimeRate: true,
            },
          },
          createdAt: true,
        },
        skip,
        take: limit,
        orderBy: [{ profileCompleteness: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.host.prisma.client.business.count({ where }),
    ]);

    const enriched = data.map((biz: any) => {
      const { reputation, ...rest } = biz;
      return {
        ...rest,
        averageRating: reputation?.averageRating ?? 0,
        totalReviews: reputation?.totalReviews ?? 0,
        totalCompleted: reputation?.totalCompleted ?? 0,
        isVerified: reputation?.isVerified ?? false,
        reputationScore: reputation?.reputationScore ?? 0,
        onTimeRate: reputation?.onTimeRate ?? 0,
      };
    });

    return { data: enriched, total, page, limit };
  }
}
