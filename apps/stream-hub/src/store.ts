import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import {
  StreamEvent,
  StreamKind,
  StreamLevel,
  StreamOrigin,
  StreamQuery,
  StreamSource,
  StreamSourceInput,
  StreamSourceStatus,
} from "./types";
import { NormalizedEventInput } from "./normalizers";

export interface StreamStoreOptions {
  dataDir: string;
  maxEvents?: number;
  maxAgeMs?: number;
  forceAdapter?: "sqlite" | "jsonl";
}

export interface StreamStore {
  readonly adapter: "sqlite" | "jsonl";
  upsertSource(input: StreamSourceInput): StreamSource;
  listSources(nowMs?: number): StreamSource[];
  appendEvents(inputs: NormalizedEventInput[]): StreamEvent[];
  queryEvents(query: StreamQuery): StreamEvent[];
  getLastSeq(): number;
  prune(): number;
  close(): void;
}

const DEFAULT_MAX_EVENTS = 100_000;
const DEFAULT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const ONLINE_TTL_MS = 2 * 60 * 1000;
const IDLE_TTL_MS = 15 * 60 * 1000;

function computeEffectiveStatus(
  storedStatus: StreamSourceStatus,
  lastSeenMs: number,
  nowMs: number,
): StreamSourceStatus {
  if (storedStatus === "degraded") return "degraded";
  const age = Math.max(0, nowMs - lastSeenMs);
  if (age <= ONLINE_TTL_MS) return "online";
  if (age <= IDLE_TTL_MS) return "idle";
  return "offline";
}

