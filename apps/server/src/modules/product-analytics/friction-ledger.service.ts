import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Injectable, Inject, Logger, Optional, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../core/prisma/prisma.service';
import { getRequestTrace, type RequestTraceEntry } from '../../core/interceptors/request-trace-buffer';

export type FrictionCategory =
  | 'bug'
  | 'ux_friction'
  | 'ai_wrong'
  | 'perf'
  | 'missing_workflow';

export type FrictionSeverity = 'low' | 'medium' | 'high' | 'critical';

export type FrictionStatus =
  | 'NEW'
  | 'TRIAGED'
  | 'PLANNED'
  | 'SHIPPED'
  | 'VERIFIED_RESOLVED'
  | 'REOPENED';

export interface FlightRecorderBreadcrumb {
  kind: 'route' | 'api' | 'click' | 'error' | 'ai' | 'friction';
  timestamp: string;
  label: string;
  route?: string;
  status?: number;
  durationMs?: number;
  correlationId?: string;
  meta?: Record<string, unknown>;
}

export interface CandidateEvalFixture {
  id: string;
  capturedAt: string;
  route: string;
  query: string;
  actualResponse: string;
  expectedCorrection: string;
  sessionId?: string;
  variantKey?: string;
}

export interface CaptureFrictionPacketInput {
  businessId: string;
  userId?: string;
  category: FrictionCategory;
  severity?: FrictionSeverity;
  note: string;
  route?: string;
  module?: string;
  gitSha?: string;
  correlationId?: string;
  errorSignature?: string;
  breadcrumbs?: FlightRecorderBreadcrumb[];
  aiContext?: {
    sessionId?: string;
    messageId?: string;
    query?: string;
    actualResponse?: string;
    variantKey?: string;
  };
  viewport?: { width: number; height: number };
  source?: 'founder_hud' | 'auto_detector' | 'user_feedback';
}

export interface FrictionLedgerCluster {
  fingerprint: string;
  latestFeedbackId: string | null;
  category: FrictionCategory;
  severity: FrictionSeverity;
  route: string;
  module: string;
  summary: string;
  frequency: number;
  priorityScore: number;
  status: FrictionStatus;
  recurredAfterFix: boolean;
  firstSeenAt: string;
  lastSeenAt: string;
  sampleCorrelationId?: string;
  serverTrace?: RequestTraceEntry | null;
  candidateEvalFixture?: CandidateEvalFixture | null;
  sources: string[];
}

export interface CompoundingNorthStarMetrics {
  windowDays: number;
  frictionEventsPerActiveHour: number;
  zeroEditAcceptanceRate: number;
  correctionRatePer10Turns: number;
  repeatFailureRate: number;
  totals: {
    frictionEvents: number;
    activeSessionHours: number;
    aiPositiveNoEdit: number;
    aiEdits: number;
    aiCorrections: number;
    aiTotalTurns: number;
    shippedOrResolved: number;
    recurredAfterFix: number;
  };
}

export interface FrictionLedgerResponse {
  businessId: string;
  generatedAt: string;
  windowDays: number;
  metrics: CompoundingNorthStarMetrics;
  clusters: FrictionLedgerCluster[];
}

const SEVERITY_WEIGHT: Record<FrictionSeverity, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

const RECENCY_HALF_LIFE_DAYS = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const FRICTION_EVENT_NAMES = new Set([
  'friction.dead_click',
  'friction.rage_click',
  'friction.route_thrash',
  'friction.form_abandon',
  'api.error_5xx',
  'api.slow',
  'runtime.error',
]);

export function sanitizeTelemetryText(input: string, maxLen = 1200): string {
  return input
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[JWT_REDACTED]')
    .replace(/\b(?:sk|pk|rk)_[A-Za-z0-9_-]{16,}\b/g, '[KEY_REDACTED]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL]')
    .replace(/\b(?:\d[ -]*?){13,19}\b/g, '[NUMBER_REDACTED]')
    .slice(0, maxLen);
}

export function normalizeRoutePath(route?: string | null): string {
  if (!route) return '/unknown';
  const withoutQuery = route.split('?')[0].split('#')[0].trim() || '/';
  // Collapse dynamic CUIDs / UUIDs / numeric IDs so identical routes cluster cleanly.
  return withoutQuery
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:uuid')
    .replace(/\/c[a-z0-9]{20,30}/gi, '/:id')
    .replace(/\/\d{3,}/g, '/:num');
}

