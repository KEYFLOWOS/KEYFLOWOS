import assert from "node:assert/strict";
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { AuthManager } from "../src/auth";
import { renderCockpitHtml } from "../src/cockpit-html";
import { parseAntigravityTranscriptLine } from "../src/connectors/antigravity-watcher";
import { classifyGhRunLevel } from "../src/connectors/cloud-pull-watcher";
import { isAllowedControlAction } from "../src/controls";
import { FanoutBus } from "../src/fanout";
import {
  IngestValidationError,
  normalizeCloudEvent,
  normalizeNativeBatch,
  normalizeOtlpLogs,
  normalizeOtlpTraces,
  normalizeSingleEvent,
} from "../src/normalizers";
import { redactPayload, redactString } from "../src/redactor";
import { createStreamHubServer } from "../src/server";
import { createStreamStore, JsonlRingStore } from "../src/store";

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function cleanupTempDir(dir: string): void {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== "EPERM" && code !== "EBUSY") {
      throw err;
    }
  }
}

test("cockpit HTML inline script parses with zero syntax errors", () => {
  const html = renderCockpitHtml();
  const openTag = "<script>";
  const closeTag = "</script>";
  const start = html.indexOf(openTag);
  const end = start >= 0 ? html.indexOf(closeTag, start + openTag.length) : -1;
  assert.ok(start >= 0 && end > start, "Expected inline <script> block");
  const scriptBody = html.slice(start + openTag.length, end);
  assert.doesNotThrow(() => new vm.Script(scriptBody));
});

test("parseAntigravityTranscriptLine extracts tool calls, tokens, and error exit codes", () => {
  const okTurn = parseAntigravityTranscriptLine(
    "067f2b38-c18d-4f45-8236-27d76c925509",
    JSON.stringify({
      step_index: 42,
      source: "model",
      type: "turn",
      model: "gemini-neon",
      input_tokens: 1200,
      output_tokens: 300,
      tool_calls: [{ name: "run_command" }],
      content: "Running live health check",
    }),
  );
  assert.ok(okTurn);
  assert.equal(okTurn.sourceId, "agent:antigravity");
  assert.equal(okTurn.origin, "agent");
  assert.equal(okTurn.agentMeta?.toolName, "run_command");
  assert.equal(okTurn.agentMeta?.tokenUsage?.total, 1500);

  const errTurn = parseAntigravityTranscriptLine(
    "067f2b38-c18d-4f45-8236-27d76c925509",
    JSON.stringify({
      step_index: 43,
      source: "tool",
      type: "command",
      exit_code: 1,
      content: "Build failed",
    }),
  );
  assert.ok(errTurn);
  assert.equal(errTurn.level, "error");
  assert.equal(errTurn.agentMeta?.isError, true);
});

test("classifyGhRunLevel maps CI failure, cancellation, and success accurately", () => {
  assert.equal(classifyGhRunLevel("completed", "failure"), "error");
  assert.equal(classifyGhRunLevel("completed", "cancelled"), "warn");
  assert.equal(classifyGhRunLevel("completed", "success"), "info");
  assert.equal(classifyGhRunLevel("in_progress", null), "info");
});

test("control actions enforce strict allowlist", () => {
  assert.equal(isAllowedControlAction("refresh_vitals"), true);
  assert.equal(isAllowedControlAction("prune_events"), true);
  assert.equal(isAllowedControlAction("start_livekit"), true);
  assert.equal(isAllowedControlAction("rm -rf /"), false);
  assert.equal(isAllowedControlAction(""), false);
});

test("redactor scrubs bearer tokens, API keys, and sensitive keys", () => {
  const cleaned = redactString(
    "Authorization: Bearer abcdef1234567890 key=sk-1234567890abcdefghij gh=ghp_1234567890123456789012",
  );
  assert.equal(cleaned.includes("abcdef1234567890"), false);
  assert.equal(cleaned.includes("sk-123456"), false);
  assert.equal(cleaned.includes("ghp_123456"), false);

  const obj = redactPayload({
    ok: true,
    apiKey: "super-secret",
    nested: { password: "pw", note: "safe" },
  });
  assert.equal(obj.apiKey, "[REDACTED]");
  assert.equal((obj.nested as Record<string, unknown>).password, "[REDACTED]");
  assert.equal((obj.nested as Record<string, unknown>).note, "safe");
});

