import { PrismaService } from '../../../core/prisma/prisma.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { ReputationService } from '../reputation.service';
import { BusinessMatchingService } from '../../ai/business-matching.service';
import { LISTED_BUSINESS } from '../community-listing';
import { __kfNfLogger, computeBadgesAndReputation, type TrustSignals } from '../community.service';

const BUSINESS_SELECT = { id: true, name: true, logoUrl: true, headline: true, industry: true, acceptingWork: true, currentCapacity: true, slug: true };

export interface CommunityMessagingTrustHost {
  assertMayContact(callerBusinessId: string, targetBusinessId: string): Promise<any>;
  readonly prisma: PrismaService;
  readonly businessSelect: Record<string, boolean>;
  readonly notifications: NotificationsService;
  readonly matching: BusinessMatchingService;
  assertListedTarget(targetBusinessId: string): Promise<any>;
  readonly reputation: ReputationService;
}

export class CommunityMessagingTrustDelegate {
  constructor(private readonly host: CommunityMessagingTrustHost) {}

  // ==========================================
  // BUSINESS MESSAGING
  // ==========================================

  generateThreadId(businessId1: string, businessId2: string): string {
    const sorted = [businessId1, businessId2].sort();
    return `thread_${sorted[0]}_${sorted[1]}`;
  }

  async sendMessage(fromBusinessId: string, input: {
    toBusinessId: string;
    content: string;
    aiDraftUsed?: boolean;
    aiSuggestionSource?: string;
  }) {
    await this.host.assertMayContact(fromBusinessId, input.toBusinessId);
    const threadId = this.generateThreadId(fromBusinessId, input.toBusinessId);

    const message = await this.host.prisma.client.businessMessage.create({
      data: {
        fromBusinessId,
        toBusinessId: input.toBusinessId,
        threadId,
        content: input.content,
      },
      include: {
        fromBusiness: { select: BUSINESS_SELECT },
        toBusiness: { select: BUSINESS_SELECT },
      },
    });

    await this.host.notifications.create({
      businessId: input.toBusinessId,
      type: 'community_message',
      title: 'New Message',
      body: `${message.fromBusiness.name} sent you a message`,
      data: { messageId: message.id, threadId, fromBusinessId },
    });

    if (input.aiDraftUsed || input.aiSuggestionSource) {
      const source = input.aiSuggestionSource || 'message_modal';
      if (input.aiDraftUsed) {
        void this.host.matching.recordSuggestionEvent(fromBusinessId, {
          eventType: 'INTRO_DRAFT_USED',
          source,
          targetBusinessId: input.toBusinessId,
          metadata: { messageId: message.id },
        });
      }
      void this.host.matching.recordSuggestionEvent(fromBusinessId, {
        eventType: 'MESSAGE_SENT',
        source,
        targetBusinessId: input.toBusinessId,
        metadata: { messageId: message.id, aiDraftUsed: !!input.aiDraftUsed },
      });
    }

    return message;
  }

  async listThreads(businessId: string) {
    const messages = await this.host.prisma.client.businessMessage.findMany({
      where: {
        OR: [
          { fromBusinessId: businessId },
          { toBusinessId: businessId },
        ],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        fromBusiness: { select: BUSINESS_SELECT },
        toBusiness: { select: BUSINESS_SELECT },
      },
    });

    const threadMap = new Map<string, {
      threadId: string;
      otherBusiness: any;
      lastMessage: any;
      unreadCount: number;
    }>();

    for (const msg of messages) {
      const tid = msg.threadId ?? this.generateThreadId(msg.fromBusinessId, msg.toBusinessId);
      if (!threadMap.has(tid)) {
        const otherBusiness = msg.fromBusinessId === businessId ? msg.toBusiness : msg.fromBusiness;
        threadMap.set(tid, {
          threadId: tid,
          otherBusiness,
          lastMessage: msg,
          unreadCount: 0,
        });
      }
      if (msg.toBusinessId === businessId && !msg.read) {
        const existing = threadMap.get(tid)!;
        existing.unreadCount++;
      }
    }

    return Array.from(threadMap.values());
  }

