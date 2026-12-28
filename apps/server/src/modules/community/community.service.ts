import { Logger as __KfNfLogger } from '@nestjs/common';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ReputationService } from './reputation.service';
import { BusinessMatchingService } from '../ai/business-matching.service';
import { LISTED_BUSINESS } from './community-listing';
import { CommunityDirectoryCommerceDelegate, type CommunityDirectoryCommerceHost } from './delegates/community-directory-commerce.delegate';
import { CommunityMessagingTrustDelegate, type CommunityMessagingTrustHost } from './delegates/community-messaging-trust.delegate';

export const __kfNfLogger = new __KfNfLogger('NonFatalError');

export interface TrustSignals {
  reputationScore: number;
  badges: { id: string; label: string; icon: string }[];
  endorsementCount: number;
  topEndorsedSkills: { skill: string; count: number }[];
  isVerified: boolean;
  verifiedAt: string | null;
  averageRating: number;
  totalReviews: number;
  totalCompleted: number;
  completedQuotes: number;
  completedCollabs: number;
  completedReferrals: number;
  onTimeRate: number;
  responseTimeHours: number | null;
  repeatClientRate: number;
  referralsSent: number;
  referralsConverted: number;
  referralsReceived: number;
  referralsAccepted: number;
}

const BADGE_DEFINITIONS = [
  { id: 'complete_profile', label: 'Complete Profile', icon: 'shield-check', minCompleteness: 80 },
  { id: 'active_store', label: 'Active Store', icon: 'store', requiresProducts: true },
  { id: 'community_contributor', label: 'Community Contributor', icon: 'message-square', minPosts: 5 },
  { id: 'well_connected', label: 'Well Connected', icon: 'users', minFollowers: 5 },
  { id: 'endorsed', label: 'Endorsed', icon: 'award', minEndorsements: 3 },
  { id: 'cohort_member', label: 'Cohort Member', icon: 'graduation-cap', minCohorts: 1 },
] as const;

type Badge = { id: string; label: string; icon: string };

interface BadgeComputeInput {
  profileCompleteness: number;
  productCount: number;
  serviceCount: number;
  postCount: number;
  followerCount: number;
  endorsementCount: number;
  cohortCount: number;
}

export function computeBadgesAndReputation(input: BadgeComputeInput): { badges: Badge[]; reputationScore: number } {
  const badges: Badge[] = [];
  for (const def of BADGE_DEFINITIONS) {
    let earned = false;
    if ('minCompleteness' in def) earned = input.profileCompleteness >= def.minCompleteness;
    if ('requiresProducts' in def) earned = (input.productCount + input.serviceCount) > 0;
    if ('minPosts' in def) earned = input.postCount >= def.minPosts;
    if ('minFollowers' in def) earned = input.followerCount >= def.minFollowers;
    if ('minEndorsements' in def) earned = input.endorsementCount >= def.minEndorsements;
    if ('minCohorts' in def) earned = input.cohortCount >= def.minCohorts;
    if (earned) badges.push({ id: def.id, label: def.label, icon: def.icon });
  }

  const completenessScore = Math.min(input.profileCompleteness, 100) * 0.25;
  const activityScore = Math.min(input.postCount * 3, 25);
  const connectionScore = Math.min(input.followerCount * 2, 20);
  const endorsementScore = Math.min(input.endorsementCount * 5, 20);
  const badgeScore = Math.min(badges.length * (10 / BADGE_DEFINITIONS.length), 10);
  const reputationScore = Math.min(
    Math.round(completenessScore + activityScore + connectionScore + endorsementScore + badgeScore),
    100,
  );

  return { badges, reputationScore };
}

@Injectable()
export class CommunityService {
  private readonly logger = new Logger(CommunityService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(ReputationService) private readonly reputation: ReputationService,
    @Inject(BusinessMatchingService) private readonly matching: BusinessMatchingService,
  ) {}

  private _directoryCommerceDelegate?: CommunityDirectoryCommerceDelegate;
  private get directoryCommerceDelegate(): CommunityDirectoryCommerceDelegate {
    return (this._directoryCommerceDelegate ??= new CommunityDirectoryCommerceDelegate(this as unknown as CommunityDirectoryCommerceHost));
  }

