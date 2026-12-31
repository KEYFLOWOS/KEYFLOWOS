import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Subject, Observable, from } from 'rxjs';
import { concatMap, filter, map } from 'rxjs/operators';
import type IORedis from 'ioredis';
import type { CanonicalModule } from '../../core/authority/module-vocabulary';
import { RedisService } from '../../core/redis/redis.service';
import { modulesFromIdentifiers } from '../ai/memory-classification';
import type { ModuleSight } from '../key-cortex/key-cortex-prompt-context.service';
import {
  ALL_EVENT_DOMAIN_MODULES,
  backstopTextStatesExpense,
  backstopTextStatesMoney,
  backstopTextStatesSecret,
} from '../key-cortex/memory-class-read-projection';

export interface StreamEnvelope {
  data: {
    type: string;
    timestamp: string;
    businessId: string;
    payload: Record<string, unknown>;
  };
}

const TASK_TYPE_MODULES: Readonly<Record<string, CanonicalModule>> = {
  ContactTask: 'crm',
  ProjectTask: 'projects',
  AutopilotTask: 'automations',
};

const LINKED_TYPE_MODULES: Readonly<Record<string, readonly CanonicalModule[]>> = {
  ContactTask: ['crm'],
  ProjectTask: ['projects'],
  AutopilotTask: ['automations'],
  Contact: ['crm'],
  CallLog: ['crm'],
  Deal: ['crm', 'revenue'],
  Invoice: ['revenue'],
  Quote: ['revenue'],
  Payment: ['revenue'],
  Booking: ['bookings'],
  Project: ['projects'],
  Expense: ['expenses'],
  ContentRequest: ['content'],
  ApprovalRequest: ['settings'],
};

