/**
 * Zero-dependency Redis Streams + Snapshot + Pub/Sub backing store for KEY-MESH (GENE-08).
 *
 * Uses Node's built-in `node:net` / `node:tls` with strict RESP2 framing (D-403: zero
 * third-party npm dependencies):
 *   - Durable append-only event log via `XADD kf:mesh:<ns>:events MAXLEN ~ 500 * ...`
 *   - Shared state snapshot via `SET kf:mesh:<ns>:state <json> EX 604800` / `GET`
 *   - Multi-pod real-time fanout via `PUBLISH kf:mesh:<ns>:channel <json>`
 *   - Authenticated via `AUTH` (password or ACL username + password) from `KEY_MESH_REDIS_URL` / `REDIS_URL`
 */

import net from "node:net";
import tls from "node:tls";

export interface ParsedRedisUrl {
  host: string;
  port: number;
  username: string | null;
  password: string | null;
  useTls: boolean;
  db: number;
}

export function parseRedisUrl(rawUrl: string): ParsedRedisUrl | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "redis:" && parsed.protocol !== "rediss:") return null;
  const host = parsed.hostname;
  if (!host) return null;
  const port = parsed.port ? Number(parsed.port) : 6379;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  const dbRaw = parsed.pathname.replace(/^\//, "");
  const db = dbRaw ? Number(dbRaw) : 0;
  if (!Number.isInteger(db) || db < 0 || db > 15) return null;

  return {
    host,
    port,
    username: parsed.username ? decodeURIComponent(parsed.username) : null,
    password: parsed.password ? decodeURIComponent(parsed.password) : null,
    useTls: parsed.protocol === "rediss:",
    db,
  };
}

/** Encodes a Redis command array into a RESP2 wire buffer. */
export function encodeRespCommand(args: readonly string[]): Buffer {
  const chunks: Buffer[] = [Buffer.from(`*${args.length}\r\n`, "utf8")];
  for (const arg of args) {
    const payload = Buffer.from(arg, "utf8");
    chunks.push(Buffer.from(`$${payload.length}\r\n`, "utf8"), payload, Buffer.from("\r\n", "utf8"));
  }
  return Buffer.concat(chunks);
}

export type RespValue = string | number | null | RespValue[];

/**
 * Decodes a single RESP2 reply starting at `offset`.
 * Returns `null` if more bytes are needed from the socket.
 */
export function decodeRespReply(
  buf: Buffer,
  offset = 0,
): { value: RespValue; nextOffset: number; isError?: boolean } | null {
  if (offset >= buf.length) return null;
  const prefix = String.fromCharCode(buf[offset]);
  const lineEnd = buf.indexOf("\r\n", offset + 1);
  if (lineEnd === -1) return null;

  const line = buf.toString("utf8", offset + 1, lineEnd);
  if (prefix === "+") return { value: line, nextOffset: lineEnd + 2 };
  if (prefix === "-") return { value: line, nextOffset: lineEnd + 2, isError: true };
  if (prefix === ":") return { value: Number(line), nextOffset: lineEnd + 2 };

  if (prefix === "$") {
    const len = Number(line);
    if (len < 0) return { value: null, nextOffset: lineEnd + 2 };
    const end = lineEnd + 2 + len;
    if (buf.length < end + 2) return null;
    return { value: buf.toString("utf8", lineEnd + 2, end), nextOffset: end + 2 };
  }

  if (prefix === "*") {
    const count = Number(line);
    if (count < 0) return { value: null, nextOffset: lineEnd + 2 };
    let cursor = lineEnd + 2;
    const arr: RespValue[] = [];
    for (let i = 0; i < count; i++) {
      const item = decodeRespReply(buf, cursor);
      if (!item) return null;
      if (item.isError) return item;
      arr.push(item.value);
      cursor = item.nextOffset;
    }
    return { value: arr, nextOffset: cursor };
  }

  return { value: `Unsupported RESP prefix: ${prefix}`, nextOffset: lineEnd + 2, isError: true };
}

export class ZeroDepRedisClient {
  private readonly cfg: ParsedRedisUrl;
  private readonly timeoutMs: number;

  constructor(cfg: ParsedRedisUrl, timeoutMs = 1_500) {
    this.cfg = cfg;
    this.timeoutMs = Math.max(200, timeoutMs);
  }