  private _messagingTrustDelegate?: CommunityMessagingTrustDelegate;
  private get messagingTrustDelegate(): CommunityMessagingTrustDelegate {
    return (this._messagingTrustDelegate ??= new CommunityMessagingTrustDelegate(this as unknown as CommunityMessagingTrustHost));
  }

  async listPosts(filters?: { type?: string; tag?: string; page?: number; limit?: number }) {
    const where: any = { deletedAt: null };
    if (filters?.type) where.type = filters.type;
    if (filters?.tag) where.tags = { has: filters.tag };

    const page = filters?.page ?? 1;
    const limit = filters?.limit ?? 50;
    const skip = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.prisma.client.communityPost.findMany({
        where,
        orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        include: {
          business: {
            select: {
              id: true, name: true, logoUrl: true, headline: true, bio: true, industry: true,
              acceptingWork: true, currentCapacity: true, skills: true,
            },
          },
          _count: { select: { comments: true } },
        },
        skip,
        take: limit,
      }),
      this.prisma.client.communityPost.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  async getPost(id: string) {
    return this.prisma.client.communityPost.findFirst({
      where: { id, deletedAt: null },
      include: {
        business: { select: { id: true, name: true, logoUrl: true, headline: true, bio: true, industry: true } },
        comments: {
          include: {
            business: { select: { id: true, name: true, logoUrl: true, headline: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  async createPost(businessId: string, input: { title?: string; content: string; type?: string; tags?: string[] }) {
    const type = input.type ?? 'DISCUSSION';
    const isNeedStyle = ['QUESTION', 'OPPORTUNITY', 'HELP', 'NEED'].includes(type.toUpperCase());

    // For need-style posts, mark matching as pending immediately so the author
    // sees a "Looking for providers…" indicator while the async match runs.
    const initialMatchedProviders = isNeedStyle
      ? { status: 'pending', startedAt: new Date().toISOString(), providers: [] }
      : undefined;

    const post = await this.prisma.client.communityPost.create({
      data: {
        businessId,
        title: input.title ?? null,
        content: input.content,
        type,
        tags: input.tags ?? [],
        ...(initialMatchedProviders ? { matchedProviders: initialMatchedProviders as any } : {}),
      },
      include: {
        business: { select: { id: true, name: true, logoUrl: true, headline: true, bio: true, industry: true } },
        _count: { select: { comments: true } },
      },
    });

    // AI-powered match: notify relevant providers when a need-style post is created.
    // Run async so that post creation isn't blocked by the AI explanation call.
    // The matched providers will be persisted on the post and surfaced to the author
    // via the next /community/posts fetch.
    if (isNeedStyle) {
      this.notifyMatchedProvidersForPost(businessId, post.id, post.business.name, {
        title: input.title,
        content: input.content,
        type,
        tags: input.tags,
      }).catch(async (err) => {
        this.logger.warn(`Failed to notify matched providers for post ${post.id}: ${err?.message ?? err}`);
        // Even on failure, mark matching as complete so the UI stops showing
        // the pending state forever.
        await this.prisma.client.communityPost.update({
          where: { id: post.id },
          data: {
            matchedProviders: {
              status: 'complete',
              computedAt: new Date().toISOString(),
              providers: [],
            } as any,
          },
        }).catch(() => {});
      });
    }

    return post;
  }

  private async notifyMatchedProvidersForPost(
    fromBusinessId: string,
    postId: string,
    fromBusinessName: string,
    args: { title?: string; content: string; type?: string; tags?: string[] },
  ): Promise<void> {
    const matches = await this.matching.matchProvidersForPost({
      fromBusinessId,
      postId,
      title: args.title,
      content: args.content,
      type: args.type,
      tags: args.tags,
    }, 3);

    // Hydrate provider details so the post-author can see who was notified
    // without an extra round trip per provider.
    let hydratedProviders: Array<{
      businessId: string;
      name: string;
      logoUrl: string | null;
      headline: string | null;
      score: number;
      explanation: string;
    }> = [];

    if (matches.length > 0) {
      const providerIds = matches.map((m) => m.businessId);
      const providers = await this.prisma.client.business.findMany({
        // V1-AR-ACCESS-2 (D-376): only listed, live businesses are stored on the post.
        where: { id: { in: providerIds }, ...LISTED_BUSINESS },
        select: { id: true, name: true, logoUrl: true, headline: true },
      });
      const byId = new Map(providers.map((p) => [p.id, p]));

      hydratedProviders = matches
        .map((m) => {
          const biz = byId.get(m.businessId);
          if (!biz) return null;
          return {
            businessId: biz.id,
            name: biz.name,
            logoUrl: biz.logoUrl ?? null,
            headline: biz.headline ?? null,
            score: m.score,
            explanation: m.explanation || '',
          };
        })
        .filter((p): p is NonNullable<typeof p> => p !== null);
    }

    // Always persist a "complete" snapshot — even when there are zero matches —
    // so the UI can transition out of the "Looking for providers…" pending state
    // and show the empty / "no matches yet" feedback to the post author.
    const matchedSnapshot = {
      status: 'complete',
      computedAt: new Date().toISOString(),
      providers: hydratedProviders,
    };

    await this.prisma.client.communityPost.update({
      where: { id: postId },
      data: { matchedProviders: matchedSnapshot as any },
    }).catch((err) => {
      this.logger.warn(`Failed to persist matched providers for post ${postId}: ${err?.message ?? err}`);
    });

    if (matches.length === 0) return;

    const subject = args.title?.slice(0, 80) || args.content.slice(0, 80);
    const postSnippet = (args.title?.trim() || args.content || '').slice(0, 240);

    await Promise.all(matches.flatMap((m) => {
      const explanation = m.explanation || 'Could be a fit for you';
      const payload: Prisma.InputJsonObject = {
        postId,
        fromBusinessId,
        fromBusinessName,
        matchScore: m.score,
        explanation,
        postSnippet,
        ...(args.type ? { postType: args.type } : {}),
      };
      return [
        // Legacy notification feed (navbar bell). Includes the explanation so
        // top-level notification consumers can surface the AI reasoning too.
        this.notifications.create({
          businessId: m.businessId,
          type: 'community_post_match',
          title: 'New community post matches your skills',
          body: `${fromBusinessName} posted: "${subject}" — ${explanation}`,
          data: payload,
        }).catch(() => {}),
        // Community Notifications panel. Carries the full payload so the panel
        // can render the AI explanation, post snippet, and "View post" CTA.
        this.prisma.client.communityNotification.create({
          data: {
            businessId: m.businessId,
            type: 'community_post_match',
            title: `${fromBusinessName} posted something that matches your skills`,
            body: postSnippet,
            referenceId: postId,
            referenceType: 'POST',
            data: payload,
          },
        }).catch(() => {}),
      ];
    }));
  }

  async updatePost(businessId: string, postId: string, input: { title?: string; content?: string; type?: string; tags?: string[] }) {
    return this.prisma.client.communityPost.update({
      where: { id: postId, businessId },
      data: {
        ...(input.title !== undefined && { title: input.title }),
        ...(input.content !== undefined && { content: input.content }),
        ...(input.type !== undefined && { type: input.type }),
        ...(input.tags !== undefined && { tags: input.tags }),
      },
      include: {
        business: { select: { id: true, name: true, logoUrl: true, headline: true, bio: true, industry: true } },
        _count: { select: { comments: true } },
      },
    });
  }

  async deletePost(businessId: string, postId: string) {
    return this.prisma.client.communityPost.update({
      where: { id: postId, businessId },
      data: { deletedAt: new Date() },
    });
  }

  async likePost(postId: string, userId: string) {
    return this.prisma.client.$transaction(async (tx) => {
      const post = await tx.communityPost.findFirst({
        where: {
          id: postId,
          deletedAt: null,
          business: { deletedAt: null },
        },
        include: {
          business: { select: { id: true, publicListing: true } },
        },
      });
      if (!post) {
        throw new NotFoundException('Community post not found');
      }

      if (!post.business.publicListing) {
        const membership = await tx.membership.findFirst({
          where: { businessId: post.businessId, userId },
          select: { id: true },
        });
        if (!membership) {
          throw new NotFoundException('Community post not found');
        }
      }

      // FU-COMMUNITY-LIKE-OWN-ACTION (D-216): atomic, durable per-member idempotency
      // using AiMemory's @@unique([businessId, category, key]) with ON CONFLICT DO NOTHING
      // (no schema migration required under D-167).
      const inserted = await tx.aiMemory.createMany({
        data: [
          {
            businessId: post.businessId,
            category: 'community_post_like',
            key: `${postId}:${userId}`,
            value: '1',
            source: 'user',
            dataClass: 'GENERAL',
            moduleScope: ['community'],
          },
        ],
        skipDuplicates: true,
      });

      if (inserted.count === 0) {
        const existingPost = { ...post } as Record<string, unknown>;
        delete existingPost.business;
        return existingPost as Omit<typeof post, 'business'>;
      }

      return tx.communityPost.update({
        where: { id: postId },
        data: { likes: { increment: 1 } },
      });
    });
  }

  async addComment(businessId: string, postId: string, content: string) {
    return this.prisma.client.communityComment.create({
      data: {
        businessId,
        postId,
        content,
      },
      include: {
        business: { select: { id: true, name: true, logoUrl: true, headline: true } },
      },
    });
  }

  async deleteComment(businessId: string, commentId: string) {
    return this.prisma.client.communityComment.update({
      where: { id: commentId, businessId },
      data: { deletedAt: new Date() },
    });
  }

  async listCohorts() {
    return this.prisma.client.cohort.findMany({
      where: { isActive: true },
      include: {
        _count: { select: { members: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async joinCohort(businessId: string, cohortId: string) {
    const cohort = await this.prisma.client.cohort.findUnique({
      where: { id: cohortId },
      include: { _count: { select: { members: true } } },
    });
    if (!cohort) return null;
    if (cohort._count.members >= cohort.maxMembers) {
      return { error: 'Cohort is full' };
    }

    return this.prisma.client.cohortMember.create({
      data: { businessId, cohortId },
      include: { cohort: true },
    });
  }

  async leaveCohort(businessId: string, cohortId: string) {
    return this.prisma.client.cohortMember.delete({
      where: { cohortId_businessId: { cohortId, businessId } },
    });
  }

  async getMyCohorts(businessId: string) {
    return this.prisma.client.cohortMember.findMany({
      where: { businessId },
      include: {
        cohort: {
          include: { _count: { select: { members: true } } },
        },
      },
    });
  }

  async seedDefaultCohorts() {
    const count = await this.prisma.client.cohort.count();
    if (count > 0) return { seeded: false, message: 'Cohorts already exist' };

    const cohorts = [
      { name: 'Caribbean Founders Circle', description: 'A community for Caribbean entrepreneurs to connect, share experiences, and grow together.', maxMembers: 10, industry: 'General', isActive: true },
      { name: 'Service Business Owners', description: 'Connect with other service-based business owners to share strategies and best practices.', maxMembers: 10, industry: 'Services', isActive: true },
      { name: 'E-commerce Entrepreneurs', description: 'Join fellow e-commerce entrepreneurs to discuss online selling, marketing, and logistics.', maxMembers: 10, industry: 'Retail', isActive: true },
    ];

    for (const cohort of cohorts) {
      await this.prisma.client.cohort.create({ data: cohort });
    }

    return { seeded: true, count: cohorts.length };
  }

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
    return this.directoryCommerceDelegate.searchDirectory(filters);
  }

  // ==========================================
  // QUOTE REQUESTS
  // ==========================================

  private readonly businessSelect = { id: true, name: true, logoUrl: true, headline: true, industry: true, acceptingWork: true, currentCapacity: true, slug: true };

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
    return this.directoryCommerceDelegate.createQuoteRequest(fromBusinessId, input);
  }

  async listQuoteRequests(businessId: string, direction: 'sent' | 'received' = 'received') {
    return this.directoryCommerceDelegate.listQuoteRequests(businessId, direction);
  }

  async respondToQuoteRequest(businessId: string, requestId: string, input: {
    status: 'RESPONDED' | 'DECLINED';
    responseNote?: string;
  }) {
    return this.directoryCommerceDelegate.respondToQuoteRequest(businessId, requestId, input);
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
    return this.directoryCommerceDelegate.createReferral(fromBusinessId, input);
  }

  async listReferrals(businessId: string, direction: 'sent' | 'received' = 'received') {
    return this.directoryCommerceDelegate.listReferrals(businessId, direction);
  }

  async updateReferralStatus(businessId: string, referralId: string, input: {
    status: 'VIEWED' | 'ACCEPTED' | 'COMPLETED' | 'DECLINED';
    statusNote?: string;
  }) {
    return this.directoryCommerceDelegate.updateReferralStatus(businessId, referralId, input);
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
    return this.directoryCommerceDelegate.createCollaboration(fromBusinessId, input);
  }

  async listCollaborations(businessId: string, direction: 'sent' | 'received' = 'received') {
    return this.directoryCommerceDelegate.listCollaborations(businessId, direction);
  }

  async respondToCollaboration(businessId: string, collabId: string, input: {
    status: 'ACCEPTED' | 'DECLINED';
    responseNote?: string;
  }) {
    return this.directoryCommerceDelegate.respondToCollaboration(businessId, collabId, input);
  }

  // ==========================================
  // BUSINESS MESSAGING
  // ==========================================

  private generateThreadId(businessId1: string, businessId2: string): string {
    return this.messagingTrustDelegate.generateThreadId(businessId1, businessId2);
  }

  async sendMessage(fromBusinessId: string, input: {
    toBusinessId: string;
    content: string;
    aiDraftUsed?: boolean;
    aiSuggestionSource?: string;
  }) {
    return this.messagingTrustDelegate.sendMessage(fromBusinessId, input);
  }

  async listThreads(businessId: string) {
    return this.messagingTrustDelegate.listThreads(businessId);
  }

  async getThread(businessId: string, otherBusinessId: string) {
    return this.messagingTrustDelegate.getThread(businessId, otherBusinessId);
  }

  // ==========================================
  // SAVED BUSINESSES / SHORTLIST
  // ==========================================

  /**
   * V1-AR-ACCESS-2 (D-376): the 404 of an unknown business unless the target
   * opted in to the public listing and is not deleted. Used where a business
   * picked by id is saved or followed, which answers its card.
   */
  private async assertListedTarget(targetBusinessId: string) {
    const target = await this.prisma.client.business.findFirst({
      where: { id: targetBusinessId, ...LISTED_BUSINESS },
      select: { id: true },
    });
    if (!target) throw new NotFoundException('Business not found');
  }

  /**
   * V1-AR-ACCESS-2 (owner ruling D-377): community first contact needs a
   * target that is listed and not deleted, or one that has already contacted
   * the caller (a message, quote request, referral, collaboration or
   * collaboration request from the target to the caller). Anything else,
   * unknown ids included, is one not-found, answered before anything is written.
   */
  private async assertMayContact(callerBusinessId: string, targetBusinessId: string) {
    const target = await this.prisma.client.business.findFirst({
      where: { id: targetBusinessId, deletedAt: null },
      select: { id: true, publicListing: true },
    });
    if (target?.publicListing) return;
    if (target) {
      const inbound = { fromBusinessId: targetBusinessId, toBusinessId: callerBusinessId };
      const counts = await Promise.all([
        this.prisma.client.businessMessage.count({ where: inbound }),
        this.prisma.client.communityQuoteRequest.count({ where: inbound }),
        this.prisma.client.communityReferral.count({ where: inbound }),
        this.prisma.client.communityCollaboration.count({ where: inbound }),
        this.prisma.client.collaborationRequest.count({ where: inbound }),
      ]);
      if (counts.some((n) => n > 0)) return;
    }
    throw new NotFoundException('Business not found');
  }

  async saveBusiness(businessId: string, savedBusinessId: string, note?: string) {
    return this.messagingTrustDelegate.saveBusiness(businessId, savedBusinessId, note);
  }

  async unsaveBusiness(businessId: string, savedBusinessId: string) {
    return this.messagingTrustDelegate.unsaveBusiness(businessId, savedBusinessId);
  }

  async listSavedBusinesses(businessId: string) {
    return this.messagingTrustDelegate.listSavedBusinesses(businessId);
  }

  async isBusinessSaved(businessId: string, savedBusinessId: string) {
    return this.messagingTrustDelegate.isBusinessSaved(businessId, savedBusinessId);
  }

  // ==========================================
  // INTERACTION HISTORY
  // ==========================================

  async getInteractionHistory(businessId: string, otherBusinessId: string) {
    return this.messagingTrustDelegate.getInteractionHistory(businessId, otherBusinessId);
  }

  // ==========================================
  // DIRECTORY LISTING
  // ==========================================

  async listDirectory(filters?: { search?: string; industry?: string; stage?: string; skill?: string; page?: number; limit?: number }) {
    return this.directoryCommerceDelegate.listDirectory(filters);
  }

  async createConnection(fromBusinessId: string, toBusinessId: string, type: string = 'FOLLOW') {
    return this.messagingTrustDelegate.createConnection(fromBusinessId, toBusinessId, type);
  }

  async removeConnection(fromBusinessId: string, toBusinessId: string, type: string = 'FOLLOW') {
    return this.messagingTrustDelegate.removeConnection(fromBusinessId, toBusinessId, type);
  }

  async getConnections(businessId: string, direction: 'from' | 'to' = 'from', type?: string) {
    return this.messagingTrustDelegate.getConnections(businessId, direction, type);
  }

  async getConnectionStatus(fromBusinessId: string, toBusinessId: string) {
    return this.messagingTrustDelegate.getConnectionStatus(fromBusinessId, toBusinessId);
  }

  async createEndorsement(fromBusinessId: string, toBusinessId: string, skill: string, message?: string) {
    return this.messagingTrustDelegate.createEndorsement(fromBusinessId, toBusinessId, skill, message);
  }

  async updateEndorsement(fromBusinessId: string, toBusinessId: string, skill: string, message: string) {
    return this.messagingTrustDelegate.updateEndorsement(fromBusinessId, toBusinessId, skill, message);
  }

  async removeEndorsement(fromBusinessId: string, toBusinessId: string, skill: string) {
    return this.messagingTrustDelegate.removeEndorsement(fromBusinessId, toBusinessId, skill);
  }

  async getEndorsements(businessId: string) {
    return this.messagingTrustDelegate.getEndorsements(businessId);
  }

  async getMyEndorsementsGiven(fromBusinessId: string, toBusinessId: string) {
    return this.messagingTrustDelegate.getMyEndorsementsGiven(fromBusinessId, toBusinessId);
  }

  async getTrustSignals(businessId: string): Promise<TrustSignals> {
    return this.messagingTrustDelegate.getTrustSignals(businessId);
  }

  async getOrCreateConversation(businessIdA: string, businessIdB: string) {
    return this.messagingTrustDelegate.getOrCreateConversation(businessIdA, businessIdB);
  }

  async getConversations(businessId: string) {
    return this.messagingTrustDelegate.getConversations(businessId);
  }

  async getConversationMessages(businessId: string, conversationId: string, page = 1, limit = 50) {
    return this.messagingTrustDelegate.getConversationMessages(businessId, conversationId, page, limit);
  }

  async getUnreadMessageCount(businessId: string) {
    return this.messagingTrustDelegate.getUnreadMessageCount(businessId);
  }

  async createCollabRequest(
    fromBusinessId: string,
    toBusinessId: string,
    input: { type?: string; title: string; message?: string; aiSuggestionSource?: string },
  ) {
    return this.messagingTrustDelegate.createCollabRequest(fromBusinessId, toBusinessId, input);
  }

  async respondToCollabRequest(businessId: string, requestId: string, status: 'ACCEPTED' | 'DECLINED') {
    return this.messagingTrustDelegate.respondToCollabRequest(businessId, requestId, status);
  }

  async getCollabRequests(businessId: string, direction: 'incoming' | 'outgoing' = 'incoming', status?: string) {
    return this.messagingTrustDelegate.getCollabRequests(businessId, direction, status);
  }

  async getNotifications(businessId: string, page = 1, limit = 20) {
    return this.messagingTrustDelegate.getNotifications(businessId, page, limit);
  }

  async markNotificationRead(businessId: string, notificationId: string) {
    return this.messagingTrustDelegate.markNotificationRead(businessId, notificationId);
  }

  async markAllNotificationsRead(businessId: string) {
    return this.messagingTrustDelegate.markAllNotificationsRead(businessId);
  }

  async getUnreadNotificationCount(businessId: string) {
    return this.messagingTrustDelegate.getUnreadNotificationCount(businessId);
  }
}
