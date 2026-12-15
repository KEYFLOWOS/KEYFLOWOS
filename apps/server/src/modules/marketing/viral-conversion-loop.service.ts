import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import {
  buildMarketingIdempotencyKey,
  CircuitBreaker,
  CircuitOpenError,
  type CircuitBreakerSnapshot,
  type CreativeDna,
} from '@keyflow/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { runWithTenant } from '../../core/tenant/tenant-context';
import { GrowthBanditService } from './growth-bandit.service';
import { TrendRadarService } from './trend-radar.service';

export interface CommentTriggerRule {
  readonly ruleId: string;
  readonly businessId: string;
  readonly postId?: string | null;
  readonly keyword: string;
  readonly publicReplies: readonly string[];
  readonly dmMessageTemplate: string;
  readonly whatsappNumber?: string | null;
  readonly checkoutOrBookingUrl: string;
  readonly dna?: CreativeDna | null;
  readonly active: boolean;
  readonly createdAt: string;
}

export interface InboundSocialTriggerEvent {
  readonly businessId: string;
  readonly platform: 'INSTAGRAM' | 'FACEBOOK' | 'TIKTOK' | 'LINKEDIN' | 'TWITTER';
  readonly eventType: 'COMMENT' | 'DM';
  readonly externalEventId: string;
  readonly postId?: string | null;
  readonly senderId: string;
  readonly senderName?: string | null;
  readonly text: string;
  readonly contactId?: string | null;
}

export interface TriggerDispatchAdapter {
  sendPublicCommentReply?: (params: {
    platform: string;
    externalCommentId: string;
    replyText: string;
  }) => Promise<void>;
  sendPrivateDm?: (params: {
    platform: string;
    recipientId: string;
    messageText: string;
  }) => Promise<void>;
}

export interface CommentTriggerResult {
  readonly matched: boolean;
  readonly deduplicated: boolean;
  readonly idempotencyKey: string;
  readonly matchedRuleId?: string;
  readonly publicReplyText?: string;
  readonly privateDmText?: string;
  readonly trackedCheckoutUrl?: string;
  readonly whatsappClickToChatUrl?: string | null;
  readonly dispatched: boolean;
  readonly circuitBreakerState: CircuitBreakerSnapshot['state'];
  readonly dispatchError?: string;
}

export interface AttributedOrderPaidInput {
  readonly businessId: string;
  readonly orderOrInvoiceId: string;
  readonly sourcePostId: string;
  readonly contactId?: string | null;
  readonly amountTtd: number;
  readonly dna?: CreativeDna | null;
}

export interface AttributedOrderPaidResult {
  readonly deduplicated: boolean;
  readonly idempotencyKey: string;
  readonly creditedRevenueTtd: number;
  readonly banditUpdated: boolean;
  readonly proofCaptureLoopQueued: {
    readonly reviewSolicitationQueued: boolean;
    readonly referralRewardEligible: boolean;
    readonly requiresMarketingConsentBeforeReuse: boolean;
  };
}

const RULES_STATE_KEY = 'viral_comment_trigger_rules_v1';
const TELEMETRY_STATE_KEY = 'viral_conversion_telemetry_v1';

interface ConversionTelemetryLedger {
  readonly businessId: string;
  readonly triggeredCount: number;
  readonly attributedOrdersCount: number;
  readonly attributedRevenueTtd: number;
  readonly proofCaptureQueuedCount: number;
  readonly recentEvents: Array<{
    readonly at: string;
    readonly kind: 'COMMENT_TRIGGER' | 'ORDER_PAID';
    readonly refId: string;
    readonly amountTtd?: number;
  }>;
}