test("normalizers handle native AG-UI isError, OTLP logs/traces, and CloudEvents v1.0", () => {
  const mcpErr = normalizeSingleEvent({
    sourceId: "agent:key-chat",
    summary: "MCP tool execution returned error",
    payload: { toolName: "query_db", isError: true },
  });
  assert.equal(mcpErr.origin, "agent");
  assert.equal(mcpErr.level, "error");
  assert.equal(mcpErr.agentMeta?.toolName, "query_db");
  assert.equal(mcpErr.agentMeta?.isError, true);

  assert.throws(
    () =>
      normalizeNativeBatch({
        events: Array.from({ length: 201 }, (_, i) => ({
          sourceId: "local:a",
          summary: `evt ${i}`,
        })),
      }),
    (err: unknown) => err instanceof IngestValidationError && err.statusCode === 413,
  );

  const otlpLogs = normalizeOtlpLogs({
    resourceLogs: [
      {
        resource: {
          attributes: [{ key: "service.name", value: { stringValue: "billing-api" } }],
        },
        scopeLogs: [
          {
            logRecords: [
              {
                severityNumber: 17,
                severityText: "ERROR",
                body: { stringValue: "Invoice webhook timeout" },
                traceId: "trace-abc",
              },
            ],
          },
        ],
      },
    ],
  });
  assert.equal(otlpLogs.length, 1);
  assert.equal(otlpLogs[0].sourceId, "otlp:billing-api");
  assert.equal(otlpLogs[0].level, "error");
  assert.equal(otlpLogs[0].correlationId, "trace-abc");

  const otlpTraces = normalizeOtlpTraces({
    resourceSpans: [
      {
        resource: {
          attributes: [{ key: "service.name", value: { stringValue: "web-ssr" } }],
        },
        scopeSpans: [
          {
            spans: [
              {
                name: "GET /app/key/chat",
                traceId: "trace-xyz",
                startTimeUnixNano: "1700000000000000000",
                endTimeUnixNano: "1700000000042000000",
                status: { code: 1 },
              },
            ],
          },
        ],
      },
    ],
  });
  assert.equal(otlpTraces.length, 1);
  assert.equal(otlpTraces[0].summary, "GET /app/key/chat (42ms)");

  const ce = normalizeCloudEvent({
    specversion: "1.0",
    id: "ce-1",
    type: "github.workflow_run.failed",
    source: "https://github.com/KEYFLOWOS/KEYFLOWOS",
    subject: "ci-cd.yml",
    data: { runId: 99 },
  });
  assert.equal(ce.origin, "cloud");
  assert.equal(ce.level, "error");
  assert.equal(ce.summary, "github.workflow_run.failed — ci-cd.yml");
});

test("SqliteStreamStore supports FTS5 search, ring pruning, and restart persistence", async () => {
  const dir = makeTempDir("stream-hub-sqlite-");
  try {
    const store = await createStreamStore({ dataDir: dir, maxEvents: 5 });
    assert.equal(store.adapter, "sqlite");

    const batch = Array.from({ length: 8 }, (_, i) =>
      normalizeSingleEvent({
        sourceId: i % 2 === 0 ? "local:api" : "agent:ollama",
        summary: i === 7 ? "Ollama qwen2.5-coder ready" : `Log line ${i}`,
        tags: ["smoke"],
      }),
    );
    store.appendEvents(batch);
    assert.equal(store.getLastSeq(), 8);

    const hits = store.queryEvents({ q: "qwen2.5" });
    assert.equal(hits.length, 1);
    assert.equal(hits[0].sourceId, "agent:ollama");

    const removed = store.prune();
    assert.equal(removed, 3);
    assert.equal(store.queryEvents({ limit: 20 }).length, 5);
    store.close();

    // Reopen from disk to prove restart persistence
    const reopened = await createStreamStore({ dataDir: dir, maxEvents: 5 });
    assert.equal(reopened.queryEvents({ limit: 20 }).length, 5);
    assert.equal(reopened.listSources().length, 2);
    reopened.close();
  } finally {
    cleanupTempDir(dir);
  }
});

