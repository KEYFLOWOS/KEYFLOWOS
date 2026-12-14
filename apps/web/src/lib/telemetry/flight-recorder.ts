/**
 * KEYFLOWOS Client Flight Recorder & Implicit Signal Collector.
 *
 * Maintains a zero-overhead 60-second in-memory ring buffer of sanitized
 * navigation, API, interaction, runtime-error, and KEY AI breadcrumbs.
 * Automatically detects high-signal UX friction (rage clicks, dead clicks,
 * route thrash, 5xx, slow APIs) and batches semantic events to
 * `POST /analytics/businesses/:businessId/events/batch`.
 */

export type BreadcrumbKind = "route" | "api" | "click" | "error" | "ai" | "friction";

export interface ClientBreadcrumb {
  kind: BreadcrumbKind;
  timestamp: string;
  tsMs: number;
  label: string;
  route?: string;
  status?: number;
  durationMs?: number;
  correlationId?: string;
  meta?: Record<string, unknown>;
}

export interface QueuedProductEvent {
  eventName: string;
  sessionId?: string;
  module?: string;
  entityType?: string;
  entityId?: string;
  properties?: Record<string, unknown>;
}

export interface LastAiTurnContext {
  sessionId?: string;
  messageId?: string;
  query?: string;
  actualResponse?: string;
  variantKey?: string;
  recordedAt: number;
}

export interface FlightRecorderSnapshot {
  capturedAt: string;
  route: string;
  module: string;
  sessionId: string;
  latestCorrelationId?: string;
  latestAiTurn?: LastAiTurnContext;
  viewport?: { width: number; height: number };
  breadcrumbs: Array<Omit<ClientBreadcrumb, "tsMs">>;
}

const RING_WINDOW_MS = 60_000;
const MAX_BREADCRUMBS = 80;
const MAX_QUEUE_SIZE = 100;
const SLOW_API_MS = 1_200;
const RAGE_CLICK_WINDOW_MS = 1_000;
const RAGE_CLICK_THRESHOLD = 3;
const ROUTE_THRASH_WINDOW_MS = 5_000;

export function sanitizeClientText(input: string, maxLen = 280): string {
  return input
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[JWT_REDACTED]")
    .replace(/\b(?:sk|pk|rk)_[A-Za-z0-9_-]{16,}\b/g, "[KEY_REDACTED]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[EMAIL]")
    .replace(/\b(?:\d[ -]*?){13,19}\b/g, "[NUMBER_REDACTED]")
    .slice(0, maxLen);
}

export function normalizeClientRoute(rawPath: string): string {
  const withoutQuery = rawPath.split("?")[0].split("#")[0].trim() || "/";
  return withoutQuery
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "/:uuid")
    .replace(/\/c[a-z0-9]{20,30}/gi, "/:id")
    .replace(/\/\d{3,}/g, "/:num");
}

export function deriveModuleFromRoute(route: string): string {
  const segments = normalizeClientRoute(route).split("/").filter(Boolean);
  if (segments[0] === "app" && segments[1]) return segments[1];
  if (segments[0] === "admin" && segments[1]) return `admin:${segments[1]}`;
  return segments[0] ?? "app";
}

let fallbackSessionSeq = 0;

function generateSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `sess_${hex}`;
  }
  fallbackSessionSeq += 1;
  return `sess_${Date.now().toString(36)}_${fallbackSessionSeq.toString(36)}`;
}

const ANALYTICS_TELEMETRY_PATH_RE = /\/analytics\/businesses\//;

export class FlightRecorderStore {
  private breadcrumbs: ClientBreadcrumb[] = [];
  private eventQueue: QueuedProductEvent[] = [];
  private routeHistory: Array<{ route: string; tsMs: number }> = [];
  private recentClicks = new Map<string, number[]>();
  private lastActivityTsMs = 0;
  private latestCorrelationId: string | undefined;
  private latestAiTurn: LastAiTurnContext | undefined;
  private currentRoute = "/";
  private sessionId: string | null = null;

  getSessionId(): string {
    if (!this.sessionId) {
      this.sessionId = generateSessionId();
    }
    return this.sessionId;
  }

  private pruneRing(nowMs: number): void {
    const cutoff = nowMs - RING_WINDOW_MS;
    while (this.breadcrumbs.length > 0 && this.breadcrumbs[0].tsMs < cutoff) {
      this.breadcrumbs.shift();
    }
    if (this.breadcrumbs.length > MAX_BREADCRUMBS) {
      this.breadcrumbs.splice(0, this.breadcrumbs.length - MAX_BREADCRUMBS);
    }
  }

