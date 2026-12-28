import http from "node:http";
import {
  isStreamLevel,
  isStreamOrigin,
  isStreamSourceStatus,
  STREAM_HUB_MAX_BATCH_SIZE,
  STREAM_HUB_MAX_EVENT_BYTES,
  StreamHubHealth,
  StreamQuery,
  StreamSourceInput,
} from "./types";
import { AuthManager } from "./auth";
import { renderCockpitHtml } from "./cockpit-html";
import type { CloudPullWatcher } from "./connectors/cloud-pull-watcher";
import {
  ALLOWED_CONTROL_ACTIONS,
  isAllowedControlAction,
  runControlAction,
} from "./controls";
import { FanoutBus, StreamFilter } from "./fanout";
import {
  IngestValidationError,
  normalizeCloudEvent,
  normalizeNativeBatch,
  normalizeOtlpLogs,
  normalizeOtlpTraces,
} from "./normalizers";
import { StreamStore } from "./store";
import { probeLaptopVitals } from "./vitals";

const MAX_BODY_BYTES = STREAM_HUB_MAX_EVENT_BYTES * 8;

export interface StreamHubServerDeps {
  store: StreamStore;
  auth: AuthManager;
  fanout: FanoutBus;
  cloudPullWatcher?: CloudPullWatcher;
  startedAtMs?: number;
}

function sendJson(
  res: http.ServerResponse,
  statusCode: number,
  body: unknown,
): void {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload, "utf8"),
    "Cache-Control": "no-store",
  });
  res.end(payload);
}

async function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new IngestValidationError(
        `Request body exceeds limit of ${MAX_BODY_BYTES} bytes`,
        413,
      );
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) {
    throw new IngestValidationError("Empty request body", 400);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new IngestValidationError("Malformed JSON body", 400);
  }
}

function parseFilter(url: URL): StreamFilter {
  const sourceId = url.searchParams.get("sourceId")?.trim() || undefined;
  const rawOrigin = url.searchParams.get("origin")?.trim();
  const rawLevel = url.searchParams.get("level")?.trim();
  const q = url.searchParams.get("q")?.trim() || undefined;
  return {
    sourceId,
    origin: isStreamOrigin(rawOrigin) ? rawOrigin : undefined,
    level: isStreamLevel(rawLevel) ? rawLevel : undefined,
    q,
  };
}

function isAllowedCorsOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    return (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.endsWith(".ts.net")
    );
  } catch {
    return false;
  }
}

function applyCors(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): void {
  const origin = req.headers.origin;
  if (isAllowedCorsOrigin(origin) && origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-Stream-Hub-Token, Last-Event-ID",
    );
    res.setHeader("Vary", "Origin");
  }
}

function renderBrowserTelemetrySnippet(hubOrigin: string, token: string, appName: string): string {
  const safeOrigin = JSON.stringify(hubOrigin);
  const safeToken = JSON.stringify(token);
  const safeSource = JSON.stringify(`browser:${appName}`);
  return `(() => {
  if (window.__kfStreamHubLinked) return;
  window.__kfStreamHubLinked = true;
  const hub = ${safeOrigin};
  const tok = ${safeToken};
  const sourceId = ${safeSource};
  const send = (level, channel, summary, payload) => {
    try {
      fetch(hub + "/v1/events", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(tok ? { Authorization: "Bearer " + tok } : {}) },
        body: JSON.stringify({ sourceId, origin: "network", kind: "feed", level, channel, summary: String(summary).slice(0, 480), payload: { url: location.href, ...(payload || {}) }, tags: ["browser", location.hostname] }),
      }).catch(() => {});
    } catch {}
  };
  send("info", "browser.attach", "Browser tab linked: " + document.title, { title: document.title });
  window.addEventListener("error", (e) => send("error", "browser.error", e.message || "Window error", { file: e.filename, line: e.lineno }));
  window.addEventListener("unhandledrejection", (e) => send("error", "browser.rejection", String(e.reason || "Unhandled rejection"), {}));
  const origErr = console.error.bind(console);
  console.error = (...args) => { send("error", "console.error", args.map(String).join(" "), {}); return origErr(...args); };
})();`;
}