function defaultNameForSource(id: string): string {
  const idx = id.indexOf(":");
  return idx >= 0 && idx < id.length - 1 ? id.slice(idx + 1) : id;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch (err) {
    process.stderr.write(
      `[stream-hub/store] JSON parse fallback: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    return fallback;
  }
}

export class SqliteStreamStore implements StreamStore {
  readonly adapter = "sqlite" as const;
  private readonly db: DatabaseSync;
  private readonly maxEvents: number;
  private readonly maxAgeMs: number;

  constructor(
    sqliteModule: { DatabaseSync: typeof DatabaseSync },
    dbPath: string,
    maxEvents = DEFAULT_MAX_EVENTS,
    maxAgeMs = DEFAULT_MAX_AGE_MS,
  ) {
    this.maxEvents = maxEvents;
    this.maxAgeMs = maxAgeMs;
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new sqliteModule.DatabaseSync(dbPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS sources (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        origin TEXT NOT NULL,
        kind TEXT NOT NULL,
        status TEXT NOT NULL,
        last_seen_ms INTEGER NOT NULL,
        event_count INTEGER NOT NULL DEFAULT 0,
        tags_json TEXT NOT NULL DEFAULT '[]',
        capabilities_json TEXT NOT NULL DEFAULT '{}',
        media_ref_json TEXT
      );

      CREATE TABLE IF NOT EXISTS events (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL,
        ts INTEGER NOT NULL,
        source_id TEXT NOT NULL,
        origin TEXT NOT NULL,
        kind TEXT NOT NULL,
        level TEXT NOT NULL,
        channel TEXT NOT NULL,
        summary TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        correlation_id TEXT,
        agent_meta_json TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_events_source_seq ON events(source_id, seq);
      CREATE INDEX IF NOT EXISTS idx_events_level_seq ON events(level, seq);
      CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts);

      CREATE VIRTUAL TABLE IF NOT EXISTS events_fts USING fts5(
        summary,
        source_id,
        tags_json,
        content='events',
        content_rowid='seq'
      );

      CREATE TRIGGER IF NOT EXISTS events_ai AFTER INSERT ON events BEGIN
        INSERT INTO events_fts(rowid, summary, source_id, tags_json)
        VALUES (new.seq, new.summary, new.source_id, new.tags_json);
      END;

      CREATE TRIGGER IF NOT EXISTS events_ad AFTER DELETE ON events BEGIN
        INSERT INTO events_fts(events_fts, rowid, summary, source_id, tags_json)
        VALUES ('delete', old.seq, old.summary, old.source_id, old.tags_json);
      END;
    `);
  }

  upsertSource(input: StreamSourceInput): StreamSource {
    const nowMs = Date.now();
    const existing = this.db
      .prepare("SELECT * FROM sources WHERE id = ?")
      .get(input.id);

    const name =
      input.name?.trim() ||
      (existing ? String(existing.name) : defaultNameForSource(input.id));
    const origin = (input.origin ??
      (existing ? String(existing.origin) : "local")) as StreamOrigin;
    const kind = (input.kind ??
      (existing ? String(existing.kind) : "log")) as StreamKind;
    const status = (input.status ?? "online") as StreamSourceStatus;
    const tags =
      input.tags ??
      (existing ? safeJsonParse<string[]>(String(existing.tags_json), []) : []);
    const capabilities =
      input.capabilities ??
      (existing
        ? safeJsonParse<Record<string, boolean>>(
            String(existing.capabilities_json),
            {},
          )
        : {});
    const mediaRef =
      input.mediaRef ??
      (existing && existing.media_ref_json
        ? safeJsonParse(String(existing.media_ref_json), undefined)
        : undefined);
    const eventCount = existing ? Number(existing.event_count) : 0;

    this.db
      .prepare(
        `INSERT INTO sources (id, name, origin, kind, status, last_seen_ms, event_count, tags_json, capabilities_json, media_ref_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           origin = excluded.origin,
           kind = excluded.kind,
           status = excluded.status,
           last_seen_ms = excluded.last_seen_ms,
           tags_json = excluded.tags_json,
           capabilities_json = excluded.capabilities_json,
           media_ref_json = excluded.media_ref_json`,
      )
      .run(
        input.id,
        name,
        origin,
        kind,
        status,
        nowMs,
        eventCount,
        JSON.stringify(tags),
        JSON.stringify(capabilities),
        mediaRef ? JSON.stringify(mediaRef) : null,
      );

    return {
      id: input.id,
      name,
      origin,
      kind,
      status: computeEffectiveStatus(status, nowMs, nowMs),
      lastSeenAt: new Date(nowMs).toISOString(),
      eventCount,
      tags,
      capabilities,
      mediaRef,
    };
  }

  listSources(nowMs = Date.now()): StreamSource[] {
    const rows = this.db
      .prepare("SELECT * FROM sources ORDER BY last_seen_ms DESC")
      .all();
    return rows.map((row) => {
      const lastSeenMs = Number(row.last_seen_ms);
      const storedStatus = String(row.status) as StreamSourceStatus;
      return {
        id: String(row.id),
        name: String(row.name),
        origin: String(row.origin) as StreamOrigin,
        kind: String(row.kind) as StreamKind,
        status: computeEffectiveStatus(storedStatus, lastSeenMs, nowMs),
        lastSeenAt: new Date(lastSeenMs).toISOString(),
        eventCount: Number(row.event_count),
        tags: safeJsonParse<string[]>(String(row.tags_json), []),
        capabilities: safeJsonParse(String(row.capabilities_json), {}),
        mediaRef: row.media_ref_json
          ? safeJsonParse(String(row.media_ref_json), undefined)
          : undefined,
      };
    });
  }

  appendEvents(inputs: NormalizedEventInput[]): StreamEvent[] {
    const inserted: StreamEvent[] = [];
    const insertEvent = this.db.prepare(
      `INSERT INTO events (id, ts, source_id, origin, kind, level, channel, summary, payload_json, tags_json, correlation_id, agent_meta_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const touchSource = this.db.prepare(
      `INSERT INTO sources (id, name, origin, kind, status, last_seen_ms, event_count, tags_json, capabilities_json, media_ref_json)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, '{}', NULL)
       ON CONFLICT(id) DO UPDATE SET
         last_seen_ms = MAX(sources.last_seen_ms, excluded.last_seen_ms),
         status = CASE WHEN excluded.status = 'degraded' THEN 'degraded' ELSE 'online' END,
         event_count = sources.event_count + 1`,
    );

    this.db.exec("BEGIN");
    try {
      for (const item of inputs) {
        const id = item.id ?? crypto.randomUUID();
        const res = insertEvent.run(
          id,
          item.ts,
          item.sourceId,
          item.origin,
          item.kind,
          item.level,
          item.channel,
          item.summary,
          JSON.stringify(item.payload),
          JSON.stringify(item.tags),
          item.correlationId ?? null,
          item.agentMeta ? JSON.stringify(item.agentMeta) : null,
        );
        const seq = Number(res.lastInsertRowid);
        const sourceStatus: StreamSourceStatus =
          item.level === "error" || item.level === "fatal" ? "degraded" : "online";
        touchSource.run(
          item.sourceId,
          defaultNameForSource(item.sourceId),
          item.origin,
          item.kind,
          sourceStatus,
          item.ts,
          JSON.stringify(item.tags),
        );
        inserted.push({
          seq,
          id,
          ts: item.ts,
          sourceId: item.sourceId,
          origin: item.origin,
          kind: item.kind,
          level: item.level,
          channel: item.channel,
          summary: item.summary,
          payload: item.payload,
          tags: item.tags,
          correlationId: item.correlationId,
          agentMeta: item.agentMeta,
        });
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
    return inserted;
  }

  queryEvents(query: StreamQuery): StreamEvent[] {
    const limit = Math.min(Math.max(Number(query.limit ?? 100), 1), 500);
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (query.sourceId) {
      clauses.push("e.source_id = ?");
      params.push(query.sourceId);
    }
    if (query.origin) {
      clauses.push("e.origin = ?");
      params.push(query.origin);
    }
    if (query.level) {
      clauses.push("e.level = ?");
      params.push(query.level);
    }
    if (typeof query.afterSeq === "number" && Number.isFinite(query.afterSeq)) {
      clauses.push("e.seq > ?");
      params.push(query.afterSeq);
    }

    const q = query.q?.trim();
    let sql: string;
    if (q) {
      const ftsQuery = q
        .replace(/["'*]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 0)
        .map((w) => `"${w}"*`)
        .join(" AND ");
      if (ftsQuery) {
        clauses.push("events_fts MATCH ?");
        params.push(ftsQuery);
        sql = `SELECT e.* FROM events_fts f JOIN events e ON e.seq = f.rowid`;
      } else {
        sql = `SELECT e.* FROM events e`;
      }
    } else {
      sql = `SELECT e.* FROM events e`;
    }

    if (clauses.length > 0) {
      sql += ` WHERE ${clauses.join(" AND ")}`;
    }
    const order =
      typeof query.afterSeq === "number" ? "ORDER BY e.seq ASC" : "ORDER BY e.seq DESC";
    sql += ` ${order} LIMIT ?`;
    params.push(limit);

    const rows = this.db.prepare(sql).all(...params);
    const events = rows.map((row) => ({
      seq: Number(row.seq),
      id: String(row.id),
      ts: Number(row.ts),
      sourceId: String(row.source_id),
      origin: String(row.origin) as StreamOrigin,
      kind: String(row.kind) as StreamKind,
      level: String(row.level) as StreamLevel,
      channel: String(row.channel),
      summary: String(row.summary),
      payload: safeJsonParse<Record<string, unknown>>(String(row.payload_json), {}),
      tags: safeJsonParse<string[]>(String(row.tags_json), []),
      correlationId: row.correlation_id ? String(row.correlation_id) : undefined,
      agentMeta: row.agent_meta_json
        ? safeJsonParse(String(row.agent_meta_json), undefined)
        : undefined,
    }));

    return typeof query.afterSeq === "number" ? events : events.reverse();
  }

  getLastSeq(): number {
    const row = this.db.prepare("SELECT MAX(seq) AS max_seq FROM events").get();
    return row && row.max_seq !== null && row.max_seq !== undefined
      ? Number(row.max_seq)
      : 0;
  }

  prune(): number {
    let removed = 0;
    const cutoffTs = Date.now() - this.maxAgeMs;
    const byAge = this.db
      .prepare("DELETE FROM events WHERE ts < ?")
      .run(cutoffTs);
    removed += Number(byAge.changes);

    const countRow = this.db.prepare("SELECT COUNT(*) AS cnt FROM events").get();
    const total = countRow ? Number(countRow.cnt) : 0;
    if (total > this.maxEvents) {
      const excess = total - this.maxEvents;
      const byCount = this.db
        .prepare(
          "DELETE FROM events WHERE seq IN (SELECT seq FROM events ORDER BY seq ASC LIMIT ?)",
        )
        .run(excess);
      removed += Number(byCount.changes);
    }
    return removed;
  }

  close(): void {
    try {
      this.db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } catch (err) {
      process.stderr.write(
        `[stream-hub/store] wal_checkpoint warning on close: ${err instanceof Error ? err.message : String(err)}\n`,
      );
    }
    this.db.close();
  }
}

export class JsonlRingStore implements StreamStore {
  readonly adapter = "jsonl" as const;
  private readonly eventsFile: string;
  private readonly maxEvents: number;
  private readonly maxAgeMs: number;
  private events: StreamEvent[] = [];
  private sources = new Map<string, { source: StreamSource; lastSeenMs: number }>();
  private lastSeq = 0;

  constructor(
    dataDir: string,
    maxEvents = DEFAULT_MAX_EVENTS,
    maxAgeMs = DEFAULT_MAX_AGE_MS,
  ) {
    this.maxEvents = maxEvents;
    this.maxAgeMs = maxAgeMs;
    fs.mkdirSync(dataDir, { recursive: true });
    this.eventsFile = path.join(dataDir, "stream-events.jsonl");
    this.hydrate();
  }

  private hydrate(): void {
    if (!fs.existsSync(this.eventsFile)) return;
    const lines = fs
      .readFileSync(this.eventsFile, "utf8")
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0);
    for (const line of lines) {
      const evt = safeJsonParse<StreamEvent | null>(line, null);
      if (!evt || typeof evt.seq !== "number") continue;
      this.events.push(evt);
      if (evt.seq > this.lastSeq) this.lastSeq = evt.seq;
      this.touchSourceFromEvent(evt);
    }
    if (this.events.length > this.maxEvents) {
      this.events = this.events.slice(-this.maxEvents);
    }
  }

  private touchSourceFromEvent(evt: StreamEvent): void {
    const existing = this.sources.get(evt.sourceId);
    const status: StreamSourceStatus =
      evt.level === "error" || evt.level === "fatal" ? "degraded" : "online";
    if (existing) {
      existing.lastSeenMs = Math.max(existing.lastSeenMs, evt.ts);
      existing.source.lastSeenAt = new Date(existing.lastSeenMs).toISOString();
      existing.source.eventCount += 1;
      existing.source.status = status;
    } else {
      this.sources.set(evt.sourceId, {
        lastSeenMs: evt.ts,
        source: {
          id: evt.sourceId,
          name: defaultNameForSource(evt.sourceId),
          origin: evt.origin,
          kind: evt.kind,
          status,
          lastSeenAt: new Date(evt.ts).toISOString(),
          eventCount: 1,
          tags: evt.tags,
          capabilities: {},
        },
      });
    }
  }

  upsertSource(input: StreamSourceInput): StreamSource {
    const nowMs = Date.now();
    const existing = this.sources.get(input.id);
    const next: StreamSource = {
      id: input.id,
      name: input.name?.trim() || existing?.source.name || defaultNameForSource(input.id),
      origin: input.origin ?? existing?.source.origin ?? "local",
      kind: input.kind ?? existing?.source.kind ?? "log",
      status: input.status ?? "online",
      lastSeenAt: new Date(nowMs).toISOString(),
      eventCount: existing?.source.eventCount ?? 0,
      tags: input.tags ?? existing?.source.tags ?? [],
      capabilities: input.capabilities ?? existing?.source.capabilities ?? {},
      mediaRef: input.mediaRef ?? existing?.source.mediaRef,
    };
    this.sources.set(input.id, { source: next, lastSeenMs: nowMs });
    return { ...next };
  }

  listSources(nowMs = Date.now()): StreamSource[] {
    return Array.from(this.sources.values())
      .sort((a, b) => b.lastSeenMs - a.lastSeenMs)
      .map(({ source, lastSeenMs }) => ({
        ...source,
        status: computeEffectiveStatus(source.status, lastSeenMs, nowMs),
      }));
  }

  appendEvents(inputs: NormalizedEventInput[]): StreamEvent[] {
    const created: StreamEvent[] = [];
    const lines: string[] = [];
    for (const item of inputs) {
      this.lastSeq += 1;
      const evt: StreamEvent = {
        seq: this.lastSeq,
        id: item.id ?? crypto.randomUUID(),
        ts: item.ts,
        sourceId: item.sourceId,
        origin: item.origin,
        kind: item.kind,
        level: item.level,
        channel: item.channel,
        summary: item.summary,
        payload: item.payload,
        tags: item.tags,
        correlationId: item.correlationId,
        agentMeta: item.agentMeta,
      };
      this.events.push(evt);
      this.touchSourceFromEvent(evt);
      created.push(evt);
      lines.push(JSON.stringify(evt));
    }
    fs.appendFileSync(this.eventsFile, `${lines.join("\n")}\n`, "utf8");
    return created;
  }

  queryEvents(query: StreamQuery): StreamEvent[] {
    const limit = Math.min(Math.max(Number(query.limit ?? 100), 1), 500);
    const qLower = query.q?.trim().toLowerCase() ?? "";
    const filtered = this.events.filter((e) => {
      if (query.sourceId && e.sourceId !== query.sourceId) return false;
      if (query.origin && e.origin !== query.origin) return false;
      if (query.level && e.level !== query.level) return false;
      if (typeof query.afterSeq === "number" && e.seq <= query.afterSeq) return false;
      if (qLower) {
        const hay = `${e.summary} ${e.sourceId} ${e.tags.join(" ")}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
    return typeof query.afterSeq === "number"
      ? filtered.slice(0, limit)
      : filtered.slice(-limit);
  }

  getLastSeq(): number {
    return this.lastSeq;
  }

  prune(): number {
    const before = this.events.length;
    const cutoffTs = Date.now() - this.maxAgeMs;
    this.events = this.events.filter((e) => e.ts >= cutoffTs);
    if (this.events.length > this.maxEvents) {
      this.events = this.events.slice(-this.maxEvents);
    }
    const removed = before - this.events.length;
    if (removed > 0) {
      const content =
        this.events.length > 0
          ? `${this.events.map((e) => JSON.stringify(e)).join("\n")}\n`
          : "";
      fs.writeFileSync(this.eventsFile, content, "utf8");
    }
    return removed;
  }

  close(): void {
    // No open file handles to close.
  }
}

export async function createStreamStore(
  options: StreamStoreOptions,
): Promise<StreamStore> {
  const maxEvents = options.maxEvents ?? DEFAULT_MAX_EVENTS;
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_AGE_MS;

  if (options.forceAdapter === "jsonl") {
    return new JsonlRingStore(options.dataDir, maxEvents, maxAgeMs);
  }

  try {
    const sqliteModule = (await import("node:sqlite")) as {
      DatabaseSync: typeof DatabaseSync;
    };
    const dbPath = path.join(options.dataDir, "stream-hub.db");
    return new SqliteStreamStore(sqliteModule, dbPath, maxEvents, maxAgeMs);
  } catch (err) {
    process.stderr.write(
      `[stream-hub/store] node:sqlite unavailable, falling back to JSONL ring store: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    return new JsonlRingStore(options.dataDir, maxEvents, maxAgeMs);
  }
}
