import {
  AgentTelemetryMeta,
  isStreamKind,
  isStreamLevel,
  isStreamOrigin,
  STREAM_HUB_MAX_BATCH_SIZE,
  STREAM_HUB_MAX_EVENT_BYTES,
  StreamEventInput,
  StreamKind,
  StreamLevel,
  StreamOrigin,
} from "./types";
import { redactPayload, redactString } from "./redactor";

export class IngestValidationError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "IngestValidationError";
    this.statusCode = statusCode;
  }
}

export interface NormalizedEventInput {
  id?: string;
  ts: number;
  sourceId: string;
  origin: StreamOrigin;
  kind: StreamKind;
  level: StreamLevel;
  channel: string;
  summary: string;
  payload: Record<string, unknown>;
  tags: string[];
  correlationId?: string;
  agentMeta?: AgentTelemetryMeta;
}

function asPlainObject(value: unknown): Record<string, unknown> {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function sanitizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item === "string") {
      const trimmed = item.trim().slice(0, 64);
      if (trimmed.length > 0) seen.add(trimmed);
    }
    if (seen.size >= 24) break;
  }
  return Array.from(seen);
}

function extractAgentMeta(
  rawMeta: unknown,
  payload: Record<string, unknown>,
): AgentTelemetryMeta | undefined {
  const m = asPlainObject(rawMeta);
  const runId =
    typeof m.runId === "string"
      ? m.runId
      : typeof payload.runId === "string"
        ? payload.runId
        : undefined;
  const stepId =
    typeof m.stepId === "string"
      ? m.stepId
      : typeof payload.stepId === "string"
        ? payload.stepId
        : undefined;
  const toolName =
    typeof m.toolName === "string"
      ? m.toolName
      : typeof payload.toolName === "string"
        ? payload.toolName
        : undefined;
  const isError =
    typeof m.isError === "boolean"
      ? m.isError
      : typeof payload.isError === "boolean"
        ? payload.isError
        : undefined;
  const model =
    typeof m.model === "string"
      ? m.model
      : typeof payload.model === "string"
        ? payload.model
        : undefined;
  const costUsd =
    typeof m.costUsd === "number" && Number.isFinite(m.costUsd)
      ? m.costUsd
      : undefined;

  let tokenUsage: AgentTelemetryMeta["tokenUsage"];
  if (m.tokenUsage && typeof m.tokenUsage === "object") {
    const tu = asPlainObject(m.tokenUsage);
    tokenUsage = {
      input: typeof tu.input === "number" ? tu.input : undefined,
      output: typeof tu.output === "number" ? tu.output : undefined,
      total: typeof tu.total === "number" ? tu.total : undefined,
    };
  }

  if (
    runId === undefined &&
    stepId === undefined &&
    toolName === undefined &&
    isError === undefined &&
    model === undefined &&
    costUsd === undefined &&
    tokenUsage === undefined
  ) {
    return undefined;
  }

  return { runId, stepId, toolName, isError, model, costUsd, tokenUsage };
}

export function normalizeSingleEvent(raw: unknown): NormalizedEventInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new IngestValidationError("Event must be a JSON object", 400);
  }
  const serializedLen = Buffer.byteLength(JSON.stringify(raw), "utf8");
  if (serializedLen > STREAM_HUB_MAX_EVENT_BYTES) {
    throw new IngestValidationError(
      `Event exceeds maximum size of ${STREAM_HUB_MAX_EVENT_BYTES} bytes`,
      413,
    );
  }

  const obj = raw as Record<string, unknown> & Partial<StreamEventInput>;
  const sourceId =
    typeof obj.sourceId === "string" ? obj.sourceId.trim().slice(0, 128) : "";
  if (!sourceId) {
    throw new IngestValidationError("Event requires a non-empty sourceId", 400);
  }
  const summaryRaw =
    typeof obj.summary === "string" ? obj.summary.trim().slice(0, 512) : "";
  if (!summaryRaw) {
    throw new IngestValidationError("Event requires a non-empty summary", 400);
  }

  const origin: StreamOrigin = isStreamOrigin(obj.origin)
    ? obj.origin
    : sourceId.startsWith("cloud:")
      ? "cloud"
      : sourceId.startsWith("agent:")
        ? "agent"
        : sourceId.startsWith("media:")
          ? "media"
          : sourceId.startsWith("net:")
            ? "network"
            : "local";

  const kind: StreamKind = isStreamKind(obj.kind)
    ? obj.kind
    : origin === "agent"
      ? "agent"
      : origin === "media"
        ? "media"
        : origin === "cloud"
          ? "webhook"
          : "log";

  const rawPayload = redactPayload(asPlainObject(obj.payload));
  const agentMeta = extractAgentMeta(obj.agentMeta, rawPayload);

  let level: StreamLevel = isStreamLevel(obj.level) ? obj.level : "info";
  if (agentMeta?.isError === true && (level === "debug" || level === "info")) {
    level = "error";
  }

  const channel =
    typeof obj.channel === "string" && obj.channel.trim().length > 0
      ? obj.channel.trim().slice(0, 64)
      : kind === "agent"
        ? "agent"
        : "default";

  const ts =
    typeof obj.ts === "number" && Number.isFinite(obj.ts) && obj.ts > 0
      ? Math.floor(obj.ts)
      : Date.now();

  const correlationId =
    typeof obj.correlationId === "string" && obj.correlationId.trim().length > 0
      ? obj.correlationId.trim().slice(0, 128)
      : undefined;

  return {
    id:
      typeof obj.id === "string" && obj.id.trim().length > 0
        ? obj.id.trim().slice(0, 128)
        : undefined,
    ts,
    sourceId,
    origin,
    kind,
    level,
    channel,
    summary: redactString(summaryRaw),
    payload: rawPayload,
    tags: sanitizeTags(obj.tags),
    correlationId,
    agentMeta,
  };
}

