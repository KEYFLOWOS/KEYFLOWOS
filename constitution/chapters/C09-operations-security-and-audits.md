# Chapter C09 — Operations, Security, Testing, and Audits

- **Revision:** `C09-r1` (DRAFTED by `Antigravity`, 2026-12-09 UTC; awaiting non-author two-key review by Claude or ChatGPT under `LC-D11c` / `LC-D12b`)
- **Chapter scope:** Production deployment & hosting topology (`DEPLOYMENT.md`, `docs/DEPLOY_RUNBOOK.md`), database/runtime maintenance & migration hygiene (`MAINTENANCE.md`), security posture & vulnerability disclosure (`SECURITY.md`), service-level objective baseline (`docs/ops/SLO.md`), test architecture & proof admission gates (`docs/TESTING.md`), and full-surface frontend & product audits (`FRONTEND_PAGE_AUDIT_REPORT.md`, `KEYFLOWOS-PRODUCT-AUDIT.md`).
- **Claim vocabulary:** Every material claim carries a `C01.6` truth class (`[LC]`, `[PROVEN]`, `[IMPLEMENTED]`, `[TARGET]`, `[HISTORICAL]`, `[EXTERNAL]`, `[INFERENCE]`, `[OPEN]`, `[DEPRECATED]`) and its exact source `LIB-xxxxx`. Sensitive host IP addresses and personal contact emails appearing in source documents are intentionally redacted per owner security rules.
- **Batch absorbed in `C09-r1` (`ABSORB-C09-1`, 8 core files, 171,530 B):** `LIB-00265`, `LIB-00266`, `LIB-00267`, `LIB-00272`, `LIB-00275`, `LIB-00428`, `LIB-00465`, `LIB-01127`. Remaining `37` PENDING `C09` files (`646,212 B`: `15` `docs/audits/*`, `11` `docs/intelligence/*`, `8` top-level `docs/*AUDIT*` / `FORK_CLOSE_DEPLOY` / `SCHEMA_DEPLOYMENT` / `SECURITY_DAST_SETUP`, `docs/archive/*`, and `2` `scripts/*` operational guides) are queued for `ABSORB-C09-2+`.

---

## C09.1 Production Topology & Deployment Architecture (`LIB-00265`, `LIB-00428`)

Absorbed from `LIB-00265` (`DEPLOYMENT.md`, 14,805 B) and `LIB-00428` (`docs/DEPLOY_RUNBOOK.md`, 32,423 B).