  async getThread(businessId: string, otherBusinessId: string) {
    const threadId = this.generateThreadId(businessId, otherBusinessId);

    const messages = await this.host.prisma.client.businessMessage.findMany({
      where: { threadId },
      orderBy: { createdAt: 'asc' },
      include: {
        fromBusiness: { select: BUSINESS_SELECT },
      },
    });
    // V1-AR-ACCESS-2 (D-376, D-377): the other business is named when a thread
    // between the two exists, or when it is listed and not deleted; otherwise
    // the answer is the unknown id's (no messages, otherBusiness null).
    const otherBusiness = messages.length > 0
      ? await this.host.prisma.client.business.findUnique({ where: { id: otherBusinessId }, select: BUSINESS_SELECT })
      : await this.host.prisma.client.business.findFirst({ where: { id: otherBusinessId, ...LISTED_BUSINESS }, select: BUSINESS_SELECT });

    await this.host.prisma.client.businessMessage.updateMany({
      where: { threadId, toBusinessId: businessId, read: false },
      data: { read: true, readAt: new Date() },
    });

    return { messages, otherBusiness };
  }

  async saveBusiness(businessId: string, savedBusinessId: string, note?: string) {
    await this.host.assertListedTarget(savedBusinessId);
    return this.host.prisma.client.savedBusiness.upsert({
      where: { businessId_savedBusinessId: { businessId, savedBusinessId } },
      create: { businessId, savedBusinessId, note: note ?? null },
      update: { note: note ?? undefined },
      include: {
        savedBusiness: { select: { id: true, name: true, logoUrl: true, headline: true, industry: true, acceptingWork: true, currentCapacity: true, slug: true, bio: true, city: true, country: true, skills: true } },
      },
    });
  }

  async unsaveBusiness(businessId: string, savedBusinessId: string) {
    return this.host.prisma.client.savedBusiness.delete({
      where: { businessId_savedBusinessId: { businessId, savedBusinessId } },
    });
  }

  async listSavedBusinesses(businessId: string) {
    return this.host.prisma.client.savedBusiness.findMany({
      // V1-AR-ACCESS-2 (D-376): the shortlist shows listed, live businesses only.
      where: { businessId, savedBusiness: { ...LISTED_BUSINESS } },
      orderBy: { createdAt: 'desc' },
      include: {
        savedBusiness: { select: { id: true, name: true, logoUrl: true, headline: true, industry: true, acceptingWork: true, currentCapacity: true, slug: true, bio: true, city: true, country: true, skills: true } },
      },
    });
  }

  async isBusinessSaved(businessId: string, savedBusinessId: string) {
    const record = await this.host.prisma.client.savedBusiness.findUnique({
      where: { businessId_savedBusinessId: { businessId, savedBusinessId } },
    });
    return { saved: !!record };
  }

  // ==========================================
  // INTERACTION HISTORY
  // ==========================================

