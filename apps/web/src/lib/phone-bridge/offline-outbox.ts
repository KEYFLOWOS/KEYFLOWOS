/**
 * Deterministic Local-First Offline Mutation Outbox.
 *
 * Stores mutations created during 0-bar signal (markets, basements, job sites)
 * with immutable `clientMutationId` idempotency keys and replays them in FIFO order
 * when connectivity returns or when battery drops critically low.
 *
 * Uses localStorage-backed persistence with an in-memory fallback so it runs cleanly
 * across phones, tablets, laptops, and headless test environments without schema migrations.
 */

export type OutboxMutationKind = "quick_sale" | "contact" | "expense" | "job_proof";

export interface OutboxMutation<TPayload = Record<string, unknown>> {
  readonly clientMutationId: string;
  readonly businessId: string;
  readonly kind: OutboxMutationKind;
  readonly payload: TPayload;
  readonly createdAt: string;
  readonly attempts: number;
  readonly lastError: string | null;
}

export interface FlushResult {
  readonly synced: number;
  readonly failed: number;
  readonly remaining: number;
}

const OUTBOX_STORAGE_KEY = "kf_phone_bridge_outbox_v1";

function createMutationId(kind: OutboxMutationKind): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${kind}_${crypto.randomUUID()}`;
  }
  return `${kind}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export class OfflineOutbox {
  private memoryQueue: OutboxMutation[] = [];
  private flushing = false;
  private readonly persist: boolean;

  constructor(persist = true) {
    this.persist = persist;
    this.memoryQueue = this.readFromStorage();
  }

  private readFromStorage(): OutboxMutation[] {
    if (!this.persist || typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(OUTBOX_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as OutboxMutation[]) : [];
    } catch (__nfErr) { console.warn(`[offline-outbox] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      return [];
    }
  }

  private writeToStorage(items: OutboxMutation[]): void {
    this.memoryQueue = items;
    if (!this.persist || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(items));
    } catch (__nfErr) { console.warn(`[offline-outbox] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      // Storage full or disabled; keep in-memory copy
    }
  }

  list(businessId?: string): OutboxMutation[] {
    const items = this.memoryQueue;
    return businessId ? items.filter((m) => m.businessId === businessId) : [...items];
  }

  enqueue<TPayload extends Record<string, unknown>>(input: {
    businessId: string;
    kind: OutboxMutationKind;
    payload: TPayload;
    clientMutationId?: string;
  }): OutboxMutation<TPayload> {
    const id = input.clientMutationId ?? createMutationId(input.kind);
    const existing = this.memoryQueue.find((m) => m.clientMutationId === id);
    if (existing) {
      return existing as OutboxMutation<TPayload>;
    }

    const entry: OutboxMutation<TPayload> = {
      clientMutationId: id,
      businessId: input.businessId,
      kind: input.kind,
      payload: input.payload,
      createdAt: new Date().toISOString(),
      attempts: 0,
      lastError: null,
    };
    this.writeToStorage([...this.memoryQueue, entry]);
    return entry;
  }

  remove(clientMutationId: string): void {
    this.writeToStorage(this.memoryQueue.filter((m) => m.clientMutationId !== clientMutationId));
  }

  clear(): void {
    this.writeToStorage([]);
  }

  /**
   * Replays queued mutations in FIFO order.
   * Each sender receives the immutable `clientMutationId` to forward as an Idempotency-Key header.
   * Failed items stay in the queue with incremented `attempts` and never vanish silently.
   */
  async flush(
    sender: (mutation: OutboxMutation) => Promise<{ ok: boolean; error?: string }>,
  ): Promise<FlushResult> {
    if (this.flushing) {
      return { synced: 0, failed: 0, remaining: this.memoryQueue.length };
    }
    this.flushing = true;
    let synced = 0;
    let failed = 0;

    try {
      const snapshot = [...this.memoryQueue];
      const nextQueue: OutboxMutation[] = [];

      for (const item of snapshot) {
        try {
          const result = await sender(item);
          if (result.ok) {
            synced += 1;
          } else {
            failed += 1;
            nextQueue.push({
              ...item,
              attempts: item.attempts + 1,
              lastError: result.error ?? "Sync refused",
            });
          }
        } catch (err) {
          failed += 1;
          nextQueue.push({
            ...item,
            attempts: item.attempts + 1,
            lastError: err instanceof Error ? err.message : "Network error",
          });
        }
      }

      this.writeToStorage(nextQueue);
      return { synced, failed, remaining: nextQueue.length };
    } finally {
      this.flushing = false;
    }
  }
}

export const defaultOfflineOutbox = new OfflineOutbox();
