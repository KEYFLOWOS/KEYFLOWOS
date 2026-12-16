# Chapter C05 — System Architecture, Codebase Cartography, and Operating Layer

- **Revision:** `C05-r6` (ABSORBED 100% by `Antigravity` / `Antigravity-verifier` under `LC-D33`, 2026-12-10 UTC; adds explicit `C01.6` truth-class tags on `C05.3`–`C05.5`, preserves all `55` peer-reviewed `ABSORBED` rows across `C05-3/4`, and verifies/admits all `79` `ABSORB-C05-1/2` rows against `origin/main@7e14a152`, closing `C05` at `134 / 134` = 100%; receipt `constitution/verification/AG-LC-VERIFY-C05-r1.json`)
- **Chapter scope:** Monorepo topology, entry points, registries, measurements, 14 execution paths, architecture risk register (`R1–R64`), target architecture/migration plan, halted `architecture/os/` Operating Layer (`ABSORB-C05-1`), frontend Turbopack/GATE-HARNESS/Module-AI contracts (`LIB-00276`–`LIB-00278`), ADR-0001 Flow execution substrate, 493-capability map, business organism map & 45-section neuro-atlas code mapping (`LIB-00468`–`LIB-00470`, `LIB-00494`, `LIB-01126`), `docs/system-map/` trust governance & unverified-narrative cartography (`LIB-01225`, `LIB-01228`, `LIB-01230`, `LIB-01231`), and the complete 100-run `architecture/os/journal/*` operational archive (`LIB-00293`–`LIB-00392`).
- **Claim vocabulary:** Every material claim carries a `C01.6` truth class (`[LC]`, `[PROVEN]`, `[IMPLEMENTED]`, `[TARGET]`, `[HISTORICAL]`, `[EXTERNAL]`, `[INFERENCE]`, `[OPEN]`, `[DEPRECATED]`) and its exact source `LIB-xxxxx`. Per `LIB-01231`, all `docs/system-map/0*.md` narratives (`LIB-01225`, `LIB-01228`, `LIB-01230`) are explicitly labeled unverified leads (`[HISTORICAL]`/`[OPEN]`), never `[PROVEN]`.
- **Batches in `C05` (`134` ABSORBED = `134 / 134` files = 100% closed, 1,018,600 B; 0 DRAFTED, 0 PENDING):**
  - `ABSORB-C05-1` (22 core `architecture/` & `architecture/os/` files, 245,930 B, drafted in `C05-r1`): `LIB-00279`–`00281`, `00285`–`00287`, `00289`–`00292`, `00393`–`00404`.
  - `ABSORB-C05-2` (57 files, 259,877 B, drafted in `C05-r2`): `LIB-00276`–`00278`, `LIB-00293`–`00346`.
  - `ABSORB-C05-3` (50 files, 250,324 B, **50/50 `ABSORBED`**): `LIB-00347`–`00392`, `LIB-00468`–`00470`, `LIB-00494`.
  - `ABSORB-C05-4` (5 files, 262,469 B; **4/5 `ABSORBED`**, `LIB-01231` repaired in `C05-r4`): `LIB-01126`, `LIB-01225`, `LIB-01228`, `LIB-01230`, `LIB-01231`.

---

## C05.1 Monorepo Topology, Entry Points & Generated Registries (`LIB-00279`, `LIB-00290`, `LIB-00400`, `LIB-00402`)

### Applications & Workspace Packages `[IMPLEMENTED]` (`LIB-00400`, `LIB-00402`)
| Unit | Path | Technology | Entry Point & Role (`LIB-00400`, `LIB-00402`) |
| --- | --- | --- | --- |
| `server` | `apps/server/` | NestJS 11, tRPC 10, BullMQ, Vitest (CommonJS) | `src/main.ts -> dist/main.js` (compiled `tsc` mandatory; `tsx` breaks `emitDecoratorMetadata`), port `3001`; `/healthz`, `/readyz`, `/healthz/events`; mounts `/trpc` |
| `web` | `apps/web/` | Next.js 16.4.6 App Router, React 19, Tailwind, PWA | `src/app/layout.tsx`, `src/app/app/layout.tsx`, `src/middleware.ts`; port `5000`; standalone output (`--webpack` dev flag) |
| `voice-agent` | `apps/voice-agent/` | LiveKit agents, OpenAI Realtime | `src/main.ts -> dist/main.js`; full-duplex in-app voice worker |
| `@keyflow/db` | `packages/db/` | Prisma 6, `@prisma/adapter-pg`, `pg`, `pgvector` | `src/client.ts` + `prisma/schema.prisma`; tenant-isolation, soft-delete, pagination, AES-256-GCM token-encryption extensions |
| `@keyflow/api` | `packages/api/` | tRPC 10, Zod | `src/root.ts`; 12 routers (`identity`, `crm`, `commerce`, `bookings`, `events`, `social`, `automation`, `site`, `admin`, `diagnostics`, `supplier`, `keyConnector`) |
| `@keyflow/shared` | `packages/shared/` | Pure TypeScript | Shared domain constants/helpers (`contact-relationship`, `contact-events`, `release-version`, `v1-modules`) |
| `@keyflow/ui` | `packages/ui/` | React, Tailwind, Storybook/Vite | Presentational UI primitives & dark design tokens |

- **Machine-generated architecture registries (`LIB-00279`, `LIB-00400`, `LIB-00290`):** Regenerated via `node scripts/architecture/generate-registries.js` plus `.agents/skills/codebase-architect/scripts/{inventory.py,dependency_scan.py}`: `module-registry.yaml` (`109` server modules, `104` registered in `AppModule`), `route-registry.yaml` (`224` `/app/**` routes: `67` in nav, `157` orphaned), `event-registry.yaml` (`276` events: `135` flowing, `111` published-only, `30` listened-only), `capability-registry.yaml`, and `data-ownership.yaml` (approximate reference-frequency ownership; `~92` unassigned). Note: `architecture/atlas/` overlay is design-only on `main` (`#142–#146` rated `NONE`; PR `#132` Mission Control closed unmerged) (`LIB-00279`).

---

## C05.2 Code-Verified Measurements, Tenant Partition & Six Measurement Laws (`LIB-00280`, `LIB-00399`)

Absorbed from `LIB-00280` (`VERIFIED_STATE_2026-08-11.md`, 18,462 B) and `LIB-00399` (`architecture/os/state/STATE.md`, derived `2026-09-12`, 9,948 B).

### Re-Derived Codebase Metrics `[HISTORICAL]` / `[PROVEN]` (`LIB-00280`, `LIB-00399`)
| Measure | 2026-08-11 (`LIB-00280`) | 2026-09-12 (`LIB-00399`) | Derivation Method |
| --- | ---: | ---: | --- |
| Prisma models | 440 | **441** | `grep -c '^model ' packages/db/prisma/schema.prisma` |
| Server modules / `@Injectable` services | 110 / 722 | **110 / 724** | directory & decorator scan |
| `FLOW_TOOLS` KEY tools | 286 | **286** | `node scripts/os/count-flow-tools.mjs` |
| Web `page.tsx` routes / Migrations | 251 / 19 | **251 / 21** | `find ... -name page.tsx` / `migration.sql` |
| Server unit tests (`pnpm test:unit`) | 3,694 (0 skipped) | **3,658 in 373 files (0 skipped)** | `vitest -c vitest.unit.config.ts` (`sequence.shuffle`, 41s vs 232s before; `pool:'threads'` measured 2× slower at 452s) |
| Web tests / `packages/*` unit tests | 180 / 0 | **210 (22 files) / 12 (2 files)** | `vitest run` (`db` 7, `api` 5) |
| `@Cron` jobs / `setInterval` timers | 27 / 52 | **28 / 36** | static source scan (off-HTTP paths lack ALS tenant context!) |
| Total repo files / lines (`inventory.json`) | — | **4,328 files / 1,043,769 lines** | `inventory.py` |

### Tenant Isolation Partition & Critical Invariants `[IMPLEMENTED]` / `[HISTORICAL]` (`LIB-00280`, `LIB-00281`, `LIB-00399`)
- **Partition (`2026-09-12` actual vs frozen `STATE.md`):** Of `441` Prisma models, **`349`** carry `businessId`: **`326` scoped** in `BUSINESS_ID_MODELS` (`packages/db/src/client.ts`, intercepting 15 operations incl. `create`, `createMany`, `upsert`, `aggregate`, `groupBy`), **`13` acknowledged unscoped** (shrink-only ledger in `tenant-model-list.spec.ts`), and **`10` actual in `NEVER_SCOPE`** (frozen at `3` in `STATE.md` pending human review in issue `#71`) (`LIB-00280`, `LIB-00281`, `LIB-00399`).
- **Hard ban on scoping `Payment`, `MarketplaceOrder`, `WebhookEvent` (`LIB-00280`, `LIB-00281`, `LIB-00401`):** Webhooks resolve these rows by global provider key without tenant context; Prisma 6.19 accepts an extra scalar in `WhereUniqueInput` silently returning `null`, which would drop paid customer payments with zero error and zero retry.
- **Off-HTTP entry points & no `APP_GUARD` (`LIB-00280`):** `431` entry points (`352` `@OnEvent`, `52` `setInterval`, `27` `@Cron`) run outside `TenantInterceptor` and must pass explicit `businessId`. Authentication is opted into per controller/handler (no global `APP_GUARD`); `public-surface.spec.ts` locks the exact count of unauthenticated handlers (`219` frozen / `223` actual in issue `#72`) so a newly forgotten `@UseGuards(AuthGuard)` fails CI immediately.
- **Unreachable `/trpc` mount & `enc:v1:` key-schedule findings (`LIB-00280`):**
  - `TrpcModule` mounted `.forRoutes({ path: '/trpc', method: RequestMethod.ALL })`, matching `/trpc` literally and 404ing all sub-paths (`/trpc/social.listConnections`), which had masked a missing `assertBusinessAccess` check (now fixed and guarded by `trpc.module.spec.ts`; 10 `key-connector` procedures fail closed because `req.business` is never assigned).
  - Four separate AES-256-GCM key schedules share the single `enc:v1:` prefix (`keyflow-token-salt-v1`, `connector-credentials-salt`, `supplier-credentials-salt`); `token-crypto.spec.ts` guards against drift, while `packages/db/.../token-encryption.ts` still lacks a production startup throw when env keys are missing and omits `DRIVE_TOKEN_ENCRYPTION_SECRET` (diverging from `core/crypto/token-crypto.ts`).
- **Six codebase measurement laws (`LIB-00280`, `LIB-00291`):** (1) Parse structure, never grep-count; (2) enumerate every enforcement mechanism before counting; (3) prove a green gate has non-empty input (`gate-vacuity.spec.ts`); (4) run the negative control on every gate/fix; (5) isolate variables before attributing failures; (6) rebuild `dist/` before trusting boot results (stale `dist` hangs silently).

---

## C05.3 Data Model, Dependency Graph & 14 Traced Execution Paths (`LIB-00285`, `LIB-00286`, `LIB-00287`, `LIB-00404`) `[IMPLEMENTED]`