  private pushBreadcrumb(entry: Omit<ClientBreadcrumb, "timestamp" | "tsMs">, nowMs = Date.now()): void {
    this.pruneRing(nowMs);
    this.breadcrumbs.push({
      ...entry,
      label: sanitizeClientText(entry.label, 240),
      timestamp: new Date(nowMs).toISOString(),
      tsMs: nowMs,
    });
    if (entry.kind === "route" || entry.kind === "api") {
      this.lastActivityTsMs = nowMs;
    }
  }

  enqueueEvent(event: QueuedProductEvent): void {
    if (this.eventQueue.length >= MAX_QUEUE_SIZE) {
      this.eventQueue.shift();
    }
    this.eventQueue.push({
      ...event,
      sessionId: event.sessionId ?? this.getSessionId(),
      module: event.module ?? deriveModuleFromRoute(this.currentRoute),
    });
  }

  drainEventQueue(): QueuedProductEvent[] {
    if (this.eventQueue.length === 0) return [];
    const batch = this.eventQueue.slice();
    this.eventQueue.length = 0;
    return batch;
  }

  peekEventQueueLength(): number {
    return this.eventQueue.length;
  }

  recordRouteChange(rawRoute: string, nowMs = Date.now()): { thrashDetected: boolean } {
    const route = normalizeClientRoute(rawRoute);
    if (route === this.currentRoute && this.routeHistory.length > 0) {
      return { thrashDetected: false };
    }
    this.currentRoute = route;
    this.pushBreadcrumb({ kind: "route", label: `Navigated to ${route}`, route }, nowMs);

    this.routeHistory.push({ route, tsMs: nowMs });
    if (this.routeHistory.length > 8) this.routeHistory.shift();

    // Detect A -> B -> A thrash within 5 seconds
    let thrashDetected = false;
    if (this.routeHistory.length >= 3) {
      const a = this.routeHistory[this.routeHistory.length - 3];
      const b = this.routeHistory[this.routeHistory.length - 2];
      const c = this.routeHistory[this.routeHistory.length - 1];
      if (a.route === c.route && a.route !== b.route && c.tsMs - a.tsMs <= ROUTE_THRASH_WINDOW_MS) {
        thrashDetected = true;
        this.pushBreadcrumb(
          {
            kind: "friction",
            label: `Route thrash: ${a.route} -> ${b.route} -> ${c.route}`,
            route: c.route,
          },
          nowMs,
        );
        this.enqueueEvent({
          eventName: "friction.route_thrash",
          module: deriveModuleFromRoute(c.route),
          properties: {
            route: c.route,
            bouncedFrom: b.route,
            durationMs: c.tsMs - a.tsMs,
            signature: `route_thrash:${a.route}:${b.route}`,
          },
        });
      }
    }

    return { thrashDetected };
  }

  recordApiCall(
    input: {
      method: string;
      path: string;
      status: number;
      durationMs: number;
      correlationId?: string;
      error?: string;
    },
    nowMs = Date.now(),
  ): void {
    // Prevent telemetry recursion on analytics/friction endpoints
    if (ANALYTICS_TELEMETRY_PATH_RE.test(input.path)) return;

    const cleanPath = normalizeClientRoute(input.path);
    if (input.correlationId) {
      this.latestCorrelationId = input.correlationId;
    }

    this.pushBreadcrumb(
      {
        kind: "api",
        label: `${input.method.toUpperCase()} ${cleanPath} -> ${input.status}`,
        route: cleanPath,
        status: input.status,
        durationMs: Math.round(input.durationMs),
        correlationId: input.correlationId,
      },
      nowMs,
    );

    if (input.status >= 500) {
      this.enqueueEvent({
        eventName: "api.error_5xx",
        module: deriveModuleFromRoute(this.currentRoute),
        properties: {
          route: this.currentRoute,
          path: cleanPath,
          method: input.method.toUpperCase(),
          status: input.status,
          durationMs: Math.round(input.durationMs),
          correlationId: input.correlationId,
          signature: `${input.method.toUpperCase()}:${cleanPath}:${input.status}`,
        },
      });
    } else if (input.durationMs >= SLOW_API_MS) {
      this.enqueueEvent({
        eventName: "api.slow",
        module: deriveModuleFromRoute(this.currentRoute),
        properties: {
          route: this.currentRoute,
          path: cleanPath,
          method: input.method.toUpperCase(),
          status: input.status,
          durationMs: Math.round(input.durationMs),
          correlationId: input.correlationId,
          signature: `slow:${input.method.toUpperCase()}:${cleanPath}`,
        },
      });
    }
  }