  async getInteractionHistory(businessId: string, otherBusinessId: string) {
    const [quoteRequests, referrals, collaborations, messages] = await Promise.all([
      this.host.prisma.client.communityQuoteRequest.findMany({
        where: {
          OR: [
            { fromBusinessId: businessId, toBusinessId: otherBusinessId },
            { fromBusinessId: otherBusinessId, toBusinessId: businessId },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      this.host.prisma.client.communityReferral.findMany({
        where: {
          OR: [
            { fromBusinessId: businessId, toBusinessId: otherBusinessId },
            { fromBusinessId: otherBusinessId, toBusinessId: businessId },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      this.host.prisma.client.communityCollaboration.findMany({
        where: {
          OR: [
            { fromBusinessId: businessId, toBusinessId: otherBusinessId },
            { fromBusinessId: otherBusinessId, toBusinessId: businessId },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      this.host.prisma.client.businessMessage.findMany({
        where: {
          OR: [
            { fromBusinessId: businessId, toBusinessId: otherBusinessId },
            { fromBusinessId: otherBusinessId, toBusinessId: businessId },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
    ]);

    return { quoteRequests, referrals, collaborations, recentMessages: messages };
  }

  async createConnection(fromBusinessId: string, toBusinessId: string, type: string = 'FOLLOW') {
    if (fromBusinessId === toBusinessId) return { error: 'Cannot connect to yourself' };

    const existing = await this.host.prisma.client.networkConnection.findUnique({
      where: {
        fromBusinessId_toBusinessId_type: { fromBusinessId, toBusinessId, type },
      },
    });
    if (existing) return existing;
    await this.host.assertListedTarget(toBusinessId);

    return this.host.prisma.client.networkConnection.create({
      data: { fromBusinessId, toBusinessId, type },
    });
  }

  async removeConnection(fromBusinessId: string, toBusinessId: string, type: string = 'FOLLOW') {
    try {
      return await this.host.prisma.client.networkConnection.delete({
        where: {
          fromBusinessId_toBusinessId_type: { fromBusinessId, toBusinessId, type },
        },
      });
    } catch (__nfErr) { __kfNfLogger.warn(`[community.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
      return null;
    }
  }

  async getConnections(businessId: string, direction: 'from' | 'to' = 'from', type?: string) {
    // V1-AR-ACCESS-2 (D-376): the businesses the caller follows are shown while
    // they are listed and live; those that follow the caller are unchanged.
    const where: any = direction === 'from'
      ? { fromBusinessId: businessId, toBusiness: { ...LISTED_BUSINESS } }
      : { toBusinessId: businessId };
    if (type) where.type = type;

    return this.host.prisma.client.networkConnection.findMany({
      where,
      include: {
        fromBusiness: {
          select: { id: true, name: true, logoUrl: true, headline: true, industry: true, acceptingWork: true, currentCapacity: true, slug: true },
        },
        toBusiness: {
          select: { id: true, name: true, logoUrl: true, headline: true, industry: true, acceptingWork: true, currentCapacity: true, slug: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getConnectionStatus(fromBusinessId: string, toBusinessId: string) {
    const connections = await this.host.prisma.client.networkConnection.findMany({
      where: { fromBusinessId, toBusinessId },
    });
    return {
      following: connections.some((c) => c.type === 'FOLLOW'),
      saved: connections.some((c) => c.type === 'SAVE'),
    };
  }

  async createEndorsement(fromBusinessId: string, toBusinessId: string, skill: string, message?: string) {
    if (fromBusinessId === toBusinessId) return { error: 'Cannot endorse yourself' };

    const isConnected = await this.host.prisma.client.networkConnection.findFirst({
      where: {
        OR: [
          { fromBusinessId, toBusinessId, type: 'FOLLOW' },
          { fromBusinessId: toBusinessId, toBusinessId: fromBusinessId, type: 'FOLLOW' },
        ],
      },
    });
    if (!isConnected) return { error: 'Must be connected to endorse' };

    const existing = await this.host.prisma.client.endorsement.findUnique({
      where: {
        fromBusinessId_toBusinessId_skill: { fromBusinessId, toBusinessId, skill },
      },
    });
    if (existing) return { error: 'Already endorsed this skill' };

    const endorsement = await this.host.prisma.client.endorsement.create({
      data: { fromBusinessId, toBusinessId, skill, message: message ?? null },
      include: {
        fromBusiness: { select: { id: true, name: true, logoUrl: true, headline: true } },
      },
    });

    this.host.notifications.create({
      businessId: toBusinessId,
      type: 'endorsement',
      title: `${endorsement.fromBusiness.name} endorsed your skill`,
      body: `${endorsement.fromBusiness.name} endorsed you for "${skill}"`,
      data: {
        endorserBusinessId: fromBusinessId,
        endorserName: endorsement.fromBusiness.name,
        skill,
        link: `/app/command-center`,
      },
    }).catch(() => {});

    return endorsement;
  }

  async updateEndorsement(fromBusinessId: string, toBusinessId: string, skill: string, message: string) {
    const endorsement = await this.host.prisma.client.endorsement.findUnique({
      where: {
        fromBusinessId_toBusinessId_skill: { fromBusinessId, toBusinessId, skill },
      },
    });
    if (!endorsement) return { error: 'Endorsement not found' };

    return this.host.prisma.client.endorsement.update({
      where: {
        fromBusinessId_toBusinessId_skill: { fromBusinessId, toBusinessId, skill },
      },
      data: { message: message || null },
      include: {
        fromBusiness: { select: { id: true, name: true, logoUrl: true, headline: true } },
      },
    });
  }

  async removeEndorsement(fromBusinessId: string, toBusinessId: string, skill: string) {
    try {
      return await this.host.prisma.client.endorsement.delete({
        where: {
          fromBusinessId_toBusinessId_skill: { fromBusinessId, toBusinessId, skill },
        },
      });
    } catch (__nfErr) { __kfNfLogger.warn(`[community.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
      return null;
    }
  }

  async getEndorsements(businessId: string) {
    const endorsements = await this.host.prisma.client.endorsement.findMany({
      where: { toBusinessId: businessId },
      include: {
        fromBusiness: { select: { id: true, name: true, logoUrl: true, headline: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const skillMap = new Map<string, number>();
    for (const e of endorsements) {
      skillMap.set(e.skill, (skillMap.get(e.skill) || 0) + 1);
    }
    const topSkills = Array.from(skillMap.entries())
      .map(([skill, count]) => ({ skill, count }))
      .sort((a, b) => b.count - a.count);

    return { endorsements, topSkills, total: endorsements.length };
  }

  async getMyEndorsementsGiven(fromBusinessId: string, toBusinessId: string) {
    return this.host.prisma.client.endorsement.findMany({
      where: { fromBusinessId, toBusinessId },
      select: { skill: true, message: true },
    });
  }

  async getTrustSignals(businessId: string): Promise<TrustSignals> {
    // V1-AR-ACCESS-2 (D-376): an unlisted or deleted business answers the empty signals of an unknown id.
    const business = await this.host.prisma.client.business.findFirst({
      where: { id: businessId, ...LISTED_BUSINESS },
      select: {
        profileCompleteness: true,
        acceptingWork: true,
        _count: {
          select: {
            communityPosts: true,
            cohortMembers: true,
            networkConnectionsTo: true,
            endorsementsReceived: true,
            products: true,
            services: true,
          },
        },
      },
    });

    if (!business) return {
      reputationScore: 0, badges: [], endorsementCount: 0, topEndorsedSkills: [],
      isVerified: false, verifiedAt: null, averageRating: 0, totalReviews: 0,
      totalCompleted: 0, completedQuotes: 0, completedCollabs: 0, completedReferrals: 0,
      onTimeRate: 0, responseTimeHours: null, repeatClientRate: 0,
      referralsSent: 0, referralsConverted: 0, referralsReceived: 0, referralsAccepted: 0,
    };

    const [endorsementData, repSnap] = await Promise.all([
      this.getEndorsements(businessId),
      this.host.reputation.getOrCompute(businessId),
    ]);

    const { badges, reputationScore: badgeRep } = computeBadgesAndReputation({
      profileCompleteness: business.profileCompleteness,
      productCount: business._count.products,
      serviceCount: business._count.services,
      postCount: business._count.communityPosts,
      followerCount: business._count.networkConnectionsTo,
      endorsementCount: endorsementData.total,
      cohortCount: business._count.cohortMembers,
    });

    if (repSnap.isVerified && !badges.some((b) => b.id === 'verified_provider')) {
      badges.push({ id: 'verified_provider', label: 'Verified Provider', icon: 'shield-check' });
    }

    const reputationScore = repSnap.totalReviews > 0 || repSnap.totalCompleted > 0
      ? repSnap.reputationScore
      : badgeRep;

    return {
      reputationScore,
      badges,
      endorsementCount: endorsementData.total,
      topEndorsedSkills: endorsementData.topSkills.slice(0, 5),
      isVerified: repSnap.isVerified,
      verifiedAt: repSnap.verifiedAt ? repSnap.verifiedAt.toISOString() : null,
      averageRating: repSnap.averageRating,
      totalReviews: repSnap.totalReviews,
      totalCompleted: repSnap.totalCompleted,
      completedQuotes: repSnap.completedQuotes,
      completedCollabs: repSnap.completedCollabs,
      completedReferrals: repSnap.completedReferrals,
      onTimeRate: repSnap.onTimeRate,
      responseTimeHours: repSnap.responseTimeHours,
      repeatClientRate: repSnap.repeatClientRate,
      referralsSent: repSnap.referralsSent,
      referralsConverted: repSnap.referralsConverted,
      referralsReceived: repSnap.referralsReceived,
      referralsAccepted: repSnap.referralsAccepted,
    };
  }

  async getOrCreateConversation(businessIdA: string, businessIdB: string) {
    if (businessIdA === businessIdB) return { error: 'Cannot message yourself' };

    const [participantAId, participantBId] = [businessIdA, businessIdB].sort();

    const existing = await this.host.prisma.client.conversation.findUnique({
      where: { participantAId_participantBId: { participantAId, participantBId } },
      include: {
        participantA: { select: BUSINESS_SELECT },
        participantB: { select: BUSINESS_SELECT },
      },
    });
    if (existing) return existing;

    return this.host.prisma.client.conversation.create({
      data: { participantAId, participantBId },
      include: {
        participantA: { select: BUSINESS_SELECT },
        participantB: { select: BUSINESS_SELECT },
      },
    });
  }

  async getConversations(businessId: string) {
    const conversations = await this.host.prisma.client.conversation.findMany({
      where: {
        OR: [
          { participantAId: businessId },
          { participantBId: businessId },
        ],
      },
      include: {
        participantA: { select: BUSINESS_SELECT },
        participantB: { select: BUSINESS_SELECT },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: {
            senderBusiness: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { lastMessageAt: 'desc' },
    });

    return conversations.map((c) => {
      const otherBusiness = c.participantAId === businessId ? c.participantB : c.participantA;
      const lastMessage = c.messages[0] ?? null;
      return {
        id: c.id,
        otherBusiness,
        lastMessage: lastMessage ? {
          id: lastMessage.id,
          content: lastMessage.content,
          senderName: lastMessage.senderBusiness.name,
          isMine: lastMessage.senderBusinessId === businessId,
          createdAt: lastMessage.createdAt,
          readAt: lastMessage.readAt,
        } : null,
        lastMessageAt: c.lastMessageAt,
        createdAt: c.createdAt,
      };
    });
  }

  async getConversationMessages(businessId: string, conversationId: string, page = 1, limit = 50) {
    const conversation = await this.host.prisma.client.conversation.findFirst({
      where: {
        id: conversationId,
        OR: [
          { participantAId: businessId },
          { participantBId: businessId },
        ],
      },
      include: {
        participantA: { select: BUSINESS_SELECT },
        participantB: { select: BUSINESS_SELECT },
      },
    });

    if (!conversation) return { error: 'Conversation not found' };

    const skip = (page - 1) * limit;
    const [messages, total] = await Promise.all([
      this.host.prisma.client.directMessage.findMany({
        where: { conversationId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: {
          senderBusiness: { select: BUSINESS_SELECT },
        },
        skip,
        take: limit,
      }),
      this.host.prisma.client.directMessage.count({ where: { conversationId } }),
    ]);

    await this.host.prisma.client.directMessage.updateMany({
      where: {
        conversationId,
        senderBusinessId: { not: businessId },
        readAt: null,
      },
      data: { readAt: new Date() },
    });

    const otherBusiness = conversation.participantAId === businessId
      ? conversation.participantB : conversation.participantA;

    return { messages, total, page, limit, otherBusiness, conversationId };
  }

  async getUnreadMessageCount(businessId: string) {
    const conversations = await this.host.prisma.client.conversation.findMany({
      where: {
        OR: [
          { participantAId: businessId },
          { participantBId: businessId },
        ],
      },
      select: { id: true },
    });

    if (conversations.length === 0) return { count: 0 };

    const count = await this.host.prisma.client.directMessage.count({
      where: {
        conversationId: { in: conversations.map((c) => c.id) },
        senderBusinessId: { not: businessId },
        readAt: null,
      },
    });

    return { count };
  }

  async createCollabRequest(
    fromBusinessId: string,
    toBusinessId: string,
    input: { type?: string; title: string; message?: string; aiSuggestionSource?: string },
  ) {
    if (fromBusinessId === toBusinessId) return { error: 'Cannot send a request to yourself' };
    await this.host.assertMayContact(fromBusinessId, toBusinessId);

    const existing = await this.host.prisma.client.collaborationRequest.findFirst({
      where: {
        fromBusinessId,
        toBusinessId,
        status: 'PENDING',
      },
    });
    if (existing) return { error: 'You already have a pending request with this business' };

    const request = await this.host.prisma.client.collaborationRequest.create({
      data: {
        fromBusinessId,
        toBusinessId,
        type: input.type ?? 'COLLABORATION',
        title: input.title,
        message: input.message ?? null,
      },
      include: {
        fromBusiness: { select: BUSINESS_SELECT },
        toBusiness: { select: BUSINESS_SELECT },
      },
    });

    await this.host.prisma.client.communityNotification.create({
      data: {
        businessId: toBusinessId,
        type: 'COLLAB_REQUEST',
        title: `${request.fromBusiness.name} sent you a ${request.type.toLowerCase()} request`,
        body: request.title,
        referenceId: request.id,
        referenceType: 'COLLAB_REQUEST',
      },
    });

    if (input.aiSuggestionSource) {
      void this.host.matching.recordSuggestionEvent(fromBusinessId, {
        eventType: 'COLLAB_CREATED',
        source: input.aiSuggestionSource,
        targetBusinessId: toBusinessId,
        metadata: { collabRequestId: request.id, type: request.type, title: request.title },
      });
    }

    return request;
  }

  async respondToCollabRequest(businessId: string, requestId: string, status: 'ACCEPTED' | 'DECLINED') {
    const request = await this.host.prisma.client.collaborationRequest.findFirst({
      where: { id: requestId, toBusinessId: businessId, status: 'PENDING' },
      include: {
        toBusiness: { select: { name: true } },
      },
    });
    if (!request) return { error: 'Request not found or already responded' };

    const updated = await this.host.prisma.client.collaborationRequest.update({
      where: { id: requestId },
      data: { status, respondedAt: new Date() },
      include: {
        fromBusiness: { select: BUSINESS_SELECT },
        toBusiness: { select: BUSINESS_SELECT },
      },
    });

    if (status === 'ACCEPTED') {
      void this.host.matching.recordSuggestionEvent(request.fromBusinessId, {
        eventType: 'CONNECTION_MADE',
        source: 'collab_request',
        targetBusinessId: request.toBusinessId,
        metadata: { collabRequestId: request.id, type: request.type },
      });
    }

    await this.host.prisma.client.communityNotification.create({
      data: {
        businessId: request.fromBusinessId,
        type: 'COLLAB_RESPONSE',
        title: `${request.toBusiness.name} ${status.toLowerCase()} your ${request.type.toLowerCase()} request`,
        body: request.title,
        referenceId: request.id,
        referenceType: 'COLLAB_REQUEST',
      },
    });

    return updated;
  }

  async getCollabRequests(businessId: string, direction: 'incoming' | 'outgoing' = 'incoming', status?: string) {
    const where: any = direction === 'incoming'
      ? { toBusinessId: businessId }
      : { fromBusinessId: businessId };
    if (status) where.status = status;

    return this.host.prisma.client.collaborationRequest.findMany({
      where,
      include: {
        fromBusiness: { select: BUSINESS_SELECT },
        toBusiness: { select: BUSINESS_SELECT },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getNotifications(businessId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    const [data, total, unreadCount] = await Promise.all([
      this.host.prisma.client.communityNotification.findMany({
        where: { businessId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
      this.host.prisma.client.communityNotification.count({ where: { businessId } }),
      this.host.prisma.client.communityNotification.count({ where: { businessId, isRead: false } }),
    ]);

    return { data, total, unreadCount, page, limit };
  }

  async markNotificationRead(businessId: string, notificationId: string) {
    return this.host.prisma.client.communityNotification.update({
      where: { id: notificationId, businessId },
      data: { isRead: true },
    });
  }

  async markAllNotificationsRead(businessId: string) {
    return this.host.prisma.client.communityNotification.updateMany({
      where: { businessId, isRead: false },
      data: { isRead: true },
    });
  }

  async getUnreadNotificationCount(businessId: string) {
    const count = await this.host.prisma.client.communityNotification.count({
      where: { businessId, isRead: false },
    });
    return { count };
  }
}
