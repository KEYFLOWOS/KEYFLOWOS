/**
 * ============================================================================
 * KEY Cortex — Layer 4: INTUITION / WEAK SIGNAL ENGINE
 * ============================================================================
 *
 * KEY spots invisible patterns — tiny signals that humans miss.
 *
 * Detection Capabilities:
 *   • LINGUISTIC      — Keywords appearing across support tickets, emails, chat
 *   • BEHAVIORAL      — Engagement dropping before visible churn
 *   • TEMPORAL        — Patterns that don't match historical cycles
 *   • CROSS-DOMAIN    — Marketing spend ↑ but leads ↓ = ad fatigue
 *   • NETWORK         — One customer's complaint mirrors 3 others (unconnected)
 *
 * Signal Scoring:
 *   Each signal is ranked by: frequency × recency × cross-source validation
 *
 * Philosophy: Intuition is not magic — it is pattern recognition at scale.
 * KEY processes millions of data points to find the one thread that connects
 * them. The weak signal engine is KEY's "spidey sense" — it tingles before
 * the crisis arrives.
 * ============================================================================
 */

import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../core/prisma/prisma.service';
import { runForTenant } from '../../core/tenant/tenant-context';
import { KeyCortexEventService } from './key-cortex-event.service';
import { NotificationsAdapterService } from './adapters/notifications-adapter.service';
import { KeyCortexContextV2Service } from './key-cortex-context-v2.service';
import { AiUsageService } from '../ai/ai-usage.service';
// node:crypto, not the `uuid` package: uuid@14 is ESM-only, this server
// compiles to CommonJS, and Node <20.19 cannot require() ESM — so importing
// it crashed `node dist/main.js` with ERR_REQUIRE_ESM before NestFactory ran.
// randomUUID returns a v4 UUID string, and every call site here is a bare
// uuidv4() with no arguments, so this is a true drop-in.
import { createHash, randomUUID as uuidv4 } from 'node:crypto';
import { BusinessEventType } from '@prisma/client';
import { keyCronsDisabled } from '../../core/config/env';
import { RedisService } from '../../core/redis/redis.service';
import { claimOccurrence, utcDateSlot, utcHourSlot } from '../../core/scheduling/occurrence-claim';
import { EXCLUDE_WHATSAPP_INBOUND_SOURCE } from '../crm/whatsapp-inbound-exclusion';

import { LinguisticSignalsDelegate } from './intuition/linguistic-signals.delegate';
import { BehavioralTemporalSignalsDelegate } from './intuition/behavioral-temporal-signals.delegate';
import { CrossDomainNetworkSignalsDelegate } from './intuition/cross-domain-network-signals.delegate';
import { ChurnRevenueOpsDelegate } from './intuition/churn-revenue-ops.delegate';
import {
  stableSignalId,
  type ImpactLevel,
  type PatternMatch,
  type PrecursorMatch,
  type SignalCategory,
  type SignalTrend,
  type WeakSignal,
} from './intuition/intuition.types';

export type {
  ImpactLevel,
  OperationalStressSignal,
  PatternMatch,
  PrecursorMatch,
  RevenueAnomaly,
  SignalCategory,
  SignalEvidence,
  SignalTrend,
  WeakSignal,
} from './intuition/intuition.types';

/** KeyCortexMemory discriminator for persisted weak signals. */
/**
 * Rows read per corpus source per scan.
 *
 * scheduledIntuitionScan runs every ten minutes across every active business,
 * so an unbounded read here is a full-table scan per tenant per source, six
 * times an hour. A few hundred recent items is ample for detecting a shift in
 * language; older text is what the temporal detectors are for.
 */
const CORPUS_PER_SOURCE_LIMIT = 200;

/** Lookback window for linguistic corpus scanning (14 days). */
const LINGUISTIC_LOOKBACK_MS = 14 * 24 * 60 * 60 * 1000;

const MEMORY_TYPE_WEAK_SIGNAL = 'weak_signal';

/** KeyCortexMemory discriminator for persisted churn predictions. */
const MEMORY_TYPE_CHURN_RISK = 'churn_risk';

/**
 * Below this confidence a signal is not worth remembering — the detectors emit
 * a long tail of very low-confidence hits, and persisting all of them would
 * bury the ones that matter.
 */
const SIGNAL_PERSIST_THRESHOLD = 0.3;

/**
 * Alerting bar, deliberately higher than the persistence bar and applied ON TOP
 * of a high/critical impact requirement. A weak signal is uncertain by
 * definition; alerting on every one trains the user to ignore the channel,
 * which is worse than having no channel at all.
 */
const SIGNAL_ALERT_THRESHOLD = 0.6;

/**
 * Churn alerts key off riskScore, not confidence alone: a confident prediction
 * about a marginal account is not worth interrupting anyone over.
 */
const CHURN_ALERT_RISK_THRESHOLD = 0.7;

