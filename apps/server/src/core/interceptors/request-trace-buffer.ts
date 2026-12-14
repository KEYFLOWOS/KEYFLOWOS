/**
 * Bounded in-memory ring buffer for recent sanitized HTTP request traces.
 *
 * Used by FrictionLedgerService to enrich founder/user Friction Packets when
 * a client submits an `x-request-id` correlation ID. Only Express route
 * patterns (never raw URLs/tokens — V1-83) are stored.
 */

export interface RequestTraceEntry {
  correlationId: string;
  method: string;
  route: string;
  statusCode: number;
  durationMs: number;
  slow: boolean;
  failed: boolean;
  errorMessage?: string;
  timestamp: string;
}

const MAX_TRACES = 500;
export const TELEMETRY_SLOW_THRESHOLD_MS = 1200;

const ring: RequestTraceEntry[] = [];
const byCorrelationId = new Map<string, RequestTraceEntry>();

function sanitizeErrorMessage(msg?: string): string | undefined {
  if (!msg) return undefined;
  return msg
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL]')
    .slice(0, 200);
}

export function recordRequestTrace(input: {
  correlationId?: string;
  method: string;
  route: string;
  statusCode: number;
  durationMs: number;
  errorMessage?: string;
}): RequestTraceEntry | null {
  const correlationId = input.correlationId?.trim();
  if (!correlationId) return null;

  const entry: RequestTraceEntry = {
    correlationId,
    method: input.method,
    route: input.route,
    statusCode: input.statusCode,
    durationMs: Math.max(0, Math.round(input.durationMs)),
    slow: input.durationMs >= TELEMETRY_SLOW_THRESHOLD_MS,
    failed: input.statusCode >= 500,
    errorMessage: sanitizeErrorMessage(input.errorMessage),
    timestamp: new Date().toISOString(),
  };

  if (ring.length >= MAX_TRACES) {
    const evicted = ring.shift();
    if (evicted) {
      byCorrelationId.delete(evicted.correlationId);
    }
  }

  ring.push(entry);
  byCorrelationId.set(correlationId, entry);
  return entry;
}

export function getRequestTrace(correlationId?: string | null): RequestTraceEntry | null {
  if (!correlationId) return null;
  return byCorrelationId.get(correlationId.trim()) ?? null;
}

export function getRecentRequestTraces(limit = 50): RequestTraceEntry[] {
  const clamped = Math.max(1, Math.min(limit, MAX_TRACES));
  return ring.slice(-clamped).reverse();
}

export function clearRequestTraces(): void {
  ring.length = 0;
  byCorrelationId.clear();
}
