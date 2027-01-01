import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { skipTenantIsolation } from '@keyflow/db';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { AI_USAGE_PORT, type AiUsagePort } from '../../../core/ports/ai-usage.port';
import { PRESENCE_INSIGHTS_SCHEMA_VERSION, InsightCategory, PresenceInsight, PresenceInsightCategoryBlock, PresenceInsightSnapshotPayload, RawAggregate, findInsight, type StorefrontIntelligenceHost } from './delegates/storefront-intelligence-helpers';
import { StorefrontIntelligenceBlocksDelegate } from './delegates/storefront-intelligence-blocks.delegate';
import { StorefrontIntelligenceAggregateDelegate } from './delegates/storefront-intelligence-aggregate.delegate';

export { PRESENCE_INSIGHTS_SCHEMA_VERSION } from './delegates/storefront-intelligence-helpers';
export type { InsightCategory, InsightSeverity, PresenceInsight, PresenceInsightCategoryBlock, PresenceInsightSnapshotPayload } from './delegates/storefront-intelligence-helpers';

@Injectable()
export class StorefrontIntelligenceService {
  private readonly logger = new Logger(StorefrontIntelligenceService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AI_USAGE_PORT) private readonly aiUsage: AiUsagePort,
  ) {}

  private _blocksDelegate?: StorefrontIntelligenceBlocksDelegate;
  private get blocksDelegate(): StorefrontIntelligenceBlocksDelegate {
    return (this._blocksDelegate ??= new StorefrontIntelligenceBlocksDelegate(this as unknown as StorefrontIntelligenceHost));
  }

  private _aggregateDelegate?: StorefrontIntelligenceAggregateDelegate;
  private get aggregateDelegate(): StorefrontIntelligenceAggregateDelegate {
    return (this._aggregateDelegate ??= new StorefrontIntelligenceAggregateDelegate(this as unknown as StorefrontIntelligenceHost));
  }

  private get db() {
    return this.prisma.client;
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /**
   * Returns the latest snapshot for the business, or null if none has been
   * computed yet. Marked `stale: true` if the underlying data has shifted.
   */
  async getSnapshot(businessId: string): Promise<{
    snapshot: PresenceInsightSnapshotPayload;
    stale: boolean;
    computedAt: string;
    narrativeSource: 'ai' | 'template' | null;
  } | null> {
    const row = await this.db.presenceInsightSnapshot.findUnique({
      where: { businessId },
    });
    if (!row) return null;
    return {
      snapshot: row.payload as unknown as PresenceInsightSnapshotPayload,
      stale: row.stale,
      computedAt: row.computedAt.toISOString(),
      narrativeSource: (row.narrativeSource as 'ai' | 'template' | null) ?? null,
    };
  }

  /** Returns the latest snapshot, generating one synchronously if missing. */
  async getOrGenerate(
    businessId: string,
    windowDays = 30,
  ): Promise<{
    snapshot: PresenceInsightSnapshotPayload;
    stale: boolean;
    computedAt: string;
    narrativeSource: 'ai' | 'template';
  }> {
    const existing = await this.getSnapshot(businessId);
    if (
      existing &&
      !existing.stale &&
      existing.snapshot.windowDays === windowDays
    ) {
      return {
        ...existing,
        narrativeSource: existing.narrativeSource ?? 'template',
      };
    }
    return this.regenerate(businessId, windowDays);
  }

  /**
   * Recompute insights end-to-end: aggregate real data → derive typed
   * insights → AI narrate (with template fallback) → persist → return.
   */
  async regenerate(
    businessId: string,
    windowDays = 30,
  ): Promise<{
    snapshot: PresenceInsightSnapshotPayload;
    stale: boolean;
    computedAt: string;
    narrativeSource: 'ai' | 'template';
  }> {
    const business = await this.db.business.findFirst({
      where: { id: businessId, deletedAt: null },
      select: { id: true },
    });
    if (!business) throw new NotFoundException('Business not found');

    const aggregate = await this.aggregate(businessId, windowDays);
    const categories = this.buildCategories(aggregate);
    const narrative = await this.generateNarrative(businessId, aggregate, categories);

    const payload: PresenceInsightSnapshotPayload = {
      version: PRESENCE_INSIGHTS_SCHEMA_VERSION,
      windowDays,
      generatedAt: new Date().toISOString(),
      narrative,
      categories,
    };

    // Auto-enqueue every actionable insight into the Revenue Action Queue
    // (R3). Idempotent per insight id; failures here must NOT abort the
    // snapshot itself.
    let enqueued = 0;
    for (const block of Object.values(categories)) {
      for (const insight of block.insights) {
        if (!insight.actionable) continue;
        try {
          const res = await this.enqueueInsight(businessId, insight);
          if (res.created) enqueued++;
        } catch (e) {
          this.logger.warn(
            `enqueueInsight(${insight.id}) failed: ${(e as Error).message}`,
          );
        }
      }
    }
    if (enqueued > 0) {
      this.logger.log(`Enqueued ${enqueued} new presence recommendation(s) for ${businessId}`);
    }

    const saved = await this.db.presenceInsightSnapshot.upsert({
      where: { businessId },
      create: {
        businessId,
        version: PRESENCE_INSIGHTS_SCHEMA_VERSION,
        windowDays,
        payload: payload as unknown as Prisma.InputJsonValue,
        stale: false,
        narrativeSource: narrative.source,
        modelUsed: narrative.modelUsed,
      },
      update: {
        version: PRESENCE_INSIGHTS_SCHEMA_VERSION,
        windowDays,
        payload: payload as unknown as Prisma.InputJsonValue,
        stale: false,
        narrativeSource: narrative.source,
        modelUsed: narrative.modelUsed,
        computedAt: new Date(),
      },
    });

    return {
      snapshot: payload,
      stale: false,
      computedAt: saved.computedAt.toISOString(),
      narrativeSource: narrative.source,
    };
  }

  /**
   * Mark every snapshot stale so the nightly job re-derives. Safe to call.
   *
   * EVERY means every, across all businesses, and it now says so explicitly.
   * PresenceInsightSnapshot became tenant-scoped on 2026-08-30, so under an
   * HTTP request carrying a businessId the extension would inject it here and
   * this would quietly mean "every snapshot belonging to the caller" instead —
   * the same words, a different sweep, and nothing to reveal the difference.
   *
   * It has no callers today, which is exactly why the marker goes on now: the
   * first one will not be looking for this.
   */
  async markAllStale(): Promise<{ updated: number }> {
    const res = await this.db.presenceInsightSnapshot.updateMany(
      skipTenantIsolation({
        where: { stale: false },
        data: { stale: true },
      }),
    );
    return { updated: res.count };
  }

  /**
   * "Delegate" an insight into the Revenue Action Queue (R3) — creates a
   * `presence_recommendation` revenue action carrying the insight's
   * explanation and a one-click CTA. Idempotent per insight id.
   */
  async delegateInsight(
    businessId: string,
    insightId: string,
  ): Promise<{ created: boolean; revenueActionId: string }> {
    const snapshot = await this.getSnapshot(businessId);
    if (!snapshot) throw new NotFoundException('No insights snapshot to delegate from');
    const insight = findInsight(snapshot.snapshot, insightId);
    if (!insight) throw new NotFoundException(`Insight ${insightId} not found`);
    if (!insight.actionable) {
      throw new BadRequestException('This insight is informational and cannot be delegated');
    }
    return this.enqueueInsight(businessId, insight);
  }
  private async enqueueInsight(businessId: string, insight: PresenceInsight): Promise<{ created: boolean; revenueActionId: string }> {
    return this.aggregateDelegate.enqueueInsight(businessId, insight);
  }
  private async aggregate(businessId: string, windowDays: number): Promise<RawAggregate> {
    return this.aggregateDelegate.aggregate(businessId, windowDays);
  }
  buildCategories(a: RawAggregate): Record<InsightCategory, PresenceInsightCategoryBlock> {
    return this.blocksDelegate.buildCategories(a);
  }
  private buildMoneyBlock(a: RawAggregate): PresenceInsightCategoryBlock {
    return this.blocksDelegate.buildMoneyBlock(a);
  }
  private buildTimeBlock(a: RawAggregate): PresenceInsightCategoryBlock {
    return this.blocksDelegate.buildTimeBlock(a);
  }
  private buildPeopleBlock(a: RawAggregate): PresenceInsightCategoryBlock {
    return this.blocksDelegate.buildPeopleBlock(a);
  }
  private buildServicesBlock(a: RawAggregate): PresenceInsightCategoryBlock {
    return this.blocksDelegate.buildServicesBlock(a);
  }
  private buildGoodsBlock(a: RawAggregate): PresenceInsightCategoryBlock {
    return this.blocksDelegate.buildGoodsBlock(a);
  }
  async generateNarrative(businessId: string, a: RawAggregate, categories: Record<InsightCategory, PresenceInsightCategoryBlock>): Promise<PresenceInsightSnapshotPayload['narrative']> {
    return this.blocksDelegate.generateNarrative(businessId, a, categories);
  }
  buildTemplateNarrative(a: RawAggregate, categories: Record<InsightCategory, PresenceInsightCategoryBlock>): PresenceInsightSnapshotPayload['narrative'] {
    return this.blocksDelegate.buildTemplateNarrative(a, categories);
  }
}