- **Data Model (`LIB-00285`):** `~440` Prisma models (`~12,690` lines, `16` enums, `cuid()` PKs, snake_case `@@map`) organized into 16 entity clusters rooted at `Business` (Identity, Profile/Genome, CRM, Commerce, Bookings/Calendar, Projects/Time, Finance, Inventory/Marketplace, Communications, Marketing, AI/Autonomy/Cortex, Genome/Intelligence, Governance/Compliance, Connectors, Operating Kernel, Community). Soft-delete extension rewrites `delete`/`deleteMany` to `deletedAt` on 14 core models.
- **Dependency Graph (`LIB-00286`):** High-fan core modules (`ai` 30+ consumers, `key-cortex`, `core/prisma`, `core/redis`, `core/event-bus`) with three circular `forwardRef` clusters: (1) AI / Cortex / Autonomy / Commerce / CRM, (2) Business-genome / Business-genesis / Blueprint / Key-cortex, (3) Key-inbox / Communications / CRM.
- **14 Traced Execution Paths (`LIB-00287`, `LIB-00404`):**
  1. **API Bootstrap & Request Lifecycle:** `main.ts` (Zod env -> `configureNestApp` helmet/CORS/rate-limit -> install tenant provider -> `::`:`PORT`) -> `CorrelationIdMiddleware` -> `AuthMiddleware` -> `TenantInterceptor` (ALS) -> Controller -> `PrismaService`.
  2. **Dual Authentication & Web Shell:** Supabase JWT (local HMAC or `getUser()` fallback + Prisma local `User.role`) + local HMAC admin fallback (`ADMIN_JWT_SECRET` + Redis); Edge `middleware.ts` checks `kf_token` cookie -> `AppLayout` -> `RequireAuth` (`/identity/me`) -> `GenomeProvider`.
  3. **Onboarding / Command Center / KEY Chat & LiveKit Voice:** `/app/onboarding` (`business-genesis` -> `BusinessBlueprint`), `/app/command-center` (`business-command-center`), KEY chat (`ModelGatewayService`), and LiveKit full-duplex (`LivekitService` -> `apps/voice-agent` -> `gpt-realtime`).
  4. **Commerce, Payments, CRM, Bookings/Waitlist, BusinessEvent & Connectors:** Quote/Invoice/Payment (Stripe/PayPal/WiPay webhooks -> `Payment` + `LedgerEntry` + `Receipt` + `MarginSnapshot` + `invoice.paid`), CRM lifecycle (`CrmRelationshipHealthService` using `@keyflow/shared`), Bookings waitlist auto-offer on `booking.cancelled`/`rescheduled`, BullMQ `business-events` queue + anomaly detection, and encrypted OAuth connector sync.
  5. **Agent Control Plane Authority Fold (`KF-META-STATE-REDUCER-LIVE-001`, `LIB-00286`, `LIB-00287` §12):** Pure one-way ESM graph (`truth.mjs -> reconcile.mjs -> authority-effects.mjs -> control-envelope.mjs / state-machine.mjs / state.mjs`) folding newer `#80` typed `control_effect:` messages over `.agent-control/programme-state.yaml` without mutating the checkpoint; separate exact-head merge evaluator (`auto-merge-admitted.mjs` -> `admission.mjs` + `merge-grant.mjs` F9 predicate).
  6. **KEY Action Boundary (`KF-EXEC-ACTION-001`, `LIB-00285`, `LIB-00286`, `LIB-00287` §13):** First capability adoption (`helpdesk_create_ticket`) across 11 declared surfaces (`UNDECLARED` and untrusted `PHONE_STREAM` refused at `prepare()`). Single transaction in `admit()`: `INSERT idempotency_keys (key-action-claim:<actionId>)` -> recompute SHA-256 envelope fingerprint -> `SELECT ... FOR SHARE` on settings/memory/business/user/membership -> re-derive clearance -> `HelpdeskService.createTicketRow(tx)` -> write outcome evidence on 12 nullable `KeyActionProposal` columns -> emit `supportTicket.created` post-commit. Boundary refusals return `awaitingApproval` / `notExecuted` (never counted as tool failure or circuit-breaker trips).
  7. **Payroll -> Double-Entry Ledger -> Treasury & KEY Sight (`PR195-PORT`, `LIB-00286`, `LIB-00287` §14):** `PayrollService.markRunPaid()` verifies member `expenses:write` (refuses non-member `SUPER_ADMIN` per `D-46`), enforces single business currency (`D-13`), CAS-flips `APPROVED -> PAID`, posts `Dr EXPENSE_PAYROLL (6400) / Cr CASH|BANK|PAYMENT_PROCESSOR` via `PostingService.post` (`externalRef PayrollRun:<runId>:paid`, rejecting `CLOSED` periods `409`), and bumps the financial snapshot revision consumed by `SafeToSpendService` and `BusinessGraphService` (`keyContextSight` gated by `memberModuleLevel`).

---

## C05.4 Architecture Risk Register (`R1–R64`) & Security/Tenant/Privacy Audit (`LIB-00281`, `LIB-00401`) `[HISTORICAL]` / `[OPEN]`

Absorbed from `LIB-00281` (`architecture-risks.md`, 31,963 B) and `LIB-00401` (`security-tenant-privacy-audit.md`, 19,003 B, 2026-08-09 audit with 2026-08-11 staleness banner).
- **Critical structural & security risks logged (`LIB-00281`, `LIB-00401`):**
  - **Structural (`R1–R2`):** Heavy `forwardRef` coupling cycles across AI/Cortex/Autonomy/Commerce/CRM and monolithic `key-cortex` scale (~248 files).
  - **Tenant isolation (`R3`, `R4`, `R6`, `R20`, `R21`, `R33`, `R49`, `R50`):** `R3`/`R21` original 23% (77/337) figure was superseded to **87% (303/348)** on 2026-08-11 and **326/349** on 2026-09-12 (`LIB-00399`); remaining real risks flagged included off-HTTP tenant context (`R4`), unscoped WebSocket `key:approve`/`key:reject` (`R20`), `TemporalFlowMemory.updateMemory` (`R33`), `TenantInterceptor` body/query trust (`R49`), and `KeyCortexApprovalOrchestrator` pre-execution `getById` (`R50`).
  - **Cryptography, Auth & Admin (`R5`, `R16–R19`, `R26–R32`, `R39–R48`):** Plaintext OAuth/social/channel/bank token columns (`R16`), client-side Supabase password reset/change (`R18`), missing server-side `/admin/*` middleware gate (`R19`), missing PKCE on Google/Microsoft/Social OAuth (`R26`, `R44`), `Math.random()` OAuth nonces (`R45`), un-scoped Keystore admin & API-key creation (`R27`, `R28`), non-HttpOnly `kf_token` cookies (`R31`), `packages/db` hardcoded local-dev encryption fallback (`R5`), broken `checkEnvSecrets` ternary (`R39`), hardcoded dev seed password & `'native-key'` fallback (`R40`), ms-epoch Admin HMAC-JWT (`R41`), unregistered Google RISC receiver (`R42`), and `PublicRateLimitGuard` fail-open Redis pipeline (`R46`). **Mitigated on 2026-08-09:** `R17` (User `deletedAt`/`bannedAt` + Redis revocation), `R29` (`POST /identity/logout` global sign-out), `R32` (JWT `alg`/`iss`/`aud`/`nbf`/`iat` validation), `R55` (`AuthMiddleware` logs `userId` only, not email).
  - **GDPR Privacy & Erasure (`R22–R25`, `R34–R38`, `R51–R54`, `R56`):** Hard-purge FK failure on financial child rows (`R22`), unredacted `BusinessEvent` PII snapshots (`R23`, `R36`), surviving `MediaAsset`/`ContactMedia` S3 objects (`R24`), PII left in `ON DELETE SET NULL` child tables (`R25`), `ContactAuditEntry` retaining IP/UA/email (`R34`), export of soft-deleted contacts (`R35`), unredacted `AiExecutionLog` (`R37`), missing retention workers (`R38`), un-throttled export download (`R51`), duplicate `ConsentRecord`s (`R52`), transactional email ignoring soft-deleted contacts (`R53`), and missing `ACL: 'private'` / `ServerSideEncryption` on S3 uploads (`R56`).
  - **2026-08-30 Deep-Scan Follow-ups (`R57–R64`, `LIB-00281`):** Onboarding deep-link/intake resume (`R57`), CRM sequence scheduler missing dispatch listener (`R58`), cashflow forecast querying nonexistent `expense.nextRunDate` (`R59`), faked `ProjectPlanExecutor` (`R60`), React-only project milestones/notes/deliverables (`R61`), mock `/app/document-intelligence` (`R62`), `/key-connector` shell & 16 `PULL_SYNC_NOT_IMPLEMENTED` connectors (`R63`), Windows Prisma EPERM rename (`R64`).

---

## C05.5 Target Architecture, Migration Plan & Inactive Successor Programme (`LIB-00289`, `LIB-00403`) `[TARGET]`

- **Six guiding principles (`LIB-00403`):** Domain boundaries over file count; public interfaces as contracts; events over direct service calls; non-optional tenant isolation; isolated buildable workspace packages; small reversible steps (non-goals: no NestJS/Next.js/Prisma rewrite, no microservices).
- **Target boundaries & Phases 1–6 + 2B (`LIB-00289`, `LIB-00403`):** Server split into `bootstrap/`, `core/`, `domains/` (10 bounded contexts), `ai-platform/`, `key-agent/`, `integrations/`; retire legacy `apps/web/src/lib/client.ts` in favor of `src/lib/api/<domain>.ts`; reduce `key-cortex` below 120 files, cut `forwardRef` cycles by 30%, reduce orphaned routes below 100.
- **Inactive Platform & Workflow Convergence Successor (`LIB-00289`, `LIB-00403`):** 63-packet DAG (`P0–P11`: `KF-PLAT-AUTO`, `KF-INFRA`, `KF-DATA`, `KF-STAGE`, `KF-DEPLOY`, `KF-RESILIENCE`, `KF-OBS`, `KF-GOV/CI/SEC`, `KF-CONFIG`, `KF-AGENT`, `KF-IAC`, `KF-QUAL`) targeting Vercel Next.js frontend + immutable GHCR SHA-pulled API/workers + single Postgres data plane + isolated staging + PITR backups + Sentry/OTel + OpenTofu/Ansible IaC. **Explicitly INACTIVE** — requires a formal activation directive and never supersedes live human gates.

---

## C05.6 Operating Layer (`architecture/os/`) — Halted Constitution, Playbooks & Ledgers (`LIB-00291`, `LIB-00292`, `LIB-00393`–`LIB-00399`)

- **Owner halt (`LIB-00291`):** **`ALL CYCLES ARE HALTED` since `2026-09-12`** by the repo owner (`status: HALTED`, `writers: [human]`). Scheduled Claude cloud routines (`truth`, `audit`, `burndown`, `reflect`) must immediately exit with `halted by OS.md`; only the repo owner may lift the halt.
- **Design preserved as architectural standard `[HISTORICAL]` (`LIB-00291`, `LIB-00292`, `LIB-00393`–`00396`):**
  - **8-kind document taxonomy** (`constitution`, `playbook`, `state`, `ledger`, `generated`, `journal`, `inbox`, `snapshot`), each paired with a named rot mode and honesty check.
  - **Prime rule & 5-layer defense against gate weakening:** *"A failing gate is information. A cycle may never make a gate pass by editing the gate."* Enforced by playbook rules, nightly ledger monotonicity (`scripts/os/ledger-sizes.mjs`), mandatory negative-control transcripts on burndown PRs, agent-trailer commit attribution (`gate-integrity` issues), and human-only PR merge.
  - **Four playbooks:** `truth` (nightly: clean build incl. `db:generate`, DB-free `pnpm test:unit` 0 skips, regenerate 4 artifact families, re-derive `STATE.md`, check monotonicity & gate-file diff), `audit` (6-hourly: direct prod health/route-parity probe or CI fallback via `uptime-monitor.yml` & `deploy-drift.yml`, drain `inbox/*.jsonl`), `burndown` (weekly Sat: <=3 shrink-only ledger fixes via PR with negative controls), `reflect` (weekly Sun: distill corrections into `AGENTS.md` / playbooks, prune journals >8 weeks).
  - **Shrink-only ledgers preserved (`LIB-00397`, `LIB-00398`, `LIB-00399`):**
    - `STATE.md`: tracks 14 monotonic ledgers (`tenant.acknowledged_unscoped` 13, `tenant.never_scope` frozen 3 / actual 10 `#71`, `tenant.business_id_models` 326, `events.known_dead` 10, `providers.unreachable` 8 incl. unwired `RequestTimeoutInterceptor` & `IdempotencyInterceptor`, `billing.unpriced` 43, `billing.unenforced_limits` 19, `auth.public_handlers` frozen 219 / actual 223 `#72`, `auth.public_controllers` 53, `web.known_fabricated` 0, `trpc.unchecked` 0, `ai.handler_coverage_floor_pct` 39, `docs.debt` 2, `routes.parity_absent` 6).
    - `DOC_DEBT.md` (`2` rows): stale R3/R21 in `architecture-risks.md` and stale 245/439 headline counts in `CAPABILITY_MAP_2026-08-09.md`.
    - `ROUTE_PARITY.md` (`6` known-absent endpoints): 5 WhatsApp manage-drawer paths (`/whatsapp/businesses/:id/{status,conversations,conversations/:id,templates,messages}`) + `/commerce/businesses/:id/recurring-invoices/:invoiceId/history`.

---

---

## C05.7 Frontend Engineering Contracts, Live Journey Gate Harness (`GATE-HARNESS`) & Module AI Pattern (`LIB-00276`–`LIB-00278`)

