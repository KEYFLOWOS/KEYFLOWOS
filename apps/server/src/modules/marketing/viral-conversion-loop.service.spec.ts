import { describe, expect, it, vi } from 'vitest';
import { ViralConversionLoopService } from './viral-conversion-loop.service';
import { GrowthBanditService } from './growth-bandit.service';
import { TrendRadarService } from './trend-radar.service';
import { MetaSocialIngestionService } from '../social/meta-social-ingestion.service';

function createLoopMocks() {
  const kvStore = new Map<string, Record<string, unknown>>();

  interface IdemWhereArgs {
    where: { businessId_idempotencyKey: { businessId: string; idempotencyKey: string } };
  }
  interface IdemUpsertArgs extends IdemWhereArgs {
    create: Record<string, unknown>;
    update: Record<string, unknown>;
  }

  const prisma = {
    client: {
      business: {
        findFirst: vi.fn(async ({ where }: { where: { id: string } }) => {
          if (where.id === 'biz_clinic') {
            return {
              id: 'biz_clinic',
              name: 'POS Clinic',
              industry: 'medical clinic',
              archetype: 'CLINIC',
              city: 'Port of Spain',
              country: 'Trinidad & Tobago',
            };
          }
          return {
            id: 'biz_hvac',
            name: 'Island Cool HVAC',
            industry: 'HVAC repair',
            archetype: 'LOCAL_SERVICE',
            city: 'Port of Spain',
            country: 'Trinidad & Tobago',
          };
        }),
      },
      service: {
        findMany: vi.fn(async () => [{ name: 'AC Drain Flush', price: 450 }]),
      },
      keyInboxMessage: { findMany: vi.fn(async () => []), findFirst: vi.fn(async () => null) },
      keyInboxThread: { findFirst: vi.fn(async () => null) },
      seoKeyword: { findMany: vi.fn(async () => []) },
      socialEngagement: { create: vi.fn(async () => ({ id: 'eng_1' })) },
      idempotencyKey: {
        findUnique: vi.fn(async ({ where }: IdemWhereArgs) => {
          const key = `${where.businessId_idempotencyKey.businessId}::${where.businessId_idempotencyKey.idempotencyKey}`;
          return kvStore.get(key) ?? null;
        }),
        upsert: vi.fn(async ({ where, create, update }: IdemUpsertArgs) => {
          const key = `${where.businessId_idempotencyKey.businessId}::${where.businessId_idempotencyKey.idempotencyKey}`;
          const next = kvStore.has(key) ? { ...kvStore.get(key), ...update } : { ...create };
          kvStore.set(key, next);
          return next;
        }),
      },
    },
  };

  const bandit = new GrowthBanditService(prisma as never);
  const trendRadar = new TrendRadarService(prisma as never, bandit);
  const service = new ViralConversionLoopService(prisma as never, bandit, trendRadar);

  return { prisma, bandit, trendRadar, service };
}