  /** Executes a pipeline of commands over a short-lived authenticated TCP/TLS socket. */
  async execPipeline(commands: ReadonlyArray<readonly string[]>): Promise<RespValue[]> {
    const allCommands: Array<readonly string[]> = [];
    let authPrefixCount = 0;

    if (this.cfg.password) {
      if (this.cfg.username) {
        allCommands.push(["AUTH", this.cfg.username, this.cfg.password]);
      } else {
        allCommands.push(["AUTH", this.cfg.password]);
      }
      authPrefixCount += 1;
    }
    if (this.cfg.db > 0) {
      allCommands.push(["SELECT", String(this.cfg.db)]);
      authPrefixCount += 1;
    }
    for (const cmd of commands) {
      allCommands.push(cmd);
    }

    const wire = Buffer.concat(allCommands.map((c) => encodeRespCommand(c)));

    return new Promise<RespValue[]>((resolve, reject) => {
      let settled = false;
      let recv = Buffer.alloc(0);
      const replies: RespValue[] = [];

      const socket = this.cfg.useTls
        ? tls.connect({ host: this.cfg.host, port: this.cfg.port, servername: this.cfg.host })
        : net.createConnection({ host: this.cfg.host, port: this.cfg.port });

      const finish = (err: Error | null, res?: RespValue[]) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        socket.destroy();
        if (err) reject(err);
        else resolve(res ?? []);
      };

      const timer = setTimeout(() => {
        finish(new Error(`Redis pipeline timed out after ${this.timeoutMs}ms`));
      }, this.timeoutMs);
      timer.unref?.();

      socket.on("error", (err) => finish(err));
      socket.on("close", () => {
        if (!settled) finish(new Error("Redis socket closed before all replies received"));
      });

      socket.on("connect", () => {
        socket.write(wire);
      });

      socket.on("data", (chunk: Buffer) => {
        recv = Buffer.concat([recv, chunk]);
        while (replies.length < allCommands.length) {
          const decoded = decodeRespReply(recv, 0);
          if (!decoded) break;
          recv = recv.subarray(decoded.nextOffset);
          if (decoded.isError) {
            finish(new Error(`Redis error: ${String(decoded.value)}`));
            return;
          }
          replies.push(decoded.value);
        }
        if (replies.length === allCommands.length) {
          finish(null, replies.slice(authPrefixCount));
        }
      });
    });
  }
}

export const MESH_STREAM_MAXLEN = 500;
export const MESH_STATE_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

/**
 * Namespace-scoped Redis Streams + Snapshot + Pub/Sub store for `KeyMeshBusSingleton`.
 */
export class RedisMeshStore {
  private readonly client: ZeroDepRedisClient;
  private readonly stateKey: string;
  private readonly streamKey: string;
  private readonly channelKey: string;

  constructor(redisUrl: string, namespace: string, timeoutMs = 1_500) {
    const parsed = parseRedisUrl(redisUrl);
    if (!parsed) {
      throw new Error("Invalid REDIS_URL for RedisMeshStore");
    }
    this.client = new ZeroDepRedisClient(parsed, timeoutMs);
    this.stateKey = `kf:mesh:${namespace}:state:v1`;
    this.streamKey = `kf:mesh:${namespace}:events:v1`;
    this.channelKey = `kf:mesh:${namespace}:pubsub:v1`;
  }

  async saveState(state: unknown): Promise<void> {
    await this.client.execPipeline([
      ["SET", this.stateKey, JSON.stringify(state), "EX", String(MESH_STATE_TTL_SECONDS)],
    ]);
  }

  async loadState<T>(): Promise<T | null> {
    const [raw] = await this.client.execPipeline([["GET", this.stateKey]]);
    if (typeof raw !== "string" || !raw) return null;
    return JSON.parse(raw) as T;
  }

  /** Appends an event to the bounded Redis Stream and publishes to Pub/Sub for multi-pod SSE fanout. */
  async appendAndPublishEvent(event: {
    id: string;
    type: string;
    sourceDeviceId: string;
    timestamp: string;
    payload: Record<string, unknown>;
  }): Promise<string | null> {
    const serialized = JSON.stringify(event);
    const [streamId] = await this.client.execPipeline([
      [
        "XADD",
        this.streamKey,
        "MAXLEN",
        "~",
        String(MESH_STREAM_MAXLEN),
        "*",
        "id",
        event.id,
        "type",
        event.type,
        "sourceDeviceId",
        event.sourceDeviceId,
        "timestamp",
        event.timestamp,
        "event",
        serialized,
      ],
      ["EXPIRE", this.streamKey, String(MESH_STATE_TTL_SECONDS)],
      ["PUBLISH", this.channelKey, serialized],
    ]);
    return typeof streamId === "string" ? streamId : null;
  }
}

export function resolveMeshRedisUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = (env.KEY_MESH_REDIS_URL || env.REDIS_URL || "").trim();
  return raw && parseRedisUrl(raw) ? raw : null;
}
