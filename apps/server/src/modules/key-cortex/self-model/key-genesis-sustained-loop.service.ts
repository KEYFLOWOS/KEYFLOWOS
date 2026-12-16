import { Inject, Injectable, Logger, OnApplicationBootstrap, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { diffSelfModelSnapshots, type SelfModelDiffResult } from '@keyflow/shared';
import { keyCronsDisabled } from '../../../core/config/env';
import { RedisService } from '../../../core/redis/redis.service';
import { claimOccurrence, utcIntervalSlot } from '../../../core/scheduling/occurrence-claim';
import { KeySelfModelService } from './key-self-model.service';

export interface SustainedHeartbeatStatus {
  readonly enabled: boolean;
  readonly healthy: boolean;
  readonly schedule: string;
  readonly totalTicks: number;
  readonly consecutiveFailures: number;
  readonly lastTickAt: string | null;
  readonly lastSnapshotVersion: number | null;
  readonly lastSnapshotHash: string | null;
  readonly lastDriftDetected: boolean;
  readonly lastDiffSummary: {
    addedEntities: number;
    removedEntities: number;
    newlyUnavailableFacets: string[];
    epistemicTransitions: number;
  } | null;
  readonly lastError: string | null;
}

/**
 * KEY GENESIS (KG-09) — Sustained Autonomic Self-Cognition Heartbeat.
 *
 * Prevents cognitive amnesia across deploys and sessions by continuously
 * maintaining KEY's persistent bitemporal self-model on application boot and
 * every 30 minutes (guarded by keyCronsDisabled() and Redis claimOccurrence).
 *
 * Strictly observational & read/snapshot-only:
 *   - Discovers live platform state, compares against prior CURRENT snapshot,
 *     and tracks structural/epistemic/facet drift without ever mutating
 *     production business data, merging PRs, or altering governance files.
 */
@Injectable()
export class KeyGenesisSustainedLoopService implements OnApplicationBootstrap {
  private readonly logger = new Logger(KeyGenesisSustainedLoopService.name);

  private totalTicks = 0;
  private consecutiveFailures = 0;
  private lastTickAt: string | null = null;
  private lastSnapshotVersion: number | null = null;
  private lastSnapshotHash: string | null = null;
  private lastDriftDetected = false;
  private lastDiffSummary: SustainedHeartbeatStatus['lastDiffSummary'] = null;
  private lastError: string | null = null;

  constructor(
    @Inject(KeySelfModelService) private readonly selfModel: KeySelfModelService,
    @Optional() @Inject(RedisService) private readonly redis?: RedisService,
  ) {}

  onApplicationBootstrap(): void {
    if (keyCronsDisabled()) return;
    // Non-blocking boot discovery so production boot latency is never impacted.
    void this.runSustainedCycle('boot-heartbeat').catch((err: unknown) => {
      this.logger.warn(
        `[KeyGenesisSustainedLoop] boot discovery skipped: ${err instanceof Error ? err.message : String(err)}`,
      );
    });
  }

  @Cron(CronExpression.EVERY_30_MINUTES)
  async scheduledSustainedTick(): Promise<void> {
    if (keyCronsDisabled()) return;
    const claimed = await claimOccurrence(
      this.redis,
      'key-genesis-sustained-self-model',
      utcIntervalSlot(30 * 60 * 1000),
      28 * 60 * 1000,
    );
    if (!claimed) return;
    await this.runSustainedCycle('cron-30m-heartbeat');
  }

  /**
   * Executes one deterministic, fail-safe sustained self-cognition cycle:
   * reads previous CURRENT snapshot, discovers live state, computes structural
   * & epistemic diff, and updates live heartbeat telemetry.
   */
  async runSustainedCycle(triggerSource: string): Promise<{
    ok: boolean;
    diff: SelfModelDiffResult | null;
    status: SustainedHeartbeatStatus;
  }> {
    const startedAt = new Date().toISOString();
    try {
      const prior = await this.selfModel.getCurrent('PLATFORM', null);
      const { snapshot, constitutionalSummary } = await this.selfModel.discoverAndPersist({
        scope: 'PLATFORM',
        createdBy: `sustained-loop:${triggerSource}`,
      });

      const diff = prior ? diffSelfModelSnapshots(prior, snapshot) : null;
      const driftDetected = Boolean(
        (constitutionalSummary && constitutionalSummary.driftedRuleIds.length > 0) ||
          (diff &&
            (diff.unavailableFacetDelta.newlyUnavailable.length > 0 ||
              diff.removedEntities.length > 0 ||
              diff.epistemicTransitions.some((t) => t.to === 'CONFLICT' || t.to === 'FALSE'))),
      );

      this.totalTicks += 1;
      this.consecutiveFailures = 0;
      this.lastTickAt = startedAt;
      this.lastSnapshotVersion = snapshot.version;
      this.lastSnapshotHash = snapshot.contentHash;
      this.lastDriftDetected = driftDetected;
      this.lastDiffSummary = diff
        ? {
            addedEntities: diff.addedEntities.length,
            removedEntities: diff.removedEntities.length,
            newlyUnavailableFacets: diff.unavailableFacetDelta.newlyUnavailable,
            epistemicTransitions: diff.epistemicTransitions.length,
          }
        : null;
      this.lastError = null;

      if (driftDetected) {
        this.logger.warn(
          `[KeyGenesisSustainedLoop] drift detected at v${snapshot.version} (${snapshot.contentHash.slice(0, 12)})`,
        );
      }

      return { ok: true, diff, status: this.getHeartbeatStatus() };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.consecutiveFailures += 1;
      this.lastTickAt = startedAt;
      this.lastError = msg;
      this.logger.warn(`[KeyGenesisSustainedLoop] tick failed (${triggerSource}): ${msg}`);
      return { ok: false, diff: null, status: this.getHeartbeatStatus() };
    }
  }

  getHeartbeatStatus(): SustainedHeartbeatStatus {
    return {
      enabled: !keyCronsDisabled(),
      healthy: this.consecutiveFailures === 0,
      schedule: 'BOOT + EVERY_30_MINUTES',
      totalTicks: this.totalTicks,
      consecutiveFailures: this.consecutiveFailures,
      lastTickAt: this.lastTickAt,
      lastSnapshotVersion: this.lastSnapshotVersion,
      lastSnapshotHash: this.lastSnapshotHash,
      lastDriftDetected: this.lastDriftDetected,
      lastDiffSummary: this.lastDiffSummary,
      lastError: this.lastError,
    };
  }
}