### 1. Next.js 16 / React 19 Turbopack HMR Invariants (`LIB-00276`) `[IMPLEMENTED]`
- **Root cause & permanent mitigation (Task `#226`, `apps/web/README.md`):** Combining `transpilePackages: ["@keyflow/ui"]` with relative `turbopack.resolveAlias` pointing at `../../packages/ui/src/index.ts` caused Turbopack to instantiate duplicate `@keyflow/ui` graphs and tear down `react/jsx-dev-runtime` module factories mid-HMR across 40+ consumer pages. Removed `turbopack.resolveAlias`; `transpilePackages` + pnpm symlink (`packages/ui/package.json` exposing `./src/index.ts`) suffices.
- **Contributor rules (3) & recovery guards (5) (`LIB-00276`):** Never alias workspace TS source files via `turbopack.resolveAlias`; never use relative paths in `resolveAlias`; consolidate all root-layout client providers inside `apps/web/src/components/providers.tsx`; require `next-themes ^0.4.x` for React 19; keep root `apps/web/src/app/global-error.ts` as `.ts` (not `.tsx`, avoiding SWC's automatic `react/jsx-dev-runtime` injection) with no root `error.tsx`; `dev-hmr-error-suppressor.ts` is dev-only last resort (no-op in prod).

### 2. v1 Live Journey Gate Harness — `GATE-HARNESS` (`LIB-00277`) `[IMPLEMENTED]`
- **No-mock live contract (`apps/web/e2e/journeys/README.md`):** Playwright journeys `A–L` (`core_journeys_v1`) run against a real browser, real Nest API, Postgres, and Redis on `phone` (`375x812`, touch, Android Chrome UA) and `desktop` (`1440x900`) projects; mocked `chromium` excludes this folder.
- **Production-build invariant:** Must run against `next build` standalone output (`NODE_ENV=production`) so dormant modules in `feature-flags.ts` stay off; preflight rejects `next dev` and forbids `NEXT_PUBLIC_FF_*` overrides.
- **Three `E2E_VARIANT` modes (preflight-checked per worker):** (1) `ai-disabled` (default CI/local: `AI_DISABLED=1`, no key -> R0-07 `503 provider_not_configured`); (2) `key-disabled` (`KEY_DISABLED=1`: zero KEY UI — no bubble, no button/link naming KEY, no auto-opening drawer, Ctrl/Cmd+J no-op); (3) `ai-on` (staging authority only via `e2e-live.yml` `e2e-ai-on` environment with required reviewers & `E2E_AI_ON_OPENAI_API_KEY`). Leg tags: `@staging`, `@scheduler`, `@ai-on`. Local HS256 auth under `NODE_ENV=test` (`D-02` option C); `DISABLE_SCHEDULERS=1`; `env -i` provider allowlist; prefix `v62j_` preserved for forensic evidence.
- **Strict `journeyWatch` & helper invariants:** Fails immediately on (1) any off-localhost request, (2) any 5xx (except recorded R0-07 503), or (3) any cross-business `/businesses/<id>/` call (zero allowance even on 403/404 unless explicitly logged via `allowBusinessNamed`). Bare `browser.newContext()`/`newPage()` are refused inside journeys. `harness-self-check.spec.ts` (`@harness`) and `release0-live.spec.ts` are required in CI; `recordLoadTiming` tracks Chrome 3G against a 3s target (`journey-timing-<label>.json`). Known expected RED at `GATE-HARNESS` base until `SWP-LAYERS` & `SWP-KEY-SHELL-SMOKE` land: KEY UI still renders under `KEY_DISABLED` and calendar New-event "Create" button is covered on mobile nav / desktop KEY bubble (`BUG-004`).

### 3. Pluggable Module AI Pattern (`LIB-00278`) `[IMPLEMENTED]`
- **Two-layer UI integration (`apps/web/src/components/ai/README-PATTERN.md`):** Standardizes module AI on (1) `AiCommandHub` + `AiHubTrigger` (Tools + proactive Insights) and (2) per-module hook `use-[module]-ai-hub.ts` built on `useModuleAi` (CRM `use-crm-ai-hub.ts` is the reference implementation; `AiToolCategory`: `analyze|generate|detect|optimize|automate`; `ModuleAiAssistant` retained for suggestions-only modules).

---

## C05.8 ADR-0001 Execution Substrate, 493-Capability Map, Business Organism & Neuro-Atlas Code Mapping (`LIB-00468`–`LIB-00470`, `LIB-00494`, `LIB-01126`)

### 1. ADR-0001: Flow Is the Execution Substrate (`LIB-00468`) `[TARGET]`
- **Decision (`Accepted 2026-08-11`, `docs/architecture/ADR-0001-flow-is-the-execution-substrate.md`, accepted architecture decision by `product/architecture`):** Resolves two-stack duplication (`ai/` vs `key-cortex/`, #1 liability from `KEY_EFFECTIVENESS_RATING.md`). `ai/` (Flow) is the **single execution and governance substrate** (`flow-orchestrator` -> `ai-oversight` fails closed); `key-cortex/` is demoted to an **advisory cognition provider** (may propose, never execute directly; `CORTEX_TOOL_BRIDGE` at `flow-tool-registry.ts:6031` wired only 4 tools, while Cortex `/chat` bypassed Flow's gate). Non-goal: deleting `key-cortex`.
- **Five boundary invariants (`LIB-00468`):** (1) All tool execution flows through `flow-orchestrator` + `ai-oversight`; (2) Cortex is proposal-only (no direct dispatch/money/mutation); (3) `FLOW_TOOLS` is the single tool source of truth; (4) `docs/architecture/capability-map` is the single capability model; (5) new code must not import cortex execution/sandbox/approval services for execution. Seven-PR migration ledger sequenced: tool registry (first, low risk) -> capability catalog (second) -> sandbox (`code-executor`, third) -> executor -> reasoning/chat -> memory -> approvals (last, high risk), with the CI import-boundary guard placed inconsistently within the ADR itself (line 53 places it after item 3; line 64 places it once item 1 lands so the allowlist is minimal).

### 2. Auto-Generated Capability Map — 493 Live Capabilities (`LIB-00469`, `LIB-00470`) `[IMPLEMENTED]`
- **Pure code derivation (`node docs/architecture/capability-map/generate.js`, never hand-edit):** Combines **286 governed flow tools** (`flow-tool-registry.ts`) + **207 declared cortex capabilities** (`key-cortex-capability-registry.service.ts`) = **493 live capabilities** across **12 domains**, with **32/32 targets declared** (**15 active = 47%**, **17 planned**).
- **Governance-derived mode rules (never LLM-chosen) (`LIB-00470`):** `read` or `organize` T1 -> **Agentic (212)**; `draft`/`crud`/`execute` T1–T2 -> **Assisted (232)**; T3 or cortex `requiresApproval` -> **Assisted+Approval (46)**; T4 money/destructive/irreversible -> **Human-gated (3 live:** `marketing_send_campaign`, `social_publish_post`, `enable_flow_with_approval`, plus **3 planned:** `Dynamic pricing`, `Tax filing preparation`, `Payroll tax filing` — must never be promoted to autonomous).
- **12-domain coverage (`LIB-00469`):** Sales & CRM (42 tools / 17 cortex, 2/3 active), Marketing & Content (32/22, 2/3, 2 human-gated), Commerce & Fulfillment (47/15, 1/3), Finance & Accounting (36/10, 3/4), Operations & Delivery (45/36, 1/2, 1 human-gated), Scheduling & Bookings (14/22, 2/2), Support & Comms (13/38, 2/3), Legal/Contracts/Governance (28/0, 2/3), Analytics & Strategy (18/37, 0/3), People & HR (4/0, 0/3), Assets & Documents (7/0, 0/2), Admin & Settings (0/10, 0/1). Planned `"Composes from"` lists are auto-derived starting points, not vetted designs.

### 3. Business Organism Map (`LIB-00494`) & 45-Section Neuro-Atlas Code Mapping (`LIB-01126`) `[HISTORICAL]` / `[IMPLEMENTED]`
- **Business Organism Map (`LIB-00494`, verified `2026-08-05` snapshot: 430 models, 217 pages, 101 modules, 127 tools):** Treats the 28-section Universal Business Organism as a completeness checklist (avoiding >200-tool prompt degradation; cultural traits read as epigenetics). Establishes **4-layer Organ Definition of Done** (tenant-scoped Prisma data, service without raw Prisma records, **manual UI parity so KEY is always optional**, risk-tiered KEY tools with `manualEquivalentRoute`; outside-world actions also need a compensating action or an honest `compensation_unavailable`). Notes `check-tool-routes.ts` only checks page existence (passes read-only `/app/accounting`). Snapshot state: 12 operational read+write organs, 6 read-only, 6 hands-off (Inventory, Contracts, Procurement, Assets, Plans/Goals, Portal), Retainers unusable; Accounting/Legal/Budgeting read-only for humans too; §20 Scientific Learning Infrastructure missing 7 registers (assumption, hypothesis, experiment, metric dictionary, data lineage, review cadence, policy/pricing version control).
- **Neuro-Atlas Code Mapping (`LIB-01126`, read-only scan of `key-cortex`, `ai`, `key-autonomy`, Prisma):** Maps the 45-section *"Master Atlas of Neural, Endocrine and Homeostatic Control"* with distribution **22 Strong · 19 Partial · 3 Weak** (`#10 Visual Cortex`, `#11 Auditory Cortex`, `#43 Neuroimmune`) **· 1 Missing** (`#30 Enteric NS`). Explicitly corrects speculative references: **`KeyCortexAttentionService` does NOT exist in the repo** (`#37 Acetylcholine` maps to `key-cortex-awareness` + `CognitiveTriageService`). Lists Top 10 architectural improvements (wire `UnifiedMemoryRetrievalService` into Flow, efferent executor for `processConsciously`, wire endocrine release to all live paths, persist watcher signals, add reflection hypothesis persistence, visual/auditory organ adapters, auto-invoke saga compensation, business-timezone circadian scheduler, unify role/triage/autonomy gating, operationalize `EvalHarnessService` in CI); note that its §41 (velocity-driven autonomy tier) and §45 (auto-applying low-risk DNA/genome evolution proposals) recommendations are closed by owner ruling `D-336` (`OQ-33`; see `C05.11` item 7).

---

## C05.9 System-Map Trust Governance (`LIB-01231`) & Unverified Agent Cartography (`LIB-01225`, `LIB-01228`, `LIB-01230`)

> **Trust Governance Rule `[IMPLEMENTED]` (`LIB-01231`, `docs/system-map/README.md`):**
> - **Tier 1 (Generated Reporters):** `data/*.csv` and `KEYFLOWOS-system-map.xlsx` (`node scripts/system-map/generate.mjs && build-xlsx.mjs`; 7 sheets: `modules`, `routes`, `web-api-calls`, `events`, `models`, `files`, `edges`; ground-truth invariant `2,189 decorators found, 2,189 extracted, zero misses`). Settle disagreements with prose; never delete code on static `orphan`/`fan_in` alone.
> - **Tier 2 (Ratchets — Source of Truth):** Build-failing specs (`public-surface.spec.ts`, `event-wiring.spec.ts`) supersede reporters (*"A reporter tells you a number; a ratchet fails the build when the number moves the wrong way"*).
> - **Tier 3 (Unverified Agent Narratives):** All `docs/system-map/0*.md` files (`LIB-01225`, `LIB-01228`, `LIB-01230`, plus `LIB-01226`/`01227`/`01229` in `C04`; **6 of a planned 18**) are explicitly classified: **"Narrative, written by agents, NOT fully verified. Treat as leads, not findings. Verify before acting."** Historical mismeasurement corrections documented in `LIB-01231`: unguarded routes `609 -> 55`, web calls with no server route `166 -> 13` (`3` are test fixtures); `16` more are `UNVERIFIED`, `apiGet` sites `26 -> 94`, listeners with no emitter `30 -> 16`; `gamification` unmounted intentionally (`@keyflow:dormant`); 8/10 handlers in `key-cortex-realtime.service.ts` listen to never-emitted events.
> - Accordingly, every code/defect item summarized below from `LIB-01225`, `LIB-01228`, and `LIB-01230` is recorded strictly as a `[HISTORICAL]` / `[OPEN]` lead pending live-tree verification, never `[PROVEN]`.

### 1. `02-server-core.md` — Boot, Guards, Tenancy, Event Bus, Connectors & Crypto Leads (`LIB-01225`, measured `2026-08-23`) `[HISTORICAL]` / `[OPEN]`
- **Boot & Middleware:** `main.ts` (`ensureValidServerEnv`, unconditional `assertNoDevAuthBypass`, email-verification prod gate, `setTenantContextProvider`, `listen(port, '::')`) -> `app-bootstrap.ts` (no `setGlobalPrefix`, `trust proxy`, `ValidationPipe({ whitelist: true, transform: true })`, helmet, CORS, 200/min rate-limit skipping `/healthz`/`/readyz`, 60–66s timeouts). `AppModule`: 115 imports, 122/123 `*.module.ts` reachable (`GamificationModule` `@keyflow:dormant`). 3 `APP_INTERCEPTOR`s (`Logging`, `BusinessEvent`, `Tenant`), 2 middlewares (`CorrelationId`, attach-only `AuthMiddleware`).
- **Auth & Tenancy Leads (2026-08-23):** No `APP_GUARD` (routes public by default); opt-in guards enumerated by the source (called "8" in source prose while listing 9: `AuthGuard` 164, `BusinessGuard` 160, `ModuleScopeGuard` 45, `RateLimitGuard` 12, `PublicRateLimitGuard` 10 [pipeline error slot bug], `AdminGuard` 4, `GenomeGateGuard` 5, `HoneypotGuard` 3, `OptionalAuthGuard` 2). Measured 168 controllers / 2,177 handlers -> **227 handlers reachable with no `AuthGuard` (10.4%) across 54 controllers** (150 with no guard decorator; `ACKNOWLEDGED_PUBLIC`). Tenancy: 303/348 `businessId` models in `BUSINESS_ID_MODELS` (15 hooked Prisma ops), 3 `NEVER_SCOPE`, 42 debt (incl. `ContactExternalMapping`), plus off-HTTP bypass (`activeBusinessId() === undefined`), nested `business` relation `create`, unhooked `createManyAndReturn`, and body-override precedence.
- **Event Bus, Connectors & 5 Crypto Schemes:** In-process `EventEmitter2` (352 `@OnEvent`, 444 emits; `analyseEventWiring()` = 146 live, 10 dead listeners, 2 dead emits `connector.tested`/`connector.smoke_tested`). 22 registered `IConnector`s (`'shopify'` absent from registry -> silently skipped by 15m health & nightly sync sweeps). **5 crypto schemes / 4 distinct `enc:v1:` key schedules with no key ID:** notably `packages/db/src/middleware/token-encryption.ts` omits `DRIVE_TOKEN_ENCRYPTION_SECRET` and **silently falls back to a literal dev key in production** without throwing.
- **13 Dead/Registration & Wiring Leads:** Unmounted `GamificationModule` still in `ACKNOWLEDGED_PUBLIC`; `/trpc` (12 routers, 80 procs) unreachable (wildcard fix would expose `social.listConnections` (client-supplied `businessId`, no access check) decrypting tokens); unwired `IdempotencyInterceptor`/`RequestTimeoutInterceptor`; unused `GrowthBookService`; `SentryModule` `integrations: []` & zero `captureException` (reports nothing); unused `CircuitBreaker` & `objectAcl.ts` empty enum; `test-meta.ts` compiling into `dist/`; public-widget wildcard CORS registered *after* `app.enableCors()` (breaks prod `OPTIONS` preflights on 5 public prefixes); `GET /healthz/events` unguarded and not excluded from rate limit.

### 2. `05-crm-commerce.md` — CRM, Commerce, Catalog & Subscriptions Leads (`LIB-01228`) `[HISTORICAL]` / `[OPEN]`
- **Slice Footprint:** 8 registered modules (`crm` 82, `commerce` 70, `supplier` 9 dormant, `marketplace` 7 dormant, `procurement` 5, `subscriptions` 5, `catalog` 4 `@Global`, `retainers` 3): **185 non-spec files, 52,199 LOC, 463 routes (28 controllers), 66 `@OnEvent`, 15 `setInterval`s (0 `@Cron`), 98 Prisma models** (14 spec files = ~3% LOC). `CatalogService` is sole `Product`/`Service` writer (`catalog.boundary.spec.ts`); `InvoiceWorkflowService` enforces 8-state transitions; `invoice.paid` has 21 handlers across 19 files.
- **Six Summarized Defect Groups (ordered most severe first in source; `[OPEN]` leads):**
  1. `POST /commerce/businesses/:businessId/invoices` (`commerce.controller.ts:456-471`) has **zero guards** (unauthenticated write for any `businessId`, bypassing `invoices` plan limit).
  2. `GET /commerce/quotes/:quoteId` (`commerce.controller.ts:632-635`) is an **unauthenticated cross-tenant read** (`quote.findUnique` without `businessId`, exposing PII/items/business).
  3. No automatic `Contact.status` promotion past `'LEAD'` on payment/won-deal; incompatible `'CUSTOMER'` vs CRM DTO (`LEAD|PROSPECT|CLIENT|LOST`) vocabulary across 4 readers & 2 writers (`shopify`, `key-command`).
  4. 3 live recurring-invoice web buttons (`toggle`, `cancel`, `history`) hit 404 against server (`pause`, `resume`, `DELETE`, no history).
  5. Dual document-template systems (`DocumentTemplateController` zero web callers & double-registered); entire `/supplier/**` (22 routes) has zero web callers; dead `MarkInvoicePaidDto`.
  6. **19 of 25 sold plan limits enforce nothing** (`plan-limit-enforcement.spec.ts`); 4 schedulers lack kill switches (`crm-sequence` ticks every 60s even in `NODE_ENV=test`); `FeatureFlagGuard` fails open in 4 cases (38 routes); **84 handlers use inline `@Body() body: { ... }`** bypassing `ValidationPipe` whitelist; `RetainerAgreement` has no billing generator; 76 dormant `marketplace`/`supplier` server routes remain mounted.

### 3. `07-finance.md` — Ledger, Payments, Expenses, Payroll & Approvals Leads (`LIB-01230`) `[HISTORICAL]` / `[OPEN]`
- **Slice Footprint:** 9 modules (`finance`, `payments`, `expenses`, `reports`, `payroll` transitive via `ai`, `time-tracking`, `contracts`, `change-orders`, `approvals`), **81 non-spec files**. `PostingService` (328 L) is the single sanctioned `LedgerEntry` door (balanced `Decimal(18,4)`, cross-tenant check, idempotent `externalRef`, reconciliation lock), while all upstream source models (`Invoice`, `Payment`, `Expense`, `ChangeOrder`, `Contract`, `TimeEntry`, `MarketplaceOrder`) use IEEE-754 **`Float`**. Stripe/PayPal/WiPay gateways use 2-layer webhook idempotency (`WebhookEvent` + `Payment.providerPaymentId`).
- **Seven Summarized Integrity & Wiring Defect Groups (`[OPEN]` leads):**
  1. `FinancialAccount.currentBalance` written ONLY at creation, yet **8 read sites in 7 services** read it as live cash (usually `0`), diverging from Reports.
  2. `CreditNoteService.apply()` always throws 400 (queries uppercase `sourceType: 'INVOICE'` vs `'Invoice'`); `void()` never reverses postings.
  3. `capturePaypalOrder` & `PaymentsOpsService.refundCharge` call bare `payment.create` (skipping ledger postings) and then provider webhooks dedupe on `providerPaymentId`, permanently poisoning ledger parity.
  4. Storefront Stripe checkout (`payments.service.ts:1373`) writes `MarketplaceOrder.id` into `Payment.invoiceId` FK -> P2003 500 after creating an orphaned Stripe session.
  5. `GET .../approvals/pending-for-me` shadowed by `:approvalId`; 3 Approvals DTO/path mismatches fail 400/404 under `ValidationPipe` (missed by unit specs bypassing pipe).
  6. `ExchangeRate` is write-only and `LedgerBalanceService` sums currencies blindly; PayPal ternary `invoice.currency === 'USD' ? 'USD' : 'USD'` charges non-USD invoices at face value in USD.
  7. `ChangeOrder.additionalAmount` has zero consumers; `PayrollService.markRunPaid` (at this snapshot) updates status only without ledger posting *(conflicts with `LIB-00287` section 14; see `C05.11` item 5)*; `GET /payments/invoice/:invoiceId/status` & `/payments/paypal/setup` lack auth and `@PublicRateLimit` (unmetered payment-history enumeration); `RecurringJournalEntryService` & `CurrencyRatesScheduler` ignore `DISABLE_SCHEDULERS=1`/`NODE_ENV=test` with zero leader election.

---

## C05.10 Operating-Layer Journal Archive (`architecture/os/journal/*` — All 100 Files `LIB-00293`–`LIB-00392`, `2026-08-23` to `2026-09-12`) `[HISTORICAL]`

All 100 operational journals written during the 21-day autonomous run of the `architecture/os/` Operating Layer (prior to the owner's `2026-09-12` halt in `LIB-00291`) were read in full (`LIB-00293`–`LIB-00342` = 50 files, `218,560 B`; `LIB-00343`–`LIB-00392` = 50 files, `207,877 B`; **0 raw IPs, 0 personal emails, 0 secrets**): **1 bootstrap** (`LIB-00293`), **1 hand maintenance** (`LIB-00298`), **20 nightly `truth` cycles**, and **78 6-hourly `audit` cycles** (all 78 with direct egress blocked).

### 1. Recurring Operational Patterns, Ledger Evolution & Issues (`#64`–`#73`) `[HISTORICAL]`
- **Unbroken 100% direct-egress block (`#64`, `#65`):** Every single cloud audit cycle (78/78 from `2026-08-24T01:02Z` `LIB-00294` through `2026-09-12T07:02Z` `LIB-00391`) received `HTTP 403 Forbidden` on `CONNECT keyflowos.com:443`. Hand maintenance (`LIB-00298`) added CI fallback (`uptime-monitor.yml` + daily `deploy-drift.yml`) and fixed `truth.md` (`db:generate` + `pnpm test:unit` closing `#66` in `LIB-00304`), but direct route parity (`probe-routes.mjs`), `/api/healthz/events`, and `/api/diagnostics/infrastructure` (`ADMIN_BEARER` unset) remained blind for all 78 runs.
- **Intermittent overnight `uptime-monitor.yml` scheduler stalls (`#70`):** Fired `warn uptime-monitor.stale` (>30m gap on `*/5` cron) across 8 episodes (`LIB-00310`–`00311` opening `#70`; worsening 5-cycle streak `LIB-00313`–`00318` peaking at **3h40m / ~44 missed fires**; `LIB-00330`, `00340`, `00360`, `00365`, `00370`, `00390` — almost all in the `01:0X UTC` overnight slot), leaving zero positive prod-health confirmation during stalls and exposing an escalation-policy blind spot (single-cycle self-resolving stalls never tripped 2-consecutive escalation).
- **Two production `commit-drift` episodes (`#69`, `#73`):** Episode 1 (`LIB-00298`, `00302`–`00316`, `#69`) tracked prod `ea9a21fc6dca` peaking at **75 commits / ~15 days behind `main`** before redeploy to `0ac8e5392867` on `2026-08-28` (`LIB-00317`). Episode 2 (`LIB-00387`–`00391`, `#73`) caught prod `2c3da5d4569e` **44 commits / ~8 days behind `main`** (oldest missing `2026-09-03T06:32:39Z`), still unresolved across 4 consecutive audits at halt time.
- **Codebase Shape & 14-Ledger Trajectory (`LIB-00293` -> `LIB-00392`):**
  - Models `440 -> 441` (`ProjectDeliverable`, `LIB-00334`), services `722 -> 724`, migrations `19 -> 21`, server specs `405 -> 428`, server unit tests `3,388/353 -> 3,520/361 -> 3,658/373` (**0 skipped** across all 19 green truth cycles), web tests `190/18 -> 210/22`, packages `10/2 -> 12/2`, `@Cron` `27 -> 28`, `setInterval` `52 -> 36`, `inventory.json` `4,218 -> 4,328 files / 1,043,769 lines`.
  - **Allowed ledger improvements:** `auth.public_handlers` `220 -> 219` (`LIB-00304`, `commerce.controller.ts`), `tenant.acknowledged_unscoped` `42 -> 13`, `tenant.business_id_models` `303 -> 326`, `web.known_fabricated` `1 -> 0` (`LIB-00334`).
  - **Frozen wrong-direction ledgers & gate-integrity trips:** `#68` (`LIB-00304`, agent-trailer commits touching `public-surface.spec.ts` / `doc-debt-ledger.spec.ts`); `#71` (`tenant.never_scope` `3 -> 10`, frozen at `3`, `LIB-00334`–`00392`) and `#72` (`auth.public_handlers` `219 -> 223`, frozen at `219`, `LIB-00334`–`00392`) — both unresolved at halt time. `DOC_DEBT` remained fixed at 2 unresolved rows (`architecture-risks.md` R3/R21 & `CAPABILITY_MAP_2026-08-09.md`).
- **Environment & Tooling Defects Caught:** Stale container-baked `main` / detached `HEAD` (20+ runs, risking silent reversion caught in `LIB-00347` & shallow `--depth 50` false forced-update alarm in `LIB-00329`); container default Node 22 vs pinned Node `20.18.1` (`LIB-00389`, `LIB-00392`, mitigated via `/opt/node20/bin`); missing `gh` CLI across 8 audits (`LIB-00378`, `00380`–`00387`, bridged via GitHub MCP); `inventory.py` `/tmp` redirect self-counting quirk (`LIB-00329`, `00359`); `sw.js` 62-site cache leak fixed at Cache Storage layer (`98fdb231`, `LIB-00293`); `STATE.md` duplicate partition `Prev` drift fixed (`LIB-00344`).
- **Internal Journal Contradictions Caught (`[OPEN]` historical audit notes):**
  1. **Audit close-authority contradiction:** `LIB-00302` closed `#67` directly, whereas `LIB-00312`, `00317`, `00320`, `00331`, `00340`–`00342` assert audit has zero close authority, leaving resolved `#69` and `#70` rotting open.
  2. **`deploy-drift.yml` `head_sha` misinterpretation:** `LIB-00372`, `00373`, `00375`, `00376`, `00377`, `00382` falsely read workflow checkout `head_sha == origin/main` + exit 0 as "zero commit drift", followed 24h later by `LIB-00387` showing prod `2c3da5d4569e` missing commits back to `2026-09-03` `[INFERENCE: already behind at 00372/00377/00382]`.
  3. **Factual prose errors inside journals:** `LIB-00298` claiming egress allowlist is the "ONLY path" for commit-drift right after adding `deploy-drift.yml`; `LIB-00328` & `LIB-00366`–`00368` mis-citing `#69` as egress rather than `commit-drift`; `LIB-00333` falsely claiming `#64`/`#65` were resolved; `LIB-00340` & `LIB-00373` falsely claiming every prior audit found `uptime-monitor` healthy despite documented stale streaks.

### 2. Complete 100-File Chronological Journal Index (`LIB-00293`–`LIB-00392`) `[HISTORICAL]`
| Window (`LIB` Range) | Cycles Included | Headline Trajectory & Issues Opened/Closed |
| --- | --- | --- |
| `LIB-00293`–`LIB-00299` (2026-08-23..24) | Bootstrap, Maintenance, 4 Audits, 1 Truth (red) | Bootstrapped `OS.md`/`STATE.md`/5 registries; fixed `sw.js` leak (`98fdb231`). Egress 403 opened `#64`/`#65`; bare `vitest` opened `#66`; `LIB-00298` added CI fallback (`uptime-monitor` + `deploy-drift`) & `pnpm test:unit` fix. |
| `LIB-00300`–`LIB-00309` (2026-08-25..26) | 6 Audits, 2 Truths (green) | `deploy-drift` 0-runs opened `#67` (`00300`), then fired showing 64 commits / ~13d drift (`00302`, closed `#67`, opened `#69` in `00303`, widened to 70/~14d in `00307`). Truth `00304` green (3,520 tests, closed `#66`, opened gate-integrity `#68`, `public_handlers` 220->219); `00309` zero-drift. |
| `LIB-00310`–`LIB-00319` (2026-08-27..28) | 8 Audits, 2 Truths (green) | `uptime-monitor.stale` opened `#70` (`00311`), recurred in 5-cycle worsening streak peaking 3h40m dark (`00313`–`00318`). `commit-drift` peaked 75/~15d (`00312`), resolved 08-28 on `0ac8e5392867` (`00317`). Truths `00314`, `00319` zero-drift (3,520 tests). |
| `LIB-00320`–`LIB-00329` (2026-08-29..30) | 8 Audits, 2 Truths (green) | `uptime-monitor` recovered (`00320`); 8 consecutive all-`info` audits; caught shallow `--depth 50` false forced-update (`00329`). Truths `00324`, `00329` zero-drift (4th & 5th consecutive). |
| `LIB-00330`–`LIB-00342` (2026-08-31..09-02) | 11 Audits, 2 Truths (green) | Overnight `uptime-monitor.stale` blips (`00330`, `00340`). Truth `00334` captured 49 commits: 441 models, 3,658 unit tests, 3 allowed moves (`acknowledged_unscoped` 42->13, `business_id_models` 303->326, `known_fabricated` 1->0) and **2 frozen regressions (`#71` `never_scope` 3->10, `#72` `public_handlers` 219->223)**. `00339` zero-drift, `#71`/`#72` still frozen. |
| `LIB-00343`–`LIB-00359` (2026-09-02..05) | 13 Audits, 4 Truths (green) | Truth `00344` fixed stale `STATE.md` partition `Prev` & retired `generate.mjs` (`-1 node/-2 edges`). `00346`/`00349` pulled `deploy-prod.ps1` & `KEYFLOWOS_APP_SPEC.md`; `00347` caught stale-`main` checkout reversion; `00350` 38.5m near-miss; `00359` caught `/tmp` `inventory.py` self-count quirk. Zero §Shape/ledger drift across `00344`, `00349`, `00354`, `00359`. |
| `LIB-00360`–`LIB-00379` (2026-09-06..09) | 16 Audits, 4 Truths (green) | 3 overnight `01:0X UTC` `uptime-monitor.stale` recurrences (`00360` 50m, `00365` 45m, `00370` 43m -> `#70`). `gh` CLI vanished starting `00378` (MCP fallback). Misleading `head_sha` "zero drift" prose in `00372`/`00373`/`00375`/`00376`/`00377` and `#69`/`#70` prose errors in `00366`–`00368`, `00373`. Truths `00364`, `00369`, `00374`, `00379` zero-drift (3,658 tests). |
| `LIB-00380`–`LIB-00392` (2026-09-10..12) | 10 Audits, 3 Truths (green) | `gh` CLI absent `00380`–`00387`, returned `00388`. Active **`commit-drift` regression (`#73`)**: `deploy-drift` `34578300288` failed (`prod=2c3da5d4569e`, 44 commits / ~8d behind, `00387`–`00391`); dual active warns (`#70` + `#73`) in `00390`. Truths `00389`, `00392` caught container Node 22 vs pinned Node 20 (`PATH=/opt/node20/bin`), confirmed `inventory.json` 4,328 files / 1,043,769 lines, 3,658 tests, 7 open issues (`#64, #65, #69, #70, #71, #72, #73`) at owner halt. |

---

## C05.11 Surfaced `[OPEN]` Conflicts & Remaining Queue

1. **`[OPEN]` `architecture/os/` halt & 7 open issues (`LIB-00291`, `LIB-00392`, `LIB-00399`):** `OS.md` remains `HALTED` since `2026-09-12`; issues `#64`, `#65`, `#69`, `#70`, `#71` (`tenant.never_scope` 3 -> 10), `#72` (`auth.public_handlers` 219 -> 223), and `#73` (`commit-drift` 44 commits / ~8d) were open at halt and must be reconciled against later `C06` delivery waves.
2. **`[OPEN]` `packages/db` encryption startup guard & 4-schedule `enc:v1:` fragmentation (`LIB-00280`, `LIB-00281` R5, `LIB-01225`):** `packages/db/.../token-encryption.ts` omits `DRIVE_TOKEN_ENCRYPTION_SECRET` and silently falls back to a literal dev key in production.
3. **`[OPEN]` tRPC surface disposition & unwired interceptors (`LIB-00280`, `LIB-00402`, `LIB-01225`):** `/trpc` (80–82 procedures) 404s on sub-paths (wildcard fix would expose `social.listConnections` (client-supplied `businessId`, no access check)); `RequestTimeoutInterceptor`, `IdempotencyInterceptor`, `GrowthBookService`, and `SentryModule` (`integrations: []`) are unwired/inert; public-widget wildcard CORS ordering breaks prod `OPTIONS` preflights.
4. **`[OPEN]` CRM/Commerce/Finance wiring leads from unverified `05-crm-commerce` & `07-finance` narratives (`LIB-01228`, `LIB-01230`, subject to `LIB-01231`):** Verify live `main` status of unguarded `POST /commerce/businesses/:businessId/invoices`, unauthenticated `GET /commerce/quotes/:quoteId`, 3 recurring-invoice 404s, 19/25 unenforced plan limits, 84 inline `@Body()` handlers, static `FinancialAccount.currentBalance`, broken `CreditNoteService.apply()` (`'INVOICE'` vs `'Invoice'`), `capturePaypalOrder`/`refundCharge` ledger bypass, storefront Stripe checkout FK bug, Approvals shadowed route & 3 DTO mismatches, currency-blind ledger & PayPal USD ternary bug, and unauthenticated payment-history enumeration.
5. **`[OPEN]` `PayrollService.markRunPaid` timeline divergence (`LIB-01230` vs `LIB-00287` §14):** `07-finance.md` (`LIB-01230`, undated lead) reports `markRunPaid` does not post to the ledger, whereas `execution-paths.md` (`LIB-00287` §14, `PR195-PORT`) traces `PayrollService.markRunPaid()` posting `Dr EXPENSE_PAYROLL (6400) / Cr CASH|BANK|PAYMENT_PROCESSOR` via `PostingService.post`; verify `PR195-PORT` supersedes `LIB-01230` on live `main`.
6. **`[OPEN]` ADR-0001 execution consolidation, `manualEquivalentRoute` write-parity & `GATE-HARNESS` RED base (`LIB-00468`, `LIB-00469`, `LIB-00470`, `LIB-00494`, `LIB-00277`, `LIB-01126`):** Reconcile `LIB-01126` improvement #2 ("give `processConsciously` an efferent executor") against `ADR-0001` (`LIB-00468`) & `D-208` (`C04.1`) ruling that Cortex/Deep Think is strictly proposal-only behind Flow's `ai-oversight` gate; reconcile `LIB-00469`/`LIB-00470` (`manualEquivalentRoute` UI coverage) against `LIB-00494`'s warning that the route check proves only page existence, not write parity; track `SWP-LAYERS` / `SWP-KEY-SHELL-SMOKE` / `BUG-004` closures in `C06`.
7. **`[CLOSED BY D-336 / OQ-33]` Neuro-Atlas §41 & §45 autonomy recommendations (`LIB-01126`):** `LIB-01126` section 41 ("Link autonomy tier to observed business velocity (actions/day)") and section 45 ("Auto-apply low-risk DNA evolution proposals after reflection") are permanently closed by owner ruling `D-336` (`OQ-33`, Human-Agency Doctrine permanently closed; see `C02`).

- **Remaining `C05` queue:** `0` PENDING, `0` DRAFTED (`134 / 134` `ABSORBED` = **100% closed** under `LC-D33`; receipt `constitution/verification/AG-LC-VERIFY-C05-r1.json`).

---

## C05.12 Complete Chapter Absorption Ledger (`ABSORB-C05-1`..`ABSORB-C05-4` — 134 files, 1,018,600 B)

| `libId` | Batch | Path | Bytes | `sha256[:12]` | Absorbed Section(s) |
| --- | --- | --- | ---: | --- | --- |
| `LIB-00276` | `ABSORB-C05-2` | `apps/web/README.md` | 7,803 | `87304d8c9a1f` | `C05.7` |
| `LIB-00277` | `ABSORB-C05-2` | `apps/web/e2e/journeys/README.md` | 14,028 | `3babc9de4a0a` | `C05.7` |
| `LIB-00278` | `ABSORB-C05-2` | `apps/web/src/components/ai/README-PATTERN.md` | 4,148 | `42f9db005f92` | `C05.7` |
| `LIB-00279` | `ABSORB-C05-1` | `architecture/README.md` | 2,418 | `4d7f941114e3` | `C05.1` |
| `LIB-00280` | `ABSORB-C05-1` | `architecture/VERIFIED_STATE_2026-08-11.md` | 18,462 | `22762f59b7a9` | `C05.2`, `C05.11` |
| `LIB-00281` | `ABSORB-C05-1` | `architecture/architecture-risks.md` | 31,963 | `76813b159280` | `C05.2`, `C05.4`, `C05.11` |
| `LIB-00285` | `ABSORB-C05-1` | `architecture/data-model.md` | 8,227 | `f8465cefe320` | `C05.3` |
| `LIB-00286` | `ABSORB-C05-1` | `architecture/dependency-map.md` | 10,365 | `c4378e423f92` | `C05.3` |
| `LIB-00287` | `ABSORB-C05-1` | `architecture/execution-paths.md` | 39,268 | `714babc6c83a` | `C05.3` |
| `LIB-00289` | `ABSORB-C05-1` | `architecture/migration-plan.md` | 19,332 | `4a40fdfaa81d` | `C05.5` |
| `LIB-00290` | `ABSORB-C05-1` | `architecture/module-registry.md` | 15,835 | `05aa818033df` | `C05.1` |
| `LIB-00291` | `ABSORB-C05-1` | `architecture/os/OS.md` | 7,700 | `c5bfd6406ba5` | `C05.2`, `C05.6`, `C05.11` |
| `LIB-00292` | `ABSORB-C05-1` | `architecture/os/inbox/README.md` | 1,605 | `f6f2afcca3b4` | `C05.6` |
| `LIB-00293` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-23-bootstrap.md` | 5,429 | `38d1b020699c` | `C05.10` |
| `LIB-00294` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-24-audit-01.md` | 4,737 | `919b5cc24884` | `C05.10` |
| `LIB-00295` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-24-audit-07.md` | 4,765 | `900cf85e6598` | `C05.10` |
| `LIB-00296` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-24-audit-13.md` | 6,919 | `fca61cc3bf59` | `C05.10` |
| `LIB-00297` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-24-audit-19.md` | 6,599 | `8bd664ef960f` | `C05.10` |
| `LIB-00298` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-24-cycle-env-fixes.md` | 6,123 | `f5a91d9b726a` | `C05.10` |
| `LIB-00299` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-24-truth.md` | 5,197 | `567a4ee03910` | `C05.10` |
| `LIB-00300` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-25-audit-01.md` | 7,386 | `14d07bdca5c6` | `C05.10` |
| `LIB-00301` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-25-audit-07.md` | 6,275 | `31be4205b4ea` | `C05.10` |
| `LIB-00302` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-25-audit-13.md` | 6,437 | `042c01518f5b` | `C05.10` |
| `LIB-00303` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-25-audit-19.md` | 5,419 | `58f465f30c7d` | `C05.10` |
| `LIB-00304` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-25-truth.md` | 10,038 | `23d888fdb304` | `C05.10` |
| `LIB-00305` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-26-audit-01.md` | 5,900 | `e4b73e75e71e` | `C05.10` |
| `LIB-00306` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-26-audit-07.md` | 2,762 | `8ef01ed2074d` | `C05.10` |
| `LIB-00307` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-26-audit-13.md` | 2,571 | `3010627d1ae3` | `C05.10` |
| `LIB-00308` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-26-audit-19.md` | 2,554 | `8e0be12be271` | `C05.10` |
| `LIB-00309` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-26-truth.md` | 3,822 | `00d7282d2751` | `C05.10` |
| `LIB-00310` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-27-audit-01.md` | 4,000 | `b6642853a601` | `C05.10` |
| `LIB-00311` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-27-audit-07.md` | 3,657 | `9c6e6c1a47fb` | `C05.10` |
| `LIB-00312` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-27-audit-13.md` | 3,417 | `57dece036d5a` | `C05.10` |
| `LIB-00313` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-27-audit-19.md` | 3,450 | `c2d752fd52df` | `C05.10` |
| `LIB-00314` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-27-truth.md` | 4,624 | `d0b10f717ff6` | `C05.10` |
| `LIB-00315` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-28-audit-01.md` | 3,317 | `065d6c379858` | `C05.10` |
| `LIB-00316` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-28-audit-07.md` | 2,787 | `f17ae3e5e18f` | `C05.10` |
| `LIB-00317` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-28-audit-13.md` | 3,411 | `a376a9396a15` | `C05.10` |
| `LIB-00318` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-28-audit-19.md` | 3,530 | `50a1c5c86952` | `C05.10` |
| `LIB-00319` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-28-truth.md` | 4,774 | `c3a8d216c963` | `C05.10` |
| `LIB-00320` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-29-audit-01.md` | 3,374 | `ff6453aeddd9` | `C05.10` |
| `LIB-00321` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-29-audit-07.md` | 4,141 | `e6a094a705b6` | `C05.10` |
| `LIB-00322` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-29-audit-13.md` | 3,785 | `a92f35ff535c` | `C05.10` |
| `LIB-00323` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-29-audit-19.md` | 2,361 | `b7d3b2398382` | `C05.10` |
| `LIB-00324` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-29-truth.md` | 4,923 | `176a83579100` | `C05.10` |
| `LIB-00325` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-30-audit-01.md` | 2,576 | `b9fda63c6106` | `C05.10` |
| `LIB-00326` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-30-audit-07.md` | 2,671 | `8f74440dfec1` | `C05.10` |
| `LIB-00327` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-30-audit-13.md` | 3,320 | `5176b5ca153c` | `C05.10` |
| `LIB-00328` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-30-audit-19.md` | 2,490 | `fb76c94f5d21` | `C05.10` |
| `LIB-00329` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-30-truth.md` | 6,745 | `57867bf25c0c` | `C05.10` |
| `LIB-00330` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-31-audit-01.md` | 4,251 | `7fffdbfb635b` | `C05.10` |
| `LIB-00331` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-31-audit-07.md` | 2,503 | `f313c434977f` | `C05.10` |
| `LIB-00332` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-31-audit-13.md` | 3,027 | `20fce1dc4534` | `C05.10` |
| `LIB-00333` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-31-audit-19.md` | 4,232 | `1d2656366845` | `C05.10` |
| `LIB-00334` | `ABSORB-C05-2` | `architecture/os/journal/2026-08-31-truth.md` | 9,421 | `8c22751175b2` | `C05.10` |
| `LIB-00335` | `ABSORB-C05-2` | `architecture/os/journal/2026-09-01-audit-01.md` | 2,311 | `275bbd4ed385` | `C05.10` |
| `LIB-00336` | `ABSORB-C05-2` | `architecture/os/journal/2026-09-01-audit-07.md` | 2,815 | `e17c991e137f` | `C05.10` |
| `LIB-00337` | `ABSORB-C05-2` | `architecture/os/journal/2026-09-01-audit-13.md` | 3,560 | `256a6403552d` | `C05.10` |
| `LIB-00338` | `ABSORB-C05-2` | `architecture/os/journal/2026-09-01-audit-19.md` | 3,951 | `92569db0d746` | `C05.10` |
| `LIB-00339` | `ABSORB-C05-2` | `architecture/os/journal/2026-09-01-truth.md` | 5,982 | `138b91d3f57b` | `C05.10` |
| `LIB-00340` | `ABSORB-C05-2` | `architecture/os/journal/2026-09-02-audit-01.md` | 4,644 | `9a48aebfcef4` | `C05.10` |
| `LIB-00341` | `ABSORB-C05-2` | `architecture/os/journal/2026-09-02-audit-07.md` | 2,983 | `f5740b120554` | `C05.10` |
| `LIB-00342` | `ABSORB-C05-2` | `architecture/os/journal/2026-09-02-audit-13.md` | 2,594 | `f45a6c48c07f` | `C05.10` |
| `LIB-00343` | `ABSORB-C05-2` | `architecture/os/journal/2026-09-02-audit-19.md` | 2,716 | `403f2415bd56` | `C05.10` |
| `LIB-00344` | `ABSORB-C05-2` | `architecture/os/journal/2026-09-02-truth.md` | 6,453 | `761d7edae76e` | `C05.10` |
| `LIB-00345` | `ABSORB-C05-2` | `architecture/os/journal/2026-09-03-audit-01.md` | 2,967 | `f7a5bb15c80a` | `C05.10` |
| `LIB-00346` | `ABSORB-C05-2` | `architecture/os/journal/2026-09-03-audit-07.md` | 3,202 | `65e2e53874ef` | `C05.10` |
| `LIB-00347` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-03-audit-13.md` | 3,437 | `2ea77d1af6c4` | `C05.10` |
| `LIB-00348` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-03-audit-19.md` | 2,929 | `1a3452da6650` | `C05.10` |
| `LIB-00349` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-03-truth.md` | 6,162 | `d061fd670400` | `C05.10` |
| `LIB-00350` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-04-audit-01.md` | 3,667 | `051e1243b30b` | `C05.10` |
| `LIB-00351` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-04-audit-07.md` | 2,145 | `0dc2c3366fe4` | `C05.10` |
| `LIB-00352` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-04-audit-13.md` | 2,314 | `669430a634f2` | `C05.10` |
| `LIB-00353` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-04-audit-19.md` | 2,449 | `563c94d6706d` | `C05.10` |
| `LIB-00354` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-04-truth.md` | 6,296 | `8cf788807365` | `C05.10` |
| `LIB-00355` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-05-audit-01.md` | 2,512 | `fdd2043a6bfb` | `C05.10` |
| `LIB-00356` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-05-audit-07.md` | 2,795 | `5510f4f9c245` | `C05.10` |
| `LIB-00357` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-05-audit-13.md` | 2,900 | `e57dd6573645` | `C05.10` |
| `LIB-00358` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-05-audit-19.md` | 3,109 | `7e50bb3a16f7` | `C05.10` |
| `LIB-00359` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-05-truth.md` | 9,113 | `23ab6127dd89` | `C05.10` |
| `LIB-00360` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-06-audit-01.md` | 4,866 | `3f8ae1d49736` | `C05.10` |
| `LIB-00361` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-06-audit-07.md` | 4,367 | `d7e538667efd` | `C05.10` |
| `LIB-00362` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-06-audit-13.md` | 3,418 | `448a604b2331` | `C05.10` |
| `LIB-00363` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-06-audit-19.md` | 3,721 | `3472a7a98ef2` | `C05.10` |
| `LIB-00364` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-06-truth.md` | 6,505 | `3e3cb98788c1` | `C05.10` |
| `LIB-00365` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-07-audit-01.md` | 4,342 | `1faadba84317` | `C05.10` |
| `LIB-00366` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-07-audit-07.md` | 3,387 | `2e782d304608` | `C05.10` |
| `LIB-00367` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-07-audit-13.md` | 3,247 | `4d4127b1b9e5` | `C05.10` |
| `LIB-00368` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-07-audit-19.md` | 3,205 | `08d0e8ddec65` | `C05.10` |
| `LIB-00369` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-07-truth.md` | 6,071 | `16026e47b929` | `C05.10` |
| `LIB-00370` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-08-audit-01.md` | 4,435 | `cd63650e82f5` | `C05.10` |
| `LIB-00371` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-08-audit-07.md` | 3,715 | `a23a44b67c13` | `C05.10` |
| `LIB-00372` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-08-audit-13.md` | 3,280 | `04b7b91fcd3c` | `C05.10` |
| `LIB-00373` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-08-audit-19.md` | 3,486 | `4fd815b0fa27` | `C05.10` |
| `LIB-00374` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-08-truth.md` | 6,008 | `8a2af9f903bb` | `C05.10` |
| `LIB-00375` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-09-audit-01.md` | 3,278 | `bf375bae2f4b` | `C05.10` |
| `LIB-00376` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-09-audit-07.md` | 3,310 | `f9906ccecbc0` | `C05.10` |
| `LIB-00377` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-09-audit-13.md` | 3,035 | `70b08abb53f6` | `C05.10` |
| `LIB-00378` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-09-audit-19.md` | 3,783 | `992e506699da` | `C05.10` |
| `LIB-00379` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-09-truth.md` | 6,009 | `4965d5380ab8` | `C05.10` |
| `LIB-00380` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-10-audit-01.md` | 3,593 | `2f82a4257c06` | `C05.10` |
| `LIB-00381` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-10-audit-07.md` | 3,708 | `6e00dc663fc7` | `C05.10` |
| `LIB-00382` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-10-audit-13.md` | 3,487 | `2fe42342ecdc` | `C05.10` |
| `LIB-00383` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-10-audit-19.md` | 3,701 | `179abf983571` | `C05.10` |
| `LIB-00384` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-10-truth.md` | 5,816 | `980c33d803f5` | `C05.10` |
| `LIB-00385` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-11-audit-01.md` | 3,464 | `b7a9a57244f2` | `C05.10` |
| `LIB-00386` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-11-audit-07.md` | 3,433 | `07917e116bb2` | `C05.10` |
| `LIB-00387` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-11-audit-13.md` | 6,721 | `8b31be1e5138` | `C05.10` |
| `LIB-00388` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-11-audit-19.md` | 3,563 | `67c2a48ca177` | `C05.10` |
| `LIB-00389` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-11-truth.md` | 6,941 | `7baf6b5a285e` | `C05.10` |
| `LIB-00390` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-12-audit-01.md` | 4,585 | `136a430700ff` | `C05.10` |
| `LIB-00391` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-12-audit-07.md` | 3,950 | `1f8ba41a99d5` | `C05.10` |
| `LIB-00392` | `ABSORB-C05-3` | `architecture/os/journal/2026-09-12-truth.md` | 6,281 | `c7cadd56811a` | `C05.10` |
| `LIB-00393` | `ABSORB-C05-1` | `architecture/os/playbooks/audit.md` | 7,588 | `fdb78c299eb7` | `C05.6` |
| `LIB-00394` | `ABSORB-C05-1` | `architecture/os/playbooks/burndown.md` | 2,504 | `8c079b1f1ffd` | `C05.6` |
| `LIB-00395` | `ABSORB-C05-1` | `architecture/os/playbooks/reflect.md` | 2,288 | `f5018848dd9b` | `C05.6` |
| `LIB-00396` | `ABSORB-C05-1` | `architecture/os/playbooks/truth.md` | 5,455 | `caf32752dc32` | `C05.6` |
| `LIB-00397` | `ABSORB-C05-1` | `architecture/os/state/DOC_DEBT.md` | 1,118 | `e977d1282ae7` | `C05.6` |
| `LIB-00398` | `ABSORB-C05-1` | `architecture/os/state/ROUTE_PARITY.md` | 3,284 | `1e004f7e9d28` | `C05.6`, `C05.11` |
| `LIB-00399` | `ABSORB-C05-1` | `architecture/os/state/STATE.md` | 9,948 | `90d4a5585fc8` | `C05.2`, `C05.6`, `C05.11` |
| `LIB-00400` | `ABSORB-C05-1` | `architecture/repository-map.md` | 11,401 | `e579a497448c` | `C05.1` |
| `LIB-00401` | `ABSORB-C05-1` | `architecture/security-tenant-privacy-audit.md` | 19,003 | `c03afae9b385` | `C05.2`, `C05.4`, `C05.11` |
| `LIB-00402` | `ABSORB-C05-1` | `architecture/system-overview.md` | 5,466 | `2565b1bc6da0` | `C05.1`, `C05.11` |
| `LIB-00403` | `ABSORB-C05-1` | `architecture/target-architecture.md` | 6,761 | `1b88f230e0dd` | `C05.5` |
| `LIB-00404` | `ABSORB-C05-1` | `architecture/user-flows.md` | 15,939 | `6d3ee0548b7e` | `C05.3` |
| `LIB-00468` | `ABSORB-C05-3` | `docs/architecture/ADR-0001-flow-is-the-execution-substrate.md` | 6,984 | `2f62c4b65d8b` | `C05.8`, `C05.11` |
| `LIB-00469` | `ABSORB-C05-3` | `docs/architecture/capability-map/KEY_CAPABILITY_MAP.md` | 38,764 | `ec25854288f6` | `C05.8`, `C05.11` |
| `LIB-00470` | `ABSORB-C05-3` | `docs/architecture/capability-map/README.md` | 3,666 | `5eacda5a9e05` | `C05.8`, `C05.11` |
| `LIB-00494` | `ABSORB-C05-3` | `docs/business-organism-map.md` | 8,371 | `959b01a5b89a` | `C05.8`, `C05.11` |
| `LIB-01126` | `ABSORB-C05-4` | `docs/neuro-atlas-code-mapping.md` | 28,856 | `4d6b92d5c9ed` | `C05.8`, `C05.11` |
| `LIB-01225` | `ABSORB-C05-4` | `docs/system-map/02-server-core.md` | 75,296 | `256fb483f3ba` | `C05.9`, `C05.11` |
| `LIB-01228` | `ABSORB-C05-4` | `docs/system-map/05-crm-commerce.md` | 90,673 | `a9a49667c44c` | `C05.9`, `C05.11` |
| `LIB-01230` | `ABSORB-C05-4` | `docs/system-map/07-finance.md` | 63,105 | `59794e9004dd` | `C05.9`, `C05.11` |
| `LIB-01231` | `ABSORB-C05-4` | `docs/system-map/README.md` | 4,539 | `37cea627f2f5` | `C05.9`, `C05.11` |

---

## C05.13 Post-Cutoff Intercepted Delta: Architecture-Map Dependability Assessment (`DELTA-00004`) `[HISTORICAL]` / `[OPEN]`

- **Source:** `KEYFLOWOS/Update status progress.txt` (`DELTA-00004`, Drive `1I9uqblcxlalsMrMSi7q8YfE-z82ODFJN`, `4,140 B`, sha `c06bfff69454`, intercepted via `tools/lc_sync.py`).
- **Assessment of existing codebase-mapping discipline (`[HISTORICAL]`):** Confirms KEYFLOWOS already implements structured `/architecture/` maps (system, repository, dependency, execution-path, data-model), machine-readable scanners, module/data-ownership registries, `/docs/intelligence/` reasoning/contracts, explicit `AGENTS.md` `MAP BEFORE MODIFYING`, and `.agents/skills/codebase-architect/SKILL.md` maintenance rules — but notes universal map freshness and usage are not automatically proven.
- **Three core dependability gaps flagged (`[OPEN]`):**
  1. **Generated ownership ≠ semantic ownership:** `architecture/data-ownership.yaml` estimates ownership by reference frequency and leaves **`86` unassigned models out of `441`** (2026-09-21 snapshot; cross-ref `C05.1`'s `~92` earlier unassigned count); engineering/semantic ownership review is required.
  2. **Diagram presence ≠ operational understanding:** External services must connect end-to-end across **calling code → deployed resource → access policy → data ownership → failure/retry behavior → recovery evidence**, which is not uniformly verified.
  3. **Entry-point freshness & precedence discipline:** Stale `00-START-HERE.md` (Sept 17 checkpoint) coexisted alongside `/architecture/` and `/architecture/os/`, motivating explicit precedence and automated freshness checks (directly motivating `tools/lc_sync.py`).
- **Five proposed dependability checks (`[TARGET]`):** Attach verified revision, evidence source, and confidence level to major map claims; distinguish generated ownership guesses from reviewed semantic ownership; extend external-service maps through deployment/permissions/recovery; feed relevant map sections and unresolved findings into every task; require architecture-affecting changes to account for map updates.

---

## C05.14 Software Engineering & Architectural Genome + ICM Context Engineering (`LC-D56`) `[LC]`

Adopted via live owner decision **`LC-D56`** (`decisions/AG-OWNER-DECISION-20261213-D56-r1.json`, `2026-12-13`), compiled into **`constitution/ONTOLOGY.json`** Layers 7 (`architecturalGenome`) and 8 (`contextEngineering`), and validated in CI (`tests/test_lc_d56.py` + `tools/ontology.py --check`).

- **Governing Law (`[LC]`):** *Use structure to guide intelligence (ICM), intelligence to resolve uncertainty (`M11`), and deterministic code to enforce everything that can be formally specified (`M01–M10` + 20 SWE Domains).*
- **Layer 7 — Software Engineering & Architectural Genome (`LC-D56a`):**
  - **20 Software Engineering Domains (`SWE:D01..D20`):** Organisation, Modularity, Architecture, Relationships, Abstraction, Data, Logic, State, Communication, Execution, Scalability, Performance, Reliability, Security, Validation, Testing, Observability, Evolution, Governance, Intelligence.
  - **12 Constitutional Structural Fitness Functions (`FIT:01..12`):** Automated CI/runtime enforcement covering zero circular dependencies (`ARCH-DAG-02` shrink-only ratchet over live `apps/server/src/modules/`), domain isolation, default-deny access & RLS, valid state/Decimal constraints, idempotent execution, documented interfaces, contract compatibility, immutable traceability, conflict-free agent writes, non-vacuous evaluation & negative controls, monotonic architectural health ratchets (`RR-ARCH-SCAN-CI`), and mandatory merge/human-only production deploy gates (`D-239`/`D-240`).
  - **4 Bio-Physical Self-Coherence Laws (`COHERE:DNA`, `COHERE:CIRCUIT`, `COHERE:OPTICS`, `COHERE:HOMEOSTASIS`):** Immutable canonical genome + O(1) lazy epigenetic loading; insulated unidirectional DAG + millisecond zero-AI reflexes (`M01–M10`) + Action Boundary fuses; phase-locked Single Source of Truth + O(1) compiled `SYSTEM-GRAPH.json`; and live cybernetic proprioception (`/admin/ops`) + immune negative controls.
  - **12 Scalability Axes:** Computational, Data, Functional, Structural, Organisational, Agentic, Industrial, Geographic, Cognitive, Operational, Economic, Temporal.
- **Layer 8 — Context Engineering & Information Architecture (`LC-D56b`, ICM `arXiv:2603.16021` extended):**
  - **5 ICM Layers (`ICM:L0..L4`):** `L0` Identity, `L1` O(1) Routing, `L2` Validated Stage Contracts, `L3` Progressive-Disclosure References, `L4` Typed Hash-Verified Working Artifacts — extended beyond folder conventions with executable constitutional enforcement, parallel lane coordination, and automated recovery.
  - **5 Recursive Structural Forms (`ICM-FORM:*`):** Pipeline, Umbrella, Record Library, Knowledge Bundle, Context Map.
- **Anti-Shelf R&D Disposition Law (`LC-D56c`):** Every Multi-Lens R&D proposal (across Medicine/Biology/Neuroscience, Physics/Electrical/Optics, Economics, Civilization/Governance, Psychology/Cognitive Load, and ICM/Compilers — including all 60 existing `C08.13` files) must carry an explicit disposition (`ALREADY_IN_CODE | PROMOTE_TO_CODE_NOW | DEFERRED_POST_V1 | METAPHOR_ONLY`) so valid engineering mechanisms never silently remain uncoded.

---

## C05.15 Post-Cutoff Intercepted Delta: PR #617–#620 & #622 Computational Capability Atlas (CCA) & 10-Engine Execution Plan (`DELTA-00018`, `DELTA-00019`) `[LC]` / `[IMPLEMENTED]` / `[PROVEN]`

1. **Source provenance (`origin/main@e730ea260`, superseding `DELTA-00018` @ `f3d18110a`):**
   - **Initial plan (`DELTA-00018`, `[HISTORICAL]`):** Intercepted from PR `#617` (`lc-d41/cca-phase-a-plan-and-engines`, head `9cb338384`, merged `2026-12-14T11:13:16Z` under `AG-PR-MERGE-617-20261214T111316Z.json`, sha256 `d2c26b8f665f7d4f60f15e9168a681617955e83a271a4c54754e00072a5f788a`, `6,349` B).
   - **Updated Phases A–E plan (`DELTA-00019`, `[IMPLEMENTED]` / `[PROVEN]`):** Intercepted and verified under `LC-D33` via `tools/lc_sync.py` (`DELTA-00019`, routed to `C05` per `tools/absorption.py` `^architecture/` rule) from PR `#622` (`lc-d41/cca-phase-e-formal-z3-and-module-factory`, `origin/main@e730ea260`, merged `2026-12-14T15:12:51Z`, closing `AG-PR-MERGE-622-20261214T145554Z.json`, sha256 `e8917dca0c772966fb223a04601b675ff59137ccc50f5b44cf9e64613d8adf81`, `6,580` B; following PR `#618` Phase B `68493a378`, PR `#619` Phase C `5dd4cc81c`, and PR `#620` Phase D `4bf0408c7`). Adopts the **KEYFLOWOS Computational Capability Atlas (CCA)** and **10-Engine Execution Plan** (`architecture/cca/COMPUTATIONAL-CAPABILITY-PLAN.md`) alongside machine-checked registries `architecture/cca/CCA-REGISTRY.json` (`15/15` `PROVEN` capabilities `CCA-001..015`, `minCapabilityCount: 15`) and `architecture/cca/WORKFORCE-TO-CCA-MAP.json` (`15` O*NET occupation-to-CCA bindings — `100%` Workforce closure). (`DELTA-00018`, `DELTA-00019`)
   - **Document provenance note (`[OPEN]`):** The plan header states `Status: ADOPTED (Owner Authorization 2026-12-13)` and PRs `#617`–`#620` and `#622` passed checks and merged cleanly under `LC-D42`, while `decisions/` on `atlas-coordination` records `LC-D7c`/`LC-D40a`/`LC-D42` and no separate `LC-D*` CCA decision JSON. `[PROVEN]` / `[OPEN]` (`DELTA-00018`, `DELTA-00019`)
2. **Core Architectural Law (`[LC]` / `[IMPLEMENTED]`):**
   - `KEY` (`MECH:M11`) must never reason from scratch when a deterministic computational engine (`MECH:M01–M10`) is more accurate, cheaper, faster, and verifiable (`packages/shared/src/constitution.ts`, `LC-D7c`, `LC-D40a`, `BAN-001..007`). Every business capability binds domain specifications (data, constraints, policies, lifecycles) onto **10 Reusable Specialist Engines (`E01–E10`)** across **5 non-bypassable verification layers**. (`DELTA-00018`, `DELTA-00019`)
3. **The 10 Reusable Specialist Engines (`E01–E10`) & Explicit VPS Technology Rejections (`[IMPLEMENTED]` / `[PROVEN]`):**
   - **`E01` (`MECH:M01`, State Machine Kernel, Phase A — `PROVEN`):** Typed lifecycles, guards, terminal states, audit traces (`packages/shared/src/deterministic/state-machine.ts`, `CCA-001`).
   - **`E02` (`MECH:M04`, Transactional Outbox & Durable Saga Engine, Phase B — `PROVEN`):** Crash-resume steps, LIFO compensation, universal idempotency (`packages/shared/src/deterministic/saga-outbox.ts`) + NestJS Prisma bridge (`apps/server/src/core/deterministic/phase-b-runtime.service.ts`, `CCA-002`, PR `#618`).
   - **`E03` (`MECH:M02`, Policy-as-Code & Ledger Integrity Kernel, Phase A — `PROVEN`):** Declarative `allow/deny/escalate` policy evaluation with traces + Merkle audit chain and exact integer-cent conservation (`packages/shared/src/deterministic/policy-engine.ts`, `packages/shared/src/invoice-balance.ts`, `packages/shared/src/constitution.ts`, `CCA-003`, `CCA-005`).
   - **`E04` (`MECH:M03`, Constraint Optimization Engine, Phase A + D — `PROVEN`):** Multi-constraint scheduling, staff rostering, VRPTW routing via pure-TS fast path (`constraint-scheduler.ts`, `CCA-004`) + stateless Python OR-Tools/exact sidecar (`apps/compute-engine/main.py`, `solvers/roster_vrp.py`, `apps/server/src/core/deterministic/compute-sidecar.client.ts`, `CCA-009`, PR `#620`).
   - **`E05` (`MECH:M06`, Statistical, Forecasting & Classical ML Engine, Phase A — `PROVEN`):** Holt/Holt-Winters seasonal forecasting, MAD/Z-score anomaly, EOQ safety stock, RFM clustering (`packages/shared/src/deterministic/stats-engine.ts`, `CCA-006`).
   - **`E06` (`MECH:M08`, Simulation & Digital Twin Engine, Phase A + D — `PROVEN`):** Seeded Monte Carlo cashflow runway (`packages/shared/src/deterministic/monte-carlo.ts`, `CCA-007`) + Python SimPy discrete-event queue twin (`apps/compute-engine/solvers/discrete_event_sim.py`, `CCA-010`, PR `#620`).
   - **`E07` (`MECH:M05`/`M07`, Knowledge Graph & Hybrid Search Engine, Phase A + C — `PROVEN`):** Pure-TS BFS blast radius & Kahn topological ordering (`impact-graph.ts`, `CCA-008`) + PostgreSQL RLS typed graph CTE and BM25/`pgvector` RRF hybrid search (`hybrid-search.ts`, `CCA-011`, PR `#619`; Neo4j/OpenSearch rejected).
   - **`E08` (`MECH:M01`/`M07`, Signal, OCR, Hardware & Spatial Engine, Phase C — `PROVEN`):** Guaranteed `O(n)` linear-time receipt & bank-slip parsers + WGS84/`PostGIS` geofencing (`spatial-ocr.ts`, `CCA-012`, PR `#619`) + existing Docling/PhoneBridge.
   - **`E09` (`MECH:M01`/`M04`, Homeostasis & SRE Control Loop, Phase B — `PROVEN`):** Circuit breakers, adaptive backoff, per-tenant fairness, SRE multi-window burn-rate telemetry (`circuit-breaker.ts` + `phase-b-runtime.service.ts` + `error-registry.ts`, `CCA-013`, PR `#618`).
   - **`E10` (`MECH:M09`/`M10`, Metaprogramming & Proof Factory, Phase A + E — `PROVEN`):** Seeded property-testing runner (`property-runner.ts`, `CCA-014`) + 6 formal Z3/SMT2 crown-jewel invariant proofs with mutation negative controls (`architecture/formal/crown-jewel-invariants.smt2` + `verify_invariants.py`) + Spec-to-Module metaprogramming factory (`scripts/module-factory/generate-module.mjs` + `factory.spec.mjs`, `CCA-015`, PR `#622`).
   - **Explicit VPS Technology Rejections (`[LC]` / `[IMPLEMENTED]`):** Standing plan prohibits deploying Kafka, Kubernetes, Apache Spark, Neo4j, OpenSearch, or Camunda on the single-VPS production host; PostgreSQL 16 + Redis/BullMQ + NestJS + 1 stateless Python compute sidecar (`apps/compute-engine`) satisfies all 25 domains (`DELTA-00018`, `DELTA-00019`).
4. **The 5-Layer Enforcement Contract (Zero Fake-Green) & Phased Execution Record (`[IMPLEMENTED]` / `[PROVEN]`):**
   - **5 enforcement layers:** (1) Type & DB Physics (strict TS, Zod/class-validator DTOs `BAN-006`, `NUMERIC(18,4)` money `float-money-columns.spec.mjs`, 347-table PG RLS `rls-tenant-coverage.spec.mjs`); (2) Declarative State & Policy Contracts (`E01` guards + `E03` fail-closed policy + `assertMechanismSelection()` per `LC-D40a`); (3) Property-Based & Formal Invariant Proofs (`property-runner.ts` 200–1,000 trials per invariant in Vitest + formal Z3/SMT2 proofs `architecture/formal/verify_invariants.py` + `crown-jewel-invariants.smt2` for all 6 crown-jewel invariants — financial conservation, tenant non-interference, payment uniqueness, booking exclusion, approval gate, ratchet monotonicity — with mandatory mutation negative controls); (4) AST & Registry CI Censuses (`scripts/ci/cca-enforcement.spec.mjs` enforcing `15/15` `PROVEN`, zero missing code/proof files, 100% Workforce-to-CCA closure, zero external/LLM imports in `packages/shared/src/deterministic/`, Python compute sidecar `unittest` execution, and formal invariant verification + `scripts/module-factory/factory.spec.mjs`); (5) Runtime Homeostasis & Audit (Transactional Outbox + Durable Saga checkpoints `E02`, provider circuit breakers + per-tenant fairness `E09`, and SRE multi-window burn-rate telemetry). (`DELTA-00018`, `DELTA-00019`)
   - **Phases A–E Complete (`15/15` `PROVEN`, `[IMPLEMENTED]` / `[PROVEN]`):** Phases A–E all merged onto `origin/main` (`#617` Phase A `f3d18110a`, `#618` Phase B `68493a378`, `#619` Phase C `5dd4cc81c`, `#620` Phase D `4bf0408c7`, `#622` Phase E `e730ea260`); sibling PR `#623` (Step 2 runtime wiring) remains `OPEN` on GitHub as of `2026-12-14T16:00Z`. (`DELTA-00018`, `DELTA-00019`)

---

## C05.16 Post-Cutoff Intercepted Delta: PR #632 Operating Layer Friction Packet Inbox (`DELTA-00021`) `[IMPLEMENTED]` / `[LC]`

1. **Source provenance (`origin/main@dd0a9cc1f`, PR `#632`, merged `2026-12-14T21:40:38Z`):**
   - Intercepted and verified under `LC-D33` via `tools/lc_sync.py` (`DELTA-00021`, routed to `C05` per `tools/absorption.py` `^architecture/` rule) from PR `#632` (`feat/compounding-self-improvement-engine`, head `1bbfc8d99`, `constitution/verification/AG-PR-MERGE-632-20261214T211834Z.json`): adds `architecture/os/inbox/friction/README.md` (`975` B, sha256 `bc14f09204d0ff1b098f8fd33bb8507ad913a5f3c56a44a450b29d91e302ae55`, frontmatter `kind: inbox`, `writers: [human, local-dev-flight-recorder]`). `[IMPLEMENTED]` / `[PROVEN]` (`DELTA-00021`)
2. **Local-dev capture & bounded synthesis workflow (`[IMPLEMENTED]` / `[LC]`):**
   - **Capture (`KEYFLOW_FRICTION_INBOX_DIR`):** When `KEYFLOW_FRICTION_INBOX_DIR=architecture/os/inbox/friction` is enabled during local development (`.env.example`, read by `apps/server/src/modules/product-analytics/friction-ledger.service.ts`), founder/developer Flight Recorder packets captured via `Shift + Alt + .` or automatic `5xx`/slow/rage-click detectors (`apps/web/src/components/functional/founder-flight-recorder.tsx`, with `NEXT_PUBLIC_GIT_SHA`) land in this inbox. `[IMPLEMENTED]` (`DELTA-00021`)
   - **Synthesis (`scripts/os/friction-to-packets.mjs`):** `node scripts/os/friction-to-packets.mjs --top 3` (`package.json` `os:friction-packets`) reads `*.yaml` friction packets, deduplicates by `fingerprint`, ranks clusters by `Frequency * Severity * RecencyDecay` (`7`-day half-life), and emits bounded Execution Packet drafts obeying `architecture/os/OS.md` and `docs/development/EXECUTION_CONTROL_STANDARD.md` as read-only synthesis without mutating code, tests, or `OS.md` directly. `[IMPLEMENTED]` / `[LC]` (`DELTA-00021`)
   - **Human PR gate & closure (`impl/*` + `/admin/friction`):** Synthesized packets go to an agent on an `impl/*` branch (failing regression spec / eval fixture first as negative control, minimal fix, PR for human review and merge — never auto-merge or auto-deploy per `D-239`/`D-240`); clusters are marked `SHIPPED` with commit SHA in `/admin/friction` and `VERIFIED_RESOLVED` (with YAML archive) after `72h` with zero recurrences. Autonomous `architecture/os/` cloud cycles remain `HALTED` per `C05.6` (`LIB-00291`). `[LC]` / `[IMPLEMENTED]` (`DELTA-00021`)

---

## C05.17 Post-Cutoff Intercepted Deltas: PR #678 Canonical ICM `L0`/`L1` Front Door & Unified Enforcement/R&D Ledger (`DELTA-00085`, `DELTA-00086`) `[LC]` / `[IMPLEMENTED]` / `[PROVEN]` / `[OPEN]`

1. **Source provenance (`origin/main@e18652dd5`, PR `#678` `chore/icm-canonical-truth-and-enforcement-audit`, merged `2026-12-16T20:10:55Z`):**
   - Intercepted and verified under `LC-D33` via `tools/lc_sync.py` (`C05-r10`, `verificationReceipt`: `constitution/verification/AG-LC-DELTA-20261216-r17.json`):
     - **`DELTA-00085` (`ABSORBED`):** `architecture/CANONICAL-STATE.md` (`5,476` B, sha256 `ae150d440cd1...`) — establishes the single ICM (`arXiv:2603.16021`) `L0`/`L1` front door for `main`, defining `5` non-negotiable `L0` invariants (No Fake Greens / No Self-Certification on the `T0`–`T8` ladder requiring `>= T4` live callers & `>= T5` CI gates; strictly human-only production deploy & VPS ops per `D-239`/`D-240`, raw VPS IP redacted per `EG-003`; global reusable platform `D-388`; zero unapproved dependencies `D-403` & monotonic ratchets; deterministic-first execution `LC-D40a`) and an `L1` routing table to `7` authoritative repo files plus `node scripts/ci/audit-enforcement-truth.mjs`. `[LC]` / `[IMPLEMENTED]` (`DELTA-00085`)
     - **`DELTA-00086` (`ABSORBED`):** `architecture/ENFORCEMENT-AND-RD-LEDGER.json` (`6,668` B, sha256 `6efc5efa6e18...`, schema `keyflowos.canonical.enforcement-and-rd-ledger.v1`, anchored at `auditAnchorCommit: bb3e476bd` vs `liveProductionCommit: fe0e6a609`) — pairs with `scripts/ci/audit-enforcement-truth.mjs` and `scripts/ci/rd-atlas-integrity.spec.mjs` to classify all `529` Living Constitution clauses (`344` claimed `ENFORCED_IN_CODE`: `310` wired runtime `apps/`/`packages/`, `24` CI/script-enforced, **`3` unwired registry-only runtime files** [`RULE-D-124`, `RULE-D-208`, `RULE-KF-DEC-019`], **`7` test/fixture-only `productionFiles`** [`RULE-D-187`, `RULE-D-213`, `RULE-D-228`, `RULE-D-293`, `RULE-D-302`, `RULE-D-382`, `RULE-C06-LC-016`], `42` orchestration-plane, `17` deferred post-V1, `95` definition/process, `17` human/policy, `14` superseded). `[PROVEN]` / `[OPEN]` (`DELTA-00086`)
2. **Structural ratchet truth, `T3` unwired queue & `bb3e476bd` vs live `origin/main@00319560f` reconciliation (`[PROVEN]` / `[INFERENCE]` / `[TARGET]` / `[OPEN]`):**
   - **Verified ratchet debt & scorecard (`DELTA-00085`, `DELTA-00086`):** Zero debt passed on `unmigratedMutatingFlowTools=0`, `floatMoneyColumns=0`, `unscopedOffHttpPrismaFiles=0`, `adr0001ExternalCortexExecImporters=0`, `inlineBodyControllers=0`, `unguardedSchedulerFiles=0`; open structural debt remains `moduleDagMaxSccSize=58`, `moduleDagCyclicModules=58`, `moduleDagBidirectionalPairs=48`, `moduleDagForwardRefCount=219`, `directModelGatewayCallers=6`. `Critical Scorecard` (`currentDeployedLive: 7.4`, `currentOriginMain: 8.0`, `projectedAfterStage3WaveD: 8.9`, `targetWithL7FieldProof: 9.8`) is recorded strictly as `[INFERENCE]` / `[TARGET]`. (`DELTA-00086`)
   - **Live reconciliation against `origin/main@00319560f` (`[PROVEN]` / `[OPEN]`):** Because PR `#678` was authored at `bb3e476bd` (`2026-12-16T14:05:00Z`) and merged at `20:10:55Z`, its prose lists `#655`, `#661`, `#662`, `#670`, `#672`, and `#673`–`#676` as open, whereas all of them have now merged onto `origin/main@00319560f`: specifically, `ite-order-validator.ts`, `decision-rule-extractor.service.ts`, and `contract-risk-evaluator.ts` (`3` of the `6` `T3` modules in `ENFORCEMENT-AND-RD-LEDGER.json`) were wired by merged PR `#674` (`df6571610`), while the `3` B08 marketing/video/research modules (`google-business-profile-ops.ts`, `short-video-render-bridge.ts`, `research-surveillance-mission.ts`), `3` registry-only + `7` test-only Constitution-529 clauses, `58`-module circular SCC (`219` `forwardRef()`), `50/50` R&D taxonomy divisions & `15/15` seed papers in `RESEARCH_QUEUE`, `LIM-02` live `18`-journey proof, and human production deploy remain `[OPEN]`. (`DELTA-00085`, `DELTA-00086`)

