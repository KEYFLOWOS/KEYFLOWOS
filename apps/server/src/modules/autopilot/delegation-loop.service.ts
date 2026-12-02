import { createHash, randomUUID } from 'crypto';
import {
  Injectable,
  Logger,
  Inject,
  Optional,
  OnModuleInit,
  OnModuleDestroy,
  NotFoundException,
  ConflictException,
  HttpException,
  HttpStatus,
  ServiceUnavailableException,
  forwardRef,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import type { Prisma } from '@prisma/client';
import type { Redis } from 'ioredis';
import { PrismaService } from '../../core/prisma/prisma.service';
import { REDIS_CLIENT } from '../../core/redis/redis.constants';
import { AiOversightService } from '../ai/ai-oversight.service';
import { AiMemoryService } from '../ai/ai-memory.service';
import { modulesFromIdentifiers } from '../ai/memory-classification';
import { AiExecutionLogService } from '../ai/ai-execution-log.service';
import { TransactionalEmailService } from '../notifications/transactional-email.service';
import { ClientMomentumService } from '../momentum/client-momentum.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CrmTimelineService } from '../crm/crm-timeline.service';
import { CommerceService } from '../commerce/commerce.service';
import { InvoiceWorkflowService } from '../commerce/invoice-workflow.service';
import { CONTACT_EVENT } from '@keyflow/shared';
import { schedulersDisabled } from '../../core/config/env';
import { v1ToolRefusalReason } from '../ai/v1-tool-allowlist';
import {
  buildGovernedEffectEnvelope,
  canonicalJson,
  fingerprintGovernedEffectEnvelope,
} from '../key-autonomy/action-boundary/action-envelope';
import {
  ActionNotClearedError,
  KeyActionBoundaryService,
} from '../key-autonomy/action-boundary/key-action-boundary.service';
import { RetryableConflictException } from '../../core/utils/retryable-conflict';

const MOMENTUM_SWEEP_HOUR = 6;

export type LoopType =
  | 'payment_recovery'
  | 'lead_reactivation'
  | 'post_purchase'
  | 'booking_prep'
  | 'weekly_hygiene';

interface LoopDefinition {
  loopType: LoopType;
  name: string;
  description: string;
  riskTier: number;
  defaultIntervalMin: number;
  defaultConfig: Record<string, unknown>;
}

interface LoopRecord {
  id: string;
  businessId: string;
  loopType: string;
  config: Record<string, unknown> | null;
  intervalMin: number;
  riskTier: number;
}

interface ScanResult {
  itemsScanned: number;
  itemsMatched: number;
  actionsCreated: number;
  actionsBlocked: number;
  results: Array<Record<string, unknown>>;
}

const LOOP_DEFINITIONS: LoopDefinition[] = [
  {
    loopType: 'payment_recovery',
    name: 'Payment Recovery',
    description: 'Automatically follows up on overdue invoices with 3/7/14-day escalating cadence, marks invoices overdue, and creates recovery tasks.',
    riskTier: 2,
    defaultIntervalMin: 360,
    defaultConfig: { graceDays: 3, maxReminders: 3, escalateAfterDays: 14 },
  },
  {
    loopType: 'lead_reactivation',
    name: 'Lead Reactivation',
    description: 'Re-engages stale leads who haven\'t interacted in a configurable window, updates lifecycle stage, and creates outreach tasks.',
    riskTier: 2,
    defaultIntervalMin: 1440,
    defaultConfig: { staleDays: 30, maxPerRun: 10, excludeTags: ['do-not-contact'] },
  },
  {
    loopType: 'post_purchase',
    name: 'Post-Purchase Follow-up',
    description: 'Sends thank-you messages (2h), review requests (7d), and cross-sell prompts (14d) after completed purchases.',
    riskTier: 1,
    defaultIntervalMin: 720,
    defaultConfig: { thankYouDelayHours: 2, reviewRequestDelayDays: 7, crossSellDelayDays: 14 },
  },
  {
    loopType: 'booking_prep',
    name: 'Booking Prep & Follow-up',
    description: 'Sends preparation reminders before appointments and follow-up messages after completion.',
    riskTier: 1,
    defaultIntervalMin: 360,
    defaultConfig: { reminderHoursBefore: 24, followUpDelayHours: 2 },
  },
  {
    loopType: 'weekly_hygiene',
    name: 'Weekly Hygiene',
    description: 'Scans overdue items, stale leads, incomplete profiles, stale drafts, automation gaps, and summarizes weekly patterns.',
    riskTier: 1,
    defaultIntervalMin: 10080,
    defaultConfig: { archiveDraftsDays: 30, flagDuplicates: true, summarizePatterns: true },
  },
];

const LOOP_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const LOOP_PROPOSE_MEMBER_LIMIT = 10;
const LOOP_PROPOSE_BUSINESS_LIMIT = 20;
const LOOP_PROPOSE_WINDOW_MS = 15 * 60 * 1000;

@Injectable()
export class DelegationLoopService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DelegationLoopService.name);
  private intervalRef: ReturnType<typeof setInterval> | null = null;
  private readonly momentumSweepTracker = new Map<string, string>();
  private readonly localProposeRateWindows = new Map<string, number[]>();

  private static readonly PROPOSE_RATE_LIMIT_LUA = `
    redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, tonumber(ARGV[1]))
    local count = redis.call('ZCARD', KEYS[1])
    if count >= tonumber(ARGV[4]) then
      return 0
    end
    redis.call('ZADD', KEYS[1], tonumber(ARGV[2]), ARGV[5])
    redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[3]))
    return 1
  `;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    // AiOversightService is provided by AiModule, but the class reference is
    // undefined here at decoration time — autopilot and ai import each other.
    // @Inject(X) with X undefined fails exactly like no decorator at all.
    @Inject(forwardRef(() => AiOversightService)) @Inject(forwardRef(() => AiOversightService)) private readonly governance: AiOversightService,
    @Inject(AiMemoryService) private readonly memory: AiMemoryService,
    @Inject(AiExecutionLogService) private readonly executionLog: AiExecutionLogService,
    @Inject(TransactionalEmailService) private readonly emailService: TransactionalEmailService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(CrmTimelineService) private readonly timeline: CrmTimelineService,
    @Optional() @Inject(ClientMomentumService) private readonly momentumService: ClientMomentumService | null,
    // AutopilotModule does not import CommerceModule; CommerceService is
    // resolved at call time, as FlowOrchestratorService resolves it.
    @Inject(ModuleRef) private readonly moduleRef: ModuleRef,
    @Inject(forwardRef(() => KeyActionBoundaryService))
    private readonly actionBoundary: KeyActionBoundaryService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis | null,
  ) {}

  private getCommerce(): CommerceService {
    return this.moduleRef.get(CommerceService, { strict: false });
  }

  /** V1-42: the invoice lifecycle owner, resolved at call time like CommerceService. */
  private getInvoiceWorkflow(): InvoiceWorkflowService {
    return this.moduleRef.get(InvoiceWorkflowService, { strict: false });
  }

  /**
   * V1-46b-TOKEN-PAY-COMPLETE (CR-01; D-07: token links only): the
   * customer's link in a payment-recovery email is /public/invoice/<token>,
   * built exactly as the operator's send-email builds it
   * (CommerceService.publicInvoiceUrl: the live link, or a new one). V1-46b
   * review (SEC-V46B-2, CR-V46B-01): through automatedInvoiceUrl, so it never
   * mints a link for an invoice whose links were all revoked or expired. This sent
   * /pay/<invoiceId>, the retired bare-id page. A link that cannot be issued
   * leaves the email without a button (the template renders none), never a
   * bare-id URL — except on RetryableConflictException (FU-KEY-INVOICE-EMAIL-PAY-LINK,
   * D-248), which propagates so runPaymentRecovery skips sending and leaves the
   * task PENDING for the next sweep instead of sending a button-less reminder.
   */
  private async customerInvoiceUrl(invoiceId: string, businessId: string): Promise<string | undefined> {
    try {
      return (await this.getCommerce().automatedInvoiceUrl(invoiceId, businessId)) ?? undefined;
    } catch (e) {
      if (e instanceof RetryableConflictException) throw e;
      Logger.warn(`No pay link for invoice ${invoiceId}: ${(e as Error).message}`, DelegationLoopService.name);
      return undefined;
    }
  }

  onModuleInit() {
    if (schedulersDisabled()) {
      this.logger.log('Scheduler disabled (DISABLE_SCHEDULERS, KF_DISABLE_SCHEDULERS or NODE_ENV=test)');
      return;
    }
    this.intervalRef = setInterval(() => {
      this.processDueLoops().catch(err =>
        this.logger.error(`Loop processing failed: ${(err as Error).message}`),
      );
      this.processMomentumSweeps().catch(err =>
        this.logger.error(`Momentum sweep check failed: ${(err as Error).message}`),
      );
    }, LOOP_CHECK_INTERVAL_MS);

    setTimeout(() => {
      this.processMomentumSweeps().catch(err =>
        this.logger.error(`Initial momentum sweep check failed: ${(err as Error).message}`),
      );
    }, 10_000);

    this.logger.log('Delegation loop scheduler started (5min check interval, includes momentum sweeps)');
  }

  onModuleDestroy() {
    if (this.intervalRef) {
      clearInterval(this.intervalRef);
      this.intervalRef = null;
    }
  }

  getLoopDefinitions(): LoopDefinition[] {
    return LOOP_DEFINITIONS;
  }

  async ensureLoopsForBusiness(businessId: string) {
    const existing = await this.prisma.client.delegationLoop.findMany({
      where: { businessId },
      select: { loopType: true },
    });
    const existingTypes = new Set(existing.map((l: { loopType: string }) => l.loopType));

    for (const def of LOOP_DEFINITIONS) {
      if (!existingTypes.has(def.loopType)) {
        await this.prisma.client.delegationLoop.create({
          data: {
            businessId,
            loopType: def.loopType,
            name: def.name,
            description: def.description,
            riskTier: def.riskTier,
            intervalMin: def.defaultIntervalMin,
            config: def.defaultConfig,
            enabled: false,
          },
        });
      }
    }
  }

  private stripActionId(config: Record<string, unknown> | null | undefined): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    if (!config || typeof config !== 'object') return out;
    for (const [k, v] of Object.entries(config)) {
      if (k !== 'actionId') out[k] = v;
    }
    return out;
  }

  private buildLoopEnvelopeFingerprint(record: LoopRecord, configHash: string): string {
    const envelope = buildGovernedEffectEnvelope({
      businessId: record.businessId,
      capability: 'proactive_delegation_action',
      rawArgs: {
        loopType: record.loopType,
        actionKind: 'delegation_loop',
        targetId: record.id,
        configHash,
      },
    });
    return fingerprintGovernedEffectEnvelope(envelope);
  }

  async voidLoopApprovals(
    businessId: string,
    loopId: string,
    client?: Parameters<KeyActionBoundaryService['voidStandingProposalsForTarget']>[3],
  ): Promise<number> {
    return this.actionBoundary.voidStandingProposalsForTarget(
      businessId,
      'proactive_delegation_action',
      loopId,
      client,
    );
  }

  private async resolveLoopSendMode(
    businessId: string,
    loopType: string,
  ): Promise<'confirm_tasks' | 'auto_execute'> {
    const toolName = `delegation_${loopType}`;
    const v1Refusal = v1ToolRefusalReason(toolName);
    if (v1Refusal) return 'confirm_tasks';
    const decision = await this.governance.evaluate(businessId, toolName);
    return decision.requiresQuickConfirm ? 'confirm_tasks' : 'auto_execute';
  }

  private async notifyOwnersOnce(
    businessId: string,
    payload: { type: string; title: string; body: string; data: Record<string, unknown> },
  ): Promise<boolean> {
    const owners = await this.prisma.client.membership.findMany({
      where: {
        businessId,
        role: 'OWNER',
        user: { deletedAt: null, bannedAt: null },
      },
      orderBy: { createdAt: 'asc' },
      select: { userId: true },
    });

    if (owners.length === 0) {
      return false;
    }

    try {
      await this.prisma.client.notification.create({
        data: {
          businessId,
          type: payload.type,
          title: payload.title,
          body: payload.body,
          data: {
            ...payload.data,
            ownerUserIds: owners.map((o) => o.userId),
          } as Prisma.InputJsonValue,
        },
      });
      return true;
    } catch (err: unknown) {
      this.logger.warn(
        `Failed to create owner notification for ${businessId}: ${(err as Error).message}`,
      );
      return false;
    }
  }

  async getLoops(businessId: string) {
    await this.ensureLoopsForBusiness(businessId);
    const loops = await this.prisma.client.delegationLoop.findMany({
      where: { businessId },
      orderBy: { createdAt: 'asc' },
      include: {
        runs: {
          orderBy: { startedAt: 'desc' },
          take: 1,
        },
      },
    });

    const now = new Date();
    const activeProposals = await this.prisma.client.keyActionProposal.findMany({
      where: {
        businessId,
        capabilityName: 'proactive_delegation_action',
        status: { in: ['PENDING', 'APPROVED'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    const sendModes = new Map<string, 'confirm_tasks' | 'auto_execute'>();
    for (const loop of loops) {
      if (!sendModes.has(loop.loopType)) {
        sendModes.set(loop.loopType, await this.resolveLoopSendMode(businessId, loop.loopType));
      }
    }

    return loops.map((loop) => {
      const record: LoopRecord = {
        id: loop.id,
        businessId: loop.businessId,
        loopType: loop.loopType,
        config: loop.config as Record<string, unknown> | null,
        intervalMin: loop.intervalMin,
        riskTier: loop.riskTier,
      };
      const sendMode = sendModes.get(loop.loopType) ?? 'confirm_tasks';
      const configHash = this.computeLoopConfigHash(record, sendMode);
      const fingerprint = this.buildLoopEnvelopeFingerprint(record, configHash);
      const matching = activeProposals.filter((p) => p.actionFingerprint === fingerprint);
      const approvedProposal = matching.find(
        (p) =>
          p.status === 'APPROVED' &&
          p.evidenceExpiresAt instanceof Date &&
          p.evidenceExpiresAt.getTime() > now.getTime(),
      );
      const pendingProposal = matching.find((p) => p.status === 'PENDING');
      const stats =
        loop.stats && typeof loop.stats === 'object' && !Array.isArray(loop.stats)
          ? (loop.stats as Record<string, unknown>)
          : {};

      const status =
        approvedProposal && stats.approvalStatus === 'reconfirm_approver'
          ? 'reconfirm_approver'
          : approvedProposal
            ? 'approved'
            : pendingProposal
              ? 'pending'
              : 'approval_required';

      return {
        ...loop,
        approval: {
          status,
          flaggedAt: typeof stats.approvalFlaggedAt === 'string' ? stats.approvalFlaggedAt : null,
          approvedProposalId: typeof approvedProposal?.id === 'string' ? approvedProposal.id : null,
          pendingProposalId: typeof pendingProposal?.id === 'string' ? pendingProposal.id : null,
          configHash,
          whatIsApproved: {
            loopType: loop.loopType,
            intervalMin: loop.intervalMin,
            riskTier: loop.riskTier,
            sendMode,
            config: this.stripActionId(loop.config as Record<string, unknown> | null),
            notCoveredByApproval: ['audience', 'quietHours'],
          },
        },
      };
    });
  }

  async updateLoop(businessId: string, loopId: string, updates: { enabled?: boolean; config?: Record<string, unknown>; intervalMin?: number }) {
    const loop = await this.prisma.client.delegationLoop.findFirst({
      where: { id: loopId, businessId },
    });
    if (!loop) throw new NotFoundException('Delegation loop not found');

    const currentConfig = this.stripActionId(loop.config as Record<string, unknown> | null);
    const nextConfig = updates.config
      ? this.stripActionId({ ...currentConfig, ...updates.config })
      : currentConfig;

    const enabledChanged =
      typeof updates.enabled === 'boolean' && updates.enabled !== loop.enabled;
    const intervalChanged =
      typeof updates.intervalMin === 'number' && updates.intervalMin !== loop.intervalMin;
    const configChanged =
      updates.config !== undefined && canonicalJson(nextConfig) !== canonicalJson(currentConfig);
    const settingsChanged = enabledChanged || intervalChanged || configChanged;

    const data: Prisma.DelegationLoopUpdateInput = {};
    if (enabledChanged && typeof updates.enabled === 'boolean') data.enabled = updates.enabled;
    if (configChanged) {
      data.config = nextConfig as Prisma.InputJsonValue;
    }
    if (intervalChanged && typeof updates.intervalMin === 'number') data.intervalMin = updates.intervalMin;

    if (updates.enabled && !loop.nextRunAt) {
      data.nextRunAt = new Date(Date.now() + 60_000);
    }

    if (settingsChanged) {
      const prevStats =
        loop.stats && typeof loop.stats === 'object' && !Array.isArray(loop.stats)
          ? { ...(loop.stats as Record<string, unknown>) }
          : {};
      delete prevStats.approvalStatus;
      delete prevStats.approvalFlaggedAt;
      delete prevStats.approvalFlaggedConfigHash;
      delete prevStats.approvedProposalId;
      delete prevStats.reconfirmNotifiedProposalId;
      delete prevStats.oversightBlockedConfigHash;
      delete prevStats.oversightBlockedReason;
      data.stats = prevStats as Prisma.InputJsonValue;
    }

    if (Object.keys(data).length === 0) {
      return loop;
    }

    return this.prisma.client.$transaction(async (tx) => {
      const updated = await tx.delegationLoop.update({
        where: { id: loopId },
        data,
      });
      // R5B-S1 / R5B-C3 / R5B-S4 / R6B-C11: void all PENDING/APPROVED standing proposals
      // atomically with the settings/toggle write ONLY when a setting actually changed.
      if (settingsChanged) {
        await this.actionBoundary.voidStandingProposalsForTarget(
          businessId,
          'proactive_delegation_action',
          loopId,
          tx,
        );
      }
      return updated;
    });
  }

  async getRunHistory(businessId: string, loopId: string, limit = 20) {
    return this.prisma.client.delegationLoopRun.findMany({
      where: { loopId, businessId },
      orderBy: { startedAt: 'desc' },
      take: limit,
    });
  }

  private computeLoopConfigHash(
    loop: Pick<LoopRecord, 'loopType' | 'intervalMin' | 'riskTier' | 'config'>,
    sendMode: 'confirm_tasks' | 'auto_execute' = 'confirm_tasks',
  ): string {
    const normalizedConfig = this.stripActionId(loop.config);
    return createHash('sha256')
      .update(
        canonicalJson({
          loopType: loop.loopType,
          intervalMin: loop.intervalMin,
          riskTier: loop.riskTier,
          sendMode,
          config: normalizedConfig,
        }),
      )
      .digest('hex');
  }

  private async enforceProposeRateLimit(key: string, limit: number): Promise<void> {
    const now = Date.now();
    const windowStart = now - LOOP_PROPOSE_WINDOW_MS;

    if (this.redis) {
      try {
        const member = `${now}:${Math.random().toString(36).slice(2, 10)}`;
        const allowed = await this.redis.eval(
          DelegationLoopService.PROPOSE_RATE_LIMIT_LUA,
          1,
          key,
          String(windowStart),
          String(now),
          String(LOOP_PROPOSE_WINDOW_MS),
          String(limit),
          member,
        );
        if (allowed === 0) {
          throw new HttpException('Delegation loop proposal rate limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
        }
        if (allowed !== 1) {
          throw new ServiceUnavailableException('Rate limiter returned unexpected response; loop proposals fail closed');
        }
        return;
      } catch (err: unknown) {
        if (err instanceof HttpException) throw err;
        throw new ServiceUnavailableException('Rate limiter unavailable; loop proposals fail closed');
      }
    }

    const stamps = (this.localProposeRateWindows.get(key) ?? []).filter((ts) => ts > windowStart);
    if (stamps.length >= limit) {
      this.localProposeRateWindows.set(key, stamps);
      throw new HttpException('Delegation loop proposal rate limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
    }
    stamps.push(now);
    this.localProposeRateWindows.set(key, stamps);
  }

  async proposeLoopRun(businessId: string, loopId: string, requestedBy: string | null) {
    const loop = await this.prisma.client.delegationLoop.findFirst({
      where: { id: loopId, businessId },
    });
    if (!loop) throw new NotFoundException('Delegation loop not found');

    const memberKey = requestedBy && requestedBy.trim().length > 0 ? requestedBy.trim() : 'anonymous';
    await this.enforceProposeRateLimit(
      `loop_propose:member:${businessId}:${memberKey}`,
      LOOP_PROPOSE_MEMBER_LIMIT,
    );
    await this.enforceProposeRateLimit(
      `loop_propose:business:${businessId}`,
      LOOP_PROPOSE_BUSINESS_LIMIT,
    );

    const record: LoopRecord = {
      id: loop.id,
      businessId: loop.businessId,
      loopType: loop.loopType,
      config: loop.config as Record<string, unknown> | null,
      intervalMin: loop.intervalMin,
      riskTier: loop.riskTier,
    };
    const sendMode = await this.resolveLoopSendMode(businessId, record.loopType);
    const configHash = this.computeLoopConfigHash(record, sendMode);
    const normalizedConfig = this.stripActionId(record.config);
    return this.actionBoundary.prepareGovernedEffect(
      businessId,
      'proactive_delegation_action',
      {
        loopType: record.loopType,
        actionKind: 'delegation_loop',
        targetId: record.id,
        configHash,
      },
      {
        surface: 'PRO_AUTO_MONITOR',
        principalUserId: requestedBy,
        title: `Run delegation loop: ${record.loopType}`,
        summary: `Execute delegation loop ${record.loopType} (${record.id}) every ${record.intervalMin}m [tier=${record.riskTier}, sendMode=${sendMode}, config=${canonicalJson(normalizedConfig)}]`,
      },
    );
  }

  private toLoopRecord(loop: {
    id: string;
    businessId: string;
    loopType: string;
    config: unknown;
    intervalMin: number;
    riskTier: number;
  }): LoopRecord {
    return {
      id: loop.id,
      businessId: loop.businessId,
      loopType: loop.loopType,
      config: loop.config as Record<string, unknown> | null,
      intervalMin: loop.intervalMin,
      riskTier: loop.riskTier,
    };
  }

  async runLoop(businessId: string, loopId: string, actionId?: string | null): Promise<{ runId: string; status: string; itemsMatched: number; actionsCreated: number }> {
    const loop = await this.prisma.client.delegationLoop.findFirst({ where: { id: loopId, businessId } });
    if (!loop) throw new NotFoundException('Delegation loop not found');
    await this.enforceProposeRateLimit(`loop_run:${businessId}:${loopId}`, 10);

    const record = this.toLoopRecord(loop);
    const sendMode = await this.resolveLoopSendMode(businessId, record.loopType);
    const configHash = this.computeLoopConfigHash(record, sendMode);
    const expectedFingerprint = this.buildLoopEnvelopeFingerprint(record, configHash);

    let effectiveActionId = typeof actionId === 'string' && actionId.trim() ? actionId.trim() : null;
    if (!effectiveActionId) {
      const approved = await this.prisma.client.keyActionProposal.findFirst({
        where: {
          businessId,
          capabilityName: 'proactive_delegation_action',
          actionFingerprint: expectedFingerprint,
          status: 'APPROVED',
          evidenceExpiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: 'desc' },
      });
      effectiveActionId = approved?.id ?? null;
    }

    if (!effectiveActionId) {
      const pending = await this.prisma.client.keyActionProposal
        .findFirst({
          where: {
            businessId,
            capabilityName: 'proactive_delegation_action',
            actionFingerprint: expectedFingerprint,
            status: 'PENDING',
          },
          orderBy: { createdAt: 'desc' },
        })
        .catch(() => null);
      throw new ConflictException({
        code: 'APPROVAL_REQUIRED',
        message: 'Delegation loop requires approval for its current settings before running',
        loopId,
        pendingProposalId: pending?.id ?? null,
        configHash,
      });
    }

    const prevStats =
      loop.stats && typeof loop.stats === 'object' && !Array.isArray(loop.stats)
        ? (loop.stats as Record<string, unknown>)
        : {};

    try {
      return await this.executeLoop(record, effectiveActionId, {
        runKey: `manual:${randomUUID()}`,
        prevStats,
      });
    } catch (err: unknown) {
      if (
        err instanceof ActionNotClearedError &&
        (err.code === 'APPROVAL_REQUIRED' ||
          err.code === 'ACTION_ARGUMENTS_MISMATCH' ||
          err.code === 'CONTROL_EVIDENCE_EXPIRED')
      ) {
        throw new ConflictException({
          code: err.code,
          message: err.message,
          loopId,
          configHash,
        });
      }
      throw err;
    }
  }

  private async processDueLoops() {
    const now = new Date();
    const dueLoops = await this.prisma.client.delegationLoop.findMany({
      where: {
        enabled: true,
        nextRunAt: { lte: now },
      },
    });

    if (dueLoops.length === 0) return;

    this.logger.log(`Processing ${dueLoops.length} due delegation loop(s)`);

    for (const loop of dueLoops) {
      const record = this.toLoopRecord(loop);
      const sendMode = await this.resolveLoopSendMode(record.businessId, record.loopType);
      const configHash = this.computeLoopConfigHash(record, sendMode);
      const expectedFingerprint = this.buildLoopEnvelopeFingerprint(record, configHash);
      const prevStats =
        loop.stats && typeof loop.stats === 'object' && !Array.isArray(loop.stats)
          ? (loop.stats as Record<string, unknown>)
          : {};

      // IA-012 F1 / D-380 R1: scheduled runs require a matching standing APPROVED proposal.
      const approved = await this.prisma.client.keyActionProposal.findFirst({
        where: {
          businessId: record.businessId,
          capabilityName: 'proactive_delegation_action',
          actionFingerprint: expectedFingerprint,
          status: 'APPROVED',
          evidenceExpiresAt: { gt: now },
        },
        orderBy: { createdAt: 'desc' },
      });

      if (!approved) {
        this.logger.warn(
          `Skipping scheduled loop ${record.loopType} (${record.id}) for business ${record.businessId}: awaiting approval for current settings (stored enabled flag preserved)`,
        );
        const alreadyFlaggedForHash =
          prevStats.approvalStatus === 'approval_required' &&
          prevStats.approvalFlaggedConfigHash === configHash;
        let notified = alreadyFlaggedForHash;
        if (!alreadyFlaggedForHash) {
          notified = await this.notifyOwnersOnce(record.businessId, {
            type: 'autopilot.loop.approval_required',
            title: `Approval required for "${record.loopType}" loop`,
            body: `The scheduled "${record.loopType}" delegation loop needs approval for its current settings before it can run.`,
            data: { loopId: record.id, loopType: record.loopType, configHash },
          });
        }
        const nextFlagStats: Record<string, unknown> = {
          ...prevStats,
          approvalStatus: 'approval_required',
          approvalFlaggedAt: alreadyFlaggedForHash
            ? prevStats.approvalFlaggedAt
            : now.toISOString(),
          ...(notified ? { approvalFlaggedConfigHash: configHash } : {}),
        };
        await this.prisma.client.delegationLoop.update({
          where: { id: record.id },
          data: {
            nextRunAt: new Date(now.getTime() + record.intervalMin * 60_000),
            stats: nextFlagStats as Prisma.InputJsonValue,
          },
        });
        this.events?.emit('autopilot.loop.approval_required', {
          businessId: record.businessId,
          loopId: record.id,
          loopType: record.loopType,
          configHash,
        });
        continue;
      }

      // R5B-S7: deterministic tick key (exact nextRunAt ms) ensures two concurrent workers
      // reading the same due row execute at most once via KeyActionBoundaryService claim,
      // while distinct due ticks within the same wall-clock minute never collide.
      const tickMs = loop.nextRunAt ? new Date(loop.nextRunAt).getTime() : null;
      const runKey =
        tickMs !== null && Number.isFinite(tickMs)
          ? `tick:${tickMs}`
          : `tick:minute:${Math.floor(now.getTime() / 60_000)}`;

      try {
        const outcome = await this.executeLoop(record, approved.id, { runKey, prevStats });
        // D-385 Ruling 1 + R6B-C3 / R6B-S4: standing approval stays valid when approver
        // departed or lost authority — notify owner ONCE on the scheduler path and persist
        // `reconfirmNotifiedProposalId` ONLY AFTER notification succeeds (never in executeLoop).
        if (outcome.approverNeedsReconfirmation) {
          const alreadyNotified = prevStats.reconfirmNotifiedProposalId === approved.id;
          if (!alreadyNotified) {
            const notified = await this.notifyOwnersOnce(record.businessId, {
              type: 'autopilot.loop.reconfirm_approver',
              title: `Re-confirm standing approval for "${record.loopType}" loop`,
              body: `The member who approved the "${record.loopType}" delegation loop is no longer authorized. The loop continues running; please re-confirm its standing approval.`,
              data: {
                loopId: record.id,
                loopType: record.loopType,
                proposalId: approved.id,
                configHash,
              },
            });
            if (notified) {
              const updatedLoop = await this.prisma.client.delegationLoop.findFirst({
                where: { id: record.id, businessId: record.businessId },
                select: { stats: true },
              });
              const latestStats =
                updatedLoop?.stats &&
                typeof updatedLoop.stats === 'object' &&
                !Array.isArray(updatedLoop.stats)
                  ? (updatedLoop.stats as Record<string, unknown>)
                  : prevStats;
              await this.prisma.client.delegationLoop.update({
                where: { id: record.id },
                data: {
                  stats: {
                    ...latestStats,
                    approvalStatus: 'reconfirm_approver',
                    reconfirmNotifiedProposalId: approved.id,
                  } as Prisma.InputJsonValue,
                },
              });
            }
          }
        }
      } catch (err: unknown) {
        if (err instanceof ActionNotClearedError || err instanceof ServiceUnavailableException) {
          // R5B-C4 / KEY_DISABLED / kill switch / duplicate tick claim: advance nextRunAt
          // cleanly without leaving the loop stuck or writing failed DelegationLoopRun rows.
          await this.prisma.client.delegationLoop
            .update({
              where: { id: record.id },
              data: {
                nextRunAt: new Date(now.getTime() + record.intervalMin * 60_000),
              },
            })
            .catch(() => undefined);
          this.logger.debug(
            `Skipped scheduled loop ${loop.loopType} for business ${loop.businessId}: ${err.message}`,
          );
          continue;
        }
        this.logger.error(
          `Loop ${loop.loopType} failed for business ${loop.businessId}: ${(err as Error).message}`,
        );
      }
    }
  }

  private getLocalHourAndDate(tz: string): { hour: number; dateKey: string } {
    try {
      const now = new Date();
      const hourFormatter = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hour12: false });
      const dateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
      return { hour: parseInt(hourFormatter.format(now), 10), dateKey: dateFormatter.format(now) };
    } catch {
      const now = new Date();
      return { hour: now.getHours(), dateKey: now.toISOString().split('T')[0] };
    }
  }

  private async processMomentumSweeps() {
    if (!this.momentumService) return;

    const businesses = await this.prisma.client.business.findMany({
      select: { id: true, timezone: true },
    });

    for (const business of businesses) {
      const tz = business.timezone || 'America/Port_of_Spain';
      const { hour: localHour, dateKey } = this.getLocalHourAndDate(tz);

      if (localHour !== MOMENTUM_SWEEP_HOUR) continue;

      const trackerKey = `${business.id}:${dateKey}`;
      if (this.momentumSweepTracker.has(trackerKey)) continue;

      this.momentumSweepTracker.set(trackerKey, 'running');

      try {
        this.logger.log(`[Autopilot] Running momentum sweep for business ${business.id} (tz: ${tz})`);
        const outcome = await this.actionBoundary.admitGovernedEffect(
          business.id,
          'proactive_momentum_sweep',
          { dateKey },
          { surface: 'PRO_AUTO_MONITOR', principalUserId: null },
          async () => this.momentumService!.runDailySweep(business.id),
        );
        const sweepResult = outcome.result;
        this.momentumSweepTracker.set(trackerKey, 'done');
        this.logger.log(`[Autopilot] Momentum sweep complete for ${business.id}: ${sweepResult.contactsProcessed} contacts, ${sweepResult.recommendationsGenerated} recs`);
      } catch (err: any) {
        this.momentumSweepTracker.set(trackerKey, 'failed');
        this.logger.error(`[Autopilot] Momentum sweep failed for ${business.id}: ${(err as Error).message}`);
      }
    }

    const todayUtc = new Date().toISOString().split('T')[0];
    for (const [key] of this.momentumSweepTracker) {
      const parts = key.split(':');
      const keyDate = parts.slice(1).join(':');
      if (keyDate < todayUtc) {
        this.momentumSweepTracker.delete(key);
      }
    }
  }

  async executeLoop(
    loop: LoopRecord,
    explicitActionId?: string | null,
    opts?: { runKey?: string | null; prevStats?: Record<string, unknown> },
  ): Promise<{
    runId: string;
    status: string;
    itemsMatched: number;
    actionsCreated: number;
    approverNeedsReconfirmation?: boolean;
  }> {
    const startTime = Date.now();
    const toolName = `delegation_${loop.loopType}`;
    const v1Refusal = v1ToolRefusalReason(toolName);
    const decision = v1Refusal
      ? {
          allowed: false,
          requiresQuickConfirm: false,
          requiresFormalApproval: false,
          requiresAdminApproval: false,
          tier: 4 as const,
          reason: v1Refusal,
        }
      : await this.governance.evaluate(loop.businessId, toolName);

    const config = this.stripActionId(loop.config);
    const sendMode: 'confirm_tasks' | 'auto_execute' = decision.requiresQuickConfirm
      ? 'confirm_tasks'
      : 'auto_execute';
    const configHash = this.computeLoopConfigHash(loop, sendMode);
    // R5B-S8: config.actionId side door removed — only an explicit actionId is accepted.
    const actionId =
      typeof explicitActionId === 'string' && explicitActionId.trim().length > 0
        ? explicitActionId.trim()
        : null;

    if (!decision.allowed || decision.requiresFormalApproval || decision.requiresAdminApproval) {
      const nextRunAt = new Date(Date.now() + loop.intervalMin * 60 * 1000);
      const prevStats = opts?.prevStats ?? {};
      const alreadyRecordedOversightBlock =
        prevStats.oversightBlockedConfigHash === configHash &&
        prevStats.oversightBlockedReason === decision.reason;

      if (alreadyRecordedOversightBlock) {
        await this.prisma.client.delegationLoop.update({
          where: { id: loop.id },
          data: { nextRunAt },
        });
        return {
          runId: typeof prevStats.oversightBlockedRunId === 'string' ? prevStats.oversightBlockedRunId : '',
          status: 'blocked',
          itemsMatched: 0,
          actionsCreated: 0,
        };
      }

      const run = await this.prisma.client.delegationLoopRun.create({
        data: {
          loopId: loop.id,
          businessId: loop.businessId,
          status: 'running',
        },
      });
      const result: ScanResult = {
        itemsScanned: 0,
        itemsMatched: 0,
        actionsCreated: 0,
        actionsBlocked: 0,
        results: [],
      };
      this.events.emit('delegation_loop.started', {
        businessId: loop.businessId,
        loopType: loop.loopType,
        runId: run.id,
        governanceTier: decision.tier,
        allowed: decision.allowed,
      });
      if (!decision.allowed) {
        result.results.push({ blocked: true, reason: decision.reason });
        result.actionsBlocked++;
        this.events.emit('delegation_loop.blocked', {
          businessId: loop.businessId,
          loopType: loop.loopType,
          runId: run.id,
          reason: decision.reason,
          tier: decision.tier,
        });
      } else {
        await this.governance.createApprovalItem(loop.businessId, {
          toolName,
          title: `Run delegation loop: ${loop.loopType}`,
          description: `Autopilot wants to run the "${loop.loopType}" delegation loop. ${decision.reason}`,
          rationale: `Scheduled delegation loop execution (tier ${decision.tier})`,
          module: 'autopilot',
        });
        result.actionsBlocked++;
        result.results.push({ requiresApproval: true, tier: decision.tier, reason: decision.reason });
        this.events.emit('delegation_loop.approval_required', {
          businessId: loop.businessId,
          loopType: loop.loopType,
          runId: run.id,
          tier: decision.tier,
        });
      }
      await this.prisma.client.delegationLoopRun.update({
        where: { id: run.id },
        data: {
          status: 'completed',
          completedAt: new Date(),
          itemsScanned: result.itemsScanned,
          itemsMatched: result.itemsMatched,
          actionsCreated: result.actionsCreated,
          actionsBlocked: result.actionsBlocked,
          results: result.results,
        },
      });
      await this.prisma.client.delegationLoop.update({
        where: { id: loop.id },
        data: {
          nextRunAt,
          stats: {
            ...prevStats,
            oversightBlockedConfigHash: configHash,
            oversightBlockedReason: decision.reason,
            oversightBlockedRunId: run.id,
          } as Prisma.InputJsonValue,
        },
      });
      return {
        runId: run.id,
        status: 'completed',
        itemsMatched: result.itemsMatched,
        actionsCreated: result.actionsCreated,
      };
    }

    const requiresConfirm = !!decision.requiresQuickConfirm;
    const result: ScanResult = {
      itemsScanned: 0,
      itemsMatched: 0,
      actionsCreated: 0,
      actionsBlocked: 0,
      results: [],
    };

    // Admit through KeyActionBoundaryService BEFORE creating a DelegationLoopRun row,
    // so KEY_DISABLED, kill switch, unapproved loops, and duplicate tick claims never
    // leave failed DelegationLoopRun rows behind (R5B-C4 / R5B-C5 / R5B-S7).
    const admitted = await this.actionBoundary.admitGovernedEffect(
      loop.businessId,
      'proactive_delegation_action',
      {
        loopType: loop.loopType,
        actionKind: 'delegation_loop',
        targetId: loop.id,
        configHash,
      },
      {
        surface: 'PRO_AUTO_MONITOR',
        principalUserId: null,
        actionId,
        policyToolName: toolName,
        runKey: opts?.runKey ?? null,
      },
      async () => {
        const run = await this.prisma.client.delegationLoopRun.create({
          data: {
            loopId: loop.id,
            businessId: loop.businessId,
            status: 'running',
          },
        });

        this.events.emit('delegation_loop.started', {
          businessId: loop.businessId,
          loopType: loop.loopType,
          runId: run.id,
          governanceTier: decision.tier,
          allowed: decision.allowed,
        });

        try {
          switch (loop.loopType) {
            case 'payment_recovery':
              await this.runPaymentRecovery(loop.businessId, config, result, requiresConfirm);
              break;
            case 'lead_reactivation':
              await this.runLeadReactivation(loop.businessId, config, result, requiresConfirm);
              break;
            case 'post_purchase':
              await this.runPostPurchase(loop.businessId, config, result, requiresConfirm);
              break;
            case 'booking_prep':
              await this.runBookingPrep(loop.businessId, config, result, requiresConfirm);
              break;
            case 'weekly_hygiene':
              await this.runWeeklyHygiene(loop.businessId, config, result);
              break;
          }
          return run.id;
        } catch (err: unknown) {
          const durationMs = Date.now() - startTime;
          await this.prisma.client.delegationLoopRun.update({
            where: { id: run.id },
            data: {
              status: 'failed',
              completedAt: new Date(),
              error: (err as Error).message,
            },
          });
          await this.executionLog
            .log({
              businessId: loop.businessId,
              action: `delegation_loop.${loop.loopType}`,
              toolName,
              module: 'autopilot',
              riskTier: loop.riskTier,
              mode: 'autonomous',
              actor: 'system',
              rationale: `Scheduled delegation loop execution: ${loop.loopType}`,
              inputSummary: { loopId: loop.id, loopType: loop.loopType },
              success: false,
              errorMessage: (err as Error).message,
              durationMs,
            })
            .catch(() => {});
          this.events.emit('delegation_loop.failed', {
            businessId: loop.businessId,
            loopType: loop.loopType,
            runId: run.id,
            error: (err as Error).message,
          });
          throw err;
        }
      },
    );

    const runId = admitted.result;

    await this.prisma.client.delegationLoopRun.update({
      where: { id: runId },
      data: {
        status: 'completed',
        completedAt: new Date(),
        itemsScanned: result.itemsScanned,
        itemsMatched: result.itemsMatched,
        actionsCreated: result.actionsCreated,
        actionsBlocked: result.actionsBlocked,
        results: result.results,
      },
    });

    const nextRunAt = new Date(Date.now() + loop.intervalMin * 60 * 1000);
    const statsRaw = await this.prisma.client.delegationLoopRun.aggregate({
      where: { loopId: loop.id, status: 'completed' },
      _count: true,
      _sum: { actionsCreated: true, itemsMatched: true },
    });

    const existingNotifiedProposalId =
      typeof opts?.prevStats?.reconfirmNotifiedProposalId === 'string' &&
      opts.prevStats.reconfirmNotifiedProposalId === admitted.actionId
        ? opts.prevStats.reconfirmNotifiedProposalId
        : undefined;

    const nextStats: Record<string, unknown> = {
      totalRuns: statsRaw._count,
      totalActionsCreated: statsRaw._sum.actionsCreated || 0,
      totalItemsMatched: statsRaw._sum.itemsMatched || 0,
      approvedProposalId: admitted.actionId,
      ...(admitted.approverNeedsReconfirmation
        ? {
            approvalStatus: 'reconfirm_approver',
            approvalFlaggedAt:
              typeof opts?.prevStats?.approvalFlaggedAt === 'string' &&
              opts?.prevStats?.approvalStatus === 'reconfirm_approver'
                ? opts.prevStats.approvalFlaggedAt
                : new Date().toISOString(),
            ...(existingNotifiedProposalId
              ? { reconfirmNotifiedProposalId: existingNotifiedProposalId }
              : {}),
          }
        : {}),
    };

    await this.prisma.client.delegationLoop.update({
      where: { id: loop.id },
      data: {
        lastRunAt: new Date(),
        nextRunAt,
        stats: nextStats as Prisma.InputJsonValue,
      },
    });

    this.events.emit('delegation_loop.completed', {
      businessId: loop.businessId,
      loopType: loop.loopType,
      runId,
      itemsScanned: result.itemsScanned,
      itemsMatched: result.itemsMatched,
      actionsCreated: result.actionsCreated,
      actionsBlocked: result.actionsBlocked,
    });

    const durationMs = Date.now() - startTime;
    await this.executionLog
      .log({
        businessId: loop.businessId,
        action: `delegation_loop.${loop.loopType}`,
        toolName,
        module: 'autopilot',
        riskTier: loop.riskTier,
        mode: 'autonomous',
        actor: 'system',
        rationale: `Scheduled delegation loop execution: ${loop.loopType}`,
        inputSummary: { loopId: loop.id, loopType: loop.loopType, config },
        outputSummary: {
          runId,
          itemsScanned: result.itemsScanned,
          itemsMatched: result.itemsMatched,
          actionsCreated: result.actionsCreated,
          actionsBlocked: result.actionsBlocked,
        },
        success: true,
        durationMs,
      })
      .catch(() => {});

    if (result.actionsCreated > 0) {
      this.memory
        .upsert(loop.businessId, {
          category: 'patterns',
          key: `delegation_${loop.loopType}_activity`,
          value: `Delegation loop "${loop.loopType}" created ${result.actionsCreated} actions from ${result.itemsMatched} matches on ${new Date().toISOString()}`,
          confidence: 0.9,
          source: 'pattern_analysis',
          expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
          moduleScope: modulesFromIdentifiers(loop.loopType, toolName),
        })
        .catch(() => {});
    }

    await this.adaptGovernanceFromHistory(loop.businessId, loop.loopType).catch(() => {});

    return {
      runId,
      status: 'completed',
      itemsMatched: result.itemsMatched,
      actionsCreated: result.actionsCreated,
      ...(admitted.approverNeedsReconfirmation ? { approverNeedsReconfirmation: true } : {}),
    };
  }

  private async runPaymentRecovery(
    businessId: string,
    config: Record<string, unknown>,
    result: ScanResult,
    requiresConfirm: boolean,
  ) {
    const graceDays = (config.graceDays as number) || 3;
    const escalateAfterDays = (config.escalateAfterDays as number) || 14;
    const milestones = [graceDays, 7, escalateAfterDays];

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - graceDays);

    const overdueInvoices = await this.prisma.client.invoice.findMany({
      where: {
        businessId,
        status: { in: ['SENT', 'OVERDUE'] },
        dueDate: { lt: cutoff },
        deletedAt: null,
      },
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, doNotContact: true } },
      },
      take: 50,
    });

    result.itemsScanned = overdueInvoices.length;

    for (const invoice of overdueInvoices) {
      if (!invoice.contact || invoice.contact.doNotContact) continue;

      const daysPastDue = Math.ceil((Date.now() - new Date(invoice.dueDate!).getTime()) / (24 * 60 * 60 * 1000));

      const currentMilestone = milestones.filter(m => daysPastDue >= m).pop();
      if (!currentMilestone) continue;

      const existingForMilestone = await this.prisma.client.autopilotTask.findFirst({
        where: {
          businessId,
          relatedType: 'INVOICE',
          relatedId: invoice.id,
          category: 'PAYMENT_RECOVERY',
          aiContext: { path: ['milestone'], equals: currentMilestone },
        },
      });

      // A task already raised for this milestone is only FINISHED WITH if it was
      // actioned, or if it belongs to a human now. One still sitting at PENDING
      // with no executedAt is precisely what the contact-window deferral below
      // creates — and skipping it here is what turned "deferred" into "never
      // sent", because the very next sweep found the task it had just made and
      // continued past it for the rest of the invoice's life.
      const deferred =
        !!existingForMilestone &&
        existingForMilestone.status === 'PENDING' &&
        !existingForMilestone.requiresApproval &&
        !existingForMilestone.executedAt;

      if (existingForMilestone && !deferred) continue;

      if (invoice.status === 'SENT' && daysPastDue >= graceDays) {
        // V1-42-DM-LIFECYCLE-OWNER-CAS (CF-39): the move goes through the
        // workflow, which writes it compare-and-set and emits invoice.overdue
        // with the InvoiceStatusPayload ({ invoice, businessId, status }) every
        // listener reads. This raw-wrote OVERDUE and emitted a flat
        // { invoiceId, invoiceNumber, daysPastDue, source } payload, and it
        // overwrote whatever another writer committed after the read above.
        try {
          await this.getInvoiceWorkflow().transition(invoice.id, 'OVERDUE');
        } catch (err) {
          if (!(err instanceof ConflictException)) throw err;
          // Another writer moved the invoice after the read: the overdue
          // scheduler (already OVERDUE: its event stands, the reminder below
          // still applies) or a payment (nothing to chase: skip it).
          const now = await this.prisma.client.invoice.findFirst({
            where: { id: invoice.id, businessId },
            select: { status: true },
          });
          if (now?.status !== 'OVERDUE') continue;
        }
      }

      result.itemsMatched++;

      let cadenceLabel: string;
      let priority: string;
      if (currentMilestone >= escalateAfterDays) {
        cadenceLabel = `Final escalation (${escalateAfterDays}d)`;
        priority = 'URGENT';
      } else if (currentMilestone >= 7) {
        cadenceLabel = 'Second reminder (7d)';
        priority = 'HIGH';
      } else {
        cadenceLabel = `First reminder (${graceDays}d)`;
        priority = 'NORMAL';
      }

      const contactName = [invoice.contact.firstName, invoice.contact.lastName].filter(Boolean).join(' ') || 'Customer';
      const needsApproval = requiresConfirm || priority === 'URGENT';

      // Resume the deferred task rather than raising a second one for the same
      // milestone. The email carries a dedupeKey as a second line of defence,
      // but two tasks for one reminder is itself the wrong record.
      const task = existingForMilestone ?? await this.prisma.client.autopilotTask.create({
        data: {
          businessId,
          title: `Payment reminder: ${invoice.invoiceNumber} — TTD ${Number(invoice.total).toFixed(2)}`,
          description: `${cadenceLabel}: Invoice ${invoice.invoiceNumber} is ${daysPastDue} days overdue for ${contactName}. Total: TTD ${Number(invoice.total).toFixed(2)}. Re-send invoice with payment link.`,
          category: 'PAYMENT_RECOVERY',
          priority,
          autoExecutable: !needsApproval,
          requiresApproval: needsApproval,
          relatedType: 'INVOICE',
          relatedId: invoice.id,
          aiContext: {
            loopType: 'payment_recovery',
            cadence: cadenceLabel,
            milestone: currentMilestone,
            contactId: invoice.contact.id,
            contactName,
            contactEmail: invoice.contact.email,
            invoiceNumber: invoice.invoiceNumber,
            total: Number(invoice.total),
            daysPastDue,
            escalateAfterDays,
          },
        },
      });

      if (existingForMilestone) {
        // Governance can change between the deferral and the retry — a business
        // turning on confirm-before-send overnight must hand the task to a human
        // rather than have it silently sent at 07:00 on the old flags.
        if (existingForMilestone.requiresApproval !== needsApproval) {
          await this.prisma.client.autopilotTask.update({
            where: { id: task.id },
            data: { requiresApproval: needsApproval, autoExecutable: !needsApproval },
          });
        }
      } else {
        await this.timeline.logEvent(
          businessId,
          invoice.contact.id,
          CONTACT_EVENT.AUTOPILOT_PAYMENT_RECOVERY,
          { description: `${cadenceLabel} created for invoice ${invoice.invoiceNumber} (${daysPastDue} days overdue)`, taskId: task.id, invoiceId: invoice.id, daysPastDue, cadence: cadenceLabel, milestone: currentMilestone },
          { source: 'delegation_loop' },
        );

        this.events.emit('autopilot.task.created', {
          businessId,
          taskId: task.id,
          category: 'PAYMENT_RECOVERY',
          loopType: 'payment_recovery',
          relatedId: invoice.id,
          priority,
        });
      }

      // The window is checked HERE, at the send, not when the task is created.
      // A task raised at 21:55 must not fire at 22:05 because it was cleared
      // earlier, and the loop sweeps every 5 minutes so the check must reflect
      // the moment of contact.
      const window = !needsApproval && invoice.contact.email
        ? await this.contactWindow(businessId)
        : { allowed: true as const, reason: undefined };

      if (!window.allowed) {
        // DEFERRED, not dropped — which is only true because the milestone
        // dedupe above deliberately lets a PENDING, never-executed task through
        // again. The task stays pending, the next sweep resumes THIS row rather
        // than raising a new one, and dedupeKey below is the second guard on a
        // double send. Cancelling would silently lose a collection because the
        // customer happened to fall due overnight.
        this.logger.log(
          `[payment_recovery] deferring ${invoice.id} for ${businessId}: ${window.reason}`,
        );
      }

      let autoExecuted = false;
      if (!needsApproval && invoice.contact.email && window.allowed) {
        try {
          const invoiceUrl = await this.customerInvoiceUrl(invoice.id, businessId);

          await this.emailService.send({
            businessId,
            type: 'invoice_sent',
            recipientEmail: invoice.contact.email,
            recipientName: contactName,
            contactId: invoice.contact.id,
            templateData: {
              invoiceNumber: invoice.invoiceNumber,
              total: Number(invoice.total).toFixed(2),
              currency: 'TTD',
              daysPastDue,
              cadence: cadenceLabel,
              isPaymentReminder: true,
              invoiceUrl,
            },
            dedupeKey: `payment_recovery_${invoice.id}_${currentMilestone}`,
          });

          await this.prisma.client.autopilotTask.update({
            where: { id: task.id },
            data: { status: 'AUTO_EXECUTED', executedAt: new Date(), executedBy: 'AI' },
          });

          this.events.emit('autopilot.task.auto_executed', {
            businessId,
            taskId: task.id,
            category: 'PAYMENT_RECOVERY',
            action: 'email_sent',
          });
          autoExecuted = true;
        } catch (emailErr) {
          this.logger.warn(`Failed to auto-send payment reminder email for invoice ${invoice.invoiceNumber}: ${(emailErr as Error).message}`);
        }
      }

      result.actionsCreated++;
      result.results.push({
        type: 'payment_reminder',
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        contactName,
        daysPastDue,
        milestone: currentMilestone,
        cadence: cadenceLabel,
        priority,
        autoExecuted,
      });
    }
  }

  private async runLeadReactivation(
    businessId: string,
    config: Record<string, unknown>,
    result: ScanResult,
    requiresConfirm: boolean,
  ) {
    const staleDays = (config.staleDays as number) || 30;
    const maxPerRun = (config.maxPerRun as number) || 10;
    const excludeTags = (config.excludeTags as string[]) || ['do-not-contact'];

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - staleDays);

    const staleLeads = await this.prisma.client.contact.findMany({
      where: {
        businessId,
        status: 'LEAD',
        deletedAt: null,
        doNotContact: { not: true },
        updatedAt: { lt: cutoff },
        NOT: {
          tags: { hasSome: excludeTags },
        },
      },
      select: { id: true, firstName: true, lastName: true, email: true, phone: true, updatedAt: true, leadScore: true, lifecycleStage: true },
      orderBy: { leadScore: 'desc' },
      take: maxPerRun + 20,
    });

    result.itemsScanned = staleLeads.length;

    let created = 0;
    for (const lead of staleLeads) {
      if (created >= maxPerRun) break;

      const existing = await this.prisma.client.autopilotTask.findFirst({
        where: {
          businessId,
          relatedType: 'CONTACT',
          relatedId: lead.id,
          category: 'LEAD_REACTIVATION',
          status: { in: ['PENDING', 'IN_PROGRESS', 'AWAITING_APPROVAL'] },
        },
      });
      if (existing) continue;

      result.itemsMatched++;

      const contactName = [lead.firstName, lead.lastName].filter(Boolean).join(' ') || lead.email || 'Lead';
      const daysSince = Math.ceil((Date.now() - new Date(lead.updatedAt).getTime()) / (24 * 60 * 60 * 1000));

      if (lead.lifecycleStage !== 'STALE' && lead.lifecycleStage !== 'LOST') {
        await this.prisma.client.contact.update({
          where: { id: lead.id },
          data: { lifecycleStage: 'STALE' },
        });

        this.events.emit('contact.lifecycle_updated', {
          businessId,
          contactId: lead.id,
          previousStage: lead.lifecycleStage,
          newStage: 'STALE',
          source: 'delegation_loop',
        });
      }

      const task = await this.prisma.client.autopilotTask.create({
        data: {
          businessId,
          title: `Re-engage: ${contactName}`,
          description: `${contactName} hasn't interacted in ${daysSince} days. Score: ${lead.leadScore ?? 'unscored'}. Send a personalized re-engagement message.`,
          category: 'LEAD_REACTIVATION',
          priority: (lead.leadScore ?? 0) >= 70 ? 'HIGH' : 'NORMAL',
          autoExecutable: !requiresConfirm,
          requiresApproval: requiresConfirm,
          relatedType: 'CONTACT',
          relatedId: lead.id,
          aiContext: {
            loopType: 'lead_reactivation',
            contactId: lead.id,
            contactName,
            contactEmail: lead.email,
            daysSinceLastActivity: daysSince,
            leadScore: lead.leadScore,
            hasEmail: !!lead.email,
            hasPhone: !!lead.phone,
            previousLifecycleStage: lead.lifecycleStage,
          },
        },
      });

      await this.timeline.logEvent(
        businessId,
        lead.id,
        CONTACT_EVENT.AUTOPILOT_LEAD_REACTIVATION,
        { description: `Re-engagement task created — ${daysSince} days inactive, score: ${lead.leadScore ?? 'unscored'}`, taskId: task.id, daysSince, leadScore: lead.leadScore },
        { source: 'delegation_loop' },
      );

      this.events.emit('autopilot.task.created', {
        businessId,
        taskId: task.id,
        category: 'LEAD_REACTIVATION',
        loopType: 'lead_reactivation',
        relatedId: lead.id,
      });

      result.actionsCreated++;
      created++;
      result.results.push({
        type: 'lead_reactivation',
        contactId: lead.id,
        contactName,
        daysSince,
        leadScore: lead.leadScore,
      });
    }
  }

  private async runPostPurchase(
    businessId: string,
    config: Record<string, unknown>,
    result: ScanResult,
    requiresConfirm: boolean,
  ) {
    const thankYouDelayHours = (config.thankYouDelayHours as number) || 2;
    const reviewRequestDelayDays = (config.reviewRequestDelayDays as number) || 7;
    const crossSellDelayDays = (config.crossSellDelayDays as number) || 14;

    const thankYouWindowStart = new Date(Date.now() - (thankYouDelayHours + 4) * 60 * 60 * 1000);
    const thankYouWindowEnd = new Date(Date.now() - thankYouDelayHours * 60 * 60 * 1000);

    const recentPaidForThankYou = await this.prisma.client.invoice.findMany({
      where: {
        businessId,
        status: 'PAID',
        paidAt: { gte: thankYouWindowStart, lt: thankYouWindowEnd },
        deletedAt: null,
      },
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true, doNotContact: true } },
      },
      take: 30,
    });

    result.itemsScanned += recentPaidForThankYou.length;

    for (const invoice of recentPaidForThankYou) {
      if (!invoice.contact || invoice.contact.doNotContact) continue;

      const existing = await this.prisma.client.autopilotTask.findFirst({
        where: {
          businessId,
          relatedType: 'INVOICE',
          relatedId: invoice.id,
          category: 'POST_PURCHASE',
          aiContext: { path: ['subType'], equals: 'thank_you' },
        },
      });
      if (existing) continue;

      result.itemsMatched++;
      const contactName = [invoice.contact.firstName, invoice.contact.lastName].filter(Boolean).join(' ') || 'Customer';

      const task = await this.prisma.client.autopilotTask.create({
        data: {
          businessId,
          title: `Thank-you: ${contactName}`,
          description: `${contactName} just paid invoice ${invoice.invoiceNumber} (TTD ${Number(invoice.total).toFixed(2)}). Send a personalized thank-you message.`,
          category: 'POST_PURCHASE',
          priority: 'NORMAL',
          autoExecutable: !requiresConfirm,
          requiresApproval: requiresConfirm,
          relatedType: 'INVOICE',
          relatedId: invoice.id,
          aiContext: {
            loopType: 'post_purchase',
            subType: 'thank_you',
            contactId: invoice.contact.id,
            contactName,
            invoiceNumber: invoice.invoiceNumber,
            paidAt: invoice.paidAt?.toISOString(),
            total: Number(invoice.total),
          },
        },
      });

      this.events.emit('autopilot.task.created', {
        businessId,
        taskId: task.id,
        category: 'POST_PURCHASE',
        loopType: 'post_purchase',
        subType: 'thank_you',
        relatedId: invoice.id,
      });

      result.actionsCreated++;
      result.results.push({ type: 'thank_you', contactName, invoiceId: invoice.id });
    }

    const reviewCutoffStart = new Date();
    reviewCutoffStart.setDate(reviewCutoffStart.getDate() - reviewRequestDelayDays - 1);
    const reviewCutoffEnd = new Date();
    reviewCutoffEnd.setDate(reviewCutoffEnd.getDate() - reviewRequestDelayDays);

    const reviewInvoices = await this.prisma.client.invoice.findMany({
      where: {
        businessId,
        status: 'PAID',
        paidAt: { gte: reviewCutoffStart, lt: reviewCutoffEnd },
        deletedAt: null,
      },
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true, doNotContact: true } },
      },
      take: 30,
    });

    result.itemsScanned += reviewInvoices.length;

    for (const invoice of reviewInvoices) {
      if (!invoice.contact || invoice.contact.doNotContact) continue;

      const existing = await this.prisma.client.autopilotTask.findFirst({
        where: {
          businessId,
          relatedType: 'INVOICE',
          relatedId: invoice.id,
          category: 'POST_PURCHASE',
          aiContext: { path: ['subType'], equals: 'review_request' },
        },
      });
      if (existing) continue;

      result.itemsMatched++;
      const contactName = [invoice.contact.firstName, invoice.contact.lastName].filter(Boolean).join(' ') || 'Customer';

      const task = await this.prisma.client.autopilotTask.create({
        data: {
          businessId,
          title: `Review request: ${contactName}`,
          description: `${contactName} paid invoice ${invoice.invoiceNumber} ${reviewRequestDelayDays} days ago. Send a review/feedback request.`,
          category: 'POST_PURCHASE',
          priority: 'NORMAL',
          autoExecutable: !requiresConfirm,
          requiresApproval: requiresConfirm,
          relatedType: 'INVOICE',
          relatedId: invoice.id,
          aiContext: {
            loopType: 'post_purchase',
            subType: 'review_request',
            contactId: invoice.contact.id,
            contactName,
            invoiceNumber: invoice.invoiceNumber,
            paidAt: invoice.paidAt?.toISOString(),
            total: Number(invoice.total),
          },
        },
      });

      this.events.emit('autopilot.task.created', {
        businessId,
        taskId: task.id,
        category: 'POST_PURCHASE',
        loopType: 'post_purchase',
        subType: 'review_request',
        relatedId: invoice.id,
      });

      result.actionsCreated++;
      result.results.push({ type: 'review_request', contactName, invoiceId: invoice.id });
    }

    const crossSellCutoffStart = new Date();
    crossSellCutoffStart.setDate(crossSellCutoffStart.getDate() - crossSellDelayDays - 1);
    const crossSellCutoffEnd = new Date();
    crossSellCutoffEnd.setDate(crossSellCutoffEnd.getDate() - crossSellDelayDays);

    const crossSellInvoices = await this.prisma.client.invoice.findMany({
      where: {
        businessId,
        status: 'PAID',
        paidAt: { gte: crossSellCutoffStart, lt: crossSellCutoffEnd },
        deletedAt: null,
      },
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true, doNotContact: true } },
      },
      take: 20,
    });

    result.itemsScanned += crossSellInvoices.length;

    for (const invoice of crossSellInvoices) {
      if (!invoice.contact || invoice.contact.doNotContact) continue;

      const existing = await this.prisma.client.autopilotTask.findFirst({
        where: {
          businessId,
          relatedType: 'INVOICE',
          relatedId: invoice.id,
          category: 'POST_PURCHASE',
          aiContext: { path: ['subType'], equals: 'cross_sell' },
        },
      });
      if (existing) continue;

      result.itemsMatched++;
      const contactName = [invoice.contact.firstName, invoice.contact.lastName].filter(Boolean).join(' ') || 'Customer';

      const task = await this.prisma.client.autopilotTask.create({
        data: {
          businessId,
          title: `Cross-sell: ${contactName}`,
          description: `${contactName} purchased ${crossSellDelayDays} days ago. Suggest complementary services or products based on their purchase history.`,
          category: 'POST_PURCHASE',
          priority: 'LOW',
          autoExecutable: !requiresConfirm,
          requiresApproval: requiresConfirm,
          relatedType: 'INVOICE',
          relatedId: invoice.id,
          aiContext: {
            loopType: 'post_purchase',
            subType: 'cross_sell',
            contactId: invoice.contact.id,
            contactName,
            invoiceNumber: invoice.invoiceNumber,
            paidAt: invoice.paidAt?.toISOString(),
            total: Number(invoice.total),
          },
        },
      });

      this.events.emit('autopilot.task.created', {
        businessId,
        taskId: task.id,
        category: 'POST_PURCHASE',
        loopType: 'post_purchase',
        subType: 'cross_sell',
        relatedId: invoice.id,
      });

      result.actionsCreated++;
      result.results.push({ type: 'cross_sell', contactName, invoiceId: invoice.id });
    }
  }

  private async runBookingPrep(
    businessId: string,
    config: Record<string, unknown>,
    result: ScanResult,
    requiresConfirm: boolean,
  ) {
    const reminderHoursBefore = (config.reminderHoursBefore as number) || 24;
    const followUpDelayHours = (config.followUpDelayHours as number) || 2;

    const reminderWindow = new Date(Date.now() + reminderHoursBefore * 60 * 60 * 1000);
    const now = new Date();

    const upcomingBookings = await this.prisma.client.booking.findMany({
      where: {
        businessId,
        status: { in: ['CONFIRMED', 'PENDING'] },
        startTime: { gt: now, lte: reminderWindow },
        deletedAt: null,
      },
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true, doNotContact: true } },
        service: { select: { name: true } },
      },
      take: 50,
    });

    result.itemsScanned += upcomingBookings.length;

    for (const booking of upcomingBookings) {
      if (!booking.contact || booking.contact.doNotContact) continue;

      const existing = await this.prisma.client.autopilotTask.findFirst({
        where: {
          businessId,
          relatedType: 'BOOKING',
          relatedId: booking.id,
          category: 'BOOKING_PREP',
          status: { in: ['PENDING', 'IN_PROGRESS'] },
        },
      });
      if (existing) continue;

      result.itemsMatched++;

      const contactName = [booking.contact.firstName, booking.contact.lastName].filter(Boolean).join(' ') || 'Client';
      const startFormatted = new Date(booking.startTime).toLocaleString('en-TT', { timeZone: 'America/Port_of_Spain' });
      const serviceName = booking.service?.name || null;

      const task = await this.prisma.client.autopilotTask.create({
        data: {
          businessId,
          title: `Prep reminder: ${contactName} — ${startFormatted}`,
          description: `Upcoming ${serviceName ? serviceName + ' ' : ''}appointment for ${contactName} at ${startFormatted}. Send preparation details and confirmation.`,
          category: 'BOOKING_PREP',
          priority: 'HIGH',
          autoExecutable: !requiresConfirm,
          requiresApproval: requiresConfirm,
          relatedType: 'BOOKING',
          relatedId: booking.id,
          aiContext: {
            loopType: 'booking_prep',
            contactId: booking.contact.id,
            contactName,
            contactEmail: booking.contact.email,
            bookingId: booking.id,
            startTime: booking.startTime.toISOString(),
            serviceName,
          },
        },
      });

      this.events.emit('autopilot.task.created', {
        businessId,
        taskId: task.id,
        category: 'BOOKING_PREP',
        loopType: 'booking_prep',
        relatedId: booking.id,
      });

      result.actionsCreated++;
      result.results.push({ type: 'booking_prep', contactName, bookingId: booking.id, startTime: booking.startTime.toISOString() });
    }

    const followUpWindow = new Date(Date.now() - followUpDelayHours * 60 * 60 * 1000);
    const followUpCutoff = new Date(Date.now() - (followUpDelayHours + 6) * 60 * 60 * 1000);

    const completedBookings = await this.prisma.client.booking.findMany({
      where: {
        businessId,
        status: 'COMPLETED',
        endTime: { gte: followUpCutoff, lte: followUpWindow },
        deletedAt: null,
      },
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true, doNotContact: true } },
        service: { select: { name: true } },
      },
      take: 30,
    });

    result.itemsScanned += completedBookings.length;

    for (const booking of completedBookings) {
      if (!booking.contact || booking.contact.doNotContact) continue;

      const existing = await this.prisma.client.autopilotTask.findFirst({
        where: {
          businessId,
          relatedType: 'BOOKING',
          relatedId: booking.id,
          category: 'BOOKING_FOLLOWUP',
        },
      });
      if (existing) continue;

      result.itemsMatched++;

      const contactName = [booking.contact.firstName, booking.contact.lastName].filter(Boolean).join(' ') || 'Client';
      const serviceName = booking.service?.name || null;

      const task = await this.prisma.client.autopilotTask.create({
        data: {
          businessId,
          title: `Follow up: ${contactName} — session completed`,
          description: `${contactName}'s ${serviceName ? serviceName + ' ' : ''}appointment has completed. Send a thank-you and feedback request.`,
          category: 'BOOKING_FOLLOWUP',
          priority: 'NORMAL',
          autoExecutable: !requiresConfirm,
          requiresApproval: requiresConfirm,
          relatedType: 'BOOKING',
          relatedId: booking.id,
          aiContext: {
            loopType: 'booking_prep',
            subType: 'follow_up',
            contactId: booking.contact.id,
            contactName,
            contactEmail: booking.contact.email,
            bookingId: booking.id,
            serviceName,
          },
        },
      });

      this.events.emit('autopilot.task.created', {
        businessId,
        taskId: task.id,
        category: 'BOOKING_FOLLOWUP',
        loopType: 'booking_prep',
        subType: 'follow_up',
        relatedId: booking.id,
      });

      result.actionsCreated++;
      result.results.push({ type: 'booking_followup', contactName, bookingId: booking.id });
    }
  }

  private async runWeeklyHygiene(
    businessId: string,
    config: Record<string, unknown>,
    result: ScanResult,
  ) {
    const now = new Date();
    const ttNow = new Date(now.toLocaleString('en-US', { timeZone: 'America/Port_of_Spain' }));
    if (ttNow.getDay() !== 1) {
      result.results.push({ type: 'skipped', reason: 'Weekly hygiene only runs on Mondays (Trinidad time)' });
      return;
    }

    const archiveDraftsDays = (config.archiveDraftsDays as number) || 30;
    const summarizePatterns = (config.summarizePatterns as boolean) !== false;

    const staleDrafts = await this.prisma.client.invoice.count({
      where: {
        businessId,
        status: 'DRAFT',
        updatedAt: { lt: new Date(Date.now() - archiveDraftsDays * 24 * 60 * 60 * 1000) },
        deletedAt: null,
      },
    });
    result.itemsScanned += staleDrafts;

    if (staleDrafts > 0) {
      result.itemsMatched++;
      const task = await this.prisma.client.autopilotTask.create({
        data: {
          businessId,
          title: `Archive ${staleDrafts} stale draft invoice${staleDrafts > 1 ? 's' : ''}`,
          description: `${staleDrafts} draft invoice${staleDrafts > 1 ? 's haven\'t' : ' hasn\'t'} been updated in ${archiveDraftsDays}+ days. Review and archive or delete.`,
          category: 'WEEKLY_HYGIENE',
          priority: 'LOW',
          autoExecutable: false,
          requiresApproval: false,
          relatedType: 'SYSTEM',
          aiContext: { loopType: 'weekly_hygiene', subType: 'stale_drafts', count: staleDrafts },
        },
      });
      this.events.emit('autopilot.task.created', { businessId, taskId: task.id, category: 'WEEKLY_HYGIENE', loopType: 'weekly_hygiene', subType: 'stale_drafts' });
      result.actionsCreated++;
      result.results.push({ type: 'stale_drafts', count: staleDrafts });
    }

    const staleTaskCount = await this.prisma.client.autopilotTask.count({
      where: {
        businessId,
        status: 'PENDING',
        createdAt: { lt: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000) },
      },
    });
    result.itemsScanned += staleTaskCount;

    if (staleTaskCount > 0) {
      result.itemsMatched++;
      const task = await this.prisma.client.autopilotTask.create({
        data: {
          businessId,
          title: `Review ${staleTaskCount} stale autopilot task${staleTaskCount > 1 ? 's' : ''}`,
          description: `${staleTaskCount} autopilot task${staleTaskCount > 1 ? 's have' : ' has'} been pending for 14+ days. Consider completing or skipping them.`,
          category: 'WEEKLY_HYGIENE',
          priority: 'LOW',
          autoExecutable: false,
          requiresApproval: false,
          relatedType: 'SYSTEM',
          aiContext: { loopType: 'weekly_hygiene', subType: 'stale_tasks', count: staleTaskCount },
        },
      });
      this.events.emit('autopilot.task.created', { businessId, taskId: task.id, category: 'WEEKLY_HYGIENE', loopType: 'weekly_hygiene', subType: 'stale_tasks' });
      result.actionsCreated++;
      result.results.push({ type: 'stale_tasks', count: staleTaskCount });
    }

    const overdueInvoiceCount = await this.prisma.client.invoice.count({
      where: {
        businessId,
        status: 'OVERDUE',
        deletedAt: null,
      },
    });
    result.itemsScanned += overdueInvoiceCount;

    if (overdueInvoiceCount > 0) {
      result.itemsMatched++;
      const task = await this.prisma.client.autopilotTask.create({
        data: {
          businessId,
          title: `${overdueInvoiceCount} overdue invoice${overdueInvoiceCount > 1 ? 's' : ''} need attention`,
          description: `You have ${overdueInvoiceCount} overdue invoice${overdueInvoiceCount > 1 ? 's' : ''}. Review and follow up or enable Payment Recovery loop.`,
          category: 'WEEKLY_HYGIENE',
          priority: 'NORMAL',
          autoExecutable: false,
          requiresApproval: false,
          relatedType: 'SYSTEM',
          aiContext: { loopType: 'weekly_hygiene', subType: 'overdue_invoices', count: overdueInvoiceCount },
        },
      });
      this.events.emit('autopilot.task.created', { businessId, taskId: task.id, category: 'WEEKLY_HYGIENE', loopType: 'weekly_hygiene', subType: 'overdue_invoices' });
      result.actionsCreated++;
      result.results.push({ type: 'overdue_invoices', count: overdueInvoiceCount });
    }

    const staleLeadCount = await this.prisma.client.contact.count({
      where: {
        businessId,
        status: 'LEAD',
        deletedAt: null,
        updatedAt: { lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
      },
    });
    result.itemsScanned += staleLeadCount;

    if (staleLeadCount > 0) {
      result.itemsMatched++;
      const task = await this.prisma.client.autopilotTask.create({
        data: {
          businessId,
          title: `${staleLeadCount} stale lead${staleLeadCount > 1 ? 's' : ''} detected`,
          description: `${staleLeadCount} lead${staleLeadCount > 1 ? 's have' : ' has'} gone 30+ days without interaction. Enable Lead Reactivation loop or manually review.`,
          category: 'WEEKLY_HYGIENE',
          priority: 'NORMAL',
          autoExecutable: false,
          requiresApproval: false,
          relatedType: 'SYSTEM',
          aiContext: { loopType: 'weekly_hygiene', subType: 'stale_leads', count: staleLeadCount },
        },
      });
      this.events.emit('autopilot.task.created', { businessId, taskId: task.id, category: 'WEEKLY_HYGIENE', loopType: 'weekly_hygiene', subType: 'stale_leads' });
      result.actionsCreated++;
      result.results.push({ type: 'stale_leads', count: staleLeadCount });
    }

    const incompleteProfileCount = await this.prisma.client.contact.count({
      where: {
        businessId,
        deletedAt: null,
        OR: [
          { email: null },
          { email: '' },
          { phone: null },
          { phone: '' },
        ],
      },
    });
    result.itemsScanned += incompleteProfileCount;

    if (incompleteProfileCount >= 5) {
      result.itemsMatched++;
      const task = await this.prisma.client.autopilotTask.create({
        data: {
          businessId,
          title: `${incompleteProfileCount} contact${incompleteProfileCount > 1 ? 's' : ''} with incomplete profiles`,
          description: `${incompleteProfileCount} contact${incompleteProfileCount > 1 ? 's are' : ' is'} missing email or phone. Complete their profiles to improve communication reach.`,
          category: 'WEEKLY_HYGIENE',
          priority: 'LOW',
          autoExecutable: false,
          requiresApproval: false,
          relatedType: 'SYSTEM',
          aiContext: { loopType: 'weekly_hygiene', subType: 'incomplete_profiles', count: incompleteProfileCount },
        },
      });
      this.events.emit('autopilot.task.created', { businessId, taskId: task.id, category: 'WEEKLY_HYGIENE', loopType: 'weekly_hygiene', subType: 'incomplete_profiles' });
      result.actionsCreated++;
      result.results.push({ type: 'incomplete_profiles', count: incompleteProfileCount });
    }

    if (summarizePatterns) {
      try {
        const patterns = await this.memory.summarizePatterns(businessId);
        if (patterns.length > 0) {
          result.results.push({ type: 'patterns_summarized', count: patterns.length });
        }
      } catch {
        this.logger.warn(`Pattern summarization failed for business ${businessId}`);
      }
    }
  }


  /**
   * May this business be contacted right now?
   *
   * Quiet hours were configured, surfaced in the UI, defaulted to 22:00-07:00 —
   * and enforced nowhere that sends anything. `getSettings()` had exactly one
   * consumer in the server, inside ClientMomentumService.autoExecuteLowRisk,
   * and what that guards is a database status flip. The code that actually
   * emails a customer, right here, read neither quiet hours nor pausedUntil nor
   * autopilotEnabled. A payment chaser could go out at 3am local, from a
   * setting whose entire promise is that it would not.
   *
   * TIMEZONE IS THE BUSINESS'S, not the server's. The one place that did check
   * quiet hours used `new Date().getHours()` — server-local — while its own
   * sibling scheduler correctly used Intl with business.timezone. On a UTC host
   * serving a UTC-4 business that applies the window four hours off, which is
   * worse than not applying it: it goes quiet during the working day and sends
   * in the evening.
   *
   * Returns a REASON rather than a boolean so the caller can log why nothing
   * was sent. Fails OPEN on a read error — a quiet-hours lookup that throws
   * should not silently stop a business's collections.
   */
  private async contactWindow(
    businessId: string,
    now: Date = new Date(),
  ): Promise<{ allowed: boolean; reason?: string }> {
    try {
      const business = await this.prisma.client.business.findUnique({
        where: { id: businessId },
        select: { timezone: true, metaData: true, autopilotEnabled: true },
      });
      if (!business) return { allowed: true };

      if (business.autopilotEnabled === false) {
        return { allowed: false, reason: 'autopilot disabled' };
      }

      const meta = (business.metaData ?? {}) as Record<string, unknown>;
      const autopilot = (meta.autopilot ?? {}) as Record<string, unknown>;

      const pausedUntil = autopilot.pausedUntil ? new Date(String(autopilot.pausedUntil)) : null;
      if (pausedUntil && !Number.isNaN(pausedUntil.getTime()) && pausedUntil > now) {
        return { allowed: false, reason: `paused until ${pausedUntil.toISOString()}` };
      }

      const start = this.parseHourOfDay(autopilot.quietHoursStart) ?? 22;
      const end = this.parseHourOfDay(autopilot.quietHoursEnd) ?? 7;
      const hour = this.localHour(business.timezone ?? 'UTC', now);

      // The window normally wraps midnight (22:00 -> 07:00), so the two cases
      // are genuinely different comparisons rather than one with a sign flip.
      const quiet = start === end ? false : start > end
        ? hour >= start || hour < end
        : hour >= start && hour < end;

      return quiet
        ? { allowed: false, reason: `quiet hours ${start}:00-${end}:00, local hour ${hour}` }
        : { allowed: true };
    } catch (err) {
      this.logger.warn(
        `[contactWindow] read failed for ${businessId}, allowing send: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return { allowed: true };
    }
  }

  /** Local hour in an IANA zone. Same technique as KeyCortexCircadianService. */
  private localHour(timezone: string, now: Date): number {
    try {
      const hour = new Intl.DateTimeFormat('en-GB', {
        timeZone: timezone,
        hour: '2-digit',
        hour12: false,
      }).format(now);
      const parsed = Number.parseInt(hour, 10);
      return Number.isFinite(parsed) ? parsed % 24 : now.getUTCHours();
    } catch {
      // An invalid tz string must not stop every other business's collections.
      return now.getUTCHours();
    }
  }

  /** "22:00" | "22" | 22 -> 22. Null when unparseable. */
  private parseHourOfDay(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) return Math.floor(value) % 24;
    if (typeof value !== 'string') return null;
    const match = /^(\d{1,2})/.exec(value.trim());
    if (!match) return null;
    const hour = Number.parseInt(match[1], 10);
    return Number.isFinite(hour) ? hour % 24 : null;
  }

  private async adaptGovernanceFromHistory(businessId: string, loopType: string) {
    const recentTasks = await this.prisma.client.autopilotTask.findMany({
      where: {
        businessId,
        aiContext: { path: ['loopType'], equals: loopType },
        status: { in: ['COMPLETED', 'AUTO_EXECUTED', 'SKIPPED', 'REJECTED'] },
        updatedAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
      },
      select: { status: true },
      take: 100,
    });

    if (recentTasks.length < 10) return;

    // ONLY HUMAN DECISIONS COUNT.
    //
    // This used to read:
    //   approved = COMPLETED || AUTO_EXECUTED
    //
    // AUTO_EXECUTED is written by THIS loop, at :637, with executedBy: 'AI',
    // immediately after it sends the email. No human ever saw it. So once a
    // loop was auto-executing, every task it completed counted as an approval,
    // approvalRate converged on 1.0 by construction, and the >= 0.9 branch
    // below promoted maxAutoTier — which let MORE things auto-execute, which
    // produced more AUTO_EXECUTED rows.
    //
    // That is positive feedback on the autonomy axis wearing the costume of
    // negative feedback: the system granted itself more authority BECAUSE it
    // had acted, not because anyone agreed with what it did. A control system
    // whose gain rises as a consequence of its own output is not self-
    // regulating, and the variable it was escalating is permission to act
    // without asking.
    //
    // COMPLETED is written only by approveTask (autopilot.service.ts:168-187),
    // which records approvedBy — a real person. SKIPPED is written only by
    // denyTask (:189-194). Those two are the evidence.
    //
    // REJECTED is retained in the query and here for forward compatibility, but
    // nothing writes it to an autopilotTask today; denial is SKIPPED.
    const approved = recentTasks.filter((t: { status: string }) => t.status === 'COMPLETED').length;
    const rejected = recentTasks.filter(
      (t: { status: string }) => t.status === 'REJECTED' || t.status === 'SKIPPED',
    ).length;

    // Deliberately excludes AUTO_EXECUTED from the denominator too. It is not
    // weak evidence of trust, it is no evidence: nobody expressed a view, and
    // whether the action actually worked is not measured anywhere.
    const total = approved + rejected;
    if (total === 0) return;

    const approvalRate = approved / total;
    const toolName = `delegation_${loopType}`;
    const currentSettings = await this.governance.getAutonomySettings(businessId);

    if (approvalRate >= 0.9 && total >= 15) {
      const currentToolTier = this.governance.getToolTier(toolName);
      if (currentToolTier > currentSettings.maxAutoTier && currentToolTier <= 2) {
        await this.governance.updateAutonomySettings(businessId, {
          maxAutoTier: currentToolTier as 1 | 2 | 3,
        });
        this.logger.log(`Governance auto-promoted maxAutoTier to ${currentToolTier} for business ${businessId} based on ${loopType} approval rate`);
      }

      await this.memory.upsert(businessId, {
        category: 'patterns',
        key: `${toolName}_trust_signal`,
        value: `Loop "${loopType}" has a ${Math.round(approvalRate * 100)}% approval rate over ${total} actions. Auto-execute tier promoted.`,
        confidence: Math.min(approvalRate, 0.95),
        source: 'pattern_analysis',
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        moduleScope: modulesFromIdentifiers(loopType, toolName),
      });

      this.events.emit('delegation_loop.trust_elevated', {
        businessId,
        loopType,
        approvalRate,
        totalActions: total,
        recommendation: 'promote_to_auto',
        tierAdjusted: true,
      });

      this.logger.log(`Loop ${loopType} trust elevated for business ${businessId}: ${Math.round(approvalRate * 100)}% approval over ${total} actions`);
    } else if (approvalRate < 0.5 && total >= 10) {
      if (currentSettings.maxAutoTier > 1) {
        const demotedTier = Math.max(1, currentSettings.maxAutoTier - 1) as 1 | 2 | 3;
        await this.governance.updateAutonomySettings(businessId, {
          maxAutoTier: demotedTier,
        });
        this.logger.log(`Governance auto-demoted maxAutoTier to ${demotedTier} for business ${businessId} based on ${loopType} rejection rate`);
      }

      await this.memory.upsert(businessId, {
        category: 'patterns',
        key: `${toolName}_distrust_signal`,
        value: `Loop "${loopType}" has a ${Math.round(approvalRate * 100)}% approval rate over ${total} actions. Auto-execute tier demoted.`,
        confidence: Math.min(1 - approvalRate, 0.9),
        source: 'pattern_analysis',
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        moduleScope: modulesFromIdentifiers(loopType, toolName),
      });

      this.events.emit('delegation_loop.trust_degraded', {
        businessId,
        loopType,
        approvalRate,
        totalActions: total,
        recommendation: 'require_approval',
        tierAdjusted: true,
      });

      this.logger.log(`Loop ${loopType} trust degraded for business ${businessId}: ${Math.round(approvalRate * 100)}% approval over ${total} actions`);
    }
  }
}
