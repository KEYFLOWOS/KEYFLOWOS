import type http from "node:http";
import { StreamEvent, StreamLevel, StreamOrigin } from "./types";

export interface StreamFilter {
  sourceId?: string;
  origin?: StreamOrigin;
  level?: StreamLevel;
  q?: string;
}

interface SseClient {
  id: number;
  res: http.ServerResponse;
  filter: StreamFilter;
  queue: StreamEvent[];
  draining: boolean;
  droppedFromSeq?: number;
  droppedToSeq?: number;
}

const DEFAULT_MAX_QUEUE = 500;
const HEARTBEAT_MS = 15_000;

export function matchesFilter(event: StreamEvent, filter: StreamFilter): boolean {
  if (filter.sourceId && event.sourceId !== filter.sourceId) return false;
  if (filter.origin && event.origin !== filter.origin) return false;
  if (filter.level && event.level !== filter.level) return false;
  if (filter.q) {
    const q = filter.q.toLowerCase();
    const hay = `${event.summary} ${event.sourceId} ${event.tags.join(" ")}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

export class FanoutBus {
  private readonly clients = new Map<number, SseClient>();
  private readonly maxQueueSize: number;
  private nextClientId = 1;
  private heartbeatTimer: NodeJS.Timeout | undefined;

  constructor(maxQueueSize = DEFAULT_MAX_QUEUE) {
    this.maxQueueSize = maxQueueSize;
    this.heartbeatTimer = setInterval(() => {
      for (const client of this.clients.values()) {
        if (!client.res.writableEnded) {
          client.res.write(": ping\n\n");
        }
      }
    }, HEARTBEAT_MS);
    this.heartbeatTimer.unref();
  }

  getClientCount(): number {
    return this.clients.size;
  }

  subscribe(
    res: http.ServerResponse,
    filter: StreamFilter,
    replayEvents: StreamEvent[],
  ): () => void {
    const id = this.nextClientId++;
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.write(": connected\n\n");

    const client: SseClient = {
      id,
      res,
      filter,
      queue: [],
      draining: false,
    };
    this.clients.set(id, client);

    for (const evt of replayEvents) {
      if (matchesFilter(evt, filter)) {
        this.enqueue(client, evt);
      }
    }

    const cleanup = (): void => {
      this.clients.delete(id);
    };
    res.on("close", cleanup);
    res.on("error", cleanup);
    return cleanup;
  }

  publish(events: StreamEvent[]): void {
    for (const evt of events) {
      for (const client of this.clients.values()) {
        if (matchesFilter(evt, client.filter)) {
          this.enqueue(client, evt);
        }
      }
    }
  }

  private enqueue(client: SseClient, evt: StreamEvent): void {
    if (client.res.writableEnded) {
      this.clients.delete(client.id);
      return;
    }
    if (client.queue.length >= this.maxQueueSize) {
      if (client.droppedFromSeq === undefined) {
        client.droppedFromSeq = evt.seq;
      }
      client.droppedToSeq = evt.seq;
      return;
    }
    client.queue.push(evt);
    if (!client.draining) {
      this.drain(client);
    }
  }

  private drain(client: SseClient): void {
    client.draining = true;
    while (client.queue.length > 0) {
      if (client.res.writableEnded) {
        this.clients.delete(client.id);
        client.draining = false;
        return;
      }
      if (
        client.droppedFromSeq !== undefined &&
        client.droppedToSeq !== undefined
      ) {
        const gapPayload = JSON.stringify({
          fromSeq: client.droppedFromSeq,
          toSeq: client.droppedToSeq,
          reason: "slow_client_backpressure",
        });
        client.droppedFromSeq = undefined;
        client.droppedToSeq = undefined;
        const okGap = client.res.write(`event: stream_gap\ndata: ${gapPayload}\n\n`);
        if (!okGap) {
          client.res.once("drain", () => this.drain(client));
          return;
        }
      }

      const evt = client.queue.shift();
      if (!evt) break;
      const chunk = `id: ${evt.seq}\nevent: stream_event\ndata: ${JSON.stringify(evt)}\n\n`;
      const ok = client.res.write(chunk);
      if (!ok) {
        client.res.once("drain", () => this.drain(client));
        return;
      }
    }
    client.draining = false;
  }

  close(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = undefined;
    }
    for (const client of this.clients.values()) {
      if (!client.res.writableEnded) {
        client.res.end();
      }
    }
    this.clients.clear();
  }
}