export function createStreamHubServer(deps: StreamHubServerDeps): http.Server {
  const startedAtMs = deps.startedAtMs ?? Date.now();
  const cockpitHtml = renderCockpitHtml();

  return http.createServer(async (req, res) => {
    const method = (req.method ?? "GET").toUpperCase();
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = url.pathname;
    applyCors(req, res);

    if (method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      if (method === "GET" && pathname === "/healthz") {
        const health: StreamHubHealth = {
          status: "ok",
          uptimeSec: Math.round((Date.now() - startedAtMs) / 1000),
          nodeVersion: process.version,
          storageAdapter: deps.store.adapter,
          activeClients: deps.fanout.getClientCount(),
          sourceCount: deps.store.listSources().length,
          lastSeq: deps.store.getLastSeq(),
          timestamp: new Date().toISOString(),
        };
        sendJson(res, 200, health);
        return;
      }

      if (method === "GET" && (pathname === "/" || pathname === "/index.html")) {
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        });
        res.end(cockpitHtml);
        return;
      }

      if (method === "GET" && pathname === "/v1/browser-snippet.js") {
        const auth = deps.auth.authorizeRead(req, url);
        if (!auth.ok) {
          sendJson(res, 401, { error: auth.reason });
          return;
        }
        const appName = (url.searchParams.get("app") || "tab").replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 48);
        const tok = url.searchParams.get("ingestToken") || "";
        const proto = req.headers["x-forwarded-proto"] === "https" ? "https" : "http";
        const hostHeader = req.headers.host || "127.0.0.1:4310";
        const snippet = renderBrowserTelemetrySnippet(`${proto}://${hostHeader}`, tok, appName);
        res.writeHead(200, {
          "Content-Type": "application/javascript; charset=utf-8",
          "Cache-Control": "no-store",
        });
        res.end(snippet);
        return;
      }

      if (method === "GET" && pathname === "/v1/vitals") {
        const auth = deps.auth.authorizeRead(req, url);
        if (!auth.ok) {
          sendJson(res, 401, { error: auth.reason });
          return;
        }
        const vitals = await probeLaptopVitals();
        sendJson(res, 200, vitals);
        return;
      }

      if (method === "GET" && pathname === "/v1/sources") {
        const auth = deps.auth.authorizeRead(req, url);
        if (!auth.ok) {
          sendJson(res, 401, { error: auth.reason });
          return;
        }
        sendJson(res, 200, { sources: deps.store.listSources() });
        return;
      }

      if (method === "POST" && pathname === "/v1/sources") {
        const body = (await readJsonBody(req)) as Record<string, unknown>;
        const id = typeof body.id === "string" ? body.id.trim().slice(0, 128) : "";
        if (!id) {
          throw new IngestValidationError("Source requires a non-empty id", 400);
        }
        const auth = deps.auth.authorizeIngest(req, url, [id]);
        if (!auth.ok) {
          sendJson(res, 403, { error: auth.reason });
          return;
        }
        const input: StreamSourceInput = {
          id,
          name: typeof body.name === "string" ? body.name.trim().slice(0, 128) : undefined,
          origin: isStreamOrigin(body.origin) ? body.origin : undefined,
          kind: undefined,
          status: isStreamSourceStatus(body.status) ? body.status : undefined,
          tags: Array.isArray(body.tags)
            ? body.tags.filter((t): t is string => typeof t === "string").slice(0, 24)
            : undefined,
          capabilities:
            body.capabilities && typeof body.capabilities === "object"
              ? (body.capabilities as StreamSourceInput["capabilities"])
              : undefined,
          mediaRef:
            body.mediaRef && typeof body.mediaRef === "object"
              ? (body.mediaRef as StreamSourceInput["mediaRef"])
              : undefined,
        };
        const source = deps.store.upsertSource(input);
        sendJson(res, 200, { source });
        return;
      }

      if (pathname === "/v1/tokens") {
        const auth = deps.auth.authorizeRead(req, url);
        if (!auth.ok) {
          sendJson(res, 401, { error: auth.reason });
          return;
        }
        if (method === "GET") {
          sendJson(res, 200, { tokens: deps.auth.listIngestTokens() });
          return;
        }
        if (method === "POST") {
          const body = (await readJsonBody(req)) as Record<string, unknown>;
          const label = typeof body.label === "string" ? body.label : "linked-app";
          const sourceId = typeof body.sourceId === "string" ? body.sourceId : "*";
          const created = deps.auth.createIngestToken(label, sourceId);
          sendJson(res, 201, created);
          return;
        }
      }

      if (method === "DELETE" && pathname.startsWith("/v1/tokens/")) {
        const auth = deps.auth.authorizeRead(req, url);
        if (!auth.ok) {
          sendJson(res, 401, { error: auth.reason });
          return;
        }
        const id = decodeURIComponent(pathname.slice("/v1/tokens/".length));
        const revoked = deps.auth.revokeIngestToken(id);
        sendJson(res, revoked ? 200 : 404, { revoked });
        return;
      }

      if (pathname === "/v1/pollers" && deps.cloudPullWatcher) {
        const auth = deps.auth.authorizeRead(req, url);
        if (!auth.ok) {
          sendJson(res, 401, { error: auth.reason });
          return;
        }
        if (method === "GET") {
          sendJson(res, 200, { pollers: deps.cloudPullWatcher.listPollers() });
          return;
        }
        if (method === "POST") {
          const body = (await readJsonBody(req)) as Record<string, unknown>;
          const name = typeof body.name === "string" ? body.name : "";
          const targetUrl = typeof body.url === "string" ? body.url : "";
          const intervalSec =
            typeof body.intervalSec === "number" ? body.intervalSec : undefined;
          try {
            const poller = deps.cloudPullWatcher.addPoller({
              name,
              url: targetUrl,
              intervalSec,
            });
            sendJson(res, 201, { poller });
          } catch (err) {
            throw new IngestValidationError(
              err instanceof Error ? err.message : "Invalid poller",
              400,
            );
          }
          return;
        }
      }

      if (
        method === "DELETE" &&
        pathname.startsWith("/v1/pollers/") &&
        deps.cloudPullWatcher
      ) {
        const auth = deps.auth.authorizeRead(req, url);
        if (!auth.ok) {
          sendJson(res, 401, { error: auth.reason });
          return;
        }
        const id = decodeURIComponent(pathname.slice("/v1/pollers/".length));
        const removed = deps.cloudPullWatcher.removePoller(id);
        sendJson(res, removed ? 200 : 404, { removed });
        return;
      }

      if (pathname === "/v1/actions") {
        const auth = deps.auth.authorizeRead(req, url);
        if (!auth.ok) {
          sendJson(res, 401, { error: auth.reason });
          return;
        }
        if (method === "GET") {
          sendJson(res, 200, { actions: ALLOWED_CONTROL_ACTIONS });
          return;
        }
        if (method === "POST") {
          const body = (await readJsonBody(req)) as Record<string, unknown>;
          if (!isAllowedControlAction(body.action)) {
            throw new IngestValidationError(
              `Unknown control action. Allowed: ${ALLOWED_CONTROL_ACTIONS.join(", ")}`,
              400,
            );
          }
          const result = await runControlAction(body.action, {
            store: deps.store,
            fanout: deps.fanout,
            actor: auth.actor ?? "admin",
          });
          sendJson(res, result.ok ? 200 : 500, result);
          return;
        }
      }

      if (method === "GET" && pathname === "/v1/events") {
        const auth = deps.auth.authorizeRead(req, url);
        if (!auth.ok) {
          sendJson(res, 401, { error: auth.reason });
          return;
        }
        const filter = parseFilter(url);
        const rawAfter = url.searchParams.get("afterSeq");
        const rawLimit = url.searchParams.get("limit");
        const query: StreamQuery = {
          ...filter,
          afterSeq: rawAfter !== null && rawAfter !== "" ? Number(rawAfter) : undefined,
          limit: rawLimit !== null && rawLimit !== "" ? Number(rawLimit) : 100,
        };
        const events = deps.store.queryEvents(query);
        sendJson(res, 200, { events, lastSeq: deps.store.getLastSeq() });
        return;
      }

      if (method === "POST" && pathname === "/v1/events") {
        const body = await readJsonBody(req);
        const normalized = normalizeNativeBatch(body);
        const auth = deps.auth.authorizeIngest(
          req,
          url,
          normalized.map((e) => e.sourceId),
        );
        if (!auth.ok) {
          sendJson(res, 403, { error: auth.reason });
          return;
        }
        const persisted = deps.store.appendEvents(normalized);
        deps.fanout.publish(persisted);
        sendJson(res, 202, {
          accepted: persisted.length,
          lastSeq: persisted[persisted.length - 1]?.seq ?? deps.store.getLastSeq(),
        });
        return;
      }

      if (method === "POST" && pathname === "/v1/otlp/v1/logs") {
        const body = await readJsonBody(req);
        const normalized = normalizeOtlpLogs(body);
        const auth = deps.auth.authorizeIngest(
          req,
          url,
          normalized.map((e) => e.sourceId),
        );
        if (!auth.ok) {
          sendJson(res, 403, { error: auth.reason });
          return;
        }
        const persisted = deps.store.appendEvents(normalized);
        deps.fanout.publish(persisted);
        sendJson(res, 200, { accepted: persisted.length, partialSuccess: {} });
        return;
      }

      if (method === "POST" && pathname === "/v1/otlp/v1/traces") {
        const body = await readJsonBody(req);
        const normalized = normalizeOtlpTraces(body);
        const auth = deps.auth.authorizeIngest(
          req,
          url,
          normalized.map((e) => e.sourceId),
        );
        if (!auth.ok) {
          sendJson(res, 403, { error: auth.reason });
          return;
        }
        const persisted = deps.store.appendEvents(normalized);
        deps.fanout.publish(persisted);
        sendJson(res, 200, { accepted: persisted.length, partialSuccess: {} });
        return;
      }

      if (method === "POST" && pathname === "/v1/cloudevents") {
        const body = await readJsonBody(req);
        const list = Array.isArray(body) ? body : [body];
        if (list.length > STREAM_HUB_MAX_BATCH_SIZE) {
          throw new IngestValidationError(
            `CloudEvents batch exceeds ${STREAM_HUB_MAX_BATCH_SIZE} items`,
            413,
          );
        }
        const normalized = list.map((item) => normalizeCloudEvent(item));
        const auth = deps.auth.authorizeIngest(
          req,
          url,
          normalized.map((e) => e.sourceId),
        );
        if (!auth.ok) {
          sendJson(res, 403, { error: auth.reason });
          return;
        }
        const persisted = deps.store.appendEvents(normalized);
        deps.fanout.publish(persisted);
        sendJson(res, 202, {
          accepted: persisted.length,
          lastSeq: persisted[persisted.length - 1]?.seq ?? deps.store.getLastSeq(),
        });
        return;
      }

      if (method === "GET" && pathname === "/v1/stream") {
        const auth = deps.auth.authorizeRead(req, url);
        if (!auth.ok) {
          sendJson(res, 401, { error: auth.reason });
          return;
        }
        const filter = parseFilter(url);
        const lastEventHeader = req.headers["last-event-id"];
        const rawAfter =
          (typeof lastEventHeader === "string" && lastEventHeader.trim()) ||
          url.searchParams.get("afterSeq")?.trim() ||
          "";
        const afterSeq = rawAfter ? Number(rawAfter) : undefined;
        const replay =
          afterSeq !== undefined && Number.isFinite(afterSeq)
            ? deps.store.queryEvents({ ...filter, afterSeq, limit: 200 })
            : [];
        deps.fanout.subscribe(res, filter, replay);
        return;
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      if (err instanceof IngestValidationError) {
        sendJson(res, err.statusCode, { error: err.message });
        return;
      }
      process.stderr.write(
        `[stream-hub] unhandled request error (${method} ${pathname}): ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`,
      );
      if (!res.headersSent) {
        sendJson(res, 500, { error: "Internal server error" });
      }
    }
  });
}
