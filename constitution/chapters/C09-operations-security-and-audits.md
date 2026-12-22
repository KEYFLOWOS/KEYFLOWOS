# Chapter C09 — Operations, Security, Testing, and Audits

- **Revision:** `C09-r6` (ABSORBED 100% by `Antigravity` / `Antigravity-verifier` under `LC-D33`, 2026-12-10 UTC; preserves all `36` peer-reviewed `ABSORBED` rows and verifies/admits all `9` `C09-r5`-repaired rows [`LIB-00265`, `00266`, `00267`, `00272`, `00428`, `00462`, `00465`, `00471`, `00479`] against `origin/main@7e14a152`, closing `C09` at `45 / 45` = 100%; receipt `constitution/verification/AG-LC-VERIFY-C09-r1.json`)
- **Chapter scope:** Production deployment, fork-close & schema deployment runbooks (`DEPLOYMENT.md`, `docs/DEPLOY_RUNBOOK.md`, `FORK_CLOSE_DEPLOY.md`, `SCHEMA_DEPLOYMENT.md`, archived `AUDIT_REPORT.md`), database maintenance (`MAINTENANCE.md`), security posture, Native DAST & Vanta compliance (`SECURITY.md`, `SECURITY_DAST_SETUP.md`), SLO baseline (`docs/ops/SLO.md`), testing standards (`docs/TESTING.md`), operational scripts (`scripts/dev/README.md`, `scripts/intelligence/README-project-thread-harvester.md`), full-surface frontend/UIUX/feature/repo/financial/FTUE/calendar/storefront/connector/tenant-model audits (`FRONTEND_PAGE_AUDIT_REPORT.md`, `KEYFLOWOS-PRODUCT-AUDIT.md`, `docs/*AUDIT*`, `docs/audits/*`), KEY subsystem audits/backlog/effectiveness ratings (`KEY_AUDIT_*`, `KEY_CAPABILITIES_ASSESSMENT.md`, `KEY_CURRENT_VS_TARGET.md`, `KEY_EFFECTIVENESS_RATING.md`, `KEY_ROLE_REPLACEABILITY_MATRIX.md`), and the intelligence backward re-audits, whole-system re-audit, and Layer-3 orchestration convergence audit (`docs/intelligence/investigations/*BACKWARD-REAUDIT*`, `WHOLE-SYSTEM-REAUDIT-2026-09-17.md`, `RD-03-LAYER-3-ORCHESTRATION-CONVERGENCE-AUDIT.md`).
- **Claim vocabulary:** Every material claim carries a `C01.6` truth class (`[LC]`, `[PROVEN]`, `[IMPLEMENTED]`, `[TARGET]`, `[HISTORICAL]`, `[EXTERNAL]`, `[INFERENCE]`, `[OPEN]`, `[DEPRECATED]`) and its exact source `LIB-xxxxx`. Sensitive host IPs, personal emails, and legacy bucket UUIDs are intentionally redacted per owner security rules.
- **Batches in `C09` (`45` ABSORBED = `45/45` files = 100% closed, `817,742 B`; 0 DRAFTED, 0 PENDING):**
  - `ABSORB-C09-1` (`8` files, `171,530 B`): `LIB-00265`–`00267`, `00272`, `00275`, `00428`, `00465`, `01127`.
  - `ABSORB-C09-2` (`14` files, `258,207 B`): `LIB-00430`, `00431`, `00433`, `00439`, `00444`, `00462`, `00463`, `00466`, `00471`, `00476`–`00480`.
  - `ABSORB-C09-3` (`11` files, `242,300 B`): `LIB-00481`–`00490`, `00787`.
  - `ABSORB-C09-4` (`12` files, `145,705 B`): `LIB-00788`, `00790`, `00793`, `00797`, `00849`, `00850`, `00855`, `00858`, `00873`, `00964`, `01233`, `01234`.

---

## C09.1 Production Topology & Deployment Architecture (`LIB-00265`, `LIB-00428`)

Absorbed from `LIB-00265` (`DEPLOYMENT.md`, 14,805 B) and `LIB-00428` (`docs/DEPLOY_RUNBOOK.md`, 32,423 B).