function safeStringifyPayload(value: unknown): string | null {
  try {
    const serialized = JSON.stringify(value ?? null);
    return typeof serialized === 'string' ? serialized : null;
  } catch (__nfErr) { __kfNfLogger.warn(`[event-stream.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
    return null;
  }
}

function resolveLinkedModules(rawType: unknown): CanonicalModule[] | null {
  if (typeof rawType !== 'string' || rawType.trim().length === 0) return null;
  const trimmed = rawType.trim();
  if (Object.prototype.hasOwnProperty.call(LINKED_TYPE_MODULES, trimmed)) {
    return [...LINKED_TYPE_MODULES[trimmed]];
  }
  const inferred = modulesFromIdentifiers(trimmed);
  return inferred.length > 0 ? inferred : null;
}

/**
 * P314 FG-SEC-READ-CENSUS-SECRETS-SSE: per-event module-scope filter for
 * EventStreamController SSE subscribers (fail-closed on malformed/unserializable/unknown
 * events, unconditional secret defense, universal money/expense backstops, and
 * domain-module scoping across task.*, evidence.*, anomaly.*, and content_request.*).
 */
export function canReadStreamEvent(envelope: StreamEnvelope, sight: ModuleSight): boolean {
  if (
    !envelope ||
    typeof envelope !== 'object' ||
    !envelope.data ||
    typeof envelope.data !== 'object' ||
    typeof envelope.data.type !== 'string' ||
    envelope.data.type.length === 0
  ) {
    return false;
  }

  const { type, payload } = envelope.data;
  const payloadObj =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : null;

  const serialized = safeStringifyPayload(payload);
  if (serialized === null) {
    return false;
  }
  if (backstopTextStatesSecret(type) || backstopTextStatesSecret(serialized)) {
    return false;
  }

  const text = `${type} ${serialized}`;
  if (backstopTextStatesMoney(text) && !sight('revenue')) return false;
  if (backstopTextStatesExpense(text) && !sight('expenses')) return false;

  if (type.startsWith('content_request.')) {
    return sight('content');
  }

  if (type.startsWith('task.')) {
    if (!sight('operations')) return false;
    if (type === 'task.transferred') {
      return sight('crm') && sight('projects') && sight('automations');
    }
    const rawTaskType = payloadObj?.taskType;
    if (typeof rawTaskType !== 'string' || !Object.prototype.hasOwnProperty.call(TASK_TYPE_MODULES, rawTaskType)) {
      return false;
    }
    return sight(TASK_TYPE_MODULES[rawTaskType]);
  }

  if (type.startsWith('evidence.')) {
    if (!sight('operations')) return false;
    const mods = resolveLinkedModules(payloadObj?.linkedType);
    if (!mods) {
      return ALL_EVENT_DOMAIN_MODULES.every((m) => sight(m));
    }
    return mods.every((m) => sight(m));
  }

  if (type.startsWith('anomaly.')) {
    if (!sight('operations')) return false;
    const rawDetails = payloadObj?.details;
    const detailsObj =
      rawDetails && typeof rawDetails === 'object' && !Array.isArray(rawDetails)
        ? (rawDetails as Record<string, unknown>)
        : null;
    if (rawDetails !== undefined && rawDetails !== null && !detailsObj) {
      return false;
    }
    const entityType = detailsObj?.entityType;
    const anomalyType = typeof payloadObj?.anomalyType === 'string' ? payloadObj.anomalyType : null;
    const mods = new Set<CanonicalModule>();
    if (entityType !== undefined && entityType !== null) {
      const entityMods = resolveLinkedModules(entityType);
      if (!entityMods) {
        for (const m of ALL_EVENT_DOMAIN_MODULES) mods.add(m);
      } else {
        for (const m of entityMods) mods.add(m);
      }
    }
    for (const m of modulesFromIdentifiers(anomalyType)) mods.add(m);
    if (mods.size === 0) {
      return ALL_EVENT_DOMAIN_MODULES.every((m) => sight(m));
    }
    return [...mods].every((m) => sight(m));
  }

  return false;
}

export const SSE_REDIS_PUBSUB_CHANNEL = 'kf:sse:events:v1';

interface RedisSseWireMessage {
  originInstanceId: string;
  envelope: StreamEnvelope;
}

@Injectable()
export class EventStreamService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventStreamService.name);
  private readonly instanceId = randomUUID();
  private streams = new Map<string, Set<Subject<StreamEnvelope>>>();
  private subscriber: IORedis | null = null;

  constructor(
    @Optional()
    @Inject(RedisService)
    private readonly redis?: RedisService,
  ) {}

  onModuleInit() {
    this.logger.log('EventStreamService initialized');
    this.initRedisSubscriber();
  }

  async onModuleDestroy() {
    if (this.subscriber) {
      const sub = this.subscriber;
      this.subscriber = null;
      await sub.unsubscribe(SSE_REDIS_PUBSUB_CHANNEL).catch(() => undefined);
      await sub.quit().catch(() => undefined);
    }
  }

  private initRedisSubscriber(): void {
    if (!this.redis) return;
    try {
      const sub = this.redis.createSubscriber();
      if (!sub || typeof sub.subscribe !== 'function' || typeof sub.on !== 'function') {
        return;
      }
      this.subscriber = sub;
      sub.on('message', (channel: string, raw: string) => {
        if (channel !== SSE_REDIS_PUBSUB_CHANNEL) return;
        this.handleRemotePubSubMessage(raw);
      });
      sub.on('error', (err: unknown) => {
        this.logger.warn(
          `SSE Redis subscriber error (falling back to local delivery): ${err instanceof Error ? err.message : String(err)}`,
        );
      });
      void sub.subscribe(SSE_REDIS_PUBSUB_CHANNEL).catch((err: unknown) => {
        this.logger.warn(
          `SSE Redis subscribe failed (local delivery active): ${err instanceof Error ? err.message : String(err)}`,
        );
      });
    } catch (err: unknown) {
      this.logger.warn(
        `SSE Redis subscriber init skipped: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private handleRemotePubSubMessage(raw: string): void {
    try {
      const parsed = JSON.parse(raw) as Partial<RedisSseWireMessage>;
      if (
        !parsed ||
        typeof parsed.originInstanceId !== 'string' ||
        parsed.originInstanceId === this.instanceId ||
        !parsed.envelope?.data?.businessId
      ) {
        return;
      }
      this.deliverLocal(parsed.envelope);
    } catch (err: unknown) {
      this.logger.warn(
        `Malformed SSE Redis Pub/Sub frame dropped: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private deliverLocal(envelope: StreamEnvelope): void {
    const set = this.streams.get(envelope.data.businessId);
    if (!set || set.size === 0) return;

    for (const subject of set) {
      try {
        subject.next(envelope);
      } catch (err: unknown) {
        this.logger.warn(`SSE broadcast failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  subscribe(
    businessId: string,
    predicate: (envelope: StreamEnvelope) => boolean | Promise<boolean> = () => false,
  ): { observable: Observable<StreamEnvelope>; cleanup: () => void } {
    const activeTeardowns = new Set<() => void>();
    let disposed = false;

    const cleanup = () => {
      disposed = true;
      for (const teardown of [...activeTeardowns]) {
        teardown();
      }
      activeTeardowns.clear();
    };

    const observable = new Observable<StreamEnvelope>((subscriber) => {
      if (disposed) {
        subscriber.complete();
        return;
      }

      const subject = new Subject<StreamEnvelope>();
      const set = this.streams.get(businessId) ?? new Set<Subject<StreamEnvelope>>();
      set.add(subject);
      this.streams.set(businessId, set);

      let cleaned = false;
      let innerSub: { unsubscribe: () => void } | null = null;
      const teardown = () => {
        if (cleaned) return;
        cleaned = true;
        activeTeardowns.delete(teardown);
        innerSub?.unsubscribe();
        innerSub = null;
        const s = this.streams.get(businessId);
        if (s) {
          s.delete(subject);
          if (s.size === 0) this.streams.delete(businessId);
        }
        subject.complete();
        if (!subscriber.closed) {
          subscriber.complete();
        }
      };
      activeTeardowns.add(teardown);

      innerSub = subject
        .pipe(
          concatMap((envelope) =>
            from(
              Promise.resolve()
                .then(() => predicate(envelope))
                .then((allowed) => ({ envelope, allowed: Boolean(allowed) }))
                .catch(() => ({ envelope, allowed: false })),
            ),
          ),
          filter((entry) => entry.allowed),
          map((entry) => entry.envelope),
        )
        .subscribe({
          next: (value) => subscriber.next(value),
          error: (err) => subscriber.error(err),
          complete: () => subscriber.complete(),
        });

      return () => {
        teardown();
      };
    });

    return { observable, cleanup };
  }

  broadcast(businessId: string, type: string, payload: Record<string, unknown>): void {
    const envelope: StreamEnvelope = {
      data: {
        type,
        timestamp: new Date().toISOString(),
        businessId,
        payload,
      },
    };

    this.deliverLocal(envelope);

    if (this.redis) {
      const frame: RedisSseWireMessage = {
        originInstanceId: this.instanceId,
        envelope,
      };
      void this.redis.publish(SSE_REDIS_PUBSUB_CHANNEL, JSON.stringify(frame)).catch((err: unknown) => {
        this.logger.warn(
          `SSE Redis publish failed (local delivery succeeded): ${err instanceof Error ? err.message : String(err)}`,
        );
      });
    }
  }

  getConnectionCount(businessId?: string): number {
    if (businessId) {
      return this.streams.get(businessId)?.size ?? 0;
    }
    let total = 0;
    for (const set of this.streams.values()) {
      total += set.size;
    }
    return total;
  }

  // ---------- Event Listeners ----------

  @OnEvent('evidence.submitted')
  onEvidenceSubmitted(payload: { evidence: { businessId: string; id: string; evidenceType: string }; linkedType: string; linkedId: string }) {
    this.broadcast(payload.evidence.businessId, 'evidence.submitted', {
      evidenceId: payload.evidence.id,
      evidenceType: payload.evidence.evidenceType,
      linkedType: payload.linkedType,
      linkedId: payload.linkedId,
    });
  }

  @OnEvent('evidence.verified')
  onEvidenceVerified(payload: { evidence: { businessId: string; id: string; linkedType?: string | null }; verifierId: string; linkedType?: string | null }) {
    this.broadcast(payload.evidence.businessId, 'evidence.verified', {
      evidenceId: payload.evidence.id,
      verifierId: payload.verifierId,
      linkedType: payload.linkedType ?? payload.evidence.linkedType ?? null,
    });
  }

  @OnEvent('evidence.deleted')
  onEvidenceDeleted(payload: { evidence: { businessId: string; id: string; linkedType?: string | null }; deletedBy: string; linkedType?: string | null }) {
    this.broadcast(payload.evidence.businessId, 'evidence.deleted', {
      evidenceId: payload.evidence.id,
      deletedBy: payload.deletedBy,
      linkedType: payload.linkedType ?? payload.evidence.linkedType ?? null,
    });
  }

  @OnEvent('task.assigned')
  onTaskAssigned(payload: { businessId: string; taskType: string; taskId: string; assignableType: string; assignableId: string }) {
    this.broadcast(payload.businessId, 'task.assigned', {
      taskType: payload.taskType,
      taskId: payload.taskId,
      assignableType: payload.assignableType,
      assignableId: payload.assignableId,
    });
  }

  @OnEvent('task.unassigned')
  onTaskUnassigned(payload: { businessId: string; taskType: string; taskId: string; assignableType: string; assignableId: string }) {
    this.broadcast(payload.businessId, 'task.unassigned', {
      taskType: payload.taskType,
      taskId: payload.taskId,
      assignableType: payload.assignableType,
      assignableId: payload.assignableId,
    });
  }

  @OnEvent('task.transferred')
  onTaskTransferred(payload: { businessId: string; fromType: string; fromId: string; toType: string; toId: string; count: number }) {
    this.broadcast(payload.businessId, 'task.transferred', {
      fromType: payload.fromType,
      fromId: payload.fromId,
      toType: payload.toType,
      toId: payload.toId,
      count: payload.count,
    });
  }

  @OnEvent('business_event.anomaly_detected')
  onAnomalyDetected(payload: { businessId: string; actorId: string; anomalyType: string; details: Record<string, unknown> }) {
    this.broadcast(payload.businessId, 'anomaly.detected', {
      actorId: payload.actorId,
      anomalyType: payload.anomalyType,
      details: payload.details,
    });
  }

  @OnEvent('content_request.created')
  onContentRequestCreated(payload: { businessId: string; contentRequestId: string; status: string; businessGoal: string }) {
    this.broadcast(payload.businessId, 'content_request.created', {
      contentRequestId: payload.contentRequestId,
      status: payload.status,
      businessGoal: payload.businessGoal,
    });
  }

  @OnEvent('content_request.updated')
  onContentRequestUpdated(payload: { businessId: string; contentRequestId: string; status: string; businessGoal: string }) {
    this.broadcast(payload.businessId, 'content_request.updated', {
      contentRequestId: payload.contentRequestId,
      status: payload.status,
      businessGoal: payload.businessGoal,
    });
  }

  @OnEvent('content_request.submitted')
  onContentRequestSubmitted(payload: { businessId: string; contentRequestId: string; status: string; businessGoal: string }) {
    this.broadcast(payload.businessId, 'content_request.submitted', {
      contentRequestId: payload.contentRequestId,
      status: payload.status,
      businessGoal: payload.businessGoal,
    });
  }

  @OnEvent('content_request.assigned')
  onContentRequestAssigned(payload: { businessId: string; contentRequestId: string; status: string; businessGoal: string }) {
    this.broadcast(payload.businessId, 'content_request.assigned', {
      contentRequestId: payload.contentRequestId,
      status: payload.status,
      businessGoal: payload.businessGoal,
    });
  }

  @OnEvent('content_request.in_production')
  onContentRequestInProduction(payload: { businessId: string; contentRequestId: string; status: string; businessGoal: string }) {
    this.broadcast(payload.businessId, 'content_request.in_production', {
      contentRequestId: payload.contentRequestId,
      status: payload.status,
      businessGoal: payload.businessGoal,
    });
  }

  @OnEvent('content_request.internal_review')
  onContentRequestInternalReview(payload: { businessId: string; contentRequestId: string; status: string; businessGoal: string }) {
    this.broadcast(payload.businessId, 'content_request.internal_review', {
      contentRequestId: payload.contentRequestId,
      status: payload.status,
      businessGoal: payload.businessGoal,
    });
  }

  @OnEvent('content_request.user_review')
  onContentRequestUserReview(payload: { businessId: string; contentRequestId: string; status: string; businessGoal: string }) {
    this.broadcast(payload.businessId, 'content_request.user_review', {
      contentRequestId: payload.contentRequestId,
      status: payload.status,
      businessGoal: payload.businessGoal,
    });
  }

  @OnEvent('content_request.approved')
  onContentRequestApproved(payload: { businessId: string; contentRequestId: string; status: string; businessGoal: string }) {
    this.broadcast(payload.businessId, 'content_request.approved', {
      contentRequestId: payload.contentRequestId,
      status: payload.status,
      businessGoal: payload.businessGoal,
    });
  }

  @OnEvent('content_request.uploaded_to_drive')
  onContentRequestUploaded(payload: { businessId: string; contentRequestId: string; status: string; businessGoal: string; fileCount?: number }) {
    this.broadcast(payload.businessId, 'content_request.uploaded_to_drive', {
      contentRequestId: payload.contentRequestId,
      status: payload.status,
      businessGoal: payload.businessGoal,
      fileCount: payload.fileCount,
    });
  }

  @OnEvent('content_request.delivered')
  onContentRequestDelivered(payload: { businessId: string; contentRequestId: string; status: string; businessGoal: string }) {
    this.broadcast(payload.businessId, 'content_request.delivered', {
      contentRequestId: payload.contentRequestId,
      status: payload.status,
      businessGoal: payload.businessGoal,
    });
  }

  @OnEvent('content_request.cancelled')
  onContentRequestCancelled(payload: { businessId: string; contentRequestId: string; status: string; businessGoal: string }) {
    this.broadcast(payload.businessId, 'content_request.cancelled', {
      contentRequestId: payload.contentRequestId,
      status: payload.status,
      businessGoal: payload.businessGoal,
    });
  }
}