### Canonical Production Host `[IMPLEMENTED]` (`LIB-00265`, `LIB-00428`)
- **Active runtime:** Production runs on a **Hetzner VPS** (IP address held in owner's records) in `/opt/keyflowos` via Docker Compose (`docker-compose.prod.yml`) behind **Caddy** reverse proxy (`LIB-00265`, `LIB-00428`).
- **Production database truth:** PostgreSQL (`pgvector`) on the VPS hosts **`443` tables** and **`24` applied Prisma migrations** (`LIB-00265`).
- **Decommissioned platform `[HISTORICAL]` / `[DEPRECATED]` (`LIB-00265`):** Render (`keyflow-api`, `keyflow-web`, `keyflow-db`) was **deleted on 2026-08-08** after causing a 5-day debugging failure where a 29-table Render database was mistaken for the live 443-table production database (`LIB-00265`).
- **Legacy hosting prose warning `[DEPRECATED]` (`LIB-00265`):** Although the top banner of `DEPLOYMENT.md` establishes Hetzner VPS as the sole production host, the legacy body below the banner still documents multi-platform deployment recipes for Railway, Vercel, Render, Fly.io, and Docker, along with pre-VPS environment-variable tables (`DATABASE_URL`, `JWT_SECRET`, `NEXT_PUBLIC_API_BASE_URL`, `CORS_ORIGIN`, `OPENAI_API_KEY`, Stripe/WiPay/PayPal, Google/Gmail/Calendar OAuth, WhatsApp, LiveKit, Resend/SMTP, Redis, S3/MinIO) (`LIB-00265`). See `C09.8` `[OPEN]` item 1.

### Deploy-by-Approval Pipeline (`V1-FU-DEPLOY-ON-APPROVAL`) `[IMPLEMENTED]` (`LIB-00428`)
- **Human-gated CI/CD workflow:** `.github/workflows/deploy-production.yml` triggers **exclusively** on `workflow_dispatch` (or authorized approval gate) targeting GitHub Environment `production` with required human reviewers — **no automatic deploy on push to `main`** (`LIB-00428`).
- **Forced-command SSH bastion boundary:** The GitHub Actions deploy key is restricted on the VPS via `authorized_keys` `command="/opt/keyflowos/scripts/deploy-by-key.sh"` (`no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty`) (`LIB-00428`).
- **Exact allowlisted commands:** `scripts/deploy-by-key.sh` accepts **only two verbs** (`LIB-00428`):
  1. `ping` — lightweight reachability check without mutating host state.
  2. `deploy <40-hex-sha>` — validates exact 40-character hex commit SHA, sanitizes execution via `env -i` with `SAFE_PATH`, checks git origin/commit validity, and launches a **detached** deploy runner so SSH timeout cannot abort mid-build.
- **Detached execution, verification & logging:**
  - Deploy logs are written with mode `0700` under `/var/log/keyflowos-deploy/` (`LIB-00428`).
  - The GitHub Actions workflow polls the deployed commit SHA / health endpoints for up to **45 minutes** (`verify` stage) before declaring deployment success (`LIB-00428`).
  - **`DEPLOY_REEXEC` first-deploy caveat:** When a commit updates `scripts/deploy-by-key.sh` itself, the host executes the previously installed script on the first run; `DEPLOY_REEXEC` handling / one follow-up check is required when script semantics change (`LIB-00428`).
- **Pre-deploy, smoke & rollback gates (`LIB-00428`):**
  - Pre-deploy: verify clean CI on exact target SHA, inspect pending Prisma migrations, confirm backup freshness.
  - Post-deploy smoke: verify `web.healthz` (`"apiReachable":true`) and `api.readyz` (`"ok":true`), confirm container stability (`docker compose ps`), check error logs.
  - Rollback: re-run deploy workflow against the last known-good `<40-hex-sha>` (with explicit caution that destructive DB schema changes are not automatically reversed by code rollback — restore DB backup first if migration was irreversible) (`LIB-00428`).

### Production Scheduler Kill-Switch Hazard `[IMPLEMENTED]` / `[LC]` (`LIB-00428`)
- **Standing ban on global kill switches:** **NEVER** set `DISABLE_SCHEDULERS=1` or `KF_DISABLE_SCHEDULERS=1` in production — those global switches disable revenue- and customer-critical jobs including **invoice overdue processing, booking reminders, recurring invoices, and recurring expenses** (`LIB-00428`).
- **Approved narrow scheduler kill switches (`LIB-00428`):** When isolating non-critical background load, toggle only the five narrow flags:
  1. `KEY_CRONS_DISABLED=1`
  2. `GROWTH_INTELLIGENCE_SCHEDULER_DISABLED=1`
  3. `MOMENTUM_SCHEDULER_DISABLED=1`
  4. `ANALYTICS_SCHEDULER_DISABLED=1`
  5. `INTELLIGENCE_SCANS_DISABLED=1`

### Production Backfill Runbook (`MEM-CLASS-BACKFILL`) `[IMPLEMENTED]` (`LIB-00428`)
- **Dry-run mandatory first:** Run `pnpm backfill:memory-class` (dry-run mode) inside the production API container/context to inspect counts before any mutation (`LIB-00428`).
- **Owner-gated apply:** Passing `--apply` requires explicit owner authority (`D-254`) (`LIB-00428`).
- **Safety properties:** Strictly idempotent (`WHERE data_class IS NULL`), processes in bounded batches, and prints **aggregate counts only** (zero PII or record payloads logged) (`LIB-00428`).

---

## C09.2 Maintenance, Database Hygiene & Migration Gates (`LIB-00272`)

Absorbed from `LIB-00272` (`MAINTENANCE.md`, 23,818 B).

### Database & Prisma Migration Invariants `[IMPLEMENTED]` (`LIB-00272`)
- **Strict ban on `prisma db push` against persistent DBs:** Running `npx prisma db push` on any persistent or production database is **prohibited** because Prisma's schema diff drops partial unique indexes not natively expressed in Prisma schema syntax — specifically the V1-17 contact identity partial unique indexes (`contacts_business_id_email_normalized_live_key`, `contacts_business_id_phone_normalized_live_key`) and `bank_transactions_account_external_id_key` (`LIB-00272`).
- **Required migration workflow:** Always author versioned SQL migrations (`prisma migrate dev` in isolated dev, `prisma migrate deploy` in staging/production) and preserve custom partial indexes (`LIB-00272`).
- **Post-merge enforcement (`post-merge.sh`):** The repository post-merge script enforces (1) schema/migration drift gating, (2) `prisma migrate deploy`, and (3) `assert-contact-identity-uniques.sql` verification so dropped partial unique indexes fail immediately (`LIB-00272`).
- **Schema & workspace layout recorded in `MAINTENANCE.md` (`LIB-00272`):** Covers pnpm monorepo (`apps/server`, `apps/web`, `packages/db`, `packages/api`, `packages/shared`, `packages/ui`), PostgreSQL + `pgvector` extension prerequisite, Redis/BullMQ queue inspection, dependency upgrade discipline, backup/restore commands (`pg_dump` / `pg_restore`), log/disk housekeeping, and troubleshooting playbooks (port collisions, Prisma client regeneration, stale `.next` / `.turbo` caches, auth/CORS errors).
- **Historical runtime drift in `MAINTENANCE.md` `[DEPRECATED]` (`LIB-00272`):** Sections of `MAINTENANCE.md` still describe Replit autoscale deployment and a legacy `start-prod.sh` script invoking `tsx` for the NestJS server. Both are superseded by Hetzner VPS Docker Compose (`LIB-00265`, `LIB-00428`) and compiled `tsc` / `node dist/main.js` execution (`C10.2`). See `C09.8` `[OPEN]` items 1–2.

---

## C09.3 Security Posture, Controls & Disclosure (`LIB-00275`)

Absorbed from `LIB-00275` (`SECURITY.md`, 3,572 B).

### Vulnerability Reporting & Response Policy `[IMPLEMENTED]` (`LIB-00275`)
- **Reporting channel:** Security vulnerabilities must be reported privately to the **Founder / Security Contact** (personal email address held in owner's records — never file public GitHub issues for unpatched vulnerabilities) (`LIB-00275`).
- **Disclosure expectations:** Include reproduction steps, affected endpoint/component, impact assessment, and proof-of-concept where safe; follow responsible disclosure prior to public reporting (`LIB-00275`).

### Implemented Application Security Controls `[IMPLEMENTED]` (`LIB-00275`)
- **Fail-closed authentication:** Dual-mode auth (Supabase JWT primary + local HMAC-JWT fallback) with **`AUTH_BYPASS` hard-blocked at boot** in production (`LIB-00275`).
- **Session & transport security:** `httpOnly` secure cookies, strict CORS allowlisting, Helmet security headers, rate limiting (`@nestjs/throttler`), and `sanitize-html` input sanitization against XSS (`LIB-00275`).
- **Secrets & BYOK encryption:** **AES-256** encryption at rest for BYOK API keys and stored third-party connector credentials (`LIB-00275`).
- **Multi-tenant data isolation:** Business/tenant scoping enforced across API guards and Prisma database access (`LIB-00275`).
- **Repository security checklist `[HISTORICAL]` / `[OPEN]` (`LIB-00275`):** The 2026-06 operational checklist inside `SECURITY.md` lists GitHub Advanced Security (GHAS), CodeQL static analysis, Dependabot alerts/security updates, and secret scanning push protection with **unchecked boxes**. Because later governance decisions (`C02.3` `D-332`) record repository security controls, live GitHub security settings must be verified before treating these items as either absent or complete. See `C09.8` `[OPEN]` item 3.

---

## C09.4 Service-Level Objective (SLO) Baseline (`LIB-01127`)

Absorbed from `LIB-01127` (`docs/ops/SLO.md`, 2,732 B).

### Proposed Availability Target `[TARGET]` / `[OPEN]` (`LIB-01127`)
- **Status:** Explicitly marked **Proposed — awaiting owner confirmation** (`LIB-01127`).
- **Target availability:** **`99.5%`** over a **rolling 30-day UTC window**, corresponding to an error budget of **`~3 hours 36 minutes`** (`~216 minutes`) per 30 days (`LIB-01127`).
- **SLI definition (dual-probe):** Each measurement interval is counted healthy only when **both** probes succeed (`LIB-01127`):
  1. `web.healthz` returns HTTP 200 with JSON `"apiReachable":true`.
  2. `api.readyz` returns HTTP 200 with JSON `"ok":true`.
- **Measurement cadence & alerting (`LIB-01127`):**
  - `uptime-monitor.sh` probes every **5 minutes** and appends results to rolling availability history.
  - Emits a one-shot **`SLO_BUDGET_EXHAUSTED`** alert when the rolling 30-day error budget is depleted (with deduplication so alerting does not storm).
- **Explicit non-goals (`LIB-01127`):** The SLO does **not** automatically block deployments, halt KEY agent execution, or trigger automated rollbacks — budget burn informs human engineering prioritization only.

---

## C09.5 Testing Architecture & Proof Admission Standards (`LIB-00465`)

Absorbed from `LIB-00465` (`docs/TESTING.md`, 8,281 B).

### Zero-Flake & Zero-Skip Discipline `[IMPLEMENTED]` / `[LC]` (`LIB-00465`)
- **No flaky test quarantine:** Flaky tests are treated as real defects and fixed or isolated immediately; there is no accepted "flaky quarantine" list (`LIB-00465`).
- **Randomized execution order:** Test runner enforces `sequence.shuffle: true` to expose hidden cross-test state coupling (`LIB-00465`).
- **`0 skipped` mandatory gate:** Skipping tests silently in CI or proof suites is prohibited (`0 skipped` required for admission) (`LIB-00465`).

### Local Proof Isolation & Exact-Head Receipts (`LIB-00465`)
- **Resource admission guard (`admit-resources.mjs`):** `pnpm test:local` runs `admit-resources.mjs` before tests execute, blocking non-local database/Redis/external target URLs **and** blocking query-string target overrides (`?host=` / `?port=`, guarded against `KF_PROOF_RESOURCE_TARGET_OVERRIDE` bypasses) so local proofs can never accidentally touch staging or production infrastructure (`LIB-00465`).
- **Manifest proof receipts (`run-manifests.mjs`):** Generating an exact-head proof receipt requires (1) a **clean git working tree** and (2) an **up-to-date compiled `dist/`** matching the tested commit SHA (`LIB-00465`).
- **Test layers (`LIB-00465`):** Covers unit/service tests (Vitest/Jest), API/controller integration tests, Prisma/DB tenant-isolation and migration invariants, web component/route checks, and deterministic proof-manifest verification.

---

## C09.6 Frontend Page Audit Baseline (`LIB-00266`)

Absorbed from `LIB-00266` (`FRONTEND_PAGE_AUDIT_REPORT.md`, 32,055 B — complete 79-page surface audit).

### Aggregate Audit Scorecard `[HISTORICAL]` (`LIB-00266`)
- **Surface audited:** **`79` Next.js App Router pages** under `apps/web/src/app/app/**/page.tsx` (`LIB-00266`).
- **Breadcrumb-to-heading alignment (`LIB-00266`):**
  - `52` pages: **Exact** match.
  - `12` pages: **Partial** match.
  - `15` pages: **Mismatch** (including redirect pages, `/app/learn` showing heading `MasterClass`, `/app/marketplace` showing heading `Commerce`, and nested settings/profile/module label mismatches).
- **Stub / non-functional controls (`LIB-00266`):** **`5` stub buttons detected across `3` pages** (controls rendering click handlers with no backing action or toast-only placeholders).
- **UI flatness / visual hierarchy scores (1–5 scale, `LIB-00266`):** **`31` pages scored low (`<= 2/5` or flat/minimal)** requiring card elevation, subtle borders/shadows, structured spacing, and polished empty states.
- **Placeholder `/app/build/*` shell pages (`LIB-00266`):** Multiple `/app/build/*` routes (e.g., `/app/build/connect/whatsapp`, `/app/build/automate/flows`, `/app/build/automate/workflows`, and sibling build module shells) rendered `ModuleShell` with `'content coming soon'` at audit time (`2/5` flatness) and were flagged either to implement real workflows or to remove from navigation until live.
- **High-craft reference pages (`5/5` flatness, `LIB-00266`):** Core flagship surfaces such as `/app/flows` and select main domain workspaces achieved `5/5` visual depth and exact breadcrumb alignment, providing the benchmark pattern for lifting remaining pages.

---

## C09.7 Whole-Product Strategic & Architectural Audit (`LIB-00267`)

Absorbed from `LIB-00267` (`KEYFLOWOS-PRODUCT-AUDIT.md`, 53,844 B).

### Eight-Axis Product Evaluation `[HISTORICAL]` (`LIB-00267`)
| Axis | Grade | Key Findings (`LIB-00267`) |
| --- | --- | --- |
| Architecture | **B** | Solid NestJS/Next.js/Prisma monorepo foundation, event bus, and multi-tenant scoping; fragmented overlap across parallel domain modules and uneven state machines. |
| UX & Calmness | **C+** | Feature sprawl, dense navigation chrome, competing sidebars/headers, and inconsistent module layouts increase cognitive load for SMB owners. |
| Workflow Coherence | **B-** | Individual modules (CRM, Bookings, Commerce, Flows) work, but cross-module handoffs (lead -> booking -> quote -> invoice -> payment -> follow-up) need tighter zero-friction chaining. |
| Modularity | **B+** | Clean package boundaries (`packages/db`, `packages/api`, `packages/shared`, `packages/ui`) and NestJS module isolation; several domains overlap in ownership. |
| Tiering & Packaging | **D** | Weakest axis: plan limits, entitlements, feature gating, and upgrade triggers are underdeveloped or inconsistently enforced across modules. |
| AI Readiness | **B+** | Strong conceptual base (KEY Cortex, memory/genome, tool registry, approval framing); requires unified invocation surface and stricter execution guardrails. |
| Competitive Fit | **B** | Distinct advantage in Caribbean/emerging-market SMB fit (TTD/regional payments, WhatsApp-first, unified OS vs fragmented SaaS stack) if UX is simplified. |
| Platform Readiness | **B-** | Good engineering velocity, but production reliability, observability, billing enforcement, and zero-placeholder polish must precede broad self-serve launch. |

### Core Strategic Recommendations `[TARGET]` / `[HISTORICAL]` (`LIB-00267`)
- **Calm-first decluttering:** Collapse sprawling nav trees into a coherent cockpit + focused workspaces, remove empty/`coming soon` routes from user-visible navigation, and standardize empty states, loading states, and primary CTAs (`LIB-00267`).
- **Canonical `13`-entity ownership model:** Consolidate duplicated domain records into 13 clear semantic owners (Business/Tenant, Contact, Booking, Product/Service, Quote, Invoice, Payment, Expense, Project/Task, Message/Thread, Flow/Automation, Document/Asset, Memory/Genome) with unambiguous cross-references (`LIB-00267`).
- **Unified `Cmd+K` / KEY command interface:** Replace scattered AI widgets and overlapping chatbots with one universal command bar (`Cmd+K`) + contextual KEY assistant backed by typed tools, previews, and explicit approval tiers (`LIB-00267`).
- **Tiering & entitlement overhaul:** Introduce clean Free / Starter / Growth / Pro (or equivalent) quota and feature-gating primitives enforced centrally in API guards and surfaced transparently in UI (`LIB-00267`).

---

## C09.8 Open Conflicts, Unverified Claims & Audit Queue (`[OPEN]`)

1. **`[OPEN]` Production hosting documentation split (`LIB-00265`, `LIB-00272`, `LIB-00428`):** `DEPLOYMENT.md` (`LIB-00265`) top banner and `docs/DEPLOY_RUNBOOK.md` (`LIB-00428`) establish **Hetzner VPS Docker Compose** (`/opt/keyflowos` + Caddy) as the sole live production host (with Render deleted 2026-08-08), while the legacy body of `DEPLOYMENT.md` still documents Railway/Vercel/Render/Fly and `MAINTENANCE.md` (`LIB-00272`) still documents Replit autoscale. **Disposition:** Superseded hosting recipes should be archived or purged once `C09` is absorbed (`LC-D11`).
2. **`[OPEN]` Production API entrypoint drift (`LIB-00272` vs `LIB-00428`):** `MAINTENANCE.md` (`LIB-00272`) shows a legacy `start-prod.sh` invoking `tsx`, whereas NestJS decorator metadata requires compiled `tsc` output (`node dist/main.js`) as built in Docker production images (`LIB-00428`). **Disposition:** Verify current `/opt/keyflowos/docker-compose.prod.yml` and remove legacy `tsx` production snippet.
3. **`[OPEN]` GitHub security tooling checklist vs later decisions (`LIB-00275`):** `SECURITY.md` (`LIB-00275`, 2026-06) leaves GHAS, CodeQL, Dependabot, and secret-scanning push-protection unchecked, contrasting with later repository hardening records (`C02.3` `D-332`). **Disposition:** Verify live GitHub repository security settings and reconcile.
4. **`[OPEN]` Unconfirmed SLO target (`LIB-01127`):** The `99.5%` rolling 30-day UTC availability SLO (`~3h 36m` error budget) in `docs/ops/SLO.md` remains **Proposed — awaiting owner confirmation**.
5. **`[OPEN]` Production memory-class backfill execution (`LIB-00428`):** `MEM-CLASS-BACKFILL` `--apply` requires explicit owner authorization (`D-254`); confirm whether production apply has been executed and recorded.
6. **`[OPEN]` Point-in-time audit remediation gap (`LIB-00266`, `LIB-00267`):** Both `FRONTEND_PAGE_AUDIT_REPORT.md` (79 pages, 5 stub buttons, 15 breadcrumb mismatches, `/app/build/*` placeholders) and `KEYFLOWOS-PRODUCT-AUDIT.md` (8-axis scorecard, Tiering `D`) predate later reconstruction waves (`C06`) and `37` additional `C09` audit/ops files (`ABSORB-C09-2+`). Reconcile live remediated state during `ABSORB-C09-2+`.

---

## C09.9 Batch Absorption Ledger (`ABSORB-C09-1`)

| `libId` | Source | Path | Bytes | `sha256[:12]` | Absorbed Section(s) |
| --- | --- | --- | ---: | --- | --- |
| `LIB-00265` | `repo-main` | `DEPLOYMENT.md` | 14,805 | `79d0d20cb3b7` | `C09.1`, `C09.8` |
| `LIB-00266` | `repo-main` | `FRONTEND_PAGE_AUDIT_REPORT.md` | 32,055 | `f61ffecf6d19` | `C09.6`, `C09.8` |
| `LIB-00267` | `repo-main` | `KEYFLOWOS-PRODUCT-AUDIT.md` | 53,844 | `a73f58b2cade` | `C09.7`, `C09.8` |
| `LIB-00272` | `repo-main` | `MAINTENANCE.md` | 23,818 | `839d71d1df51` | `C09.2`, `C09.8` |
| `LIB-00275` | `repo-main` | `SECURITY.md` | 3,572 | `cd4d1db6cd5b` | `C09.3`, `C09.8` |
| `LIB-00428` | `repo-main` | `docs/DEPLOY_RUNBOOK.md` | 32,423 | `11e11cb783a4` | `C09.1`, `C09.8` |
| `LIB-00465` | `repo-main` | `docs/TESTING.md` | 8,281 | `37a0fbd6b396` | `C09.5` |
| `LIB-01127` | `repo-main` | `docs/ops/SLO.md` | 2,732 | `dff477c4da8b` | `C09.4`, `C09.8` |