### Canonical Production Host `[IMPLEMENTED]` (`LIB-00265`, `LIB-00428`)
- **Active runtime:** Production runs on a **Hetzner VPS** (IP address held in owner's records) in `/opt/keyflowos` via Docker Compose (`docker-compose.prod.yml`) behind **Caddy** reverse proxy; manual box deploys run `./scripts/deploy.sh <git-ref>` (see `DEPLOY_REEXEC` caveat in `LIB-00428`) (`LIB-00265`, `LIB-00428`).
- **Decommissioned platform `[HISTORICAL]` / `[DEPRECATED]` (`LIB-00265`):** The Render workspace referenced in the legacy body was **deleted on 2026-08-08** after it was found returning `502` with no database credentials and had never served a request (`LIB-00265`). *(For the separate 443-table fork-close production DB verification, see `C09.8` `LIB-00431`; for the 29/433-table historical DB alert, see `C03.10` `LIB-00461`.)*
- **Build constraints & legacy hosting prose warning `[HISTORICAL]` / `[DEPRECATED]` (`LIB-00265`):** The top banner points to `render.yaml` for measured build constraints that still apply (memory ceilings, why `tsx` cannot start the server, why `NODE_ENV=production` breaks install) and to `docs/CRITICAL_ANALYSIS_2026-08.md` for why deploy tooling lived on a non-`main` branch. Below the banner, `DEPLOYMENT.md` retains platform-agnostic recipes for Docker, Vercel + Railway, Render, Fly.io, and Replit migration, plus environment-variable tables (`DATABASE_URL`, `DIRECT_URL`, Supabase, `S3_*`, `REDIS_URL`, Resend, `AI_INTEGRATIONS_OPENAI_API_KEY`, Stripe, `JWT_SECRET` and encryption secrets, Google OAuth client, `CORS_ALLOWED_ORIGINS`, URL variables) (`LIB-00265`). See `C09.12` `[OPEN]` item 1.

### Deploy-by-Approval Pipeline (`V1-FU-DEPLOY-ON-APPROVAL`) `[IMPLEMENTED]` (`LIB-00428`)
- **Human-gated CI/CD workflow:** `.github/workflows/deploy-production.yml` triggers **exclusively** on `workflow_dispatch` (or authorized approval gate) targeting GitHub Environment `production` with required human reviewers — **no automatic deploy on push to `main`** (`LIB-00428`).
- **Forced-command SSH bastion boundary:** The GitHub Actions deploy key is restricted on the VPS via `authorized_keys` `command="/opt/keyflowos/scripts/deploy-by-key.sh",restrict` (`LIB-00428`).
- **Exact allowlisted commands:** `scripts/deploy-by-key.sh` accepts **only two verbs** (`LIB-00428`):
  1. `ping` — lightweight reachability check without mutating host state.
  2. `deploy <40-hex-sha>` — validates exact 40-character hex commit SHA, sanitizes execution via `env -i` with `SAFE_PATH`, checks git origin/commit validity, and launches a **detached** deploy runner so SSH timeout cannot abort mid-build.
- **Detached execution, verification & logging:**
  - Deploy logs are written with mode `0700` under `/var/log/keyflowos-deploy/` (`LIB-00428`).
  - The `verify` job reports the commit production's `/api/healthz` shows and fails unless it is the approved commit with zero drift; when the deploy outcome is unknown it polls up to **45 minutes** (`LIB-00428`).
  - **`DEPLOY_REEXEC` first-deploy caveat:** When a commit updates `scripts/deploy.sh` itself, the box runs its previous `deploy.sh` to the end; `deploy.sh` now re-runs the ref's copy (`DEPLOY_REEXEC`), and a box whose copy lacks it must be updated by hand and run with no ref (by contrast, `deploy-by-key.sh` is part of the checkout so a merged change to it takes effect with the deploy that ships it) (`LIB-00428`).
- **Deploy, smoke & rollback gates (`LIB-00428`):**
  - `deploy.sh`: CI gate, `.env.production` preflight, verified backup, rollback image tags, build, migrate before traffic, `/healthz` wait (`90 s`: status ok, API reachable, built hash), else exit `1` with rollback commands in the server log (`LIB-00428`).
  - `verify` job checks the reported commit and `deploy-drift-check`; deploying a non-`main` ref (rollback) uses the manual SSH path (`deploy-by-key.sh` deploys `main` only), with explicit caution that destructive DB schema changes require restoring a DB backup (`LIB-00428`).

### Production Scheduler Kill-Switch Hazard `[IMPLEMENTED]` (`LIB-00428`)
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
- **Operational coverage recorded in `MAINTENANCE.md` (`LIB-00272`):** Covers `verify:up` triage (4 probes), health endpoints, uptime monitoring (UptimeRobot / BetterStack / self-hosted `uptime-monitor.sh`), env tiers, deploy & rollback, post-merge drift gate and the `db-push` adoption procedure, common failures, file map, and the Task `#242` 15-check matrix (`LIB-00272`).
- **Historical runtime drift in `MAINTENANCE.md` `[DEPRECATED]` (`LIB-00272`):** Sections of `MAINTENANCE.md` still describe Replit autoscale deployment and a legacy `start-prod.sh` script invoking `tsx` for the NestJS server. Both are superseded by Hetzner VPS Docker Compose (`LIB-00265`, `LIB-00428`) and compiled `tsc` / `node dist/main.js` execution (`C10.2`). See `C09.12` `[OPEN]` items 1–2.

---

## C09.3 Security Posture, Controls & Disclosure (`LIB-00275`)

Absorbed from `LIB-00275` (`SECURITY.md`, 3,572 B).

### Vulnerability Reporting & Response Policy `[IMPLEMENTED]` (`LIB-00275`)
- **Reporting channel:** Security vulnerabilities must be reported privately to the **Founder / Security Contact** (personal email address held in owner's records — never file public GitHub issues for unpatched vulnerabilities) (`LIB-00275`).
- **Disclosure & response SLA:** Include description, reproduction steps, impact assessment, and suggested fix (if any); stated response target is **within 48 hours** (acknowledgment) and **7 days** (initial assessment) (`LIB-00275`).

### Implemented Application Security Controls `[IMPLEMENTED]` (`LIB-00275`)
- **Authentication & authorization:** Supabase JWT with token validation, **HMAC-JWT admin tokens for super-admin operations**, dev auth bypass hard-blocked at boot (server refuses to start if enabled), and `httpOnly` cookies for session management (`LIB-00275`).
- **Transport, rate limiting & input hardening:** Helmet security headers, rate limiting (`express-rate-limit`), browser key guard (prevents secret key exposure), `sanitize-html` input sanitization, and HMAC-SHA256 tracking pixel signing (`LIB-00275`).
- **Secrets, ACL & tenant isolation:** **AES-256** encryption for BYOK user-supplied AI keys and connector credentials, tenant-scoped object ACL with `PRIVATE_OBJECT_DIR`, and multi-tenant isolation via `businessId` throughout (`LIB-00275`).
- **AI safety gate:** Human-in-the-loop approval for financial actions (`CREATE_INVOICE`, `UPDATE_CRM`, etc.) via `KeyCortexActionsService`; autonomous action execution requires explicit user confirmation (`LIB-00275`).
- **Repository security checklist `[HISTORICAL]` / `[OPEN]` (`LIB-00275`):** The `2026-06-25` operational checklist inside `SECURITY.md` records `pnpm audit` passing (1 high, 2 moderate residual) and Trufflehog secret scan (`continue-on-error`), while listing **GitHub Advanced Security (GHAS)**, **CodeQL analysis** (`.github/workflows/codeql.yml`), **Dependabot alerts/security updates**, and **secret scanning push protection** with **unchecked boxes** (`Not yet configured` / `Not enabled`). Because later governance decisions (`C02.3` `D-332`) record repository security controls, live GitHub security settings must be verified before treating these items as either absent or complete. See `C09.12` `[OPEN]` item 3.

---

## C09.4 Service-Level Objective (SLO) Baseline (`LIB-01127`)

Absorbed from `LIB-01127` (`docs/ops/SLO.md`, 2,732 B).

### Proposed Availability Target `[TARGET]` / `[OPEN]` (`LIB-01127`)
- **Status:** Explicitly marked **Proposed baseline (`99.5%`) — the target number belongs to the owner** (once confirmed/updated by owner ruling, record in `SLO.md` and `SLO_TARGET_PCT`) (`LIB-01127`).
- **Target availability:** **`99.5%`** per probed endpoint over a **rolling 30-day UTC window** (`today - 29 days` through `today`), corresponding to a **`0.5%`** monthly error budget (`~3h 36m / 30 days`) (`LIB-01127`).
- **SLI definition (two independent endpoints tracked separately):** `.github/workflows/uptime-monitor.yml` runs `scripts/uptime-monitor.sh` every **5 minutes**, maintaining a bounded per-UTC-day `{good, total}` tally in `STATE_FILE` independently for each probe (`LIB-01127`):
  1. `web.healthz` (`GET /api/healthz`): HTTP `200` with JSON `"apiReachable":true`.
  2. `api.readyz` (`GET /readyz`): HTTP `200` with JSON `"ok":true`.
- **Alerting policy (`LIB-01127`):**
  - Prints `availability_30d` and `error_budget_remaining` for both endpoints on every run.
  - Emits **one** `SLO_BUDGET_EXHAUSTED` alert per endpoint (via `SLACK_WEBHOOK_URL`, `ALERT_WEBHOOK_URL`, `ALERT_EMAIL`) when that endpoint transitions from healthy (`budget_exhausted: false`) to exhausted (`availability < SLO_TARGET_PCT` with at least `SLO_MIN_SAMPLES`, default `2`), without re-paging until recovery and subsequent re-exhaustion. Existing `FAIL_THRESHOLD` (`2`) `DOWN`/`RECOVERED` paging and exit codes (`0`/`1`/`2`) remain unchanged.
- **Explicit non-goals (`LIB-01127`):** Latency and error-rate SLOs (require APM/OTLP telemetry); automatic release freezes, deploy blocks, or KEY autonomy changes based on error-budget state (changing human authority requires an explicit owner ruling).

---

## C09.5 Testing Architecture & Proof Admission Standards (`LIB-00465`)

Absorbed from `LIB-00465` (`docs/TESTING.md`, 8,281 B).

### Zero-Flake & Zero-Skip Discipline `[IMPLEMENTED]` (`LIB-00465`)
- **No flaky test quarantine:** Flaky tests are treated as real defects and fixed or deleted, not parked; there is no accepted "flaky quarantine" list (`LIB-00465`).
- **Randomized execution order:** Test runner enforces `sequence.shuffle: true` to expose hidden cross-test state coupling (`LIB-00465`).
- **`0 skipped` mandatory gate:** Skipping tests silently in CI or proof suites is prohibited (`0 skipped` required for admission) (`LIB-00465`).

### Local Proof Isolation & Exact-Head Receipts (`LIB-00465`)
- **Resource admission guard (`admit-resources.mjs`):** `pnpm test:local` runs `admit-resources.mjs` before tests execute, blocking non-local database/Redis/external target URLs **and** refusing query-string target overrides (`?host=`, `?port=`, `?user=` ...; refusal code `KF_PROOF_RESOURCE_TARGET_OVERRIDE`) so local proofs can never accidentally touch staging or production infrastructure (`LIB-00465`).
- **Manifest proof receipts (`run-manifests.mjs`):** Generating an exact-head proof receipt requires the runner to run the suites itself from the committed manifests on a clean git working tree; with `--skip-build` it refuses a `dist/` older than the newest `apps/server/src` file (`LIB-00465`).
- **Test layers (`LIB-00465`):** Server Vitest unit/controller/service, smoke and integration/e2e (`test:ci` runs all), web Vitest unit/structural specs and Playwright e2e (not in CI), and proof manifests (`LIB-00465`).

---

## C09.6 Frontend Page Audit Baseline (`LIB-00266`)

Absorbed from `LIB-00266` (`FRONTEND_PAGE_AUDIT_REPORT.md`, 32,055 B — complete 79-page surface audit).

### Aggregate Audit Scorecard `[HISTORICAL]` (`LIB-00266`)
- **Surface audited:** **`79` Next.js App Router pages** under `apps/web/src/app/app/**/page.tsx` (`LIB-00266`).
- **Breadcrumb-to-heading alignment (`LIB-00266`):**
  - `52` pages: **Exact** match.
  - `12` pages: **Partial** match.
  - `15` pages: **Mismatch** (including redirect pages, `/app/learn` showing heading `MasterClass`, `/app/marketplace` showing heading `Commerce`, and nested settings/profile/module label mismatches).
- **Stub / non-functional controls (`LIB-00266`):** **`5` stub buttons detected across `3` pages** (4 section-card links pointing to `href="#"` on `/app/financial-flow` and `/app/governance-flow`, and 1 empty `onClick` on `/app/expenses`).
- **UI flatness / visual hierarchy scores (1–5 scale, `LIB-00266`):** **`31` pages scored low (`<= 2/5` or flat/minimal)** requiring card elevation, subtle borders/shadows, structured spacing, and polished empty states.
- **Placeholder `/app/build/*` shell pages (`LIB-00266`):** Multiple `/app/build/*` routes (e.g., `/app/build/connect/whatsapp`, `/app/build/automate/flows`, `/app/build/automate/workflows`, and sibling build module shells) rendered `ModuleShell` with `'content coming soon'` at audit time (`2/5` flatness) and were flagged either to implement real workflows or to remove from navigation until live.
- **High-craft reference pages (`5/5` flatness, `LIB-00266`):** Core flagship surfaces such as `/app/flows` and select main domain workspaces achieved `5/5` visual depth and exact breadcrumb alignment, providing the benchmark pattern for lifting remaining pages.

---

## C09.7 Whole-Product Strategic & Architectural Audit (`LIB-00267`)

Absorbed from `LIB-00267` (`KEYFLOWOS-PRODUCT-AUDIT.md`, 53,844 B).

### Eight-Axis Product Evaluation `[HISTORICAL]` (`LIB-00267`)
| Axis | Grade | Key Findings (`LIB-00267`) |
| --- | --- | --- |
| Architecture | **B** | Solid NestJS/Next.js/Prisma monorepo foundation, event bus, and multi-tenant scoping; fragmented overlap across parallel domain modules. |
| UX & Calmness | **C+** | Feature sprawl, dense navigation chrome, competing sidebars/headers, and inconsistent module layouts increase cognitive load for SMB owners. |
| Workflow Coherence | **B-** | Individual modules (CRM, Bookings, Commerce, Flows) work, but cross-module handoffs (lead -> booking -> quote -> invoice -> payment -> follow-up) need tighter zero-friction chaining. |
| Modularity | **B+** | NestJS module isolation and event-based loose coupling; several domains overlap in ownership. |
| Tiering & Packaging | **D** | Weakest axis: no progressive disclosure — no beginner mode, capability gating, or gradual reveal. |
| AI Readiness | **B+** | `useModuleAi` -> `AiCommandHub` pattern, per-module AI services, and cross-module agents; weakness: 5+ scattered AI entry points. |
| Competitive Fit | **B** | Distinct advantage in Caribbean/emerging-market SMB fit (TTD/regional payments, unified OS vs fragmented SaaS stack) if UX is simplified. |
| Platform Readiness | **B-** | Event system, webhook dispatcher, and marketplace show platform thinking; marketplace is a browsing page, no documented third-party API contract, workflows not user-configurable. |

### Core Strategic Recommendations `[TARGET]` / `[HISTORICAL]` (`LIB-00267`)
- **Calm-first decluttering:** Collapse sprawling nav trees into a coherent cockpit + focused workspaces, use module enable/disable to simplify the sidebar, and standardize empty states, loading states, and primary CTAs (`LIB-00267`).
- **Canonical `13`-entity ownership model (§7.2):** Consolidate duplicated domain records into 13 clear semantic owners (`Business`, `Contact`, `Product`, `Service`, `Booking`, `Invoice`, `Quote`, `Payment`, `Campaign`, `Lead Form`, `Expense`, `Notification`, `Staff`) with unambiguous cross-references (`LIB-00267`).
- **Unified `Cmd+K` / KEY command interface:** Adopt the command palette (`Cmd+K`) as the one AI entry point with context-aware module tools (`LIB-00267`).
- **Tiered capability reveal:** Starter (`CRM + Bookings + Commerce`), Growth (`+ Marketing, Store, Expenses`), Pro (`+ Reports, Projects, Automations, AI copilots`), Custom (`module selection + workflow builder`) (`LIB-00267`).


---

## C09.8 Fork-Close Deploy, Schema Deployment, Native DAST & Operational Scripts (`LIB-00431`, `LIB-00462`, `LIB-00463`, `LIB-00471`, `LIB-01233`, `LIB-01234`)

### Fork-Close Production Deploy Record (`LIB-00431`, `docs/FORK_CLOSE_DEPLOY.md`) `[HISTORICAL]` / `[IMPLEMENTED]`
- **Executed deploy (`2026-08-09 13:33 UTC`, commit `8394e9529c5e`):** Upgraded production from `hotfix/tenant-security-2026-08` (`4e1b64a`, 221 commits behind) onto `main` and retired both fork branches. Applied `6` migrations after resolving `0_baseline` (`31` total rows in `_prisma_migrations`, incl. `17` historical squashed names); verified `443` tables (strict superset of `433/433` `0_baseline` tables), `2,174` routes mapped with zero errors, `/` HTTP `200` in `175ms`, dropped `conversation_threads`/`conversation_messages` (contained only 1 synthetic smoke-test thread on a fictional `555` number already in `key_inbox_threads`), and verified partial expression index `bank_transactions_account_external_id_key` via `\di` (`LIB-00431`).
- **Box facts & operational hazards codified (`LIB-00431`):** Host has no `node` binary (Prisma runs inside `keyflowos-api-1`; `/opt/keyflowos` single-branch clone requires `git fetch origin <branch>`); `pg_dump` backup to `/root/pre-deploy-<stamp>.sql` verified non-empty before deploy; image tag swap is never a complete rollback once destructive migrations run (full rollback requires checkout + rebuild + `psql` SQL restore); never pipe build exit codes (`pnpm typecheck | tail` masked failures); `deploy.sh` fixed in `8394e952` so stripped `:latest` tags fall back to `docker commit` rather than aborting. **Caveat:** production was single-tenant (one business, one user, one membership), so guard specs at the deployed commit are stronger tenancy proof than a live probe (`LIB-00431`).

### Schema Deployment Postmortem & `V1-83` Adoption Gate (`LIB-00462`, `docs/SCHEMA_DEPLOYMENT.md`) `[HISTORICAL]` / `[IMPLEMENTED]`
- **2026-08-03 forensic findings (`LIB-00462` §0–§3):** Corrected an earlier false doc (`1f2bd678` claiming 11 tables). Verified `19` archived migrations contained DDL for `404` tables, while `prisma migrate deploy` on a virgin DB created only `1` table (`_prisma_migrations`) before crashing (`P3018` / `42P01`) because `20250626_add_key_connector_fields` sorted before `20251128000000_baseline_full_schema`; `schema.prisma` required `433` tables (`430` models + `3` implicit m-n join tables), leaving `29` tables uncreated by any migration. Replaced with `0_baseline` + `CREATE EXTENSION IF NOT EXISTS "vector";` and `pgvector/pgvector:pg16`, verified by a 10-agent SQL audit (`433` tables, `16/16` enums, `1,641/1,641` defaults, `179/179` unique indexes, `534/534` FKs). Dumped `12` local orphan objects (`11` tables + `1` column from unmerged `c7ab974a`, 5 holding single test rows) with data to `prisma/migrations-archive/ORPHAN_TABLES.sql` (restore verified); separate `CLOSE_LOCAL_DRIFT.sql` (not yet applied) removes the `Test Payroll Clerk` `org_assignments` row and dead contact-only columns (`LIB-00462` §4).
- **2026-11-03 `V1-83` (`D-62`) enforcement (`LIB-00462` §2–§3, §5):** `scripts/post-merge.sh` (step `[4/4]`) and `scripts/start-cloud-app.sh` run `prisma migrate deploy` + `scripts/assert-contact-identity-uniques.sql` (protecting partial `*_live_key` uniques from `20261101000000_contact_partial_identity_uniques`, which `prisma db push` drops and `prisma migrate diff` cannot see); proved by `apps/server/test/schema-sync-path.integration.test.ts` (static lexical scan notes variable-indirected commands are not caught). **Critical review correction:** On `db push`-maintained DBs, never resolve `20261101000000_contact_partial_identity_uniques` unless both `*_live_key` indexes exist; follow `MAINTENANCE.md` adoption first (`LIB-00462` §3, §5).

### Native DAST Gate, Manual HawkScan & Vanta Compliance (`LIB-00463`, `docs/SECURITY_DAST_SETUP.md`) `[IMPLEMENTED]` / `[TARGET]`
- **DAST (Native) — required PR gate (`V1-13`, `.github/workflows/native-dast.yml`, `[IMPLEMENTED]`):** Runs on every PR to `main` + `workflow_dispatch` with zero third-party accounts or repo secrets (ephemeral signing/encryption keys; loopback `127.0.0.1:3001` only, refusing non-loopback targets). Job 1 runs `node --test scripts/security/tests/native-dast.spec.mjs`; Job 2 boots compiled API against `pgvector/pg16` + Redis with real migrations and runs `node scripts/security/native-dast.mjs scripts/security/native-dast-manifest.json`. Enforces AuthGuard-first contracts (anonymous → `401`/`403`; malformed/forged/`alg: none`/expired/wrong-aud/foreign-iss → `401`; valid non-member → `403`; any `404`/`5xx`/`2xx`/`3xx`/stack-frame/Prisma marker fails; exit `0`=pass, `1`=probe fail, `2`=config refused). Guarded by `workflow-integrity.spec.mjs` (no path filter, no `continue-on-error`, no dormant guard) (`LIB-00463`).
- **DAST (HawkScan) — manual only (`V1-30` / `D-22` / `PRS-M08`, `[IMPLEMENTED]`):** `.github/workflows/hawkscan.yml` + `stackhawk.yml` demoted to `workflow_dispatch`-only (retains `continue-on-error: true`, excludes SSE `/healthz/events` & webhooks) because absent `HAWK_API_KEY` previously produced vacuous green runs. Coverage caveat: API ships no OpenAPI spec, so unauthenticated spider mainly hits `/`; adding non-prod `@nestjs/swagger` `/openapi.json` and disposable `HAWK_TEST_JWT` remains `[TARGET]` (`LIB-00463`).
- **Vanta compliance (`[TARGET]`):** Configuration-only (no repo code); connect Vanta to GitHub org, DB, hosting, and SSO, mapping branch protection, required checks, `SECURITY.md`, Sentry, secret scanning, and Native DAST (`LIB-00463`).

### Archived Replit-Independence Pass (`LIB-00471`, `docs/archive/AUDIT_REPORT.md`) `[HISTORICAL]` / `[DEPRECATED]`
- **Explicit archive banner (`2026-07-20`):** Superseded by `MIGRATION.md` and `DEPLOYMENT.md`; kept for historical record only (`LIB-00471` L1). Documents Task `#174` (`2026-05-01`) removing `@replit/object-storage` in favor of S3 (`core/object-storage/*`), introducing `runtime-urls.ts` and `62`-var `.env.example`, plus `2026-05-04` hardening passes (`#304` `NotificationsModule` TDZ fix, 4 lint errors, and `REPL_SLUG`/`REPL_OWNER` CORS block, confirming the 11 section-6 TS errors were already resolved by intervening feature work; `#311` 19 `pnpm.overrides` cutting `pnpm audit --prod` from `51` → `3`; `#312` Dockerfile `prisma` CLI fix; `#321` NestJS `11.1.19` eliminating `GHSA-36xv-jgw5-4q75`; `#322` removing `@uppy/*` & `lodash` advisories down to `0 high / 1 moderate`) (`LIB-00471`).

### Operational & Intelligence Scripts (`LIB-01233`, `LIB-01234`) `[IMPLEMENTED]`
- **`scripts/dev/README.md` (`LIB-01233`):** Local-only development helpers (`gen-admin-token.ts`, `get-dev-user.ts` for synthetic `dev@keyflow.local`) that strictly enforce `NODE_ENV=development` at runtime and exit immediately in staging/production.
- **`scripts/intelligence/README-project-thread-harvester.md` (`LIB-01234`):** Read-only CLI `python scripts/intelligence/project_thread_harvester.py --input <path> --output <dir> [--project-term ...] [--no-redact]` ingesting ChatGPT `conversations.json` / transcripts into 5 artifacts (`threads.jsonl`, `messages.jsonl`, `candidates.jsonl`, `coverage.json`, `review-queue.md`) for reconciliation (non-canonical evidence only; no API enumerates ChatGPT Project threads). Safety contract: writes ONLY outside every git work tree or inside git-ignored top-level `.artifacts/` (no override; exits `0`=ok, `2`=partial parse error, `3`=output refused). Redacts provider tokens/PEM/URL-creds/headers/assignments by default, with explicit `2026-11-13` verified gaps (unnamed prose passwords, `:=`/`=>`, double-escaped JSON, **values with spaces** truncating redaction at first space, and **values inside fenced code blocks under sensitive labels** not redacted — treat all outputs as sensitive local-only files) (`LIB-01234`).

---

## C09.9 Historical Domain, UI/UX, FTUE, Connector, Calendar, Storefront & Tenant-Model Audits (`LIB-00430`, `00433`, `00439`, `00444`, `00466`, `00482`–`00490`)

All items below are dated point-in-time static audits (`[HISTORICAL]`, with embedded design recommendations `[TARGET]`); later `C06` delivery waves remediated several findings.

### Repo, Frontend, UI/UX & Feature Audits (`LIB-00433`, `LIB-00439`, `LIB-00444`, `LIB-00466`) `[HISTORICAL]`
- **UI/UX Audit (`LIB-00466`, `2026-05-12`, Kimi Code CLI, 10 screens, no rendered screenshots):** Scored Cockpit `52/100` (`21` stacked components), Commerce `64/100` (7 tabs, 5 simultaneous banners), CRM Pipeline `61/100`, Bookings `63/100`, Calendar `58/100*` (est.), Settings `48/100` (partial), KEY/AI `55/100` (`8+` separate AI entry points), Storefront `55/100*` (est.), Public Booking/Payment unaudited. Identified 7 cross-cutting P0/P1 findings (6-layer chrome pushing content 400–600px down, AI entry-point sprawl, banner fatigue, module-first nav) and warned *"Do not start visual redesign until Phase 2 (IA) is complete."*
- **Frontend CRUD Audit (`LIB-00433`, `2026-05-15`, Kimi Code CLI):** Audited `116` `/app/` `page.tsx` routes and `13,292`-line `lib/client.ts` (`~500+` functions across 34 domains); flagged `kf_token` in `localStorage` (XSS risk), no TanStack Query / `react-hook-form` / virtualized lists, hardcoded `TTD` fallback, CSV-only export as of May 15, and missing frontend test files in audited dirs.
- **Complete Feature Audit (`LIB-00439`, `2026-05-17`, Kimi Code CLI):** Cataloged `47` modules across `65+` controllers / `50+` routes / `180+` models: *"~30 real features, only ~18 discoverable."* Rated Finance/Payments `9/10`, Storefront/AI/CRM/Bookings/Connect `8/10`, while Time Tracking/Task Assignments (`1/10`), Communications/Growth/Documents/Payments settings/Gamification (`2/10`) were hidden or broken; surfaced 5 redundancy clusters (4 dashboards, 2 calendars, 2 revenue views, 3 content tools, 2 project tools) and proposed consolidating nav from `35+` to `18` items.
- **Repo Audit & Stabilization (`LIB-00444`, undated, Next.js 16 / React 19):** Mapped 6 core + `34` feature server modules, `packages/db/src/middlewear` typo duplicate candidate, and 4 stabilization passes (`12A` auth/workspace; `12B` `businessIntent` stripped by `ValidationPipe`; `12C` blank `""` email/phone rejected by `@IsEmail()`; `12D` `PublicCreateBookingDto.startTime` `@IsISO8601()`). *(Note: internal self-contradiction on L257 claiming zero code changed — surfaced in `C09.12`.)*

### Financial Flow Audits (`LIB-00430`, `LIB-00483`) `[HISTORICAL]`
- **Financial Flow Audit Report (`LIB-00430`, `2026-06-09`, Kimi Code CLI):** Assessed `FIN1–FIN8` ledger (`LedgerEntry` `Decimal(18,4)`, `PostingService`, CSV bank reconciliation `±0.01`/`±3d`/`≥0.5` overlap, `TaxLiability` filing/amendment, Stripe/PayPal/WiPay, QuickBooks/Xero) at **`~75%` complete for 100% accounting control**: `10` Strong, `9` Partial (no dedicated TB/GL UI, manual CSV bank only, no formal `FiscalYear` period close, no FX revaluation, static demo data in budgeting bar chart), `3` Missing (Fixed Assets, Payroll, Credit/Debit Notes); listed `14` High/Medium + `9` Low gaps and a 3-phase `[TARGET]` roadmap.
- **Financial Flow Module Code Review (`LIB-00483`, `2026-06-11`, read-only):** Summary table tallied **`15` High, `40` Medium, `15` Low (`70` total)** across FE (`F1`–`F18`), BE (`B1`–`B28`), DB/Schema (`D1`–`D18`), plus Cross-Cutting (`C1`–`C3`) *(body enumerates 11 FE Medium `F4–F14` vs 8 in summary table)*. Key High defects: `F1` forecast DTO mismatch; `B1` querying nonexistent `Expense.nextRunDate` via `as any`; `B2` partial invoice counted at full `inv.total`; `B3` credit-note `'INVOICE'` vs `'Invoice'` mismatch; `B4` reconciliation ignoring `openingBalance`; `B5` 60s Redis cache never invalidated; `B6` `cash-reserve.service.ts` cross-tenant `update`/`delete` before `businessId` check; `B7`/`B10` GET `/overview` mutating DB (seeding accounts / upserting 25 `RevenueAction` rows even for read-only users); `B8` swallowed Redis errors; `D1` `Float` monetary columns contradicting schema `Decimal(18,4)` rule; `D2` missing `@@index([accountId, date])`.

### FTUE / Onboarding Audit Trajectory (`LIB-00484`, `LIB-00485`, `LIB-00486`, `LIB-00487`) `[HISTORICAL]`
- **Chronology warning (`[OPEN]` in `C09.12`):** Based on actual code symbols audited, technical progression is **`LIB-00484` (`2026-06-30`) → `LIB-00486` (`2026-06-30`) → `LIB-00487` (`2026-07-02`) → `LIB-00485` (file header dated `2026-06-26`, yet inspects post-`LIB-00487` artifacts `oauth-pkce.ts`, `pendingStepRef`, `entity-type.helpers.ts`)**.
  - **`LIB-00484` (`2026-06-30`, `feat/key-phase-1-organ-maturation`):** Sole numeric FTUE scorecard — UI/flow `~7/10`, reliability `~4/10`, data consistency `~5/10`, tests `~5/10`; `36` findings (`6` Critical `C1–C6`, `15` Major `M1–M15`, `15` Minor `m1–m15`: non-atomic `autoConfigureFromTemplate`, hanging `CompletionStep`, fail-open `useGenomeGate`, write-only intake chat, dropped OAuth `refresh_token`/referral, missing `middleware.ts`, inverted `hasEmployees`).
  - **`LIB-00486` (`2026-06-30`, post-hardening re-audit):** Cleared `/app/onboarding` 404 false positive; logged `35` findings (`6` P0/P1 blockers incl. missing storefront slug, `isPopulated(false)`, no Command Center `ensureWorkspace()`, hash-only OAuth breaking Supabase PKCE; `5` P1 integration gaps; `8` + `10` = `18` P2 data/UX gaps; `6` P3 polish).
  - **`LIB-00487` (`2026-07-02`, post-hardening re-audit):** Verified `5` fix areas (`19` passing username-availability unit tests, transactional slug generation, boolean `isPopulated` + `hasEmployees`, `ensureWorkspace()` + `safeResolve`); `18` findings remained (`6` P1 incl. hash-only OAuth / `?step=` deep links / optimistic rollback / `GENOME_GATE_BLOCKED` body, `11` P2, `1` P3).
  - **`LIB-00485` (header `2026-06-26`, read-only on post-`LIB-00487` code):** Logged `37` numbered findings (`1` P0 `#1` `TemplatePickerStep` duplicate `useOnboarding()` instance; `6` P1 `#2–#7` incl. `pendingStepRef` step skip, `?step=complete` stranding, PKCE `Math.random()` fallback, `UpdateBusinessDto` allowing direct `onboardingComplete` bypass; `22` P2 `#8–#29`; `8` P3 `#30–#37`) and explicitly cleared `5` non-issues (PKCE verifier cleared early, middleware dot-path bypass, `from` query injection, login/signup PKCE mismatch, weak OAuth state randomness).

### Connectors, Master Calendar, Storefront & Tenant-Model Inventories (`LIB-00482`, `LIB-00488`, `LIB-00489`, `LIB-00490`) `[HISTORICAL]` / `[IMPLEMENTED]`
- **Connectors Functional Inventory (`LIB-00482`, Certification Phase 1):** Audited all **`22`** registered connectors across 6 families (`6` Google OAuth plaintext `Business` cols, `1` Microsoft OAuth plaintext cols, `4` Social, `3` Webhook-form, `7` Commerce/Accounting/Email-marketing encrypted, `1` WhatsApp encrypted). Remediation commits `11444c71` (`4` social → `UNSUPPORTED`) and `809d7fb8` (`13` others → `PULL_SYNC_NOT_IMPLEMENTED`) eliminated silent-success `sync()` stubs (`17` explicit unsupported + `3` webhook-form no-`sync()` + `2` genuine `gmail`/`google_forms` = `22`), locked by `connector-sync-not-implemented.spec.ts` (`14` tests) and `connector-sync-modes.ts`. *(Internal contradiction on `google-calendar.sync` surfaced in `C09.12`.)*
- **Master Calendar Audit (`LIB-00488`, commit `347c47f3`, `5,443`-line schema, Phase 1 C0, audit-only):** Mapped `6` server surfaces, `13` web surfaces (`4` overlapping calendars across Bookings, Marketing/Social, Keyflow Command [`keyflow-command/components/unified-calendar.tsx`]), `49` date-bearing Prisma models, `7` Google Calendar columns on `Business` (`GOOGLE_STATE_SECRET` 10m HMAC state, `supportsWebhook: false`), `8` EventEmitter2 events (missing `calendar_event.deleted`), `C1–C7` gap buckets, and `10` risks (two-disconnect drift, non-event-driven Booking→Google push, double-booking gaps, `smokeTest` writing to `primary`, swallowed token-refresh failures).
- **Storefront / Presence Audit (`LIB-00489`, Phase S0 baseline):** Mapped `10` public web routes (correcting assumption: no `/store` or `/p/` on disk; sole tenant storefront is `1,485`-line `/book/[slug]`), `5` in-app management routes (no `/app/site`), `5` controllers (`site`, `bookings`, `commerce`, `marketplace`, `identity` — flagging unguarded public `commerce` products, unguarded `identity` business endpoints, unauthenticated `site` analytics), `23` Prisma models, `8` modules, `4` public flows, `3` parallel Product & Service CRUD paths, and `19` gaps (`G1`–`G19`, incl. `G7` silent inventory oversell and `G19` CASH-only `scripts/verify-presence.sh`).
- **Tenant-Model Inventory (`LIB-00490`, Phase 2A, `430` models / `12,398` lines):** Explicit caveat: ***"Do not treat this as proof of enforcement."*** `Business` is the sole tenant boundary (`0` `Workspace` models). Exact tally of `430` models: `335` `TENANT_DIRECT` (`10` optional `businessId`), `68` `TENANT_INDIRECT`, `7` `SECRET_CREDENTIAL`, `14` `AMBIGUOUS`, `3` `SHARED_REFERENCE`, `1` `PLATFORM_GLOBAL` (`User`), `1` `USER_SCOPED` (`Session`), `1` `AUDIT_SYSTEM` (`AuthAuditLog`). Confirmed `2` defects: (1) `Business` stores **14 plaintext OAuth token columns**; (2) `TaskAssignment` is in `BUSINESS_ID_MODELS` (`packages/db/src/client.ts:78`) despite having no `businessId` column (fails closed with Prisma error). Access surface reported verbatim as `≈ 7,600` call-sites (`12` listed Prisma ops sum to `6,602` — noted in `C09.12`), `19` raw-SQL sites, `102` `$transaction` files, and `≈ 1,900` global-`id` `findUnique`/`update`/`delete` sites (`1,902` exact).

---

## C09.10 KEY Subsystem Audits, Backlog, Role Replaceability & Critical Effectiveness Re-Verification (`LIB-00476`–`LIB-00481`)

### KEY Audit Report & 33-Item Backlog (`LIB-00477`, `LIB-00476`, `2026-06-29`, `feat/key-phase-1-organ-maturation`) `[HISTORICAL]`
- **Overall scores (`LIB-00477`):** Backend `~7/10`, Feature completeness `~5/10`, Test coverage `~6/10` (`~57` KeyCortex specs `~22%` ratio, `4` Key Inbox specs with 0 ingestion tests, `~27` Genome specs, `3` Command Center, `8` KeyAutonomy, `5` eval suites), Security/governance `~5/10`.
- **37 Cataloged Gaps (`LIB-00477`) & 33-Item Backlog (`LIB-00476`):**
  - **KeyCortex (`KC-1`..`KC-7`):** TODO no-op calendar/comms rollbacks (`P1-1`/`P1-2`), skipped semantic memory indexing (`P1-3`), placeholder voice audio storage (`P2-2`), unimplemented `ingestUrl` fetch (`P2-1`), `as any`/`forwardRef` debt, unwired value-learning loop, missing Business Office Copilot UI (`P2-14`).
  - **Key Connect / Inbox (`KI-1`..`KI-13`):** Critical dual ingestion models `IngestionItem` vs `KeyInboxThread` (`P0-5`), missing connector ingestion hooks (`P1-12`), ignored `intakeEnabled`/`autoApproveThreshold`/edits (`P1-6`..`P1-8`), unsigned Meta webhooks (`P0-3`), fail-open WhatsApp webhooks (`P0-4`), dead `WebhookDeliveryLog` (`P1-13`), missing `ModuleScopeGuard` on `key-inbox.controller.ts` (`P1-9`), legacy `/app/inbox/*` (`P2-9`), duplicate `key-connector` (`P2-10`), 0 ingestion tests.
  - **Business Genome (`BG-1`..`BG-9`):** Critical invalid `verificationStatus` `'VERIFIED'`/`'ASSUMED'` in `business-genesis.service.ts:448` (`P0-1`), dual Blueprint vs fact scoring (`P2-3`), missing unified `KeyGenomeService` (`P2-4`), Genome Chat bypassing `GenomeFact`/`GenomeEvidence` (`P2-5`), missing readiness recompute (`P2-6`), `genomeDnaConfidence` copy bug, missing constitution auto-version (`P2-7`), narrow `GenomeGateGuard` (`P2-8`), missing fact/experiment tests (`P1-10`).
  - **KeyAutonomy / Command Center (`KA-1`..`KA-8`):** Critical unwired `SafetyShellService` (`P0-2` — *later wired for `check()` per `LIB-00480`*), log-only `rollback()` (`KA-2`), missing `AutonomyOrchestratorService` tests (`P1-4`) & `as any` casts (`P1-14`), `$executeRawUnsafe` in `SemanticMemoryService.store()` (`P1-5` — *later remediated per `LIB-00480`*), narrow `inferScope()` (`P2-12`), unexposed `ComplianceMapService` (`P2-11`), missing web `CommandCenterItemType` values (`P2-13`).

### Role Replaceability & Capability Assessments (`LIB-00478`, `LIB-00479`, `LIB-00481`, `2026-06-29`) `[HISTORICAL]` / `[TARGET]`
- **`KEY_CAPABILITIES_ASSESSMENT.md` (`LIB-00478`):** *"Architecture is not capability."* KEY is a strong co-pilot / partial low-risk operator, NOT safe unsupervised in customer-facing, financial, or compliance roles, and cannot yet claim self-improvement (`90%` unescalated completion / `<1` escalation target unproven). Estimates `% Replaceable Today` across roles (`60–70%` data entry, `50–60%` AR clerk, `40–50%` scheduling/bookkeeper, `35–45%` EA/CoS, `30–40%` L1 support/ops, `10–20%` AE/CFO/strategy), lists 7 blockers, and sketches a 4-phase `[TARGET]` roadmap (`A` Trust 4–6w, `B` Coherence 6–8w, `C` Competence 8–12w, `D` Self-improvement 12–18w).
- **`KEY_CURRENT_VS_TARGET.md` (`LIB-00479`) & `KEY_ROLE_REPLACEABILITY_MATRIX.md` (`LIB-00481`):** Classify roles across `22` functional domains as `R` (Replaceable: digital + rule-based + low liability), `P` (Partially Replaceable: judgment/exceptions/relationships), or `N` (Not Replaceable: physical/licensed/high-trust/creative leadership). `LIB-00479` maps `185` role rows (`19 R`, `106 P`, `50 N`, `8 R/P`, `1 P/R`, `1 N/P`); `LIB-00481` maps `185` section table rows (`19 R`, `106 P`, `50 N`, `8 R/P`, `1 P/R`, `1 N/P`) vs `155` summary bullets (`23 R`, `95 P`, `37 N`) — internal table-vs-summary inconsistency recorded in `C09.12`.

### Critical Effectiveness Re-Verification at `2026-08-11` HEAD (`LIB-00480`, `KEY_EFFECTIVENESS_RATING.md`) `[HISTORICAL]` / `[IMPLEMENTED]`
- **Two-score headline verdict (`~120k LOC` across `ai`, `key-cortex`, `key-autonomy`):** **`≈ 7/10`** as a governed SMB operations co-pilot vs **`≈ 3/10`** as an autonomous "conscious digital employee."
- **Code-verified `2026-08-11` HEAD findings & stale-audit corrections (`LIB-00480`):**
  - **Strongest (`5/5`):** Tiered governance (`flow-orchestrator.ts:1766` → `governance.evaluate()`, fail-closed to `restricted` at `ai-oversight.ts:321` proved by `ai-oversight-fails-closed.spec.ts`).
  - **Remediated (marking `LIB-00476`/`LIB-00477` stale):** `SafetyShellService.check()` IS wired at `key-action-executor.ts:31` (superseding `KA-1`/`P0-2`), though `rollback()` (`safety-shell.service.ts:113`) remains unwired and now explicitly refuses to fake success; `SemanticMemoryService.store()` now uses parameterized `$executeRaw`/`$queryRaw` (`:42,88,138`, superseding `KA-5`/`P1-5`); all **`6`** fail-open checks in `eval-harness.ts` were fixed fail-closed in commit **`4b74c873`**.
  - **Confirmed oversold / broken (`2026-08-11`):** Consciousness stack (`1,617` L) has 1 caller (`flow-orchestrator.ts:823`) skipped on any action verb; `KeyCortexEthicsService` is injected only inside consciousness (unreachable by writes); two duplicated AI stacks (`~282` flow tools / `389`-case dispatch vs `207` cortex capabilities, only 4 bridged; orchestrator handler spec coverage `115/282 = 41%` ratcheted by `handler-coverage-ratchet.spec.ts`, `167` unnamed); `knowledge-ingestion` dormant; `KEY_10_ROADMAP_v2.md` "10/10 delivered" claim contradicted by `LIB-00477` 3 days later. Documentation credibility: engineering/audit docs `4.5–5/5` vs vision/roadmap docs `2–3/5` (`LIB-00480`).

---

## C09.11 Intelligence Backward Re-Audits, Whole-System Re-Audit & Layer-3 Orchestration Audit (`LIB-00787`, `00788`, `00790`, `00793`, `00797`, `00849`, `00850`, `00855`, `00858`, `00873`, `00964`)

Every document in this section states production implementation is not authorized; all but `LIB-00850`, `LIB-00858`, and `LIB-00964` also state no runtime proof was executed (read-only architectural convergence verification `[HISTORICAL]` / `[TARGET]`).

### Nine Backward Re-Audits (`2026-09-05` to `2026-09-10`) `[HISTORICAL]` / `[TARGET]`
| `libId` | Date / `main` Anchor | Target Under Audit | Verdict & Key Boundaries Confirmed |
|---|---|---|---|
| `LIB-00787` | `2026-09-05` (`168732d0` / `d7c5b86c`) | `J1/J25/J2/J15/J6/J14/J23/J18` (`KF-REC-048`, `F160/C110`) | **Target root NOT invalidated; no new F/C ID.** Revalidated 16 cross-mesh invariants & 39 proof obligations; 5 precision refinements (effect claim vs attempt lease, webhook `RECEIVED != CLAIMED != APPLIED`, Recovery Control Twin as derived lens, Adaptive Recovery Budget envelope bound, derivative attention/causal layers); rejected 7 parallel-truth mega-tables; named 4 candidate vertical slices. |
| `LIB-00788` | `2026-09-06` (`168732d0`) | `K4` Business Knowledge (`KF-REC-049`, `F161–166`, `F175–178`, `C111–116`, `C125–128`) | **K4 NOT invalidated; no new F/C ID; no RDF/graph/unlearning DB.** All 10 journeys survive; `J19` admitted as material K4 constellation member; 12 refinements into `KF-REC-049` (revision identity, bitemporal valid/system time, consumer-specific `EpistemicEligibility`, `OUTCOME_UNKNOWN` blocks causal learning, verifiable correction completion, retained history ≠ active truth); 16 future proofs `P1–P16`. |
| `LIB-00858` | `2026-09-06` (`9bff44f8`) | `J17` Operator Attention (`KF-REC-051`, `F179–184`/`C129–134`) | **`KF-REC-051` NOT invalidated; no universal command table or priority scalar.** `IMPORTANT != ACTIONABLE != AUTHORIZED != OWED != RECOVERABLE != EXECUTED != RESOLVED`; 8 precision refinements & 8 assurance metrics (monitoring only, never control variables); high priority never bypasses current Clearance. |
| `LIB-00850` | `2026-09-06` (`4e9f60c6`) | `J7/K10` Financial Truth (`KF-REC-052`, `F185–196`/`C135–146`) | **Earlier target survives; no new ID.** Strengthened 5 whole-system laws (`CUSTOMER PAID != CASH POSITION CONVERGED`, `TRANSPORT COMPLETE != FINANCIAL COMPLETION`, closed-period `REVERSE` creates new current-period posting rather than mutating history); `J3/J4/J17/J18/J23/K8–K11/K3` all survive. |
| `LIB-00849` | `2026-09-06` (undated SHA) | `J3/J4` Commercial Relationship (`KF-REC-053`, `F197–205`/`C147–155`) | **No earlier target refuted; no universal runtime.** J17 must admit absence-derived attention (`F199`/`F201`); J18 binds `CommercialObligationId` to stable `EffectId`; J23 emits `WorkOccurrence` without fabricating Invoices; defined `28` proof obligations `PF-J34-COM-001..028` & `12` unexecuted fault injections `FI-J34-COM-01..12`. |
| `LIB-00790` | `2026-09-07` (`4e9f60c6`) | `J10` Commerce & Fulfilment (`KF-REC-054`, `F206–214`/`C156–164`) | **`KF-REC-054` NOT invalidated; J10 PROVISIONALLY CONVERGED.** All 7 boundary checks (`J7, J3/J4, J18, J23, K9, J17, K4`) PASS; `OrderOperationalState != PaymentCompletionEvidence`; `RequiredFulfilmentSet`/`StrategyEffectIdentity` survive replay; `ExternalEntityIdentity` provider-independent & business-scoped. |
| `LIB-00793` | `2026-09-07` (`8f173bfe`) | `J11` Contract Integrity (`KF-REC-055`, `F215–218`/`C165–168`) | **`KF-REC-055` NOT invalidated; J11 PROVISIONALLY CONVERGED.** All 12 ownership-matrix rows & 9 domain/kernel checks PASS; all 11 mega-runtimes (`EDMS/CLM`, parallel ledger/scheduler/governance) = `NO`; `ContractLifecycleState != RenewalDecision != RenewalOccurrence != RetentionDisposition`. |
| `LIB-00797` | `2026-09-07` (`8f173bfe`) | `J12` Document Evidence (`KF-REC-056`, `F219–221`/`C169–171`) | **`KF-REC-056` NOT invalidated; J12 PROVISIONALLY CONVERGED.** All 8 boundary audits PASS (no universal EDMS or second doc engine; retains `DocumentInstance` seam); `F219/C169` evidence admission, `F220/C170` Drive revision dedupe, `F221/C171` destructive disposition remain orthogonal roots. |
| `LIB-00855` | `2026-09-10` (`8f173bfe`) | `J5` Conversation → Action (`KF-REC-057`, `F222–227`/`C172–177`) | **`KF-REC-057` NOT invalidated; J5 PROVISIONALLY CONVERGED (reopen triggers: J13 & J22 dossiers).** All 9 kernel/journey collision checks PASS; `APPROVED != CLEARANCE_GRANTED`; model confidence ≠ `ControlEvidence`; zero direct listener on `key_inbox.action_executed` is NOT a new root (`F225` suffices). |

### Whole-System Re-Audit (`LIB-00873`, `WSR-2026-09-17-01`) `[HISTORICAL]` / `[TARGET]`
- **Anchors:** Intelligence `153a078b`, forensic baseline `8f173bfe` (`2026-09-17`; read-only, zero runtime tests).
- **Verdict:** ***"WHOLE-SYSTEM ARCHITECTURAL CONVERGENCE IS ADVANCED BUT NOT COMPLETE; IMPLEMENTATION/RUNTIME CONVERGENCE REMAINS UNPROVEN."***
- **Exact programme counts (architecture classification, NOT software completion %):** `23/25` (`92%`) journey dossiers (`Bucket A` 10 bounded target-aligned, `Bucket B` 6 advanced shared pools, `Bucket C` 7 active foundational/partial, `Bucket D` 2 missing: `J21`, `J22`); `12/12` (`100%`) kernel dossiers (`K1/K2/K3` foundational blockers; `K5/K6/K8` distributed; `K4/K7/K9/K10/K11/K12` strongest pools). Layer audit: Backend/data strongest; API/authority incomplete convergence; Frontend uneven; **Runtime proof weakest** (`J24` found integration `passWithNoTests: true`). Repaired 1 state-file drift (`CURRENT-STATE.yaml` lagged at 22/25 vs handoffs at 23/25). Named `6` primary implementation blockers (`B1–B6`), `10` reuse-not-rebuild seams, and a `3`-stage / `5`-wave (`A`–`E`) convergence plan (`LIB-00873`).

### Layer-3 Orchestration Convergence Audit (`LIB-00964`, `RD-03`, `2026-10-05`) `[HISTORICAL]` / `[TARGET]`
- **Anchor:** `main@6fdffc26` (7 subjects: LangChain, LangGraph, LlamaIndex, CrewAI, AutoGen, Pydantic AI, Microsoft Agent Framework; research/architecture only, no production mutation).
- **Verdict:** **Do NOT adopt an external agent/workflow runtime** as a second orchestration substrate; converge onto native TypeScript contracts composing with existing owners (`Architectural concept convergence: PROVISIONALLY CONVERGED`; `Implementation convergence: NOT YET`). Sampled real repo drift: `ai-output-contracts.ts` duplicates TS interfaces & handwritten validator; `IntentParserService.AVAILABLE_TOOLS` contradicts single `FLOW_TOOLS` registry. Defined **`10` canonical Layer-3 primitive candidates** (`CognitiveRunContext`, `ExecutableCognitiveContract`, `ProviderCapabilityProfile`, `StructuredOutputStrategyResolver`, `CapabilityView`, `CognitiveOccurrence`, `DurableCognitiveInterrupt`, `CognitiveEffectBoundary`, `RetryBudgetGraph`, `CognitiveTrace`), `2` test facilities, the delegation law `ChildBudget <= ParentRemainingBudget`, single durability owner law, and `11` pre-implementation proof obligations (`LIB-00964`).

---

## C09.12 Open Conflicts, Stale Audits & Unverified Claims (`[OPEN]`)

1. **`[OPEN]` Production hosting documentation split (`LIB-00265`, `LIB-00272`, `LIB-00428`):** `DEPLOYMENT.md` (`LIB-00265`) top banner and `docs/DEPLOY_RUNBOOK.md` (`LIB-00428`) establish **Hetzner VPS Docker Compose** (`/opt/keyflowos` + Caddy) as the sole live production host (with Render deleted 2026-08-08), while the legacy body of `DEPLOYMENT.md` still documents Railway/Vercel/Render/Fly and `MAINTENANCE.md` (`LIB-00272`) still documents Replit autoscale.
2. **`[OPEN]` Production API entrypoint drift (`LIB-00272` vs `LIB-00428` / `C10.2`):** `MAINTENANCE.md` (`LIB-00272`) shows a legacy `start-prod.sh` invoking `tsx`, whereas the production API Docker image ships compiled `apps/server/dist` (`LIB-00428`; NestJS decorator metadata requires compiled `tsc` output per `C10.2`).
3. **`[OPEN]` GitHub security tooling checklist vs later decisions (`LIB-00275`):** `SECURITY.md` (`LIB-00275`, 2026-06) leaves GHAS, CodeQL, Dependabot, and secret-scanning push-protection unchecked, contrasting with later repository hardening records (`C02.3` `D-332`).
4. **`[OPEN]` Unconfirmed SLO target (`LIB-01127`):** The `99.5%` rolling 30-day UTC availability SLO (`~3h 36m` error budget) in `docs/ops/SLO.md` remains **Proposed — awaiting owner confirmation**.
5. **`[OPEN]` Production memory-class backfill execution (`LIB-00428`):** `MEM-CLASS-BACKFILL` `--apply` requires explicit owner authorization (`D-254`).
6. **`[OPEN]` Schema adoption status (`LIB-00431` vs `LIB-00462`):** `LIB-00431` (`2026-08-09`) recorded resolving `0_baseline` and running `6` migrations on Docker production (`443` tables), whereas `LIB-00462` (`2026-11-03` `V1-83` update §5) states production / `db push` databases still require the one-time `MAINTENANCE.md` adoption & post-`V1-17` `assert-contact-identity-uniques.sql` verification.
7. **`[OPEN]` Stale June 2026 KEY audit defects superseded by `2026-08-11` re-verification (`LIB-00476`/`LIB-00477`/`LIB-00478` vs `LIB-00480`):** `LIB-00480` (`2026-08-11`) explicitly marks `KA-1`/`P0-2` (`SafetyShellService.check()` unwired) and `KA-5`/`P1-5` (`SemanticMemoryService` `$executeRawUnsafe`) STALE/REMEDIATED and confirms all `6` fail-open evaluator checks fixed in `4b74c873`, while `rollback()` (`:113`) and dual AI stacks remained open.
8. **`[OPEN]` FTUE audit header-date vs code-chronology inversion (`LIB-00485` vs `LIB-00484`/`00486`/`00487`):** `LIB-00485` is header-dated `2026-06-26` (earlier than `2026-06-30` and `2026-07-02`), yet audits code (`oauth-pkce.ts`, `pendingStepRef`, `entity-type.helpers.ts`) that only existed *after* `LIB-00487` (`2026-07-02`).
9. **`[OPEN]` Internal contradictions inside individual audit docs (`LIB-00444`, `LIB-00481`, `LIB-00482`, `LIB-00483`, `LIB-00490`):**
   - `LIB-00444` L257 claims zero source code changed, contradicting §§`12B–12D` documenting 3 source fixes.
   - `LIB-00482` earlier prose (L24, L37, L131) calls `google-calendar.sync` real bidirectional I/O, while L102 & L119–120 classify it as count-only stub fixed to `PULL_SYNC_NOT_IMPLEMENTED` (`809d7fb8`), leaving only `gmail` and `google_forms` with genuine `sync()`.
   - `LIB-00481` section tables (`185` rows) disagree with its summary bullet lists (`155` bullets) on ratings for `Project Coordinator`, `Talent Acquisition Coordinator`, `L1 Support Agent` (`R` in tables, `P` in summary) and duplicate `Copywriter`.
   - `LIB-00483` summary table lists `8` FE Medium vs `11` (`F4–F14`) in body; `LIB-00490` states `≈ 7,600` call-sites while its `12` listed Prisma op counts sum to `6,602`.
10. **`[OPEN]` Vision vs Audit & Point-in-Time Remediation Gap (`LIB-00266`, `LIB-00267`, `LIB-00433`, `LIB-00439`, `LIB-00480`):** `LIB-00480` flags `KEY_10_ROADMAP_v2.md`'s "KEY 10/10 delivered" claim as contradicted 3 days later by `LIB-00477`; May–July 2026 audits (`LIB-00433` Next.js 14+ / CSV-only vs `LIB-00444` Next.js 16 & `LIB-00430` PDF/JSON/CSV) predate later `C06` reconstruction waves and must not be quoted as current `main@7e14a152` state without re-verification.

---

## C09.13 Complete Batch Absorption Ledger (`ABSORB-C09-1` through `ABSORB-C09-4` — 45/45 files = 100%)

| `libId` | Batch | Path (`origin/main`) | Bytes | `sha256[:12]` | Absorbed Section(s) |
| --- | --- | --- | ---: | --- | --- |
| `LIB-00265` | `ABSORB-C09-1` | `DEPLOYMENT.md` | 14,805 | `79d0d20cb3b7` | `C09.1`, `C09.12` |
| `LIB-00266` | `ABSORB-C09-1` | `FRONTEND_PAGE_AUDIT_REPORT.md` | 32,055 | `f61ffecf6d19` | `C09.6`, `C09.12` |
| `LIB-00267` | `ABSORB-C09-1` | `KEYFLOWOS-PRODUCT-AUDIT.md` | 53,844 | `a73f58b2cade` | `C09.7`, `C09.12` |
| `LIB-00272` | `ABSORB-C09-1` | `MAINTENANCE.md` | 23,818 | `839d71d1df51` | `C09.2`, `C09.12` |
| `LIB-00275` | `ABSORB-C09-1` | `SECURITY.md` | 3,572 | `cd4d1db6cd5b` | `C09.3`, `C09.12` |
| `LIB-00428` | `ABSORB-C09-1` | `docs/DEPLOY_RUNBOOK.md` | 32,423 | `11e11cb783a4` | `C09.1`, `C09.12` |
| `LIB-00430` | `ABSORB-C09-2` | `docs/FINANCIAL_FLOW_AUDIT_REPORT.md` | 14,122 | `2cd6900f8c00` | `C09.9`, `C09.12` |
| `LIB-00431` | `ABSORB-C09-2` | `docs/FORK_CLOSE_DEPLOY.md` | 9,497 | `55e127f58d06` | `C09.8`, `C09.12` |
| `LIB-00433` | `ABSORB-C09-2` | `docs/FRONTEND_AUDIT_REPORT.md` | 23,214 | `bba38f6e7716` | `C09.9`, `C09.12` |
| `LIB-00439` | `ABSORB-C09-2` | `docs/KEYFLOWOS_FEATURE_AUDIT.md` | 32,879 | `94e3862909e3` | `C09.9`, `C09.12` |
| `LIB-00444` | `ABSORB-C09-2` | `docs/KEYFLOWOS_REPO_AUDIT.md` | 17,308 | `141d86bc0e73` | `C09.9`, `C09.12` |
| `LIB-00462` | `ABSORB-C09-2` | `docs/SCHEMA_DEPLOYMENT.md` | 10,045 | `dcde8024a0cb` | `C09.8`, `C09.12` |
| `LIB-00463` | `ABSORB-C09-2` | `docs/SECURITY_DAST_SETUP.md` | 8,294 | `729b0517e138` | `C09.8` |
| `LIB-00465` | `ABSORB-C09-1` | `docs/TESTING.md` | 8,281 | `37a0fbd6b396` | `C09.5` |
| `LIB-00466` | `ABSORB-C09-2` | `docs/UIUX_AUDIT_REPORT.md` | 26,717 | `f59c2bf96755` | `C09.9` |
| `LIB-00471` | `ABSORB-C09-2` | `docs/archive/AUDIT_REPORT.md` | 29,305 | `f2b0af98e7c2` | `C09.8` |
| `LIB-00476` | `ABSORB-C09-2` | `docs/audits/KEY_AUDIT_BACKLOG.md` | 11,104 | `d123e5415f49` | `C09.10`, `C09.12` |
| `LIB-00477` | `ABSORB-C09-2` | `docs/audits/KEY_AUDIT_REPORT.md` | 17,611 | `c76de19db8ce` | `C09.10`, `C09.12` |
| `LIB-00478` | `ABSORB-C09-2` | `docs/audits/KEY_CAPABILITIES_ASSESSMENT.md` | 17,703 | `b8980dcf9b7a` | `C09.10`, `C09.12` |
| `LIB-00479` | `ABSORB-C09-2` | `docs/audits/KEY_CURRENT_VS_TARGET.md` | 27,201 | `d6350a7a9b3d` | `C09.10` |
| `LIB-00480` | `ABSORB-C09-2` | `docs/audits/KEY_EFFECTIVENESS_RATING.md` | 13,207 | `6fde1efda9c8` | `C09.10`, `C09.12` |
| `LIB-00481` | `ABSORB-C09-3` | `docs/audits/KEY_ROLE_REPLACEABILITY_MATRIX.md` | 30,034 | `501d6aec908e` | `C09.10`, `C09.12` |
| `LIB-00482` | `ABSORB-C09-3` | `docs/audits/connectors/functional-inventory.md` | 8,286 | `713e642b07bb` | `C09.9`, `C09.12` |
| `LIB-00483` | `ABSORB-C09-3` | `docs/audits/financial-flow-module.md` | 23,958 | `841536653a0a` | `C09.9`, `C09.12` |
| `LIB-00484` | `ABSORB-C09-3` | `docs/audits/ftue-audit-2026-06-30.md` | 21,942 | `eb263cc4475e` | `C09.9`, `C09.12` |
| `LIB-00485` | `ABSORB-C09-3` | `docs/audits/ftue-reaudit-2026-06-26.md` | 19,003 | `9f3db90cfae3` | `C09.9`, `C09.12` |
| `LIB-00486` | `ABSORB-C09-3` | `docs/audits/ftue-reaudit-2026-06-30.md` | 21,352 | `1e3fe2d6b4e0` | `C09.9`, `C09.12` |
| `LIB-00487` | `ABSORB-C09-3` | `docs/audits/ftue-reaudit-2026-07-02.md` | 9,889 | `3cfc8ba01b0f` | `C09.9`, `C09.12` |
| `LIB-00488` | `ABSORB-C09-3` | `docs/audits/master-calendar.md` | 35,873 | `2442377f0159` | `C09.9` |
| `LIB-00489` | `ABSORB-C09-3` | `docs/audits/storefront-presence.md` | 34,655 | `0d2a91b92254` | `C09.9` |
| `LIB-00490` | `ABSORB-C09-3` | `docs/audits/tenant-isolation/tenant-model-inventory.md` | 6,319 | `c78c0ea04929` | `C09.9`, `C09.12` |
| `LIB-00787` | `ABSORB-C09-3` | `docs/intelligence/investigations/J1-J25-J2-J15-J6-J14-J23-J18-BACKWARD-REAUDIT.md` | 30,989 | `e227494059d7` | `C09.11` |
| `LIB-00788` | `ABSORB-C09-4` | `docs/intelligence/investigations/J1-J25-J2-J15-J6-J14-J23-J18-J16-J19-K4-BACKWARD-REAUDIT.md` | 20,148 | `7e34a91a7a01` | `C09.11` |
| `LIB-00790` | `ABSORB-C09-4` | `docs/intelligence/investigations/J10-J7-J3-J4-J18-J23-K9-J17-COMMERCE-FULFILMENT-BACKWARD-REAUDIT.md` | 9,353 | `fa920a670864` | `C09.11` |
| `LIB-00793` | `ABSORB-C09-4` | `docs/intelligence/investigations/J11-J12-J23-J18-J17-J7-J3-J4-K4-K6-K7-K8-K11-CONTRACT-INTEGRITY-BACKWARD-REAUDIT.md` | 15,160 | `394833a22dff` | `C09.11` |
| `LIB-00797` | `ABSORB-C09-4` | `docs/intelligence/investigations/J12-J16-J14-J18-J7-J11-J19-J17-DOCUMENT-EVIDENCE-INTEGRITY-BACKWARD-REAUDIT.md` | 8,402 | `f68c6f64462b` | `C09.11` |
| `LIB-00849` | `ABSORB-C09-4` | `docs/intelligence/investigations/J3-J4-J17-J18-J23-COMMERCIAL-RELATIONSHIP-OBLIGATION-BACKWARD-REAUDIT.md` | 11,415 | `3698ac77f070` | `C09.11` |
| `LIB-00850` | `ABSORB-C09-4` | `docs/intelligence/investigations/J3-J4-J17-J18-J23-J7-FINANCIAL-TRUTH-BACKWARD-REAUDIT.md` | 8,317 | `8ba0b871806e` | `C09.11` |
| `LIB-00855` | `ABSORB-C09-4` | `docs/intelligence/investigations/J5-J14-J15-J18-J13-J22-J2-J16-J17-CONVERSATION-ACTION-BACKWARD-REAUDIT.md` | 10,322 | `e32e1b79f9b0` | `C09.11` |
| `LIB-00858` | `ABSORB-C09-4` | `docs/intelligence/investigations/J6-J7-J15-J17-J18-J23-OPERATOR-ATTENTION-BACKWARD-REAUDIT.md` | 13,205 | `2310e6226443` | `C09.11` |
| `LIB-00873` | `ABSORB-C09-4` | `docs/intelligence/investigations/WHOLE-SYSTEM-REAUDIT-2026-09-17.md` | 28,578 | `7f8027416dcf` | `C09.11` |
| `LIB-00964` | `ABSORB-C09-4` | `docs/intelligence/research/RD-03-LAYER-3-ORCHESTRATION-CONVERGENCE-AUDIT.md` | 10,846 | `b6fa688d4834` | `C09.11` |
| `LIB-01127` | `ABSORB-C09-1` | `docs/ops/SLO.md` | 2,732 | `dff477c4da8b` | `C09.4`, `C09.12` |
| `LIB-01233` | `ABSORB-C09-4` | `scripts/dev/README.md` | 527 | `13b739139e0f` | `C09.8` |
| `LIB-01234` | `ABSORB-C09-4` | `scripts/intelligence/README-project-thread-harvester.md` | 9,432 | `b68f16e992fb` | `C09.8` |

---

## C09.14 Post-Cutoff Intercepted Delta: PR #606 `MIGRATION-SET-B` Synthetic Snapshot Rehearsal (`DELTA-00017`) `[IMPLEMENTED]` / `[PROVEN]`

1. **Source provenance (`origin/main@4fabeb7d2`, PR `#606` `lc-d41/step7-migration-set-b`, merged `2026-12-14T05:05:42Z`, sha256 `aaf8be2666f0848fd85b4f0ab603f199cacc9a7c6b3a0c7d41c9783847d05826`, `35,737` B):**
   - Intercepted and verified under `LC-D33` via `tools/lc_sync.py` (`DELTA-00017`, extending baseline `LIB-00428` `docs/DEPLOY_RUNBOOK.md` absorbed in `C09.1`/`C09.12`). Appends the `MIGRATION-SET-B` rehearsal and Single Production Migration Deploy Procedure (`Step 7`/`Step 8`). `[IMPLEMENTED]` (`DELTA-00017`)
2. **Synthetic production-like snapshot rehearsal (`MIGRATION-SET-B`, Owner Ruling Option A — ephemeral `pgvector/pgvector:pg16`, 2026-12-13 at `origin/main@faff7f1a1`, zero production hosts touched) `[PROVEN]`:**
   - **Pre-hold baseline:** All `25` pre-hold migrations (`0_baseline` through `20261101000000_contact_partial_identity_uniques`) applied cleanly with `prisma migrate deploy` + `CREATE EXTENSION IF NOT EXISTS vector;`.
   - **Seeded Trinidad & Tobago / TTD snapshot:** `2` users, `2` businesses (`Port of Spain Dental Studio`, `Caribbean Spice Goods Ltd`), `5` synthetic `@example.tt` contacts, `4` products, `3` invoices (`SUM(invoices.total) = 2153.53`), `3` invoice items, `3` expenses (`SUM(expenses.amount) = 1635.62`), `1` warehouse, `2` inventory stocks (`SUM(inventory_stocks.quantity) = 200`).
   - **Single deploy migration pass (`prisma migrate deploy`, matching `scripts/deploy.sh`):** All `22` V1 hold-set migrations (`20261120000000_v1_hold_set` through `20261212190000_eg018_decimal_money_final`, covering `VAT-BASICS`, `DECIMALS-SERVER` / EG-018 batches 1–final, `MEM-CLASS-COLUMNS`, `proposal_carries_money`, `push_subscription_multi_business`, `add_subscription_pending_status`, `business_public_listing`, `tenant_rls_defense_in_depth`, `contacts_search_vector_trigger`, and `universal_tenant_rls_all_business_tables`) applied cleanly in one pass (`prisma migrate status`: `47/47` applied).
   - **Post-migration integrity & idempotency:** All row counts, `SUM(invoices.total) = 2153.53`, `SUM(expenses.amount) = 1635.62`, `SUM(inventory_stocks.quantity) = 200`, and all `5` contact email addresses remained 100% unchanged (zero rounding drift across all `13` `eg018_decimal_money_*` migrations); `invoices.total`, `expenses.amount`, and `products.price` verified at `NUMERIC(18,4)`; `businesses.vat_number` write-verified (`123456-TT`); `contacts.search_vector` backfilled on `5/5` seeded rows; PostgreSQL Row-Level Security enabled on `347` public tables; second `prisma migrate deploy` exited `0` (`No pending migrations to apply.`); `apps/server/src/schema-migration-coverage.spec.ts` passed (`4/4`).
3. **Single Production Migration Deploy Procedure (`Step 8` — owner approval only per `D-239`/`D-240`) `[TARGET]` / `[OPEN]`:**
   - When the owner authorizes production deploy via GitHub Actions → `Deploy production` → `Approve and deploy`, `scripts/deploy.sh` takes/verifies a pre-migration `pg_dump` backup automatically and runs `prisma migrate deploy` inside the new API container before routing traffic, applying the exact `22`-migration V1 hold set in one pass with zero manual SQL.

---

## C09.15 Post-Cutoff Intercepted Delta: PR #675 (`D05`) Production VPS Hygiene, Off-Box Encrypted Backup & Restore Drill Runbook (`DELTA-00089`) `[IMPLEMENTED]` / `[PROVEN]` / `[LC]` / `[OPEN]`

1. **Source provenance (`origin/main@00319560f`, PR `#675` `wave-d/d05-vps-hygiene-and-offbox-backups`, merged `2026-12-16T20:10:55Z`):**
   - Intercepted and verified under `LC-D33` via `tools/lc_sync.py` (`DELTA-00089`, `C09-r8`, `verificationReceipt`: `constitution/verification/AG-LC-DELTA-20261216-r17.json`): `docs/VPS_HYGIENE_AND_BACKUP_RUNBOOK.md` (`2,848` B, sha256 `f08245c74370...`) paired with `scripts/deploy/vps-hygiene.sh`, `scripts/deploy/backup.sh`, `scripts/deploy/verify-backup-restore.sh`, and `scripts/tests/vps-backup-hygiene.spec.mjs` (`D05-01`–`D05-05`). `[IMPLEMENTED]` / `[PROVEN]` (`DELTA-00089`)
2. **Human-only execution & operational safety controls (`D-239`/`D-240` — literal VPS IP redacted per `EG-003`) `[LC]` / `[IMPLEMENTED]`:**
   - **Strict human-only VPS boundary:** AI agents never SSH into the production Hetzner VPS (`[REDACTED-VPS-IP]`) or mutate live infrastructure; every operational script below is run exclusively by the human operator. `[LC]` (`DELTA-00089`)
   - **Safe disk hygiene (`scripts/deploy/vps-hygiene.sh`):** Defaults to non-destructive `--dry-run`; explicit `--apply` prunes unused Docker builder cache and dangling images older than `168h` (`7` days) while preserving running containers, named volumes, and `:rollback` images, vacuums systemd journal logs, and rotates pre-deploy `/root/keyflow-backup-*.sql` files keeping the newest `5` (`KEEP_PREDEPLOY_DUMPS=5`). `[IMPLEMENTED]` (`DELTA-00089`)
   - **Hardened off-box encrypted backup (`scripts/deploy/backup.sh`):** Sets `umask 077`, fails closed if free disk `< 15%` (`DISK_MIN_FREE_PCT`), runs `pg_dump --format=custom --compress=6` + `pg_restore --list` archive verification + `sha256sum`, optionally encrypts via `openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt` using an off-git `0600` key (`BACKUP_ENCRYPTION_KEY_FILE=/etc/keyflowos/backup.key`, optional `BACKUP_DELETE_PLAINTEXT=1`), and optionally syncs off-box via `rclone` or `aws` S3 (`BACKUP_OFFBOX_URI`) to Cloudflare R2 / Backblaze B2 / S3 with `KEEP_DAYS=14` retention. `[IMPLEMENTED]` (`DELTA-00089`)
   - **Non-destructive restore-verification drill (`scripts/deploy/verify-backup-restore.sh`, `MD-OPS-BACKUP-RESTORE-DRILL`):** Verifies `.sha256`, decrypts `.enc` into a `0600` scratch file, restores into an ephemeral `keyflow_restore_drill_*` scratch database, queries `_prisma_migrations` and `information_schema.tables` (`public`), drops the scratch DB in `trap EXIT`, and writes `/opt/keyflowos/backups/restore-drill-*.json`. Contract tests `D05-01`–`D05-05` pass on code; human cron installation and live VPS drill execution remain `[OPEN]` per `D-239`/`D-240`. `[PROVEN]` / `[OPEN]` (`DELTA-00089`)

---

## C09.16 Post-Cutoff Intercepted Deltas: PR #860 (`FU-L-076`) Public-Safety Scrub & Census (`DELTA-00147`–`DELTA-00148`) `[LC]` / `[IMPLEMENTED]` / `[PROVEN]`

1. **Source provenance (`origin/main@98d351fef`, PR `#860` `fix/fu-l-076-public-safety-scrub`, merge commit `98d351fef`, merged `2026-12-22T11:45:12Z`):**
   - Intercepted and verified under `LC-D33` via `tools/lc_sync.py` (`C09-r9`, `verificationReceipt`: `constitution/verification/AG-LC-DELTA-20261222-r8.json`): **`DELTA-00147`** (`DEPLOYMENT.md`, `14,845` B, sha256 `a8904d06f485...`, updating `LIB-00265` in `C09.1`/`C09.12`; source contains only an illustrative placeholder sender address, not copied here) and **`DELTA-00148`** (`docs/VPS_HYGIENE_AND_BACKUP_RUNBOOK.md`, `2,900` B, sha256 `01ddb677b6f4...`, superseding `DELTA-00089` in `C09.15`). `[IMPLEMENTED]` (`DELTA-00147`, `DELTA-00148`)
2. **Public-safety literal scrub & shrink-only census (`FU-L-076`, `RND-F-PIPELINE C6`, `D-24`, `D-388`, `[LC]` / `[PROVEN]`):**
   - Removes hard-coded production VPS IPv4 literals from `DEPLOYMENT.md` (host kept in operator inventory / `KEYFLOW_PROD_HOST`), `docs/VPS_HYGIENE_AND_BACKUP_RUNBOOK.md` (`ssh "root@${KEYFLOW_PROD_HOST:?...}"`), `render.yaml`, and `deploy-prod.ps1`, plus personal contact literals from mockups (`Proposed.tsx`). `[IMPLEMENTED]` (`DELTA-00147`, `DELTA-00148`)
   - Adds `scripts/security/tests/public-safety-census.spec.mjs` banning global routable IPv4 literals (outside explicit public DNS resolvers) and personal freemail literals in tracked non-test files outside reasoned shrink-only exemption ledgers registered in `scripts/os/ledger-sizes.mjs` (`security.public_safety_ipv4_exemptions`, `security.public_safety_freemail_exemptions`). `[PROVEN]` (`DELTA-00147`, `DELTA-00148`)

---

## C09.17 Post-Cutoff Intercepted Delta: PR #1022 (`RR-KEY-SAFE-MODE`) `KEY_SAFE_MODE` Kill Switch Runbook (`DELTA-00154`) `[LC]` / `[IMPLEMENTED]` / `[PROVEN]`

1. **Source provenance (`origin/main@130482403`, PR `#1022` `feat/rr-key-safe-mode`, merged `2026-12-22T13:07:18Z`, `32` pass / `8` skip / `0` fail):**
   - Intercepted and verified under `LC-D33` via `tools/lc_sync.py` (`C09-r10`, `verificationReceipt`: `constitution/verification/AG-LC-DELTA-20261222-r9.json`): **`DELTA-00154`** (`docs/DEPLOY_RUNBOOK.md`, `36,805` B, sha256 `3c5654636461af37fbf6a773525ad4e494c5779c8e94f1efaffea6a7fd19ab59`, superseding `DELTA-00017` in `C09.14`). `[IMPLEMENTED]` (`DELTA-00154`)
2. **Operational `KEY_SAFE_MODE=1` contract (`[LC]` / `[PROVEN]` / `[OPEN]`):**
   - **What keeps working:** Identity, authority checks, audit logging, read-only (`effectClass: 'READ'`) KEY tools proved by `isReadOnlyTool`, chat answers, and all human/manual routes (`manualEquivalentRoute`). `[IMPLEMENTED]` (`DELTA-00154`)
   - **Fail-closed refusals:** Every tool not proved read-only by `isReadOnlyTool` is refused in both `AiOversightService.evaluate` and `KeyCortexToolLoopService.handleToolCalls`; every action-boundary proposal returns `DENY` with code `SAFE_MODE` from `deriveControlRequirement`; and all KEY autonomous crons are disabled (`keyCronsDisabled()` returns `true`). `[PROVEN]` (`DELTA-00154`)
   - **Precedence & observability:** `KEY_DISABLED=1` wins over `KEY_SAFE_MODE=1` when both are set. API and worker processes log `[boot] KEY_SAFE_MODE=on|off (raw=..., key_disabled=...)` at startup; exit safe mode by unsetting `KEY_SAFE_MODE` (or setting `0`) and restarting. Production `.env.production` rollout remains human-only per `D-239`/`D-240` (`[OPEN]`). (`DELTA-00154`)

---

## C09.18 Post-Cutoff Intercepted Delta: PR #972 (`FU-L-002` / `SETTINGS-EXPECTED`) Ruleset Pin & Production Env Preflight (`DELTA-00155`) `[LC]` / `[IMPLEMENTED]` / `[PROVEN]`

1. **Source provenance (`origin/main@00cca09b6`, PR `#972` `feat/fu-l-002-settings-expected`, merged `2026-12-22T14:18:41Z`, `37` pass / `6` skip / `0` fail):**
   - Intercepted and verified under `LC-D33` via `tools/lc_sync.py` (`C09-r11`, `verificationReceipt`: `constitution/verification/AG-LC-DELTA-20261222-r10.json`): **`DELTA-00155`** (`.github/settings-expected.json`, `2,059` B, sha256 `ca91026a4a84ef865718c4e3e3d3e9fc55e5dc21b022da47011a697b42af0f0b`; reviewer identities intentionally omitted per `D-24`). `[IMPLEMENTED]` (`DELTA-00155`)
2. **Expected `main` ruleset & `Production` environment contract (`D-332`, `D-266`, `D-370`, `D-24`, `[LC]` / `[PROVEN]`):**
   - **`main` ruleset pin:** `7` required GitHub Actions status checks (`integration_id: 15368`: `CI verdict (gating jobs)` [`ci-cd.yml`], `Windows worker proof` and `Portable proof (ubuntu)` [`agent-control-worker-proof.yml`], `agent-control` [`agent-control-gate.yml`], `Native dynamic security proof` and `Native DAST evaluator spec` [`native-dast.yml`], `Threshold resolver tests` [`branch-divergence.yml`]); CodeQL (`security_alerts_threshold: high_or_higher`, `alerts_threshold: errors`); `required_review_thread_resolution: true`; `allowed_merge_methods: ["merge"]`; merge queue `MERGE` with `90`-minute `check_response_timeout_minutes`. `[IMPLEMENTED]` (`DELTA-00155`)
   - **`Production` environment pin:** `min_required_reviewers: 1`, `can_admins_bypass: false`, and custom deployment branch policy (`protected_branches: false`, `custom_branch_policies: true`, `exact_branches: ["main"]`). `[IMPLEMENTED]` (`DELTA-00155`)
   - **Three-layer fail-closed enforcement:** `scripts/ci/settings-expected.mjs` validates offline (`--check-offline`), queries live `Production` environment protections in `deploy-production.yml` `preflight` (`--check-production-env`), and exports `validateLiveRulesetAgainstExpected` to `scripts/ci/pipeline-watch.mjs` W3. The `deploy` job revalidates the exact same `Production` environment checks directly via `gh api` + `jq` (zero third-party actions inside `deploy`, per `DPA-16`) before touching `DEPLOY_SSH_KEY`. `[PROVEN]` (`DELTA-00155`)
3. **Adjacent CI telemetry note (`origin/main@446296026`, PR `#954`, `[IMPLEMENTED]`):**
   - Companion PR `#954` (`CI-SPEED-02E`, `37p/6s/0f`) adds `.github/workflows/ci-velocity-telemetry.yml` (nightly `04:00 UTC` cron + `workflow_dispatch`) and pure Node 22 `scripts/ci/ci-velocity-telemetry.mjs` (read-only observational EMA `alpha=0.4` LPT shard rebalancer + Wald SPRT flake radar; never auto-skips or silences failures).


---

## C09.19 Executable Governance Gate (PR #786 Waves A–C) & Strict Transaction-Local PostgreSQL `FORCE RLS` Adapter (PR #1026) `[LC]` / `[IMPLEMENTED]` / `[PROVEN]`

1. **PR `#786` Waves A–C governance & tamper-protection controls (`origin/main@ca7cd87cd`, merged `2026-12-22T19:20:32Z`, `38` pass / `6` skip / `0` fail, `C09-r12`):**
   - **Universal PR governance gate:** `.github/workflows/constitutional-governance-gate.yml` runs on `pull_request` (`main`, `master`, `develop`) and `merge_group` (Node `22.23.4`, `REQUIRE_GOVERNANCE_APPROVAL=true` on `merge_group`), preferring the base branch's trusted copy of `scripts/ci/verify-governance-integrity.mjs` (pure Node 22 ESM, zero third-party deps per `D-403`). Blocks branch-prefix bypasses, unauthorized writes to governance-protected prefixes (`.github/workflows/`, `packages/shared/constitution/`, `scripts/ci/`, `scripts/agent-control/`, `.claude/hooks/`, `.githooks/`, plus exact `CODEOWNERS`, `scripts/os/ledger-sizes.mjs`, `.claude/settings.json`), removed CI specs, inserted `continue-on-error`/`|| true`/`if: false` neutering, and dropped `CODEOWNERS` rules. `[IMPLEMENTED]` (`PR #786`)
   - **Expanded `CODEOWNERS` & owner-only ruleset hardening:** Adds `@SaCH-PRO` ownership for `/packages/shared/constitution/`, `/scripts/ci/`, `/scripts/os/ledger-sizes.mjs`, `/scripts/agent-control/`, `/scripts/governance/`, `/.claude/`, and `/.githooks/`. Ships `scripts/governance/apply-ruleset-hardening.sh` (defaults to `--dry-run`; owner-only `--apply` targets ruleset `28066634` to enable `require_code_owner_review: true`, `required_approving_review_count: 1`, `dismiss_stale_reviews_on_push: true`, and add `Constitutional Governance Gate` + `Agent Compliance & Formal Proofs` to required status checks). Live ruleset mutation remains human-only (`[OPEN]`). `[IMPLEMENTED]` / `[OPEN]` (`PR #786`)
   - **Universal fail-closed pre-tool guard & local git hooks:** `scripts/agent-harness/pre-tool-guard.mjs` (wired in `.claude/settings.json`) and `.githooks/pre-commit` / `.githooks/pre-push` enforce `BAN-001` (`prisma db push`), `LC-D239/D-240` (human-only prod deploy / VPS SSH — target host IPv4 literal omitted here per owner redaction policy), `KEYFLOW_DEV_AUTH_BYPASS` refusal, `LC-D403` unapproved package install block, forbidden `.turbo`/`*.tar.zst`/`.env*` staging blocks, and `compile-constitution.mjs --check`. Compiler projections and schema details are absorbed in `C05.21` (`DELTA-00156`–`DELTA-00164`, `C05-r83`). `[IMPLEMENTED]` (`PR #786`)
2. **PR `#1026` strict transaction-local PostgreSQL `FORCE RLS` Prisma adapter (`origin/main@cc76761ee`, merged `2026-12-22T19:25:35Z`, `37` pass / `6` skip / `0` fail, Audit Finding `#1` / `EG-011`):**
   - Adds `packages/db/src/rls-adapter.ts` (`createTenantRlsDriverAdapterFactory`, `SET_LOCAL_STRICT_AND_TENANT_RLS_SQL`, `CLEAR_LOCAL_RLS_SQL`, internal-only `runWithRlsBypass` / `isRlsBypassActive` NOT re-exported from `@keyflow/db`) wired into `packages/db/src/client.ts` with `packages/db/src/rls-adapter.spec.ts` and `scripts/ci/rls-tenant-coverage.spec.mjs` (`4` files, `+587/-18`).
   - Every query and interactive transaction under an active ambient `TenantContext` (`getCurrentBusinessId()`) binds `SELECT set_config('app.rls_strict', 'on', true), set_config('app.current_business_id', $1, true)` (`is_local = true`, automatically cleared at `COMMIT`/`ROLLBACK` before `pg.Pool` reuse); `skipTenantIsolation(...)` runs inside an internal `AsyncLocalStorage` bypass scope limited to that single call. `[IMPLEMENTED]` / `[PROVEN]` (`PR #1026`)