describe('M-Wave 5 — ViralConversionLoopService (Comment/DM -> WhatsApp -> Paid TTD Closed Loop)', () => {
  it('enforces E02 exact-once idempotency: duplicate Meta comment webhook sends exactly 1 public reply & 1 private DM', async () => {
    const { service } = createLoopMocks();
    await service.upsertTriggerRule('biz_hvac', {
      postId: 'post_ac_1',
      keyword: 'QUOTE',
      whatsappNumber: '+1-868-555-0123',
      checkoutOrBookingUrl: 'https://book.keyflowos.com/island-cool',
      dna: {
        hookArchetype: 'LOCAL_PAIN',
        format: 'SHORT_VIDEO_9_16',
        durationBucket: '12-25s',
        ctaMechanism: 'COMMENT_KEYWORD',
        pillar: 'EDUCATIONAL_PROOF',
        topicCluster: 'ac_leak',
      },
    });

    const sendPublicCommentReply = vi.fn(async () => undefined);
    const sendPrivateDm = vi.fn(async () => undefined);
    const dispatcher = { sendPublicCommentReply, sendPrivateDm };

    const commentEvent = {
      businessId: 'biz_hvac',
      platform: 'INSTAGRAM' as const,
      eventType: 'COMMENT' as const,
      externalEventId: 'ig_cmt_777',
      postId: 'post_ac_1',
      senderId: 'ig_user_88',
      senderName: 'Marcus Ali',
      text: 'QUOTE please!',
    };

    const first = await service.handleSocialCommentTrigger(commentEvent, dispatcher);
    const duplicate = await service.handleSocialCommentTrigger(commentEvent, dispatcher);

    expect(first.matched).toBe(true);
    expect(first.deduplicated).toBe(false);
    expect(first.dispatched).toBe(true);
    expect(first.trackedCheckoutUrl).toContain('utm_campaign=post_post_ac_1');
    expect(first.trackedCheckoutUrl).toContain('dna=LOCAL_PAIN');
    expect(first.whatsappClickToChatUrl).toContain('https://wa.me/18685550123');

    // Duplicate webhook replay MUST NOT re-send reply or DM!
    expect(duplicate.deduplicated).toBe(true);
    expect(duplicate.dispatched).toBe(false);
    expect(sendPublicCommentReply).toHaveBeenCalledTimes(1);
    expect(sendPrivateDm).toHaveBeenCalledTimes(1);
  });

  it('opens Engine E09 CircuitBreaker cleanly after repeated Meta API 429 failures without crashing webhooks', async () => {
    const { service } = createLoopMocks();
    await service.upsertTriggerRule('biz_hvac', {
      keyword: 'BOOK',
      checkoutOrBookingUrl: 'https://book.keyflowos.com/island-cool',
    });

    const failingDispatcher = {
      sendPrivateDm: vi.fn(async () => {
        throw new Error('HTTP 429 Meta Graph rate limit exceeded');
      }),
    };

    for (let i = 1; i <= 3; i++) {
      const res = await service.handleSocialCommentTrigger(
        {
          businessId: 'biz_hvac',
          platform: 'INSTAGRAM',
          eventType: 'COMMENT',
          externalEventId: `cmt_fail_${i}`,
          senderId: `u_${i}`,
          text: 'BOOK',
        },
        failingDispatcher,
      );
      expect(res.dispatched).toBe(false);
    }

    expect(service.getMetaBreakerSnapshot().state).toBe('OPEN');

    // 4th event rejected immediately by OPEN breaker without hitting failing Meta API
    const fourth = await service.handleSocialCommentTrigger(
      {
        businessId: 'biz_hvac',
        platform: 'INSTAGRAM',
        eventType: 'COMMENT',
        externalEventId: 'cmt_fail_4',
        senderId: 'u_4',
        text: 'BOOK',
      },
      failingDispatcher,
    );
    expect(fourth.circuitBreakerState).toBe('OPEN');
    expect(fourth.dispatchError).toContain('OPEN');
    expect(failingDispatcher.sendPrivateDm).toHaveBeenCalledTimes(3);
  });

  it('closes Post -> Paid TT$ Invoice -> Thompson Bandit Posterior + Proof Capture (with D-360 clinic consent flag)', async () => {
    const { service, bandit } = createLoopMocks();

    const paid = await service.onAttributedOrderPaid({
      businessId: 'biz_hvac',
      orderOrInvoiceId: 'inv_ttd_901',
      sourcePostId: 'post_ac_1',
      contactId: 'contact_42',
      amountTtd: 1850,
      dna: {
        hookArchetype: 'BEFORE_AFTER',
        format: 'SHORT_VIDEO_9_16',
        durationBucket: '12-25s',
        ctaMechanism: 'COMMENT_KEYWORD',
        pillar: 'EDUCATIONAL_PROOF',
        topicCluster: 'ac_leak',
      },
    });
    expect(paid.deduplicated).toBe(false);
    expect(paid.banditUpdated).toBe(true);
    expect(paid.proofCaptureLoopQueued.reviewSolicitationQueued).toBe(true);
    expect(paid.proofCaptureLoopQueued.requiresMarketingConsentBeforeReuse).toBe(false);

    // Duplicate payment webhook is idempotent
    const dupPaid = await service.onAttributedOrderPaid({
      businessId: 'biz_hvac',
      orderOrInvoiceId: 'inv_ttd_901',
      sourcePostId: 'post_ac_1',
      contactId: 'contact_42',
      amountTtd: 1850,
    });
    expect(dupPaid.deduplicated).toBe(true);

    const arms = await bandit.listBanditArms('biz_hvac');
    const updated = arms.find((a) => a.hookArchetype === 'BEFORE_AFTER');
    expect(updated?.cumulativeRevenueTtd).toBe(1850);

    const overview = await service.getViralTelemetryOverview('biz_hvac');
    expect(overview.telemetry.attributedRevenueTtd).toBe(1850);
    expect(overview.telemetry.attributedOrdersCount).toBe(1);

    // Regulated clinic tenant MUST flag RULE-D-360 consent required before reusing captured proof
    const clinicPaid = await service.onAttributedOrderPaid({
      businessId: 'biz_clinic',
      orderOrInvoiceId: 'inv_clinic_1',
      sourcePostId: 'post_clinic_1',
      contactId: 'patient_9',
      amountTtd: 900,
    });
    expect(clinicPaid.proofCaptureLoopQueued.requiresMarketingConsentBeforeReuse).toBe(true);
  });

  it('bridges real Instagram Graph comment webhook from MetaSocialIngestionService via social.inbound_engagement', async () => {
    const { prisma } = createLoopMocks();
    const emitted: Array<{ event: string; payload: Record<string, unknown> }> = [];
    const mockEvents = {
      emit: vi.fn((event: string, payload: Record<string, unknown>) => {
        emitted.push({ event, payload });
      }),
    };
    const keyInbox = {
      upsertThread: vi.fn(async () => ({ id: 'thr_1' })),
      addMessage: vi.fn(async () => ({ message: { id: 'msg_1' } })),
    };
    const entityResolution = {
      resolveContact: vi.fn(async () => ({ contactId: 'cnt_1', isNew: true })),
    };

    const meta = new MetaSocialIngestionService(
      prisma as never,
      keyInbox as never,
      entityResolution as never,
      mockEvents as never,
    );

    await meta.receiveInbound('biz_hvac', {
      object: 'instagram',
      entry: [
        {
          id: 'ig_biz_1',
          time: 1765680000,
          changes: [
            {
              field: 'comments',
              value: {
                id: 'ig_cmt_live_55',
                media: { id: 'ig_media_99' },
                from: { id: 'ig_u_55', username: 'trini_homeowner' },
                text: 'QUOTE',
              },
            },
          ],
        },
      ],
    });

    expect(emitted).toHaveLength(1);
    expect(emitted[0].event).toBe('social.inbound_engagement');
    expect(emitted[0].payload.eventType).toBe('COMMENT');
    expect(emitted[0].payload.postId).toBe('ig_media_99');
    expect(emitted[0].payload.text).toBe('QUOTE');
  });
});