  recordClick(
    targetSignature: string,
    nowMs = Date.now(),
  ): { rageClick: boolean; clickTsMs: number } {
    const cleanTarget = sanitizeClientText(targetSignature || "unknown_target", 120);
    this.pushBreadcrumb(
      {
        kind: "click",
        label: `Clicked ${cleanTarget}`,
        route: this.currentRoute,
      },
      nowMs,
    );

    const existing = (this.recentClicks.get(cleanTarget) ?? []).filter(
      (t) => nowMs - t <= RAGE_CLICK_WINDOW_MS,
    );
    existing.push(nowMs);
    this.recentClicks.set(cleanTarget, existing);

    let rageClick = false;
    if (existing.length === RAGE_CLICK_THRESHOLD) {
      rageClick = true;
      this.pushBreadcrumb(
        {
          kind: "friction",
          label: `Rage click on ${cleanTarget}`,
          route: this.currentRoute,
        },
        nowMs,
      );
      this.enqueueEvent({
        eventName: "friction.rage_click",
        module: deriveModuleFromRoute(this.currentRoute),
        properties: {
          route: this.currentRoute,
          target: cleanTarget,
          clickCount: existing.length,
          signature: `rage_click:${cleanTarget}`,
        },
      });
    }

    return { rageClick, clickTsMs: nowMs };
  }

  recordDeadClickIfInactive(
    targetSignature: string,
    clickTsMs: number,
    domMutatedSinceClick: boolean,
    nowMs = Date.now(),
  ): boolean {
    if (domMutatedSinceClick || this.lastActivityTsMs >= clickTsMs) {
      return false;
    }
    const cleanTarget = sanitizeClientText(targetSignature || "unknown_target", 120);
    this.pushBreadcrumb(
      {
        kind: "friction",
        label: `Dead click on ${cleanTarget}`,
        route: this.currentRoute,
      },
      nowMs,
    );
    this.enqueueEvent({
      eventName: "friction.dead_click",
      module: deriveModuleFromRoute(this.currentRoute),
      properties: {
        route: this.currentRoute,
        target: cleanTarget,
        signature: `dead_click:${cleanTarget}`,
      },
    });
    return true;
  }

  recordRuntimeError(message: string, source?: string, nowMs = Date.now()): void {
    const cleanMsg = sanitizeClientText(message, 220);
    this.pushBreadcrumb(
      {
        kind: "error",
        label: `Error: ${cleanMsg}`,
        route: this.currentRoute,
        meta: source ? { source } : undefined,
      },
      nowMs,
    );
    this.enqueueEvent({
      eventName: "runtime.error",
      module: deriveModuleFromRoute(this.currentRoute),
      properties: {
        route: this.currentRoute,
        source: source ?? "window",
        signature: cleanMsg.slice(0, 120),
      },
    });
  }

  recordAiTurn(turn: Omit<LastAiTurnContext, "recordedAt">, nowMs = Date.now()): void {
    this.latestAiTurn = {
      sessionId: turn.sessionId,
      messageId: turn.messageId,
      query: turn.query ? sanitizeClientText(turn.query, 400) : undefined,
      actualResponse: turn.actualResponse ? sanitizeClientText(turn.actualResponse, 600) : undefined,
      variantKey: turn.variantKey,
      recordedAt: nowMs,
    };
    this.pushBreadcrumb(
      {
        kind: "ai",
        label: `KEY response (${turn.variantKey ?? "default"})`,
        route: this.currentRoute,
        meta: { sessionId: turn.sessionId, messageId: turn.messageId },
      },
      nowMs,
    );
  }

  getSnapshot(nowMs = Date.now()): FlightRecorderSnapshot {
    this.pruneRing(nowMs);
    const viewport =
      typeof window !== "undefined"
        ? { width: window.innerWidth, height: window.innerHeight }
        : undefined;
    return {
      capturedAt: new Date(nowMs).toISOString(),
      route: this.currentRoute,
      module: deriveModuleFromRoute(this.currentRoute),
      sessionId: this.getSessionId(),
      latestCorrelationId: this.latestCorrelationId,
      latestAiTurn: this.latestAiTurn,
      viewport,
      breadcrumbs: this.breadcrumbs.map(({ tsMs: _ts, ...rest }) => rest),
    };
  }

  reset(): void {
    this.breadcrumbs = [];
    this.eventQueue = [];
    this.routeHistory = [];
    this.recentClicks.clear();
    this.lastActivityTsMs = 0;
    this.latestCorrelationId = undefined;
    this.latestAiTurn = undefined;
    this.currentRoute = "/";
  }
}

export const flightRecorder = new FlightRecorderStore();

export function openFrictionCaptureHud(prefill?: {
  category?: "bug" | "ux_friction" | "ai_wrong" | "perf" | "missing_workflow";
  note?: string;
}): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("kf:open-friction-capture", { detail: prefill ?? {} }));
}
