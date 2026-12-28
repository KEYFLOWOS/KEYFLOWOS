# Universal Stream Hub — Phase 1 Design Spec (`STREAM-HUB-01`)

- **Date:** 2026-12-27
- **Branch:** `feat/universal-stream-hub-01-core`
- **Status:** Approved (R&D + Self-Audit Verified)
- **Governance:** D-403 (0 new npm deps), D-388 (tenant/industry agnostic), D-239/D-240 (no auto-merge/prod deploy), LC-NO-FALSE-GREEN (real runtime + integration tests).

---

## 1. Purpose & Scope

Build a **local-first, always-on Universal Stream Hub** (`apps/stream-hub`) paired with a **thin leaf KEYFLOWOS bridge** (`apps/server` + `apps/web`) so the user can observe, search, and replay live streams from any local or cloud app/software from both laptop and phone (over private Tailscale) — even when KEYFLOWOS `apps/server` or `apps/web` is restarting or offline.

### 5-Phase Stackable Roadmap (This Spec Covers Phase 1)
1. **Phase 1 (This Spec):** Core Stream Hub daemon (`127.0.0.1:4310`), unified contracts in `@keyflow/shared`, `node:sqlite` WAL + FTS5 storage (with `JsonlRingStore` fallback), multi-protocol ingest (native JSON, OTLP/HTTP JSON, CloudEvents v1.0, AG-UI/MCP agent metadata), SSE live fanout with `Last-Event-ID` replay & slow-client backpressure, Tailscale + scoped-token auth, secret redaction, built-in standalone cockpit + laptop vitals, and KEYFLOWOS leaf bridge + `/app/streams` page.
2. **Phase 2:** Universal local connectors (`stream-link run` CLI wrapper, log tailer, Docker watcher) & auth-gated bi-directional controls (start/stop/restart).
3. **Phase 3:** Cloud outbound pull connectors (GitHub PRs/CI, Vercel deploys, external APIs) + optional locked-down Cloudflare Tunnel webhook relay.
4. **Phase 4:** Deep AI/Agent stream telemetry + KEY AI tool integration.
5. **Phase 5:** Media streams (LiveKit rooms, WHIP/WHEP, HLS/MJPEG) via `StreamSource.mediaRef`.

---

## 2. R&D & Benchmark Evidence

- **Build vs. Buy:** No single open-source tool (Dozzle, OpenObserve, VictoriaLogs, Grafana+Loki, Langfuse) unifies local processes, AI/agent streams, cloud feeds, network streams, media registries, phone control, and KEYFLOWOS integration in ~30–50 MB RAM.
- **Measured Laptop Performance (`sach`, Node `v26.15.1`, `node:sqlite` WAL + FTS5):**
  - `10,000` events inserted in `102 ms` (`97,920 events/sec`).
  - Full-text `FTS5` search across `10,000` events: `0.20 ms`.
  - Verified working on both Node `v26.15.1` (local) and Node `v22.23.4` (CI pin, D-21) with **zero** new npm packages.

---

## 3. Architecture & Boundaries

1. **`packages/shared/src/streams/`:** Shared TypeScript interfaces & runtime validators (`StreamSource`, `StreamEvent`, `StreamOrigin`, `StreamKind`, `StreamLevel`, `MediaRef`, `StreamQuery`, `StreamIngestBatch`, `LaptopVitals`).
2. **`apps/stream-hub/`:** Standalone Node ESM/TypeScript daemon:
   - Strictly binds to `127.0.0.1:4310` (never `0.0.0.0`) so `Tailscale-User-Login` headers injected by `tailscale serve --https=4310 http://127.0.0.1:4310` cannot be spoofed on the LAN.
   - Zero runtime dependencies outside Node built-ins (`node:http`, `node:crypto`, `node:sqlite`, `node:fs`, `node:path`, `node:os`).
   - Storage behind `StreamStore` interface: `SqliteStreamStore` (WAL + FTS5 + ring-buffer pruner) with automatic `JsonlRingStore` fallback.
   - Multi-protocol ingest normalizers:
     - `POST /v1/events` (native JSON, single or batch up to 200)
     - `POST /v1/otlp/v1/logs` and `POST /v1/otlp/v1/traces` (OpenTelemetry OTLP/HTTP JSON)
     - `POST /v1/cloudevents` (CloudEvents v1.0 JSON)
   - Live SSE fanout (`GET /v1/stream`) with `Last-Event-ID` catch-up, server-side filters (`sourceId`, `origin`, `level`, `q`), 15s keep-alive comments, and bounded per-client queue (`500` events) emitting `stream_gap` on slow-client drop.
   - Deterministic secret redactor scrubbing bearer tokens, API keys (`sk-`, `ghp_`, `xoxb-`), and sensitive keys before persistence.
   - Built-in standalone mobile-first cockpit (`GET /`) + laptop vitals (`GET /v1/vitals` probing `:3001/healthz`, `:5000`, `:11434/api/tags`).
3. **`apps/server/src/modules/stream-hub-bridge/`:** Leaf-only NestJS module (imports zero other domain modules -> `0` SCC / `forwardRef` impact). Guarded by `AuthGuard` + `BusinessGuard`; proxies `/stream-hub/status`, `/stream-hub/sources`, `/stream-hub/events`, and `/stream-hub/vitals` to `STREAM_HUB_URL`, degrading gracefully when the local hub is offline.
4. **`apps/web/src/app/app/streams/page.tsx`:** Native KEYFLOWOS Streams & Phone Companion surface.

---

## 4. Verification Contract

- `apps/stream-hub`: Unit tests (`node --test`) covering redaction, OTLP/CloudEvents/AG-UI mapping, SQLite FTS5 + ring pruning, JSONL fallback, and auth guards; live HTTP + SSE integration tests (ingest, `Last-Event-ID` replay, backpressure, restart persistence) verified on both Node `v26.15.1` and Node `v22.23.4`.
- `packages/shared`: `pnpm --filter @keyflow/shared build` & `typecheck`.
- `apps/server`: Vitest unit spec for `StreamHubBridgeController` (online + offline graceful degradation) & `pnpm build`.
- Live proof on `sach`: `apps/stream-hub` running on `127.0.0.1:4310`, exposed on `https://sach.tailea6230.ts.net:4310`, `/healthz` + `/v1/vitals` + `/v1/events` + SSE verified live.
