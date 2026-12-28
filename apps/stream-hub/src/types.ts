export const STREAM_ORIGINS = [
  "local",
  "cloud",
  "agent",
  "network",
  "media",
] as const;
export type StreamOrigin = (typeof STREAM_ORIGINS)[number];

export const STREAM_KINDS = [
  "process",
  "log",
  "agent",
  "webhook",
  "feed",
  "media",
] as const;
export type StreamKind = (typeof STREAM_KINDS)[number];

export const STREAM_LEVELS = [
  "debug",
  "info",
  "warn",
  "error",
  "fatal",
] as const;
export type StreamLevel = (typeof STREAM_LEVELS)[number];

export const STREAM_SOURCE_STATUSES = [
  "online",
  "degraded",
  "idle",
  "offline",
] as const;
export type StreamSourceStatus = (typeof STREAM_SOURCE_STATUSES)[number];

export const STREAM_MEDIA_PROTOCOLS = [
  "livekit",
  "whep",
  "hls",
  "mjpeg",
] as const;
export type StreamMediaProtocol = (typeof STREAM_MEDIA_PROTOCOLS)[number];

export const STREAM_HUB_MAX_EVENT_BYTES = 65_536;
export const STREAM_HUB_MAX_BATCH_SIZE = 200;

export interface MediaRef {
  protocol: StreamMediaProtocol;
  url: string;
  room?: string;
}

export interface AgentTelemetryMeta {
  runId?: string;
  stepId?: string;
  toolName?: string;
  isError?: boolean;
  model?: string;
  costUsd?: number;
  tokenUsage?: {
    input?: number;
    output?: number;
    total?: number;
  };
}

export interface StreamSourceCapabilities {
  control?: boolean;
  media?: boolean;
}

export interface StreamSource {
  id: string;
  name: string;
  origin: StreamOrigin;
  kind: StreamKind;
  status: StreamSourceStatus;
  lastSeenAt: string;
  eventCount: number;
  tags: string[];
  capabilities: StreamSourceCapabilities;
  mediaRef?: MediaRef;
}

export interface StreamSourceInput {
  id: string;
  name?: string;
  origin?: StreamOrigin;
  kind?: StreamKind;
  status?: StreamSourceStatus;
  tags?: string[];
  capabilities?: StreamSourceCapabilities;
  mediaRef?: MediaRef;
}

export interface StreamEvent {
  seq: number;
  id: string;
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

export interface StreamEventInput {
  id?: string;
  ts?: number;
  sourceId: string;
  origin?: StreamOrigin;
  kind?: StreamKind;
  level?: StreamLevel;
  channel?: string;
  summary: string;
  payload?: Record<string, unknown>;
  tags?: string[];
  correlationId?: string;
  agentMeta?: AgentTelemetryMeta;
}

export interface StreamQuery {
  sourceId?: string;
  origin?: StreamOrigin;
  level?: StreamLevel;
  q?: string;
  afterSeq?: number;
  limit?: number;
}

export interface ServiceProbeStatus {
  id: string;
  name: string;
  url: string;
  ok: boolean;
  statusCode?: number;
  latencyMs: number;
  detail?: string;
}

export interface LaptopVitals {
  checkedAt: string;
  host: string;
  uptimeSec: number;
  services: ServiceProbeStatus[];
  ollamaModels: string[];
}

export interface StreamHubHealth {
  status: "ok";
  uptimeSec: number;
  nodeVersion: string;
  storageAdapter: "sqlite" | "jsonl";
  activeClients: number;
  sourceCount: number;
  lastSeq: number;
  timestamp: string;
}

export function isStreamOrigin(value: unknown): value is StreamOrigin {
  return (
    typeof value === "string" &&
    (STREAM_ORIGINS as readonly string[]).includes(value)
  );
}

export function isStreamKind(value: unknown): value is StreamKind {
  return (
    typeof value === "string" &&
    (STREAM_KINDS as readonly string[]).includes(value)
  );
}

export function isStreamLevel(value: unknown): value is StreamLevel {
  return (
    typeof value === "string" &&
    (STREAM_LEVELS as readonly string[]).includes(value)
  );
}

export function isStreamSourceStatus(
  value: unknown,
): value is StreamSourceStatus {
  return (
    typeof value === "string" &&
    (STREAM_SOURCE_STATUSES as readonly string[]).includes(value)
  );
}