/**
 * FU-KEY-EVENT-COLUMNS review (KEC-COR-2): how long a signal may go unseen and still be the same persisting signal:
 * two runs of the job that sees it (the hourly scan; the daily churn analysis). A signal whose memory row was
 * refreshed within this before a run persists, and its alert, once raised, is not raised again; one unseen for longer
 * lapsed, and is raised again when it comes back.
 */
const SIGNAL_LAPSE_MS = 2 * 60 * 60 * 1000;
const CHURN_LAPSE_MS = 2 * 24 * 60 * 60 * 1000;

/**
 * The subject id of an alert about a signal or a churn risk (business_events.subject_id): a digest of what makes it
 * that signal (signalIdentity) or that customer (the matched entity), so a later run can find the alert it already
 * raised while the row names no free text and no customer.
 */
function alertSubjectId(prefix: 'sig' | 'churn', identity: string): string {
  return `${prefix}_${createHash('sha256').update(identity).digest('hex').slice(0, 24)}`;
}

/* ─────────────────────────── Service ─────────────────────────── */

/**
 * A stable id for a signal, derived from what MAKES it that signal.
 *
 * recordSignals upserts on `sig_${businessId}_${signal.id}` and says so in a
 * comment: "so a recurring signal UPDATES rather than accumulating a duplicate
 * row every ten minutes". The ids were `uuidv4()`, fresh on every scan, so the
 * key was unique every time and the upsert only ever inserted. The scan runs
 * 144 times a day per business, so the intent was documented and defeated in
 * the same file, and the awareness panel's 25-row window filled with 25 copies
 * of one signal.
 *
 * Identity here is the thing being observed, not the observation: two scans
 * that both notice "task backlog is high" are the SAME signal seen twice, and
 * the second should refresh the first. Values deliberately do not contribute —
 * a backlog of 41 and then 43 is one persisting signal, not two.
 */
/**
 * Identity for a signal, from its content rather than its id.
 *
 * There are sixteen places that construct a WeakSignal and every one of them
 * assigned `uuidv4()`. Fixing each individually would leave the next new
 * detector free to reintroduce the bug, so identity is computed HERE — at the
 * one place that persists — from what the signal says.
 *
 * Numbers are stripped deliberately. "Operational stress: task_backlog at 41.0
 * (baseline: 12.0)" and the same sentence reading 43.0 an hour later are the
 * same signal persisting, not two signals; leaving the values in would
 * reintroduce a duplicate per scan in a subtler form that looks like it works.
 */
function signalIdentity(signal: { id?: string; category?: string; description?: string }): string {
  const withoutNumbers = (signal.description ?? '')
    .replace(/[\d.,%+-]+/g, ' ')
    .slice(0, 160);

  const identity = stableSignalId(signal.category, withoutNumbers);
  // A signal with no description at all falls back to its own id, which keeps
  // the old behaviour rather than collapsing every such signal into one row.
  return identity || stableSignalId(signal.id);
}

@Injectable()
export class KeyCortexIntuitionService {
  private readonly logger = new Logger(KeyCortexIntuitionService.name);

  /** In-memory signal cache — flushed to DB periodically */
  private signalCache: Map<string, WeakSignal[]> = new Map();

  /** Churn pattern template — learned from historical data */
  private churnPatternLibrary: Map<string, PrecursorMatch[]> = new Map();

