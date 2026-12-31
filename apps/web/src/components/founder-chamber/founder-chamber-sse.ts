import type { OrganismPulseEvent } from "@/lib/founder-chamber/evolution-engine";

export interface FounderSseCallbacks {
  onHello: (recentPulses: OrganismPulseEvent[]) => void;
  onPulse: (pulse: OrganismPulseEvent) => void;
  onDisconnect: () => void;
}

/**
 * Streams Founder Chamber SSE via authenticated `fetch()` using the
 * `x-founder-session` header (never URL query parameters or credential cookies).
 * Returns an abort/cleanup function.
 */
export function subscribeFounderChamberStream(
  headers: HeadersInit,
  callbacks: FounderSseCallbacks,
): () => void {
  let active = true;
  const controller = new AbortController();

  const dispatchFrame = (rawFrame: string) => {
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of rawFrame.split(/\r?\n/)) {
      if (line.startsWith("event:")) eventName = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    const payload = dataLines.join("\n");
    if (!payload) return;
    if (eventName === "hello") {
      try {
        const data = JSON.parse(payload) as { recentPulses?: OrganismPulseEvent[] };
        callbacks.onHello(Array.isArray(data.recentPulses) ? data.recentPulses : []);
      } catch {
        callbacks.onHello([]);
      }
    } else if (eventName === "pulse") {
      try {
        callbacks.onPulse(JSON.parse(payload) as OrganismPulseEvent);
      } catch {
        // Ignore malformed pulse frame
      }
    }
  };

  void (async () => {
    try {
      const res = await fetch("/api/founder-chamber/stream", {
        headers: { ...headers, Accept: "text/event-stream" },
        cache: "no-store",
        signal: controller.signal,
      });
      if (!active || !res.ok || !res.body) {
        if (active) callbacks.onDisconnect();
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (active) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";
        for (const frame of frames) {
          if (frame.trim()) dispatchFrame(frame);
        }
      }
    } catch {
      // Stream aborted or disconnected
    } finally {
      if (active) callbacks.onDisconnect();
    }
  })();

  return () => {
    active = false;
    controller.abort();
    callbacks.onDisconnect();
  };
}
