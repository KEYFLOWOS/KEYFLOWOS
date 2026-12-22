import { vi } from "vitest";

type MessageListener = (event: MessageEvent) => void;

/**
 * Shared in-memory BroadcastChannel test double for FU-PRODUCT-FORM-LEAVE-WHILE-SAVING
 * (RND-PRODUCT-FORM-LEAVE-WHILE-SAVING §5.1 test 6 & test 7b).
 *
 * Delivers each posted message asynchronously via a microtask to every other open endpoint
 * on the same channel name, skipping the sender, delivering a structured clone to both
 * `onmessage` and `'message'` listeners, and honouring `close()`.
 */
export interface BroadcastChannelHarness {
  /** All endpoints created since install (useful for ending a simulated document). */
  endpoints: InMemoryBroadcastChannel[];
  /** Open a raw endpoint on the same registry without loading app code. */
  openRaw(name: string): InMemoryBroadcastChannel;
  /** Close all endpoints opened in this test and restore globals. */
  cleanup(): void;
}

export class InMemoryBroadcastChannel {
  readonly name: string;
  onmessage: ((this: BroadcastChannel, ev: MessageEvent) => unknown) | null = null;
  onmessageerror: ((this: BroadcastChannel, ev: MessageEvent) => unknown) | null = null;
  private closed = false;
  private readonly listeners = new Set<MessageListener>();
  private readonly registry: Map<string, Set<InMemoryBroadcastChannel>>;

  constructor(name: string, registry: Map<string, Set<InMemoryBroadcastChannel>>, all: InMemoryBroadcastChannel[]) {
    this.name = name;
    this.registry = registry;
    let bucket = registry.get(name);
    if (!bucket) {
      bucket = new Set();
      registry.set(name, bucket);
    }
    bucket.add(this);
    all.push(this);
  }

  get isClosed(): boolean {
    return this.closed;
  }

  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    if (type !== "message") return;
    if (typeof listener === "function") {
      this.listeners.add(listener as MessageListener);
    } else if (listener && typeof listener.handleEvent === "function") {
      this.listeners.add((ev) => listener.handleEvent(ev));
    }
  }

  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    if (type !== "message" || typeof listener !== "function") return;
    this.listeners.delete(listener as MessageListener);
  }

  dispatchEvent(event: Event): boolean {
    if (this.closed || event.type !== "message") return false;
    const msg = event as MessageEvent;
    if (typeof this.onmessage === "function") {
      this.onmessage.call(this as unknown as BroadcastChannel, msg);
    }
    for (const listener of [...this.listeners]) {
      listener(msg);
    }
    return true;
  }

  postMessage(message: unknown): void {
    if (this.closed) return;
    const cloned = structuredClone(message);
    const peers = [...(this.registry.get(this.name) ?? [])];
    queueMicrotask(() => {
      if (this.closed) return;
      for (const peer of peers) {
        if (peer === this || peer.closed) continue;
        const payload = structuredClone(cloned);
        const event = { type: "message", data: payload } as MessageEvent;
        if (typeof peer.onmessage === "function") {
          peer.onmessage.call(peer as unknown as BroadcastChannel, event);
        }
        for (const listener of [...peer.listeners]) {
          if (peer.closed) break;
          listener(event);
        }
      }
    });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.registry.get(this.name)?.delete(this);
    this.listeners.clear();
    this.onmessage = null;
  }
}

export function installInMemoryBroadcastChannel(): BroadcastChannelHarness {
  const registry = new Map<string, Set<InMemoryBroadcastChannel>>();
  const endpoints: InMemoryBroadcastChannel[] = [];

  class BoundBroadcastChannel extends InMemoryBroadcastChannel {
    constructor(name: string) {
      super(name, registry, endpoints);
    }
  }

  vi.stubGlobal("BroadcastChannel", BoundBroadcastChannel);

  return {
    endpoints,
    openRaw(name: string) {
      return new InMemoryBroadcastChannel(name, registry, endpoints);
    },
    cleanup() {
      for (const ep of [...endpoints]) {
        ep.close();
      }
      endpoints.length = 0;
      registry.clear();
      vi.unstubAllGlobals();
    },
  };
}