export function computeFrictionFingerprint(parts: {
  category: string;
  route?: string | null;
  errorSignature?: string | null;
}): string {
  const normalized = [
    parts.category.toLowerCase().trim(),
    normalizeRoutePath(parts.route),
    (parts.errorSignature ?? 'general').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 140),
  ].join('|');
  return `fp_${createHash('sha256').update(normalized).digest('hex').slice(0, 12)}`;
}

export function computeFrictionPriority(
  frequency: number,
  severity: FrictionSeverity,
  lastSeenAt: Date,
  nowMs = Date.now(),
): number {
  const ageDays = Math.max(0, (nowMs - lastSeenAt.getTime()) / MS_PER_DAY);
  const recencyDecay = Math.exp(-(Math.LN2 * ageDays) / RECENCY_HALF_LIFE_DAYS);
  const score = Math.max(1, frequency) * (SEVERITY_WEIGHT[severity] ?? 2) * recencyDecay;
  return Math.round(score * 100) / 100;
}

function sanitizeBreadcrumbs(
  breadcrumbs?: FlightRecorderBreadcrumb[],
): FlightRecorderBreadcrumb[] {
  if (!Array.isArray(breadcrumbs)) return [];
  return breadcrumbs.slice(-60).map((b) => ({
    kind: b.kind,
    timestamp: b.timestamp,
    label: sanitizeTelemetryText(String(b.label ?? ''), 240),
    route: b.route ? normalizeRoutePath(b.route) : undefined,
    status: typeof b.status === 'number' ? b.status : undefined,
    durationMs: typeof b.durationMs === 'number' ? Math.round(b.durationMs) : undefined,
    correlationId: b.correlationId ? String(b.correlationId).slice(0, 128) : undefined,
    meta: b.meta ? sanitizeMetaObject(b.meta) : undefined,
  }));
}

function sanitizeMetaObject(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const entries = Object.entries(obj).slice(0, 20);
  for (const [k, v] of entries) {
    const lower = k.toLowerCase();
    if (
      lower.includes('token') ||
      lower.includes('secret') ||
      lower.includes('password') ||
      lower.includes('authorization') ||
      lower.includes('cookie')
    ) {
      out[k] = '[REDACTED]';
    } else if (typeof v === 'string') {
      out[k] = sanitizeTelemetryText(v, 300);
    } else if (typeof v === 'number' || typeof v === 'boolean' || v === null) {
      out[k] = v;
    }
  }
  return out;
}

function defaultSeverityForCategory(category: FrictionCategory): FrictionSeverity {
  switch (category) {
    case 'bug':
      return 'high';
    case 'ai_wrong':
      return 'high';
    case 'perf':
      return 'medium';
    case 'ux_friction':
      return 'medium';
    case 'missing_workflow':
      return 'low';
  }
}

function categoryFromFeedbackType(feedbackType: string, context: Record<string, unknown>): FrictionCategory {
  const ctxCat = context.category;
  if (
    ctxCat === 'bug' ||
    ctxCat === 'ux_friction' ||
    ctxCat === 'ai_wrong' ||
    ctxCat === 'perf' ||
    ctxCat === 'missing_workflow'
  ) {
    return ctxCat;
  }
  if (feedbackType === 'bug') return 'bug';
  if (feedbackType === 'ai_quality' || feedbackType === 'ai_wrong') return 'ai_wrong';
  if (feedbackType === 'perf') return 'perf';
  if (feedbackType === 'request') return 'missing_workflow';
  return 'ux_friction';
}

function severityFromEventName(eventName: string): { category: FrictionCategory; severity: FrictionSeverity } {
  switch (eventName) {
    case 'api.error_5xx':
    case 'runtime.error':
      return { category: 'bug', severity: 'critical' };
    case 'api.slow':
      return { category: 'perf', severity: 'medium' };
    case 'friction.rage_click':
      return { category: 'ux_friction', severity: 'high' };
    case 'friction.dead_click':
    case 'friction.route_thrash':
    case 'friction.form_abandon':
    default:
      return { category: 'ux_friction', severity: 'medium' };
  }
}

function toYamlScalar(value: string): string {
  const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
  return `"${escaped}"`;
}