test("JsonlRingStore fallback supports append, query, prune, and hydration", () => {
  const dir = makeTempDir("stream-hub-jsonl-");
  try {
    const store = new JsonlRingStore(dir, 3);
    store.appendEvents(
      Array.from({ length: 5 }, (_, i) =>
        normalizeSingleEvent({
          sourceId: "local:worker",
          summary: `Worker tick ${i}`,
        }),
      ),
    );
    assert.equal(store.prune(), 2);
    assert.equal(store.queryEvents({ limit: 10 }).length, 3);

    const hydrated = new JsonlRingStore(dir, 3);
    assert.equal(hydrated.queryEvents({ limit: 10 }).length, 3);
    assert.equal(hydrated.getLastSeq(), 5);
  } finally {
    cleanupTempDir(dir);
  }
});

test("HTTP + SSE integration: scoped auth, multi-protocol ingest, and Last-Event-ID replay", async () => {
  const dir = makeTempDir("stream-hub-http-");
  const store = await createStreamStore({ dataDir: dir });
  const auth = new AuthManager({ dataDir: dir });
  const fanout = new FanoutBus();
  const server = createStreamHubServer({ store, auth, fanout });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${port}`;
  const adminToken = auth.getAdminToken();

  try {
    // 1. Public /healthz
    const healthRes = await fetch(`${base}/healthz`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { status: string; storageAdapter: string };
    assert.equal(health.status, "ok");

    // 2. Unauthenticated read rejected
    const unauth = await fetch(`${base}/v1/sources`);
    assert.equal(unauth.status, 401);

    // 3. Tailscale loopback identity header accepted
    const tsRead = await fetch(`${base}/v1/sources`, {
      headers: { "Tailscale-User-Login": "owner@example.com" },
    });
    assert.equal(tsRead.status, 200);

    // 4. Create scoped ingest token for local:script-1
    const tokRes = await fetch(`${base}/v1/tokens`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ label: "script-1", sourceId: "local:script-1" }),
    });
    assert.equal(tokRes.status, 201);
    const { token: scopedToken } = (await tokRes.json()) as { token: string };

    // 5. Scoped token allowed for its own sourceId, rejected for another sourceId
    const okIngest = await fetch(`${base}/v1/events`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${scopedToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sourceId: "local:script-1",
        summary: "First event from script-1",
      }),
    });
    assert.equal(okIngest.status, 202);

    const badScope = await fetch(`${base}/v1/events`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${scopedToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sourceId: "local:other",
        summary: "Should be blocked",
      }),
    });
    assert.equal(badScope.status, 403);

    // 6. Admin ingests CloudEvent (#2)
    const ceRes = await fetch(`${base}/v1/cloudevents`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/cloudevents+json",
      },
      body: JSON.stringify({
        specversion: "1.0",
        id: "ce-live-1",
        type: "vercel.deployment.ready",
        source: "https://vercel.com/keyflowos",
        subject: "prod-preview",
      }),
    });
    assert.equal(ceRes.status, 202);

    // 7. Connect SSE with Last-Event-ID: 1 -> should replay #2 and receive live #3
    const controller = new AbortController();
    const sseRes = await fetch(`${base}/v1/stream`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Last-Event-ID": "1",
      },
      signal: controller.signal,
    });
    assert.equal(sseRes.status, 200);
    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();

    // Publish event #3 while SSE is connected
    await fetch(`${base}/v1/events`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sourceId: "local:script-1",
        summary: "Live event #3",
      }),
    });

    let buffer = "";
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline && (!buffer.includes("vercel.deployment.ready") || !buffer.includes("Live event #3"))) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
    }
    controller.abort();
    assert.equal(buffer.includes("vercel.deployment.ready"), true);
    assert.equal(buffer.includes("Live event #3"), true);
  } finally {
    fanout.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    store.close();
    cleanupTempDir(dir);
  }
});