  private readonly linguisticDelegate: LinguisticSignalsDelegate;
  private readonly behavioralTemporalDelegate: BehavioralTemporalSignalsDelegate;
  private readonly crossDomainNetworkDelegate: CrossDomainNetworkSignalsDelegate;
  private readonly churnRevenueOpsDelegate: ChurnRevenueOpsDelegate;

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventService: KeyCortexEventService,
    private readonly contextService: KeyCortexContextV2Service,
    private readonly aiUsage: AiUsageService,
    // Appended, not inserted: other call sites construct positionally.
    // @Optional so a module that does not register notifications still boots —
    // an alert that cannot be delivered must not stop one being detected.
    @Optional() private readonly notifications?: NotificationsAdapterService,
    @Optional() @Inject(RedisService) private readonly redis?: RedisService,
  ) {
    this.churnRevenueOpsDelegate = new ChurnRevenueOpsDelegate(
      this.prisma,
      this.aiUsage,
      this.churnPatternLibrary,
      this.logger,
      (signal) => this.persistSignal(signal),
      (businessId, customer) => this.matchCustomerAgainstChurnPatterns(businessId, customer),
    );
    this.linguisticDelegate = new LinguisticSignalsDelegate(
      this.aiUsage,
      (businessId, since) => this.collectTextCorpus(businessId, since),
      this.logger,
    );
    this.behavioralTemporalDelegate = new BehavioralTemporalSignalsDelegate(
      this.prisma,
      (businessId) => this.churnRevenueOpsDelegate.getActiveCustomers(businessId),
      (businessId, contactId, since) => this.analyzeEngagementTrend(businessId, contactId, since),
      this.logger,
    );
    this.crossDomainNetworkDelegate = new CrossDomainNetworkSignalsDelegate(
      this.prisma,
      this.contextService,
      this.logger,
    );
  }

  /* ═══════════════════════════════════════════════════════════════
     PUBLIC API — Weak Signal Detection
     ═══════════════════════════════════════════════════════════════ */

  /**
   * detectWeakSignals — The primary intuition pipeline.
   *
   * Scans ALL business data for emerging patterns across five
   * dimensions: linguistic, behavioral, temporal, cross-domain,
   * and network. Each signal is scored by frequency × recency
   * × cross-source validation.
   *
   * This is KEY's "spidey sense" — it detects problems and
   * opportunities before they become obvious.
   */
  async detectWeakSignals(businessId: string): Promise<WeakSignal[]> {
    const startedAt = Date.now();
    this.logger.log(`[Intuition] 🔍 Scanning for weak signals — ${businessId}`);

    const allSignals: WeakSignal[] = [];

    // Run all 5 detection pipelines in parallel
    const [linguistic, behavioral, temporal, crossDomain, network] = await Promise.allSettled([
      this.detectLinguisticSignals(businessId),
      this.detectBehavioralSignals(businessId),
      this.detectTemporalAnomalies(businessId),
      this.detectCrossDomainSignals(businessId),
      this.detectNetworkSignals(businessId),
    ]);

    if (linguistic.status === 'fulfilled') allSignals.push(...linguistic.value);
    else this.logger.error(`[Intuition] Linguistic detection failed: ${linguistic.reason}`);

    if (behavioral.status === 'fulfilled') allSignals.push(...behavioral.value);
    else this.logger.error(`[Intuition] Behavioral detection failed: ${behavioral.reason}`);

    if (temporal.status === 'fulfilled') allSignals.push(...temporal.value);
    else this.logger.error(`[Intuition] Temporal detection failed: ${temporal.reason}`);

    if (crossDomain.status === 'fulfilled') allSignals.push(...crossDomain.value);
    else this.logger.error(`[Intuition] Cross-domain detection failed: ${crossDomain.reason}`);

    if (network.status === 'fulfilled') allSignals.push(...network.value);
    else this.logger.error(`[Intuition] Network detection failed: ${network.reason}`);

    // Score and rank all signals
    const scoredSignals = this.scoreSignals(allSignals);

    // Store in cache and persist
    this.signalCache.set(businessId, scoredSignals);
    for (const signal of scoredSignals) {
      await this.persistSignal(signal).catch(() => {
        /* non-fatal */
      });
    }

    // Cross-link related signals
    const linkedSignals = this.crossLinkSignals(scoredSignals);

    this.logger.log(
      `[Intuition] ✅ Found ${linkedSignals.length} weak signals in ${Date.now() - startedAt}ms ` +
        `(linguistic:${linguistic.status === 'fulfilled' ? linguistic.value.length : 0}, ` +
        `behavioral:${behavioral.status === 'fulfilled' ? behavioral.value.length : 0}, ` +
        `temporal:${temporal.status === 'fulfilled' ? temporal.value.length : 0}, ` +
        `cross-domain:${crossDomain.status === 'fulfilled' ? crossDomain.value.length : 0}, ` +
        `network:${network.status === 'fulfilled' ? network.value.length : 0})`,
    );

    // Return sorted by score descending
    return linkedSignals.sort((a, b) => b.score - a.score);
  }

  /**
   * detectChurnPrecursors — Identify at-risk customers before they churn.
   *
   * Analyzes historical churned customers to identify common precursors,
   * then matches current customers against these patterns. Returns
   * at-risk customers with match scores.
   *
   * Example output:
   *   "Customer ACME Corp: Support tickets increased 3× in month before
   *    churn. Invoice payment delayed avg 12 days. Feature usage dropped
   *    60%. CHURN RISK: 87%"
   */
  async detectChurnPrecursors(businessId: string): Promise<PatternMatch[]> {
    return this.churnRevenueOpsDelegate.detectChurnPrecursors(businessId);
  }

  async detectRevenueAnomalies(businessId: string): Promise<WeakSignal[]> {
    return this.churnRevenueOpsDelegate.detectRevenueAnomalies(businessId);
  }

  async detectOperationalStress(businessId: string): Promise<WeakSignal[]> {
    return this.churnRevenueOpsDelegate.detectOperationalStress(businessId);
  }

  /**
   * getSignalHistory — Return all detected signals over time.
   *
   * Includes validation outcome: was this signal confirmed by
   * subsequent events? This enables KEY to learn which signal
   * types are most reliable.
   */
  async getSignalHistory(businessId: string, signalType?: string): Promise<WeakSignal[]> {
    // Fetch from database
    const dbSignals: Array<Record<string, unknown>> = []; // persistence not implemented (model absent from schema)

    // Merge with in-memory cache
    const cachedSignals = this.signalCache.get(businessId) ?? [];
    const allSignals = [
      ...(dbSignals ?? []).map((s: Record<string, unknown>) => this.deserializeWeakSignal(s)),
      ...cachedSignals,
    ];

    // Deduplicate by ID
    const seen = new Set<string>();
    const unique: WeakSignal[] = [];
    for (const s of allSignals) {
      if (!seen.has(s.id)) {
        seen.add(s.id);
        unique.push(s);
      }
    }

    // Sort by detectedAt descending
    unique.sort((a, b) => b.detectedAt.getTime() - a.detectedAt.getTime());

    return unique;
  }

  /* ═══════════════════════════════════════════════════════════════
     SCHEDULED CRON — Periodic Intuition Scan
     ═══════════════════════════════════════════════════════════════ */

  /**
   * Weak-signal scanning, hourly.
   *
   * This was EVERY_10_MINUTES — 144 sweeps a day, every business, each one
   * running a paid semantic analysis over a corpus with a FOURTEEN DAY window.
   * Two scans ten minutes apart see a corpus that differs by at most ten minutes
   * of small-business message traffic, and usually by nothing at all, so each
   * piece of text was re-analysed roughly two thousand times over its life.
   *
   * Hourly keeps every detector's behaviour identical — the windows are 14 and
   * 60 days, so an hour is still far finer than the thing being measured — at a
   * sixth of the calls. The comment above this used to say "every 15 minutes"
   * while the decorator said ten, which is its own small warning about how
   * closely this cadence had been looked at.
   */
  @Cron(CronExpression.EVERY_HOUR)
  async scheduledIntuitionScan(): Promise<void> {
    // V1-24: KEY_DISABLED (or DISABLE_SCHEDULERS) stops this job before it reads anything.
    if (keyCronsDisabled()) return;
    if (!(await claimOccurrence(this.redis, 'key-intuition-scan', utcHourSlot(), 55 * 60 * 1000))) return;
    // WHY THIS LOGS ON SUCCESS AND NOT ONLY ON FAILURE
    //
    // It used to log only in the catch. A scan that ran and found nothing was
    // therefore indistinguishable from a scan that never ran at all — and the
    // only other trace it leaves is a keyCortexMemory row, which it writes ONLY
    // when it finds something.
    //
    // That made "did the hourly job fire in production" unanswerable. Verifying
    // the cortex repair after a deploy meant counting weak_signal rows, and a
    // zero there has two readings: the job is broken, or the businesses are
    // quiet. Those need different responses and the evidence could not tell
    // them apart.
    //
    // So the scan now says it ran, how many businesses it covered, and how many
    // signals it recorded. A quiet hour prints zero signals across N businesses,
    // which is a different line from silence.
    const startedAt = Date.now();
    const businesses = await this.findAllActiveBusinesses();
    let recorded = 0;
    let failed = 0;

    for (const businessId of businesses) {
      await runForTenant(businessId, () =>
        this.detectWeakSignals(businessId)
          // The whole point of the scan. This previously DISCARDED its return
          // value: every ten minutes, for every active business, KEY computed
          // weak signals at real database cost and told nobody. 1,887 lines of
          // detection with no output is not intuition, it is a load generator.
          .then(async (signals) => {
            await this.recordSignals(businessId, signals);
            recorded += signals.length;
          }),
      ).catch((err) => {
        failed += 1;
        this.logger.error(`Scheduled intuition scan failed for ${businessId}: ${err instanceof Error ? err.message : String(err)}`);
      });
    }

    this.logger.log(
      `[intuition] scheduled scan complete: ${businesses.length} businesses, ` +
        `${recorded} signals recorded, ${failed} failed, ${Date.now() - startedAt}ms`,
    );
  }

  /**
   * Persist what the scan found, and raise the ones worth interrupting someone
   * over.
   *
   * Two distinct jobs, deliberately separated:
   *
   *  - PERSIST everything above the noise floor, so a signal that keeps
   *    recurring can be seen to recur. Stored in KeyCortexMemory, which already
   *    has the right shape (type discriminator, free-form value, confidence),
   *    so this needs no schema migration.
   *
   *  - ALERT only on high/critical impact with real confidence. A weak signal
   *    is by definition uncertain; alerting on all of them would train the user
   *    to ignore the channel, which is worse than not having it.
   *
   * Never throws: this runs inside a scheduled job whose failure must not stop
   * the remaining businesses in the loop.
   */
  private async recordSignals(businessId: string, signals: WeakSignal[]): Promise<void> {
    if (signals.length === 0) return;
    // KEC-COR-2: when each signal was last seen, read before this scan refreshes it (alertStillRaised).
    const lastSeen = await this.memoryLastSeen(businessId, signals.map((s) => `sig_${businessId}_${signalIdentity(s)}`));

    for (const signal of signals) {
      if (signal.confidence < SIGNAL_PERSIST_THRESHOLD) continue;

      try {
        await this.prisma.client.keyCortexMemory.upsert({
          // Keyed on the signal id so a recurring signal UPDATES rather than
          // accumulating a duplicate row every ten minutes.
          where: { id: `sig_${businessId}_${signalIdentity(signal)}` },
          create: {
            id: `sig_${businessId}_${signalIdentity(signal)}`,
            businessId,
            type: MEMORY_TYPE_WEAK_SIGNAL,
            key: signal.id,
            value: JSON.stringify({
              description: signal.description,
              category: signal.category,
              trend: signal.trend,
              potentialImpact: signal.potentialImpact,
              recommendedInvestigation: signal.recommendedInvestigation,
              sources: signal.sources,
              score: signal.score,
              detectedAt: signal.detectedAt,
            }),
            source: 'intuition',
            confidence: signal.confidence,
          },
          update: {
            value: JSON.stringify({
              description: signal.description,
              category: signal.category,
              trend: signal.trend,
              potentialImpact: signal.potentialImpact,
              recommendedInvestigation: signal.recommendedInvestigation,
              sources: signal.sources,
              score: signal.score,
              detectedAt: signal.detectedAt,
            }),
            confidence: signal.confidence,
          },
        });
      } catch (error: unknown) {
        this.logger.warn(
          `[Intuition] Could not persist signal ${signal.id}: ` +
            `${error instanceof Error ? error.message : 'unknown'}`,
        );
      }
    }

    const worthRaising = signals.filter(
      (s) =>
        (s.potentialImpact === 'high' || s.potentialImpact === 'critical') &&
        s.confidence >= SIGNAL_ALERT_THRESHOLD,
    );

    const raisedNow = new Set<string>();
    for (const signal of worthRaising) {
      try {
        // KEC-COR-2: one ALERT_TRIGGERED row per persisting signal, not one per hourly scan.
        const subject = { type: MEMORY_TYPE_WEAK_SIGNAL, id: alertSubjectId('sig', signalIdentity(signal)) };
        const seen = lastSeen.get(`sig_${businessId}_${signalIdentity(signal)}`);
        if (!raisedNow.has(subject.id) && !(await this.alertStillRaised(businessId, subject, seen, SIGNAL_LAPSE_MS))) {
          raisedNow.add(subject.id);
          await this.eventService.logAlert(businessId, {
            alert: signal.description,
            severity: signal.potentialImpact === 'critical' ? 'critical' : 'high',
            module: 'key_cortex',
            source: 'intuition',
            subject,
            details: {
              signalId: signal.id,
              category: signal.category,
              trend: signal.trend,
              confidence: signal.confidence,
              recommendedInvestigation: signal.recommendedInvestigation,
              sources: signal.sources,
            },
          });
        }
      } catch (error: unknown) {
        this.logger.warn(
          `[Intuition] Could not raise alert for ${signal.id}: ` +
            `${error instanceof Error ? error.message : 'unknown'}`,
        );
      }

      await this.deliver(businessId, {
        title: signal.description,
        description: signal.recommendedInvestigation,
        severity: signal.potentialImpact,
        entityType: 'weak_signal',
        entityId: signal.id,
      });
    }

    this.logger.log(
      `[Intuition] Recorded ${signals.length} signals for ${businessId}, ` +
        `raised ${worthRaising.length} alerts`,
    );
  }

  /**
   * FU-KEY-EVENT-COLUMNS review (KEC-COR-2): when each of these memory rows was last refreshed, read before this run
   * refreshes them. A read that fails reads as never seen, so the alert is raised as it was before.
   */
  private async memoryLastSeen(businessId: string, ids: string[]): Promise<Map<string, Date>> {
    try {
      const rows = await this.prisma.client.keyCortexMemory.findMany({
        where: { businessId, id: { in: [...new Set(ids)] } },
        select: { id: true, updatedAt: true },
      });
      return new Map(rows.map((row: { id: string; updatedAt: Date }) => [row.id, row.updatedAt]));
    } catch (err) {
      this.logger.debug(`Intuition background fallback (${err instanceof Error ? err.message : String(err)})`);
      return new Map();
    }
  }

  /**
   * FU-KEY-EVENT-COLUMNS review (KEC-COR-2): whether the alert about `subject` is still raised, so this run adds no
   * row for it. It is when the signal persisted (its memory row was refreshed within `lapseMs` before this run, as
   * the run before would) and an alert about it is already kept. Logging every run's alert kept a new
   * ALERT_TRIGGERED row per persisting signal every hour (and every day for churn), which the memory upsert above is
   * keyed to avoid. A signal seen for the first time, or one that lapsed and came back, is raised. A read that fails
   * reads as not raised (the alert is kept, as before).
   */
  private async alertStillRaised(
    businessId: string,
    subject: { type: string; id: string },
    lastSeen: Date | undefined,
    lapseMs: number,
  ): Promise<boolean> {
    if (!lastSeen || Date.now() - lastSeen.getTime() > lapseMs) return false;
    try {
      const raised = await this.eventService.getEvents(businessId, {
        type: BusinessEventType.ALERT_TRIGGERED,
        source: 'intuition',
        subject,
        limit: 1,
      });
      return raised.length > 0;
    } catch (err) {
      this.logger.debug(`Intuition background fallback (${err instanceof Error ? err.message : String(err)})`);
      return false;
    }
  }

  /**
   * Put the alert somewhere a person will actually see it.
   *
   * logAlert writes a BusinessEvent, which is the audit trail — durable, and
   * invisible unless someone opens a panel. An alert nobody is told about is
   * a log line with ambition. This also writes a real Notification row, which
   * is what the app's notification surfaces read.
   *
   * Never throws and never blocks detection: if delivery fails, the signal is
   * still detected, still persisted and still in the event log.
   */
  private async deliver(
    businessId: string,
    input: {
      title: string;
      description?: string;
      severity: string;
      entityType: string;
      entityId: string;
    },
  ): Promise<void> {
    if (!this.notifications) return;
    try {
      await this.notifications.createAlert({ ...input, businessId });
    } catch (error: unknown) {
      this.logger.warn(
        `[Intuition] Alert detected but not delivered (${input.entityId}): ` +
          `${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
  }

  /** Daily deep churn analysis — 6:00 AM */
  @Cron('0 6 * * *')
  async scheduledChurnAnalysis(): Promise<void> {
    // V1-24: KEY_DISABLED (or DISABLE_SCHEDULERS) stops this job before it reads anything.
    if (keyCronsDisabled()) return;
    if (!(await claimOccurrence(this.redis, 'key-intuition-churn', utcDateSlot(), 23 * 60 * 60 * 1000))) return;
    const businesses = await this.findAllActiveBusinesses();
    for (const businessId of businesses) {
      await runForTenant(businessId, () =>
        this.detectChurnPrecursors(businessId)
          // Also previously discarded. A customer predicted to churn is the most
          // actionable thing this service produces, and it was computed daily and
          // thrown away.
          .then((matches) => this.recordChurnRisk(businessId, matches)),
      ).catch((err) =>
        this.logger.error(`Scheduled churn analysis failed for ${businessId}: ${err instanceof Error ? err.message : String(err)}`),
      );
    }
  }

  /**
   * Persist churn predictions and alert on the ones with a real chance of
   * being right.
   *
   * Alert severity tracks riskScore rather than confidence alone: a
   * high-confidence prediction about a marginal account is not worth an
   * interruption, while a strong risk score on any account is.
   */
  private async recordChurnRisk(businessId: string, matches: PatternMatch[]): Promise<void> {
    if (matches.length === 0) return;
    // KEC-COR-2: when each customer's risk was last seen, read before this run refreshes it (alertStillRaised).
    const lastSeen = await this.memoryLastSeen(businessId, matches.map((m) => `churn_${businessId}_${m.matchedEntity}`));
    const raisedNow = new Set<string>();

    let alerted = 0;
    for (const match of matches) {
      if (match.confidence < SIGNAL_PERSIST_THRESHOLD) continue;

      try {
        await this.prisma.client.keyCortexMemory.upsert({
          where: { id: `churn_${businessId}_${match.matchedEntity}` },
          create: {
            id: `churn_${businessId}_${match.matchedEntity}`,
            businessId,
            type: MEMORY_TYPE_CHURN_RISK,
            key: match.matchedEntity,
            value: JSON.stringify({
              pattern: match.pattern,
              prediction: match.prediction,
              timeHorizon: match.timeHorizon,
              matchedEntityType: match.matchedEntityType,
              riskScore: match.riskScore,
              precursors: match.precursors,
            }),
            source: 'intuition',
            confidence: match.confidence,
          },
          update: {
            value: JSON.stringify({
              pattern: match.pattern,
              prediction: match.prediction,
              timeHorizon: match.timeHorizon,
              matchedEntityType: match.matchedEntityType,
              riskScore: match.riskScore,
              precursors: match.precursors,
            }),
            confidence: match.confidence,
          },
        });
      } catch (error: unknown) {
        this.logger.warn(
          `[Intuition] Could not persist churn risk for ${match.matchedEntity}: ` +
            `${error instanceof Error ? error.message : 'unknown'}`,
        );
        continue;
      }

      if (match.riskScore >= CHURN_ALERT_RISK_THRESHOLD && match.confidence >= SIGNAL_ALERT_THRESHOLD) {
        try {
          // KEC-COR-2: one ALERT_TRIGGERED row per customer the daily analysis keeps predicting, not one per day. The
          // subject is a digest of the customer, not the customer.
          const subject = { type: MEMORY_TYPE_CHURN_RISK, id: alertSubjectId('churn', match.matchedEntity) };
          const seen = lastSeen.get(`churn_${businessId}_${match.matchedEntity}`);
          if (!raisedNow.has(subject.id) && !(await this.alertStillRaised(businessId, subject, seen, CHURN_LAPSE_MS))) {
            raisedNow.add(subject.id);
            await this.eventService.logAlert(businessId, {
              alert: match.prediction,
              severity: match.riskScore >= 0.85 ? 'critical' : 'high',
              module: 'key_cortex',
              source: 'intuition',
              subject,
              details: {
                matchedEntity: match.matchedEntity,
                matchedEntityType: match.matchedEntityType,
                pattern: match.pattern,
                timeHorizon: match.timeHorizon,
                riskScore: match.riskScore,
                confidence: match.confidence,
              },
            });
            alerted += 1;
          }
        } catch (error: unknown) {
          this.logger.warn(
            `[Intuition] Could not raise churn alert: ` +
              `${error instanceof Error ? error.message : 'unknown'}`,
          );
        }

        await this.deliver(businessId, {
          title: match.prediction,
          description: `Predicted window: ${match.timeHorizon}`,
          severity: match.riskScore >= 0.85 ? 'critical' : 'high',
          entityType: match.matchedEntityType,
          entityId: match.matchedEntity,
        });
      }
    }

    this.logger.log(
      `[Intuition] Recorded ${matches.length} churn predictions for ${businessId}, raised ${alerted} alerts`,
    );
  }

  private async collectTextCorpus(businessId: string, since: Date): Promise<Array<{ source: string; text: string; timestamp: Date }>> {
    const corpus: Array<{ source: string; text: string; timestamp: Date }> = [];

    // Support tickets
    const tickets = await this.prisma.client.supportTicket
      ?.findMany({
        where: { businessId, createdAt: { gte: since } },
        select: { title: true, description: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        // Bounded like the sources below. This ran unbounded, on a job that
        // fires every ten minutes for every active business.
        take: CORPUS_PER_SOURCE_LIMIT,
      })
      .catch(() => []);
    for (const t of tickets ?? []) {
      corpus.push({
        source: 'support_ticket',
        text: `${(t as { title: string }).title} ${(t as { description?: string }).description ?? ''}`,
        timestamp: (t as { createdAt: Date }).createdAt,
      });
    }

    // Inbox messages — email and channel traffic.
    //
    // This and the two sources below used to be `const x = []` with a comment
    // reading "model absent from schema.prisma". That comment was stale: the
    // models exist. The linguistic detector was therefore running on support
    // tickets and event names alone, which is most of why this service made
    // only eight database reads in 1,887 lines.
    const inbox = await this.prisma.client.keyInboxMessage
      .findMany({
        where: { businessId, createdAt: { gte: since }, contentText: { not: null } },
        select: { contentText: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: CORPUS_PER_SOURCE_LIMIT,
      })
      .catch(() => []);
    for (const m of inbox) {
      if (m.contentText) {
        corpus.push({ source: 'inbox', text: m.contentText, timestamp: m.createdAt });
      }
    }

    // The conversation corpus used to be read here, from a second message
    // store. Both omnichannel inboxes were merged into key_inbox_* on
    // 2026-08-06, so the query directly above already covers this traffic —
    // reading it twice would double-count every phrase and inflate every
    // keyword frequency the linguistic detector computes.

    // Contact notes — what the team wrote about customers in their own words,
    // which is the richest linguistic signal of the three.
    // D-280 (SEC-WAW-1): exclude pasted WhatsApp messages (source='whatsapp_inbound')
    // from every automatic KEY corpus using a NULL-safe predicate so legacy team
    // notes with source IS NULL remain included.
    const notes = await this.prisma.client.contactNote
      .findMany({
        where: { businessId, createdAt: { gte: since }, AND: [EXCLUDE_WHATSAPP_INBOUND_SOURCE] },
        select: { body: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: CORPUS_PER_SOURCE_LIMIT,
      })
      .catch(() => []);
    for (const n of notes) {
      corpus.push({ source: 'note', text: n.body, timestamp: n.createdAt });
    }

    // Event descriptions
    const events = await this.prisma.client.businessEvent
      .findMany({
        where: { businessId, createdAt: { gte: since } },
        select: { action: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: CORPUS_PER_SOURCE_LIMIT,
      })
      .catch(() => []);
    for (const e of events) {
      if ((e as { description?: string }).description) {
        corpus.push({
          source: 'business_event',
          text: (e as { action: string }).action,
          timestamp: (e as { createdAt: Date }).createdAt,
        });
      }
    }

    return corpus;
  }

  /* ═══════════════════════════════════════════════════════════════
     PRIVATE — DELEGATED DETECTION PIPELINES
     ═══════════════════════════════════════════════════════════════ */

  private detectLinguisticSignals(businessId: string): Promise<WeakSignal[]> {
    return this.linguisticDelegate.detectLinguisticSignals(businessId, LINGUISTIC_LOOKBACK_MS);
  }

  private detectBehavioralSignals(businessId: string): Promise<WeakSignal[]> {
    return this.behavioralTemporalDelegate.detectBehavioralSignals(businessId);
  }

  private detectTemporalAnomalies(businessId: string): Promise<WeakSignal[]> {
    return this.behavioralTemporalDelegate.detectTemporalAnomalies(businessId);
  }

  private detectCrossDomainSignals(businessId: string): Promise<WeakSignal[]> {
    return this.crossDomainNetworkDelegate.detectCrossDomainSignals(businessId);
  }

  private detectNetworkSignals(businessId: string): Promise<WeakSignal[]> {
    return this.crossDomainNetworkDelegate.detectNetworkSignals(businessId);
  }

  private aiSemanticAnalysis(
    businessId: string,
    corpus: Array<{ source: string; text: string; timestamp: Date }>,
  ): Promise<WeakSignal[]> {
    return this.linguisticDelegate.aiSemanticAnalysis(businessId, corpus);
  }

  private async analyzeEngagementTrend(
    businessId: string,
    _contactId: string,
    since: Date,
  ): Promise<{ declineRate: number; dataPoints: string[] }> {
    const recentEvents = await this.prisma.client.businessEvent
      .findMany({
        where: { businessId, createdAt: { gte: since } },
        orderBy: { createdAt: 'asc' },
      })
      .catch(() => []);
    return this.behavioralTemporalDelegate.computeEngagementTrendFromEvents(recentEvents, since);
  }

  private async matchCustomerAgainstChurnPatterns(
    businessId: string,
    customer: { id: string; name: string },
  ): Promise<PatternMatch> {
    const since30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const since60 = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);
    const recentEvents = await this.prisma.client.businessEvent
      .count({ where: { businessId, createdAt: { gte: since30 } } })
      .catch(() => 0);
    const olderEvents = await this.prisma.client.businessEvent
      .count({ where: { businessId, createdAt: { gte: since60, lt: since30 } } })
      .catch(() => 0);
    return this.churnRevenueOpsDelegate.matchCustomerAgainstChurnPatterns(
      businessId,
      customer,
      recentEvents,
      olderEvents,
    );
  }

  /* ═══════════════════════════════════════════════════════════════
     PRIVATE — SIGNAL SCORING & CROSS-LINKING
     ═══════════════════════════════════════════════════════════════ */

  private scoreSignals(signals: WeakSignal[]): WeakSignal[] {
    const now = Date.now();

    return signals.map((s) => {
      // Recency factor: signals detected more recently score higher
      const ageMs = now - s.detectedAt.getTime();
      const recencyFactor = Math.max(0, 1 - ageMs / (7 * 24 * 60 * 60 * 1000)); // Decay over 7 days

      // Cross-source validation: signals from more sources are more reliable
      const sourceFactor = Math.min(s.sources.length / 3, 1);

      // Composite score
      const score = s.confidence * recencyFactor * sourceFactor * (s.potentialImpact === 'critical' ? 4 : s.potentialImpact === 'high' ? 3 : s.potentialImpact === 'medium' ? 2 : 1);

      return { ...s, score: Math.round(score * 100) / 100 };
    });
  }

  private crossLinkSignals(signals: WeakSignal[]): WeakSignal[] {
    // Find signals that share sources or keywords and link them
    for (let i = 0; i < signals.length; i++) {
      for (let j = i + 1; j < signals.length; j++) {
        const sharedSources = signals[i].sources.filter((s) => signals[j].sources.includes(s));
        if (sharedSources.length >= 2) {
          // These signals are related
          signals[i].relatedSignals = [...(signals[i].relatedSignals ?? []), signals[j].id];
          signals[j].relatedSignals = [...(signals[j].relatedSignals ?? []), signals[i].id];

          // Boost score for related signals
          signals[i].score *= 1.1;
          signals[j].score *= 1.1;
        }
      }
    }

    return signals;
  }

  /* ═══════════════════════════════════════════════════════════════
     PRIVATE — PERSISTENCE & HELPERS
     ═══════════════════════════════════════════════════════════════ */

  private async persistSignal(signal: WeakSignal): Promise<void> {
    // persistence not implemented (model absent from schema); previously a no-op
  }

  private deserializeWeakSignal(dbRecord: Record<string, unknown>): WeakSignal {
    return {
      id: (dbRecord.id as string) ?? uuidv4(),
      description: (dbRecord.description as string) ?? '',
      sources: (dbRecord.sources as string[]) ?? [],
      confidence: Number(dbRecord.confidence ?? 0.5),
      trend: (dbRecord.trend as SignalTrend) ?? 'emerging',
      potentialImpact: (dbRecord.potentialImpact as ImpactLevel) ?? 'medium',
      recommendedInvestigation: (dbRecord.recommendedInvestigation as string) ?? '',
      detectedAt: new Date(dbRecord.detectedAt as string),
      category: (dbRecord.category as SignalCategory) ?? 'cross-domain',
      score: Number(dbRecord.score ?? 0),
      evidence: ((dbRecord.evidence as Record<string, unknown>[]) ?? []).map((e) => ({
        source: (e.source as string) ?? '',
        detail: (e.detail as string) ?? '',
        timestamp: new Date(e.timestamp as string),
        strength: Number(e.strength ?? 0.5),
      })),
      businessId: (dbRecord.businessId as string) ?? '',
      validatedAt: dbRecord.validatedAt ? new Date(dbRecord.validatedAt as string) : undefined,
      validationOutcome: (dbRecord.validationOutcome as 'confirmed' | 'rejected') ?? null,
      relatedSignals: (dbRecord.relatedSignals as string[]) ?? undefined,
    };
  }

  private async findAllActiveBusinesses(): Promise<string[]> {
    const businesses = await this.prisma.client.business
      .findMany({ where: { deletedAt: null }, select: { id: true } })
      .catch(() => []);

    return (businesses as Array<{ id: string }>).map((b) => b.id);
  }
}