export function serializeFrictionPacketYaml(packet: {
  id: string;
  fingerprint: string;
  businessId: string;
  category: FrictionCategory;
  severity: FrictionSeverity;
  route: string;
  module: string;
  note: string;
  gitSha?: string;
  correlationId?: string;
  serverTrace?: RequestTraceEntry | null;
  candidateEvalFixture?: CandidateEvalFixture | null;
  capturedAt: string;
}): string {
  const lines = [
    `id: ${toYamlScalar(packet.id)}`,
    `fingerprint: ${toYamlScalar(packet.fingerprint)}`,
    `captured_at: ${toYamlScalar(packet.capturedAt)}`,
    `category: ${packet.category}`,
    `severity: ${packet.severity}`,
    `route: ${toYamlScalar(packet.route)}`,
    `module: ${toYamlScalar(packet.module)}`,
    `git_sha: ${toYamlScalar(packet.gitSha ?? 'unknown')}`,
    `correlation_id: ${toYamlScalar(packet.correlationId ?? 'none')}`,
    `summary: ${toYamlScalar(packet.note)}`,
  ];

  if (packet.serverTrace) {
    lines.push('server_trace:');
    lines.push(`  method: ${packet.serverTrace.method}`);
    lines.push(`  route: ${toYamlScalar(packet.serverTrace.route)}`);
    lines.push(`  status: ${packet.serverTrace.statusCode}`);
    lines.push(`  duration_ms: ${packet.serverTrace.durationMs}`);
    if (packet.serverTrace.errorMessage) {
      lines.push(`  error: ${toYamlScalar(packet.serverTrace.errorMessage)}`);
    }
  }

  if (packet.candidateEvalFixture) {
    lines.push('candidate_eval_fixture:');
    lines.push(`  id: ${toYamlScalar(packet.candidateEvalFixture.id)}`);
    lines.push(`  query: ${toYamlScalar(packet.candidateEvalFixture.query)}`);
    lines.push(`  actual_response: ${toYamlScalar(packet.candidateEvalFixture.actualResponse)}`);
    lines.push(`  expected_correction: ${toYamlScalar(packet.candidateEvalFixture.expectedCorrection)}`);
  }

  lines.push('');
  return lines.join('\n');
}

