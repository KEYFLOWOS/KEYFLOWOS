import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes, randomUUID } from 'node:crypto';

/**
 * W3C Trace Context (Level 1) + Google Dapper-style distributed trace context
 * propagation over Node.js AsyncLocalStorage.
 *
 * Format: `traceparent = version(2h)-traceId(32h)-parentId(16h)-traceFlags(2h)`
 * Spec: https://www.w3.org/TR/trace-context/
 */
export interface TraceContext {
  readonly traceId: string;
  readonly spanId: string;
  readonly parentSpanId?: string;
  readonly traceFlags: string;
  readonly tracestate?: string;
  readonly correlationId: string;
}

export interface ParsedTraceparent {
  readonly version: string;
  readonly traceId: string;
  readonly parentId: string;
  readonly traceFlags: string;
}

const TRACEPARENT_RE =
  /^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/;
const ALL_ZERO_TRACE_ID = '00000000000000000000000000000000';
const ALL_ZERO_SPAN_ID = '0000000000000000';
const SAFE_HEADER_RE = /^[\x21-\x7e]{1,128}$/;
const SAFE_TRACESTATE_RE = /^[\x20-\x7e]{1,512}$/;

const traceStorage = new AsyncLocalStorage<TraceContext>();

export function generateTraceId(): string {
  // Guarantee non-zero 16-byte trace ID per W3C Trace Context §3.2.2.3
  let id = randomBytes(16).toString('hex');
  while (id === ALL_ZERO_TRACE_ID) {
    id = randomBytes(16).toString('hex');
  }
  return id;
}

export function generateSpanId(): string {
  // Guarantee non-zero 8-byte span ID per W3C Trace Context §3.2.2.4
  let id = randomBytes(8).toString('hex');
  while (id === ALL_ZERO_SPAN_ID) {
    id = randomBytes(8).toString('hex');
  }
  return id;
}

/**
 * Strict W3C `traceparent` parser. Rejects version `ff`, all-zero trace/parent IDs,
 * control characters (CR/LF), and malformed lengths.
 */
export function parseTraceparent(header: string | null | undefined): ParsedTraceparent | null {
  if (typeof header !== 'string') return null;
  const trimmed = header.trim().toLowerCase();
  const match = TRACEPARENT_RE.exec(trimmed);
  if (!match) return null;
  const [, version, traceId, parentId, traceFlags] = match;
  if (version === 'ff') return null;
  if (traceId === ALL_ZERO_TRACE_ID || parentId === ALL_ZERO_SPAN_ID) return null;
  return { version, traceId, parentId, traceFlags };
}

export function formatTraceparent(ctx: Pick<TraceContext, 'traceId' | 'spanId' | 'traceFlags'>): string {
  return `00-${ctx.traceId}-${ctx.spanId}-${ctx.traceFlags}`;
}

export function sanitizeCorrelationId(raw: unknown): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (SAFE_HEADER_RE.test(trimmed)) {
      return trimmed;
    }
  }
  return randomUUID();
}

export function sanitizeTracestate(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || !SAFE_TRACESTATE_RE.test(trimmed)) return undefined;
  return trimmed;
}

export function createTraceContextFromHeaders(headers: {
  readonly traceparent?: string | string[] | undefined;
  readonly tracestate?: string | string[] | undefined;
  readonly 'x-request-id'?: string | string[] | undefined;
}): TraceContext {
  const rawTraceparent = Array.isArray(headers.traceparent)
    ? headers.traceparent[0]
    : headers.traceparent;
  const rawTracestate = Array.isArray(headers.tracestate)
    ? headers.tracestate[0]
    : headers.tracestate;
  const rawRequestId = Array.isArray(headers['x-request-id'])
    ? headers['x-request-id'][0]
    : headers['x-request-id'];

  const parsed = parseTraceparent(rawTraceparent);
  const traceId = parsed ? parsed.traceId : generateTraceId();
  const spanId = generateSpanId();
  const parentSpanId = parsed ? parsed.parentId : undefined;
  const traceFlags = parsed ? parsed.traceFlags : '01';
  const tracestate = sanitizeTracestate(rawTracestate);
  const correlationId = sanitizeCorrelationId(rawRequestId);

  return {
    traceId,
    spanId,
    parentSpanId,
    traceFlags,
    tracestate,
    correlationId,
  };
}

export function runWithTraceContext<T>(ctx: TraceContext, fn: () => T): T {
  return traceStorage.run(ctx, fn);
}

export function getTraceContext(): TraceContext | undefined {
  return traceStorage.getStore();
}

export function getCurrentTraceId(): string | undefined {
  return traceStorage.getStore()?.traceId;
}

export function getCurrentSpanId(): string | undefined {
  return traceStorage.getStore()?.spanId;
}

export function getCurrentCorrelationId(): string | undefined {
  return traceStorage.getStore()?.correlationId;
}

/**
 * Produces W3C Trace Context outbound headers for downstream HTTP calls
 * (e.g., Python compute-engine sidecar, outbound webhooks, internal RPCs).
 * Mints a fresh child spanId while preserving the active traceId and correlationId.
 */
export function buildOutboundTraceHeaders(
  explicitCtx?: TraceContext,
): Record<string, string> {
  const active = explicitCtx ?? traceStorage.getStore();
  if (!active) {
    const fresh: TraceContext = {
      traceId: generateTraceId(),
      spanId: generateSpanId(),
      traceFlags: '01',
      correlationId: randomUUID(),
    };
    return {
      traceparent: formatTraceparent(fresh),
      'X-Request-ID': fresh.correlationId,
    };
  }
  const childSpanId = generateSpanId();
  const headers: Record<string, string> = {
    traceparent: formatTraceparent({
      traceId: active.traceId,
      spanId: childSpanId,
      traceFlags: active.traceFlags,
    }),
    'X-Request-ID': active.correlationId,
  };
  if (active.tracestate) {
    headers.tracestate = active.tracestate;
  }
  return headers;
}
