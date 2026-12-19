import { Logger } from '@nestjs/common';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { KeyCortexInsightService } from '../key-cortex-insight.service';

/**
 * Daily maintenance pipeline helpers (approval cleanup, index checks,
 * data integrity & memory compaction). Never deletes business_events.
 */
export class ReflectionMaintenanceDelegate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly insightService: KeyCortexInsightService,
    private readonly logger: Logger,
  ) {}

  async cleanExpiredApprovals(businessId: string): Promise<number> {
    const expiryThreshold = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000); // 7 days

    const result = await this.prisma.client.approvalRequest
      ?.deleteMany({
        where: {
          businessId,
          status: 'pending',
          createdAt: { lt: expiryThreshold },
        },
      })
      .catch(() => ({ count: 0 }));

    return (result as { count: number })?.count ?? 0;
  }

  /**
   * DISABLED — this was destroying the audit trail every night.
   *
   * The "archive" half never existed. The comment below it said so outright:
   * the cold-storage model is absent from schema.prisma, so the write was a
   * no-op. The `deleteMany` underneath it, however, ran for real — hard-deleting
   * up to 1000 BusinessEvent rows per business per night, permanently, with
   * `.catch(() => {})` swallowing any failure. The caller then appended
   * "Archived N events (>90 days) to cold storage" to actionsTaken, so the
   * maintenance log reported a successful archive of rows that were simply gone.
   *
   * BusinessEvent is read by 12 modules and is the substrate the reflection
   * pipeline itself queries. There is no soft-delete and no backup path, so
   * every night's deletion was unrecoverable.
   *
   * Returning 0 rather than deleting the deleteMany: the early return also stops
   * the caller's log line from claiming an archive happened. Re-enabling this
   * requires an actual archive destination — a table in schema.prisma or an
   * object-storage sink — plus a verified write BEFORE any delete.
   */
  async archiveOldEvents(_businessId: string, _days: number): Promise<number> {
    return 0;
  }

  async updateTemporalMemoryIndices(
    _businessId: string,
  ): Promise<{ ran: true; updated: number } | { ran: false; reason: string }> {
    return { ran: false, reason: 'KeyCortexEventService has no temporal index' };
  }

  async checkDataIntegrity(
    _businessId: string,
  ): Promise<{ ran: true; issues: string[] } | { ran: false; reason: string }> {
    // Orphan and null-confidence checks require dedicated insight and reflection-session
    // tables that are absent from schema.prisma. Report not-run honestly instead of 0 issues.
    return {
      ran: false,
      reason: 'insight and reflection-session tables are absent from schema',
    };
  }

  async compactMemoryIfNeeded(businessId: string): Promise<number> {
    // Insight compaction requires a KeyCortexInsight table, which does not exist
    // in schema.prisma. Both the count and the compacting DELETE targeted a
    // relation that was never created, so nothing is compacted. Stated plainly
    // rather than left as queries that cannot run.
    void businessId;
    return 0;
  }

}