@Injectable()
export class ViralConversionLoopService {
  private readonly logger = new Logger(ViralConversionLoopService.name);
  private readonly metaReplyBreaker = new CircuitBreaker({
    name: 'meta_viral_comment_dm_quota',
    failureThreshold: 3,
    cooldownMs: 60_000,
    halfOpenSuccessThreshold: 1,
  });

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(GrowthBanditService) private readonly bandit: GrowthBanditService,
    @Inject(TrendRadarService) private readonly trendRadar: TrendRadarService,
    @Optional() @Inject('VIRAL_TRIGGER_DISPATCHER') private readonly dispatcher?: TriggerDispatchAdapter,
  ) {}

  getMetaBreakerSnapshot(): CircuitBreakerSnapshot {
    return this.metaReplyBreaker.snapshot();
  }

  async listTriggerRules(businessId: string): Promise<CommentTriggerRule[]> {
    const row = await this.prisma.client.idempotencyKey.findUnique({
      where: {
        businessId_idempotencyKey: {
          businessId,
          idempotencyKey: RULES_STATE_KEY,
        },
      },
    });
    if (row?.response && Array.isArray(row.response)) {
      return row.response as unknown as CommentTriggerRule[];
    }
    return [];
  }

  async upsertTriggerRule(
    businessId: string,
    input: {
      readonly ruleId?: string;
      readonly postId?: string | null;
      readonly keyword: string;
      readonly publicReplies?: readonly string[];
      readonly dmMessageTemplate?: string;
      readonly whatsappNumber?: string | null;
      readonly checkoutOrBookingUrl: string;
      readonly dna?: CreativeDna | null;
      readonly active?: boolean;
    },
  ): Promise<CommentTriggerRule> {
    const existing = await this.listTriggerRules(businessId);
    const ruleId =
      input.ruleId ??
      `rule_${input.keyword.trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Date.now()}`;
    const publicReplies =
      input.publicReplies && input.publicReplies.length > 0
        ? Array.from(input.publicReplies)
        : [
            'Just sent the details to your DM!',
            'Check your inbox — sent your instant link!',
            'Sent it over to your DM right now!',
          ];
    const rule: CommentTriggerRule = {
      ruleId,
      postId: input.postId ?? null,
      keyword: input.keyword.trim().toUpperCase(),
      publicReplies,
      dmMessageTemplate:
        input.dmMessageTemplate ??
        'Hey {{name}}! Here is your instant booking & TT$ pricing link: {{url}}',
      whatsappNumber: input.whatsappNumber ?? null,
      checkoutOrBookingUrl: input.checkoutOrBookingUrl,
      dna: input.dna ?? null,
      active: input.active ?? true,
      createdAt: new Date().toISOString(),
      businessId,
    };

    const next = [...existing.filter((r) => r.ruleId !== ruleId), rule];
    await this.prisma.client.idempotencyKey.upsert({
      where: {
        businessId_idempotencyKey: {
          businessId,
          idempotencyKey: RULES_STATE_KEY,
        },
      },
      create: {
        businessId,
        idempotencyKey: RULES_STATE_KEY,
        status: 'completed',
        response: next as unknown as Prisma.InputJsonValue,
      },
      update: {
        status: 'completed',
        response: next as unknown as Prisma.InputJsonValue,
      },
    });
    return rule;
  }

  /**
   * Automatic NestJS event bridge from MetaSocialIngestionService (zero module cycle).
   */
  @OnEvent('social.inbound_engagement')
  async onMetaInboundEngagement(event: InboundSocialTriggerEvent): Promise<void> {
    if (!event?.businessId) return;
    try {
      await runWithTenant(event.businessId, 'system', () =>
        this.handleSocialCommentTrigger(event),
      );
    } catch (err) {
      this.logger.warn(
        `Viral conversion trigger event handler skipped: ${(err as Error).message}`,
      );
    }
  }

  /**
   * Idempotent (E02) & Circuit-Breaker protected (E09) Comment/DM keyword conversion loop:
   *   1. Matches comment/DM text against tenant trigger rules (e.g., QUOTE, BOOK, PRICE).
   *   2. Deduplicates strictly on (businessId, platform, externalEventId) via IdempotencyKey.
   *   3. Picks a varied public reply + builds UTM-tracked checkout & WhatsApp Click-to-Chat links.
   *   4. Executes outbound Meta reply/DM through Engine E09 CircuitBreaker (protects API quota).
   *   5. Records CRM journey attribution + telemetry.
   */
  async handleSocialCommentTrigger(
    event: InboundSocialTriggerEvent,
    overrideDispatcher?: TriggerDispatchAdapter,
  ): Promise<CommentTriggerResult> {
    const idempotencyKey = buildMarketingIdempotencyKey({
      businessId: event.businessId,
      scope: `viral_trigger_${event.platform}_${event.eventType}`,
      externalId: event.externalEventId,
    });

    const alreadyProcessed = await this.prisma.client.idempotencyKey.findUnique({
      where: {
        businessId_idempotencyKey: {
          businessId: event.businessId,
          idempotencyKey,
        },
      },
    });
    if (alreadyProcessed?.status === 'completed') {
      const prev = (alreadyProcessed.response ?? {}) as Partial<CommentTriggerResult>;
      return {
        matched: Boolean(prev.matched),
        deduplicated: true,
        idempotencyKey,
        matchedRuleId: prev.matchedRuleId,
        publicReplyText: prev.publicReplyText,
        privateDmText: prev.privateDmText,
        trackedCheckoutUrl: prev.trackedCheckoutUrl,
        whatsappClickToChatUrl: prev.whatsappClickToChatUrl ?? null,
        dispatched: false,
        circuitBreakerState: this.metaReplyBreaker.getState(),
      };
    }

    const rules = await this.listTriggerRules(event.businessId);
    const upperText = (event.text ?? '').toUpperCase();
    const matchedRule = rules.find((r) => {
      if (!r.active) return false;
      if (r.postId && event.postId && r.postId !== event.postId) return false;
      const escaped = r.keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`\\b${escaped}\\b`, 'i').test(upperText);
    });

    if (!matchedRule) {
      return {
        matched: false,
        deduplicated: false,
        idempotencyKey,
        dispatched: false,
        circuitBreakerState: this.metaReplyBreaker.getState(),
      };
    }

    // Deterministic varied reply selection (prevents robotic repetitive comments)
    const eventIdText = typeof event.externalEventId === 'string' ? event.externalEventId : '';
    const maxHashLen = Math.min(eventIdText.length, 256);
    let hashSum = 0;
    for (let i = 0; i < maxHashLen; i++) {
      hashSum = (hashSum + eventIdText.charCodeAt(i)) % 997;
    }
    const publicReplyText =
      matchedRule.publicReplies[hashSum % matchedRule.publicReplies.length];

    const sep = matchedRule.checkoutOrBookingUrl.includes('?') ? '&' : '?';
    const postTag = event.postId ?? matchedRule.postId ?? 'organic';
    const dnaTag = matchedRule.dna?.hookArchetype ?? 'STANDARD';
    const trackedCheckoutUrl = `${matchedRule.checkoutOrBookingUrl}${sep}utm_source=${event.platform.toLowerCase()}&utm_medium=comment_trigger&utm_campaign=post_${encodeURIComponent(postTag)}&dna=${encodeURIComponent(dnaTag)}`;

    const cleanWaDigits = matchedRule.whatsappNumber
      ? matchedRule.whatsappNumber.replace(/[^\d]/g, '')
      : '';
    const whatsappClickToChatUrl = cleanWaDigits
      ? `https://wa.me/${cleanWaDigits}?text=${encodeURIComponent(
          `Hi! I commented ${matchedRule.keyword} on your ${event.platform} post (${postTag}). Ready for details!`,
        )}`
      : null;

    const firstName = (event.senderName ?? 'there').split(' ')[0] || 'there';
    const privateDmText =
      matchedRule.dmMessageTemplate
        .replace(/\{\{name\}\}/g, firstName)
        .replace(/\{\{url\}\}/g, trackedCheckoutUrl) +
      (whatsappClickToChatUrl ? `\n\nOr tap WhatsApp directly: ${whatsappClickToChatUrl}` : '');

    // Execute outbound Meta reply/DM behind Engine E09 CircuitBreaker
    const activeDispatcher = overrideDispatcher ?? this.dispatcher;
    let dispatched = false;
    let dispatchError: string | undefined;

    if (activeDispatcher) {
      try {
        await this.metaReplyBreaker.execute(async () => {
          if (event.eventType === 'COMMENT' && activeDispatcher.sendPublicCommentReply) {
            await activeDispatcher.sendPublicCommentReply({
              platform: event.platform,
              externalCommentId: event.externalEventId,
              replyText: publicReplyText,
            });
          }
          if (activeDispatcher.sendPrivateDm) {
            await activeDispatcher.sendPrivateDm({
              platform: event.platform,
              recipientId: event.senderId,
              messageText: privateDmText,
            });
          }
        });
        dispatched = true;
      } catch (err) {
        if (err instanceof CircuitOpenError) {
          dispatchError = err.message;
        } else {
          dispatchError = (err as Error).message;
        }
        this.logger.warn(`Meta viral trigger dispatch degraded safely: ${dispatchError}`);
      }
    }

    const resultPayload: CommentTriggerResult = {
      matched: true,
      deduplicated: false,
      idempotencyKey,
      matchedRuleId: matchedRule.ruleId,
      publicReplyText,
      privateDmText,
      trackedCheckoutUrl,
      whatsappClickToChatUrl,
      dispatched,
      circuitBreakerState: this.metaReplyBreaker.getState(),
      ...(dispatchError ? { dispatchError } : {}),
    };

    // Persist exact-once completion receipt in Postgres IdempotencyKey
    await this.prisma.client.idempotencyKey.upsert({
      where: {
        businessId_idempotencyKey: {
          businessId: event.businessId,
          idempotencyKey,
        },
      },
      create: {
        businessId: event.businessId,
        idempotencyKey,
        status: 'completed',
        response: resultPayload as unknown as Prisma.InputJsonValue,
      },
      update: {
        status: 'completed',
        response: resultPayload as unknown as Prisma.InputJsonValue,
      },
    });

    await this.bumpTelemetry(event.businessId, {
      kind: 'COMMENT_TRIGGER',
      refId: event.externalEventId,
    });

    return resultPayload;
  }

  /**
   * Closed-loop Post -> Paid Invoice (TT$) feedback & proof-capture trigger:
   *  1. Exact-once idempotency on (businessId, orderOrInvoiceId).
   *  2. Credits real TT$ revenue directly into GrowthBanditService Thompson Sampling posterior.
   *  3. Queues review solicitation & referral reward capture to generate fresh testimonial proof
   *     — enforcing RULE-D-360 consent notice for regulated healthcare businesses.
   */
  async onAttributedOrderPaid(
    input: AttributedOrderPaidInput,
  ): Promise<AttributedOrderPaidResult> {
    const idempotencyKey = buildMarketingIdempotencyKey({
      businessId: input.businessId,
      scope: 'viral_order_paid',
      externalId: input.orderOrInvoiceId,
    });

    const existing = await this.prisma.client.idempotencyKey.findUnique({
      where: {
        businessId_idempotencyKey: {
          businessId: input.businessId,
          idempotencyKey,
        },
      },
    });
    if (existing?.status === 'completed' && existing.response) {
      const prev = existing.response as unknown as AttributedOrderPaidResult;
      return { ...prev, deduplicated: true };
    }

    const [banditState, genome] = await Promise.all([
      this.bandit.loadState(input.businessId),
      this.trendRadar.loadBusinessGenomeProfile(input.businessId),
    ]);

    const dna =
      input.dna ??
      banditState.postDnaByPostId[input.sourcePostId]?.dna ?? {
        hookArchetype: 'LOCAL_PAIN',
        format: 'SHORT_VIDEO_9_16',
        durationBucket: '12-25s',
        ctaMechanism: 'COMMENT_KEYWORD',
        pillar: 'EDUCATIONAL_PROOF',
        topicCluster: 'attributed_conversion',
      };

    const existingMetrics = banditState.postDnaByPostId[input.sourcePostId]?.lastObservedMetrics;
    await this.bandit.recordPostOutcome(input.businessId, {
      postId: input.sourcePostId,
      dna,
      metrics: {
        reach: existingMetrics?.reach ?? 500,
        shares: existingMetrics?.shares ?? 10,
        saves: existingMetrics?.saves ?? 8,
        comments: (existingMetrics?.comments ?? 5) + 1,
        rewatches: existingMetrics?.rewatches ?? 20,
        likes: existingMetrics?.likes ?? 25,
        dmClickToLeadRate: Math.max(0.15, existingMetrics?.dmClickToLeadRate ?? 0.2),
        attributedRevenueTtd:
          (banditState.postDnaByPostId[input.sourcePostId]?.attributedRevenueTtd ?? 0) +
          Math.max(0, input.amountTtd),
      },
    });

    const result: AttributedOrderPaidResult = {
      deduplicated: false,
      idempotencyKey,
      creditedRevenueTtd: Math.max(0, input.amountTtd),
      banditUpdated: true,
      proofCaptureLoopQueued: {
        reviewSolicitationQueued: Boolean(input.contactId),
        referralRewardEligible: input.amountTtd > 0,
        // RULE-D-360: healthcare tenants must obtain signed marketing release before reusing patient proof
        requiresMarketingConsentBeforeReuse: Boolean(genome.isRegulatedHealthcare),
      },
    };

    await this.prisma.client.idempotencyKey.upsert({
      where: {
        businessId_idempotencyKey: {
          businessId: input.businessId,
          idempotencyKey,
        },
      },
      create: {
        businessId: input.businessId,
        idempotencyKey,
        status: 'completed',
        response: result as unknown as Prisma.InputJsonValue,
      },
      update: {
        status: 'completed',
        response: result as unknown as Prisma.InputJsonValue,
      },
    });

    await this.bumpTelemetry(input.businessId, {
      kind: 'ORDER_PAID',
      refId: input.orderOrInvoiceId,
      amountTtd: input.amountTtd,
    });

    return result;
  }

  private async bumpTelemetry(
    businessId: string,
    evt: { kind: 'COMMENT_TRIGGER' | 'ORDER_PAID'; refId: string; amountTtd?: number },
  ): Promise<void> {
    const row = await this.prisma.client.idempotencyKey.findUnique({
      where: {
        businessId_idempotencyKey: {
          businessId,
          idempotencyKey: TELEMETRY_STATE_KEY,
        },
      },
    });
    const current: ConversionTelemetryLedger =
      row?.response && typeof row.response === 'object'
        ? (row.response as unknown as ConversionTelemetryLedger)
        : {
            businessId,
            triggeredCount: 0,
            attributedOrdersCount: 0,
            attributedRevenueTtd: 0,
            proofCaptureQueuedCount: 0,
            recentEvents: [],
          };

    const next: ConversionTelemetryLedger = {
      businessId,
      triggeredCount:
        current.triggeredCount + (evt.kind === 'COMMENT_TRIGGER' ? 1 : 0),
      attributedOrdersCount:
        current.attributedOrdersCount + (evt.kind === 'ORDER_PAID' ? 1 : 0),
      attributedRevenueTtd: Number(
        (current.attributedRevenueTtd + (evt.amountTtd ?? 0)).toFixed(2),
      ),
      proofCaptureQueuedCount:
        current.proofCaptureQueuedCount + (evt.kind === 'ORDER_PAID' ? 1 : 0),
      recentEvents: [
        { at: new Date().toISOString(), ...evt },
        ...current.recentEvents,
      ].slice(0, 25),
    };

    await this.prisma.client.idempotencyKey.upsert({
      where: {
        businessId_idempotencyKey: {
          businessId,
          idempotencyKey: TELEMETRY_STATE_KEY,
        },
      },
      create: {
        businessId,
        idempotencyKey: TELEMETRY_STATE_KEY,
        status: 'completed',
        response: next as unknown as Prisma.InputJsonValue,
      },
      update: {
        status: 'completed',
        response: next as unknown as Prisma.InputJsonValue,
      },
    });
  }

  async getViralTelemetryOverview(businessId: string) {
    const [rules, arms, remixQueue, telemetryRow] = await Promise.all([
      this.listTriggerRules(businessId),
      this.bandit.listBanditArms(businessId),
      this.bandit.getRemixQueue(businessId),
      this.prisma.client.idempotencyKey.findUnique({
        where: {
          businessId_idempotencyKey: {
            businessId,
            idempotencyKey: TELEMETRY_STATE_KEY,
          },
        },
      }),
    ]);

    const telemetry =
      telemetryRow?.response && typeof telemetryRow.response === 'object'
        ? (telemetryRow.response as unknown as ConversionTelemetryLedger)
        : {
            businessId,
            triggeredCount: 0,
            attributedOrdersCount: 0,
            attributedRevenueTtd: 0,
            proofCaptureQueuedCount: 0,
            recentEvents: [],
          };

    return {
      businessId,
      activeTriggerRules: rules.filter((r) => r.active).length,
      telemetry,
      topPerformingArms: arms.slice(0, 3),
      pendingRemixWinners: remixQueue.filter(
        (r) => r.classification === 'TOP_15_WINNER_REMIX',
      ).length,
      pendingHookRecuts: remixQueue.filter(
        (r) => r.classification === 'BOTTOM_25_HOOK_RECUT',
      ).length,
      metaApiCircuitBreaker: this.metaReplyBreaker.snapshot(),
    };
  }
}