@Injectable()
export class FrictionLedgerService {
  private readonly logger = new Logger(FrictionLedgerService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  async captureFrictionPacket(input: CaptureFrictionPacketInput) {
    const cleanNote = sanitizeTelemetryText(input.note, 2000);
    const normalizedRoute = normalizeRoutePath(input.route);
    const severity = input.severity ?? defaultSeverityForCategory(input.category);
    const serverTrace = getRequestTrace(input.correlationId);
    const errorSig =
      input.errorSignature ??
      (serverTrace?.errorMessage
        ? `${serverTrace.method} ${serverTrace.route} ${serverTrace.statusCode}`
        : cleanNote.slice(0, 120));

    const fingerprint = computeFrictionFingerprint({
      category: input.category,
      route: normalizedRoute,
      errorSignature: errorSig,
    });

    const sanitizedBreadcrumbs = sanitizeBreadcrumbs(input.breadcrumbs);
    const capturedAt = new Date().toISOString();

    let candidateEvalFixture: CandidateEvalFixture | null = null;
    if (input.category === 'ai_wrong') {
      candidateEvalFixture = {
        id: `eval_${fingerprint}_${Date.now().toString(36)}`,
        capturedAt,
        route: normalizedRoute,
        query: sanitizeTelemetryText(input.aiContext?.query ?? cleanNote, 500),
        actualResponse: sanitizeTelemetryText(input.aiContext?.actualResponse ?? '', 800),
        expectedCorrection: cleanNote,
        sessionId: input.aiContext?.sessionId,
        variantKey: input.aiContext?.variantKey,
      };
    }

    const moduleName = input.module ?? (normalizedRoute.split('/')[2] || 'app');

    const context: Record<string, unknown> = {
      fingerprint,
      category: input.category,
      severity,
      route: normalizedRoute,
      errorSignature: sanitizeTelemetryText(errorSig, 200),
      gitSha: input.gitSha ?? null,
      correlationId: input.correlationId ?? null,
      serverTrace: serverTrace ?? null,
      breadcrumbs: sanitizedBreadcrumbs,
      viewport: input.viewport ?? null,
      source: input.source ?? 'founder_hud',
      candidateEvalFixture,
      capturedAt,
    };

    const record = await this.prisma.client.userFeedback.create({
      data: {
        userId: input.userId ?? null,
        businessId: input.businessId,
        module: moduleName,
        page: normalizedRoute,
        feedbackType: input.category === 'ai_wrong' ? 'ai_quality' : input.category,
        rating: severity === 'critical' ? 1 : severity === 'high' ? 2 : 3,
        message: cleanNote,
        context: context as Prisma.InputJsonValue,
        status: 'NEW',
      },
    });

    // Also mirror an AiQualitySignal when the founder flags an AI error so
    // Loop 1 (KeyCortexLearningService) immediately learns from the capture.
    if (input.category === 'ai_wrong') {
      try {
        await this.prisma.client.aiQualitySignal.create({
          data: {
            userId: input.userId ?? null,
            businessId: input.businessId,
            commandId: input.aiContext?.messageId ?? input.aiContext?.sessionId ?? null,
            module: moduleName,
            signalType: 'wrong',
            rating: 1,
            comment: cleanNote,
            context: {
              fingerprint,
              sessionId: input.aiContext?.sessionId ?? null,
              variantKey: input.aiContext?.variantKey ?? null,
              query: candidateEvalFixture?.query ?? null,
              actualResponse: candidateEvalFixture?.actualResponse ?? null,
              candidateEvalFixture,
            } as Prisma.InputJsonValue,
          },
        });
      } catch (err) {
        this.logger.warn(
          `[captureFrictionPacket] Failed to mirror AiQualitySignal: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    const inboxFilePath = this.maybeWriteInboxPacket({
      id: record.id,
      fingerprint,
      businessId: input.businessId,
      category: input.category,
      severity,
      route: normalizedRoute,
      module: moduleName,
      note: cleanNote,
      gitSha: input.gitSha,
      correlationId: input.correlationId,
      serverTrace,
      candidateEvalFixture,
      capturedAt,
    });

    this.events?.emit('product.friction.captured', {
      id: record.id,
      businessId: input.businessId,
      userId: input.userId,
      fingerprint,
      category: input.category,
      severity,
      route: normalizedRoute,
      module: moduleName,
      note: cleanNote,
      candidateEvalFixture,
      aiContext: input.aiContext,
    });

    return {
      id: record.id,
      fingerprint,
      category: input.category,
      severity,
      route: normalizedRoute,
      serverTrace,
      candidateEvalFixture,
      inboxFilePath,
      createdAt: record.createdAt,
    };
  }

  async getFrictionLedger(
    businessId: string,
    options: { windowDays?: number; limit?: number; includeResolved?: boolean } = {},
  ): Promise<FrictionLedgerResponse> {
    const windowDays = Math.max(1, Math.min(options.windowDays ?? 14, 90));
    const limit = Math.max(1, Math.min(options.limit ?? 50, 200));
    const since = new Date(Date.now() - windowDays * MS_PER_DAY);
    const nowMs = Date.now();

    const [feedbackRows, productEvents, aiSignals] = await Promise.all([
      this.prisma.client.userFeedback.findMany({
        where: { businessId, createdAt: { gte: since } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 500,
      }),
      this.prisma.client.productEvent.findMany({
        where: { businessId, occurredAt: { gte: since } },
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        take: 1500,
      }),
      this.prisma.client.aiQualitySignal.findMany({
        where: { businessId, createdAt: { gte: since } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 1000,
      }),
    ]);

    type MutableCluster = {
      fingerprint: string;
      latestFeedbackId: string | null;
      category: FrictionCategory;
      severity: FrictionSeverity;
      route: string;
      module: string;
      summary: string;
      frequency: number;
      status: FrictionStatus;
      resolvedAtMs: number | null;
      firstSeenAt: Date;
      lastSeenAt: Date;
      sampleCorrelationId?: string;
      serverTrace?: RequestTraceEntry | null;
      candidateEvalFixture?: CandidateEvalFixture | null;
      sources: Set<string>;
    };

    const clusters = new Map<string, MutableCluster>();

    const upsertCluster = (params: {
      fingerprint: string;
      feedbackId?: string;
      category: FrictionCategory;
      severity: FrictionSeverity;
      route: string;
      module: string;
      summary: string;
      status?: FrictionStatus;
      resolvedAtMs?: number | null;
      seenAt: Date;
      correlationId?: string;
      serverTrace?: RequestTraceEntry | null;
      candidateEvalFixture?: CandidateEvalFixture | null;
      source: string;
    }) => {
      const existing = clusters.get(params.fingerprint);
      if (!existing) {
        clusters.set(params.fingerprint, {
          fingerprint: params.fingerprint,
          latestFeedbackId: params.feedbackId ?? null,
          category: params.category,
          severity: params.severity,
          route: params.route,
          module: params.module,
          summary: params.summary,
          frequency: 1,
          status: params.status ?? 'NEW',
          resolvedAtMs: params.resolvedAtMs ?? null,
          firstSeenAt: params.seenAt,
          lastSeenAt: params.seenAt,
          sampleCorrelationId: params.correlationId,
          serverTrace: params.serverTrace ?? null,
          candidateEvalFixture: params.candidateEvalFixture ?? null,
          sources: new Set([params.source]),
        });
        return;
      }

      existing.frequency += 1;
      existing.sources.add(params.source);
      if (SEVERITY_WEIGHT[params.severity] > SEVERITY_WEIGHT[existing.severity]) {
        existing.severity = params.severity;
      }
      if (params.seenAt < existing.firstSeenAt) existing.firstSeenAt = params.seenAt;
      if (params.seenAt > existing.lastSeenAt) {
        existing.lastSeenAt = params.seenAt;
        if (params.summary) existing.summary = params.summary;
      }
      if (!existing.latestFeedbackId && params.feedbackId) {
        existing.latestFeedbackId = params.feedbackId;
      }
      if (params.status && params.status !== 'NEW' && existing.status === 'NEW') {
        existing.status = params.status;
      }
      if (params.resolvedAtMs && (!existing.resolvedAtMs || params.resolvedAtMs > existing.resolvedAtMs)) {
        existing.resolvedAtMs = params.resolvedAtMs;
      }
      if (!existing.serverTrace && params.serverTrace) existing.serverTrace = params.serverTrace;
      if (!existing.candidateEvalFixture && params.candidateEvalFixture) {
        existing.candidateEvalFixture = params.candidateEvalFixture;
      }
    };

    // 1. Ingest explicit & HUD UserFeedback items
    for (const row of feedbackRows) {
      if (row.feedbackType === 'praise') continue;
      const ctx = (row.context && typeof row.context === 'object' ? row.context : {}) as Record<string, unknown>;
      const category = categoryFromFeedbackType(row.feedbackType, ctx);
      const severity =
        ctx.severity === 'low' ||
        ctx.severity === 'medium' ||
        ctx.severity === 'high' ||
        ctx.severity === 'critical'
          ? (ctx.severity as FrictionSeverity)
          : defaultSeverityForCategory(category);
      const route = normalizeRoutePath((ctx.route as string) ?? row.page);
      const fingerprint =
        typeof ctx.fingerprint === 'string' && ctx.fingerprint.startsWith('fp_')
          ? ctx.fingerprint
          : computeFrictionFingerprint({
              category,
              route,
              errorSignature: (ctx.errorSignature as string) ?? row.message ?? row.feedbackType,
            });
      const resolvedAtRaw = typeof ctx.resolvedAt === 'string' ? Date.parse(ctx.resolvedAt) : NaN;
      upsertCluster({
        fingerprint,
        feedbackId: row.id,
        category,
        severity,
        route,
        module: row.module ?? 'app',
        summary: row.message ?? `${category} on ${route}`,
        status: (row.status as FrictionStatus) ?? 'NEW',
        resolvedAtMs: Number.isFinite(resolvedAtRaw) ? resolvedAtRaw : null,
        seenAt: row.createdAt,
        correlationId: typeof ctx.correlationId === 'string' ? ctx.correlationId : undefined,
        serverTrace: (ctx.serverTrace as RequestTraceEntry | null) ?? null,
        candidateEvalFixture: (ctx.candidateEvalFixture as CandidateEvalFixture | null) ?? null,
        source: typeof ctx.source === 'string' ? ctx.source : 'user_feedback',
      });
    }

    // 2. Ingest implicit friction ProductEvents & track active session hours
    const activeHourBuckets = new Set<string>();
    let totalFrictionEvents = 0;

    for (const ev of productEvents) {
      const hourBucket = `${ev.sessionId ?? ev.userId ?? 'anon'}:${Math.floor(ev.occurredAt.getTime() / (60 * 60 * 1000))}`;
      activeHourBuckets.add(hourBucket);

      if (!FRICTION_EVENT_NAMES.has(ev.eventName)) continue;
      totalFrictionEvents += 1;

      const props = (ev.properties && typeof ev.properties === 'object' ? ev.properties : {}) as Record<string, unknown>;
      const { category, severity } = severityFromEventName(ev.eventName);
      const route = normalizeRoutePath(typeof props.route === 'string' ? props.route : `/${ev.module ?? 'app'}`);
      const errorSig =
        typeof props.signature === 'string'
          ? props.signature
          : `${ev.eventName}:${String(props.target ?? props.path ?? props.status ?? '')}`;
      const fingerprint = computeFrictionFingerprint({ category, route, errorSignature: errorSig });

      upsertCluster({
        fingerprint,
        category,
        severity,
        route,
        module: ev.module ?? 'app',
        summary: `${ev.eventName} on ${route}${props.target ? ` (${String(props.target).slice(0, 60)})` : ''}`,
        seenAt: ev.occurredAt,
        correlationId: typeof props.correlationId === 'string' ? props.correlationId : undefined,
        source: 'auto_detector',
      });
    }

    // 3. Ingest AI quality signals & compute AI north-star counters
    let aiPositiveNoEdit = 0;
    let aiEdits = 0;
    let aiCorrections = 0;
    let aiTotalTurns = 0;

    for (const sig of aiSignals) {
      aiTotalTurns += 1;
      const st = sig.signalType.toLowerCase();
      if (st === 'copy' || st === 'approved_no_edit' || st === 'helpful' || st === 'excellent') {
        aiPositiveNoEdit += 1;
        continue;
      }
      if (st === 'edit_diff') {
        aiEdits += 1;
        continue;
      }

      if (
        st === 'regenerate' ||
        st === 'conversational_correction' ||
        st === 'wrong' ||
        st === 'unhelpful' ||
        st === 'undo_within_5m' ||
        st === 'tool_retry'
      ) {
        aiCorrections += 1;
        totalFrictionEvents += 1;
        const ctx = (sig.context && typeof sig.context === 'object' ? sig.context : {}) as Record<string, unknown>;
        const route = normalizeRoutePath(typeof ctx.route === 'string' ? ctx.route : `/app/${sig.module ?? 'key'}`);
        const fingerprint =
          typeof ctx.fingerprint === 'string' && ctx.fingerprint.startsWith('fp_')
            ? ctx.fingerprint
            : computeFrictionFingerprint({
                category: 'ai_wrong',
                route,
                errorSignature: `${st}:${sig.module ?? 'key'}`,
              });

        upsertCluster({
          fingerprint,
          category: 'ai_wrong',
          severity: st === 'undo_within_5m' || st === 'wrong' ? 'high' : 'medium',
          route,
          module: sig.module ?? 'key',
          summary: sig.comment ?? `KEY ${st} signal in ${sig.module ?? 'key'}`,
          seenAt: sig.createdAt,
          candidateEvalFixture: (ctx.candidateEvalFixture as CandidateEvalFixture | null) ?? null,
          source: 'ai_quality_signal',
        });
      }
    }

    let shippedOrResolved = 0;
    let recurredAfterFixCount = 0;

    const ranked: FrictionLedgerCluster[] = [];
    for (const c of clusters.values()) {
      const isShippedOrResolved = c.status === 'SHIPPED' || c.status === 'VERIFIED_RESOLVED';
      const recurredAfterFix =
        isShippedOrResolved && c.resolvedAtMs !== null && c.lastSeenAt.getTime() > c.resolvedAtMs;

      if (isShippedOrResolved) shippedOrResolved += 1;
      if (recurredAfterFix) recurredAfterFixCount += 1;

      const effectiveStatus: FrictionStatus = recurredAfterFix ? 'REOPENED' : c.status;
      if (!options.includeResolved && effectiveStatus === 'VERIFIED_RESOLVED') continue;

      ranked.push({
        fingerprint: c.fingerprint,
        latestFeedbackId: c.latestFeedbackId,
        category: c.category,
        severity: c.severity,
        route: c.route,
        module: c.module,
        summary: c.summary,
        frequency: c.frequency,
        priorityScore: computeFrictionPriority(c.frequency, c.severity, c.lastSeenAt, nowMs),
        status: effectiveStatus,
        recurredAfterFix,
        firstSeenAt: c.firstSeenAt.toISOString(),
        lastSeenAt: c.lastSeenAt.toISOString(),
        sampleCorrelationId: c.sampleCorrelationId,
        serverTrace: c.serverTrace,
        candidateEvalFixture: c.candidateEvalFixture,
        sources: Array.from(c.sources).sort(),
      });
    }

    ranked.sort((a, b) => b.priorityScore - a.priorityScore || b.frequency - a.frequency);

    const activeHours = Math.max(1, activeHourBuckets.size);
    const totalFeedbackFriction = feedbackRows.filter((f) => f.feedbackType !== 'praise').length;
    const totalFriction = totalFrictionEvents + totalFeedbackFriction;
    const approvalDenom = aiPositiveNoEdit + aiEdits + aiCorrections;

    return {
      businessId,
      generatedAt: new Date(nowMs).toISOString(),
      windowDays,
      metrics: {
        windowDays,
        frictionEventsPerActiveHour: Math.round((totalFriction / activeHours) * 100) / 100,
        zeroEditAcceptanceRate:
          approvalDenom > 0 ? Math.round((aiPositiveNoEdit / approvalDenom) * 1000) / 1000 : 1,
        correctionRatePer10Turns:
          aiTotalTurns > 0 ? Math.round(((aiCorrections / aiTotalTurns) * 10) * 100) / 100 : 0,
        repeatFailureRate:
          shippedOrResolved > 0
            ? Math.round((recurredAfterFixCount / shippedOrResolved) * 1000) / 1000
            : 0,
        totals: {
          frictionEvents: totalFriction,
          activeSessionHours: activeHourBuckets.size,
          aiPositiveNoEdit,
          aiEdits,
          aiCorrections,
          aiTotalTurns,
          shippedOrResolved,
          recurredAfterFix: recurredAfterFixCount,
        },
      },
      clusters: ranked.slice(0, limit),
    };
  }

  async updateFrictionStatus(
    businessId: string,
    feedbackId: string,
    status: FrictionStatus,
    metadata?: { resolvedCommitSha?: string; notes?: string },
  ) {
    const existing = await this.prisma.client.userFeedback.findFirst({
      where: { id: feedbackId, businessId },
    });
    if (!existing) {
      throw new NotFoundException(`Friction feedback ${feedbackId} not found for business`);
    }

    const prevCtx = (existing.context && typeof existing.context === 'object'
      ? existing.context
      : {}) as Record<string, unknown>;

    const nextCtx: Record<string, unknown> = {
      ...prevCtx,
      ...(status === 'SHIPPED' || status === 'VERIFIED_RESOLVED'
        ? {
            resolvedAt: new Date().toISOString(),
            resolvedCommitSha: metadata?.resolvedCommitSha ?? prevCtx.resolvedCommitSha ?? null,
          }
        : {}),
      ...(metadata?.notes ? { triageNotes: sanitizeTelemetryText(metadata.notes, 500) } : {}),
    };

    return this.prisma.client.userFeedback.update({
      where: { id: existing.id },
      data: {
        status,
        context: nextCtx as Prisma.InputJsonValue,
      },
    });
  }

  private maybeWriteInboxPacket(packet: {
    id: string;
    fingerprint: string;
    businessId: string;
    category: FrictionCategory;
    severity: FrictionSeverity;
    route: string;
    module: string;
    note: string;
    gitSha?: string;
    correlationId?: string;
    serverTrace?: RequestTraceEntry | null;
    candidateEvalFixture?: CandidateEvalFixture | null;
    capturedAt: string;
  }): string | null {
    const configuredDir = process.env.KEYFLOW_FRICTION_INBOX_DIR?.trim();
    if (!configuredDir) return null;

    try {
      fs.mkdirSync(configuredDir, { recursive: true });
      const datePrefix = packet.capturedAt.slice(0, 10);
      const filename = `${datePrefix}-${packet.fingerprint}-${packet.id.slice(-6)}.yaml`;
      const fullPath = path.join(configuredDir, filename);
      fs.writeFileSync(fullPath, serializeFrictionPacketYaml(packet), 'utf8');
      return fullPath;
    } catch (err) {
      this.logger.warn(
        `[maybeWriteInboxPacket] Could not write YAML packet: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }
}