export function normalizeNativeBatch(body: unknown): NormalizedEventInput[] {
  if (!body || typeof body !== "object") {
    throw new IngestValidationError("Request body must be JSON object", 400);
  }
  const record = body as Record<string, unknown>;
  const list = Array.isArray(record.events) ? record.events : [body];
  if (list.length === 0) {
    throw new IngestValidationError("Batch contains no events", 400);
  }
  if (list.length > STREAM_HUB_MAX_BATCH_SIZE) {
    throw new IngestValidationError(
      `Batch exceeds maximum size of ${STREAM_HUB_MAX_BATCH_SIZE} events`,
      413,
    );
  }
  return list.map((item) => normalizeSingleEvent(item));
}

function otlpAttrsToMap(attrs: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!Array.isArray(attrs)) return out;
  for (const attr of attrs) {
    if (!attr || typeof attr !== "object") continue;
    const a = attr as { key?: unknown; value?: Record<string, unknown> };
    if (typeof a.key !== "string" || !a.value || typeof a.value !== "object") {
      continue;
    }
    const v = a.value;
    if ("stringValue" in v) out[a.key] = v.stringValue;
    else if ("intValue" in v) out[a.key] = Number(v.intValue);
    else if ("doubleValue" in v) out[a.key] = Number(v.doubleValue);
    else if ("boolValue" in v) out[a.key] = Boolean(v.boolValue);
    else out[a.key] = v;
  }
  return out;
}

function otlpSeverityToLevel(severityNumber: unknown, severityText: unknown): StreamLevel {
  const text = typeof severityText === "string" ? severityText.toLowerCase() : "";
  if (text.includes("fatal")) return "fatal";
  if (text.includes("err")) return "error";
  if (text.includes("warn")) return "warn";
  if (text.includes("debug") || text.includes("trace")) return "debug";
  const num = Number(severityNumber);
  if (Number.isFinite(num)) {
    if (num >= 21) return "fatal";
    if (num >= 17) return "error";
    if (num >= 13) return "warn";
    if (num > 0 && num <= 8) return "debug";
  }
  return "info";
}

export function normalizeOtlpLogs(body: unknown): NormalizedEventInput[] {
  const root = asPlainObject(body);
  const resourceLogs = Array.isArray(root.resourceLogs) ? root.resourceLogs : [];
  const results: NormalizedEventInput[] = [];

  for (const rl of resourceLogs) {
    const rlObj = asPlainObject(rl);
    const resAttrs = otlpAttrsToMap(asPlainObject(rlObj.resource).attributes);
    const serviceName =
      typeof resAttrs["service.name"] === "string" && resAttrs["service.name"].trim()
        ? resAttrs["service.name"].trim()
        : "otlp-service";
    const sourceId = `otlp:${serviceName}`;
    const scopeLogs = Array.isArray(rlObj.scopeLogs) ? rlObj.scopeLogs : [];

    for (const sl of scopeLogs) {
      const records = Array.isArray(asPlainObject(sl).logRecords)
        ? (asPlainObject(sl).logRecords as unknown[])
        : [];
      for (const rec of records) {
        if (results.length >= STREAM_HUB_MAX_BATCH_SIZE) {
          throw new IngestValidationError(
            `OTLP batch exceeds ${STREAM_HUB_MAX_BATCH_SIZE} records`,
            413,
          );
        }
        const r = asPlainObject(rec);
        const bodyObj = asPlainObject(r.body);
        const message =
          typeof bodyObj.stringValue === "string"
            ? bodyObj.stringValue
            : JSON.stringify(r.body ?? "otlp log");
        const attrs = otlpAttrsToMap(r.attributes);
        const tsNano = Number(r.timeUnixNano ?? r.observedTimeUnixNano ?? 0);
        const ts =
          Number.isFinite(tsNano) && tsNano > 1e12
            ? Math.floor(tsNano / 1e6)
            : Date.now();
        const traceId = typeof r.traceId === "string" && r.traceId ? r.traceId : undefined;

        results.push(
          normalizeSingleEvent({
            sourceId,
            origin: "local",
            kind: "log",
            level: otlpSeverityToLevel(r.severityNumber, r.severityText),
            channel: "otlp.log",
            summary: message.slice(0, 512),
            ts,
            correlationId: traceId,
            tags: ["otlp", serviceName],
            payload: { resource: resAttrs, attributes: attrs, traceId, spanId: r.spanId },
          }),
        );
      }
    }
  }
  if (results.length === 0) {
    throw new IngestValidationError("OTLP payload contained no log records", 400);
  }
  return results;
}

export function normalizeOtlpTraces(body: unknown): NormalizedEventInput[] {
  const root = asPlainObject(body);
  const resourceSpans = Array.isArray(root.resourceSpans) ? root.resourceSpans : [];
  const results: NormalizedEventInput[] = [];

  for (const rs of resourceSpans) {
    const rsObj = asPlainObject(rs);
    const resAttrs = otlpAttrsToMap(asPlainObject(rsObj.resource).attributes);
    const serviceName =
      typeof resAttrs["service.name"] === "string" && resAttrs["service.name"].trim()
        ? resAttrs["service.name"].trim()
        : "otlp-service";
    const sourceId = `otlp:${serviceName}`;
    const scopeSpans = Array.isArray(rsObj.scopeSpans) ? rsObj.scopeSpans : [];

    for (const ss of scopeSpans) {
      const spans = Array.isArray(asPlainObject(ss).spans)
        ? (asPlainObject(ss).spans as unknown[])
        : [];
      for (const sp of spans) {
        if (results.length >= STREAM_HUB_MAX_BATCH_SIZE) {
          throw new IngestValidationError(
            `OTLP trace batch exceeds ${STREAM_HUB_MAX_BATCH_SIZE} spans`,
            413,
          );
        }
        const s = asPlainObject(sp);
        const name = typeof s.name === "string" && s.name ? s.name : "span";
        const statusObj = asPlainObject(s.status);
        const isErr = statusObj.code === 2 || statusObj.code === "STATUS_CODE_ERROR";
        const attrs = otlpAttrsToMap(s.attributes);
        const startNano = Number(s.startTimeUnixNano ?? 0);
        const endNano = Number(s.endTimeUnixNano ?? 0);
        const durationMs =
          startNano > 0 && endNano >= startNano
            ? Number(((endNano - startNano) / 1e6).toFixed(2))
            : undefined;
        const ts =
          Number.isFinite(startNano) && startNano > 1e12
            ? Math.floor(startNano / 1e6)
            : Date.now();
        const traceId = typeof s.traceId === "string" && s.traceId ? s.traceId : undefined;

        results.push(
          normalizeSingleEvent({
            sourceId,
            origin: "network",
            kind: "feed",
            level: isErr ? "error" : "info",
            channel: "otlp.span",
            summary: `${name}${durationMs !== undefined ? ` (${durationMs}ms)` : ""}`,
            ts,
            correlationId: traceId,
            tags: ["otlp", "trace", serviceName],
            payload: {
              spanId: s.spanId,
              parentSpanId: s.parentSpanId,
              durationMs,
              status: statusObj,
              attributes: attrs,
            },
          }),
        );
      }
    }
  }
  if (results.length === 0) {
    throw new IngestValidationError("OTLP payload contained no spans", 400);
  }
  return results;
}

export function normalizeCloudEvent(body: unknown): NormalizedEventInput {
  const ce = asPlainObject(body);
  const specversion = typeof ce.specversion === "string" ? ce.specversion : "";
  const type = typeof ce.type === "string" ? ce.type.trim() : "";
  const source = typeof ce.source === "string" ? ce.source.trim() : "";
  if (!type || !source) {
    throw new IngestValidationError(
      "CloudEvent requires non-empty 'type' and 'source'",
      400,
    );
  }
  const cleanSource = source
    .replace(/^https?:\/\//i, "")
    .replace(/[^a-zA-Z0-9._:-]/g, "-")
    .slice(0, 96);
  const parsedTime =
    typeof ce.time === "string" ? Date.parse(ce.time) : Number.NaN;
  const ts = Number.isFinite(parsedTime) ? parsedTime : Date.now();
  const dataObj = asPlainObject(ce.data);
  const subject = typeof ce.subject === "string" ? ce.subject : "";
  const summary = subject ? `${type} — ${subject}` : type;

  return normalizeSingleEvent({
    id: typeof ce.id === "string" ? ce.id : undefined,
    sourceId: `cloud:${cleanSource}`,
    origin: "cloud",
    kind: "webhook",
    level: type.toLowerCase().includes("fail") || type.toLowerCase().includes("error")
      ? "error"
      : "info",
    channel: "cloudevent",
    summary,
    ts,
    correlationId:
      typeof ce.traceparent === "string"
        ? ce.traceparent
        : typeof ce.id === "string"
          ? ce.id
          : undefined,
    tags: ["cloudevents", specversion || "1.0", type],
    payload: {
      specversion: specversion || "1.0",
      type,
      source,
      subject: subject || undefined,
      data: ce.data ?? dataObj,
    },
  });
}
