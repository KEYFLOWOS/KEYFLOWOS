# Chapter C05 — System Architecture, Codebase Cartography, and Operating Layer

- **Revision:** `C05-r1` (DRAFTED by `Antigravity`, 2026-12-09 UTC; awaiting non-author two-key review by Claude or ChatGPT under `LC-D11c` / `LC-D12b`)
- **Chapter scope:** Monorepo system overview & repository/module registries (`architecture/README.md`, `system-overview.md`, `repository-map.md`, `module-registry.md`), data model, dependency graph, execution paths & user flows (`data-model.md`, `dependency-map.md`, `execution-paths.md`, `user-flows.md`), code-verified measurements & security/tenant/privacy risk audits (`VERIFIED_STATE_2026-08-11.md`, `architecture-risks.md`, `security-tenant-privacy-audit.md`), target architecture & migration plan (`target-architecture.md`, `migration-plan.md`), and the halted `architecture/os/` Operating Layer (`OS.md`, `inbox/README.md`, `playbooks/{audit,burndown,reflect,truth}.md`, `state/{DOC_DEBT,ROUTE_PARITY,STATE}.md`).
- **Claim vocabulary:** Every material claim carries a `C01.6` truth class (`[LC]`, `[PROVEN]`, `[IMPLEMENTED]`, `[TARGET]`, `[HISTORICAL]`, `[EXTERNAL]`, `[INFERENCE]`, `[OPEN]`, `[DEPRECATED]`) and its exact source `LIB-xxxxx`.
- **Batch absorbed in `C05-r1` (`ABSORB-C05-1`, all 22 core non-journal `architecture/` & `architecture/os/` files, 245,930 B):** `LIB-00279`–`LIB-00281`, `LIB-00285`–`LIB-00287`, `LIB-00289`–`LIB-00292`, `LIB-00393`–`LIB-00404`. Remaining `112` PENDING `C05` files (`772,670 B`: `architecture/os/journal/*` historical run logs, `docs/architecture/*`, `docs/system-map/*`) are queued for `ABSORB-C05-2+`.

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

### Re-Derived Codebase Metrics `[PROVEN]` (`LIB-00280`, `LIB-00399`)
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

### Tenant Isolation Partition & Critical Invariants `[PROVEN]` / `[LC]` (`LIB-00280`, `LIB-00281`, `LIB-00399`)
- **Partition (`2026-09-12` actual vs frozen `STATE.md`):** Of `441` Prisma models, **`349`** carry `businessId`: **`326` scoped** in `BUSINESS_ID_MODELS` (`packages/db/src/client.ts`, intercepting 15 operations incl. `create`, `createMany`, `upsert`, `aggregate`, `groupBy`), **`13` acknowledged unscoped** (shrink-only ledger in `tenant-model-list.spec.ts`), and **`10` actual in `NEVER_SCOPE`** (frozen at `3` in `STATE.md` pending human review in issue `#71`) (`LIB-00280`, `LIB-00281`, `LIB-00399`).
- **Hard ban on scoping `Payment`, `MarketplaceOrder`, `WebhookEvent` (`LIB-00280`, `LIB-00281`, `LIB-00401`):** Webhooks resolve these rows by global provider key without tenant context; Prisma 6.19 accepts an extra scalar in `WhereUniqueInput` silently returning `null`, which would drop paid customer payments with zero error and zero retry.
- **Off-HTTP entry points & no `APP_GUARD` (`LIB-00280`):** `431` entry points (`352` `@OnEvent`, `52` `setInterval`, `27` `@Cron`) run outside `TenantInterceptor` and must pass explicit `businessId`. Authentication is opted into per controller/handler (no global `APP_GUARD`); `public-surface.spec.ts` locks the exact count of unauthenticated handlers (`219` frozen / `223` actual in issue `#72`) so a newly forgotten `@UseGuards(AuthGuard)` fails CI immediately.
- **Unreachable `/trpc` mount & `enc:v1:` key-schedule findings (`LIB-00280`):**
  - `TrpcModule` mounted `.forRoutes({ path: '/trpc', method: RequestMethod.ALL })`, matching `/trpc` literally and 404ing all sub-paths (`/trpc/social.listConnections`), which had masked a missing `assertBusinessAccess` check (now fixed and guarded by `trpc.module.spec.ts`; 10 `key-connector` procedures fail closed because `req.business` is never assigned).
  - Four separate AES-256-GCM key schedules share the single `enc:v1:` prefix (`keyflow-token-salt-v1`, `connector-credentials-salt`, `supplier-credentials-salt`); `token-crypto.spec.ts` guards against drift, while `packages/db/.../token-encryption.ts` still lacks a production startup throw when env keys are missing and omits `DRIVE_TOKEN_ENCRYPTION_SECRET` (diverging from `core/crypto/token-crypto.ts`).
- **Six binding codebase measurement laws (`LIB-00280`, `LIB-00291`):** (1) Parse structure, never grep-count; (2) enumerate every enforcement mechanism before counting; (3) prove a green gate has non-empty input (`gate-vacuity.spec.ts`); (4) run the negative control on every gate/fix; (5) isolate variables before attributing failures; (6) rebuild `dist/` before trusting boot results (stale `dist` hangs silently).

---

## C05.3 Data Model, Dependency Graph & 14 Traced Execution Paths (`LIB-00285`, `LIB-00286`, `LIB-00287`, `LIB-00404`)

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

## C05.4 Architecture Risk Register (`R1–R64`) & Security/Tenant/Privacy Audit (`LIB-00281`, `LIB-00401`)

Absorbed from `LIB-00281` (`architecture-risks.md`, 31,963 B) and `LIB-00401` (`security-tenant-privacy-audit.md`, 19,003 B, 2026-08-09 audit with 2026-08-11 staleness banner).
- **Critical structural & security risks logged (`LIB-00281`, `LIB-00401`):**
  - **Structural (`R1–R2`):** Heavy `forwardRef` coupling cycles across AI/Cortex/Autonomy/Commerce/CRM and monolithic `key-cortex` scale (~248 files).
  - **Tenant isolation (`R3`, `R4`, `R6`, `R20`, `R21`, `R33`, `R49`, `R50`):** `R3`/`R21` original 23% (77/337) figure was superseded to **87% (303/348)** on 2026-08-11 and **326/349** on 2026-09-12 (`LIB-00399`); remaining real risks flagged included off-HTTP tenant context (`R4`), unscoped WebSocket `key:approve`/`key:reject` (`R20`), `TemporalFlowMemory.updateMemory` (`R33`), `TenantInterceptor` body/query trust (`R49`), and `KeyCortexApprovalOrchestrator` pre-execution `getById` (`R50`).
  - **Cryptography, Auth & Admin (`R5`, `R16–R19`, `R26–R32`, `R39–R48`):** Plaintext OAuth/social/channel/bank token columns (`R16`), client-side Supabase password reset/change (`R18`), missing server-side `/admin/*` middleware gate (`R19`), missing PKCE on Google/Microsoft/Social OAuth (`R26`, `R44`), `Math.random()` OAuth nonces (`R45`), un-scoped Keystore admin & API-key creation (`R27`, `R28`), non-HttpOnly `kf_token` cookies (`R31`), `packages/db` hardcoded local-dev encryption fallback (`R5`), broken `checkEnvSecrets` ternary (`R39`), hardcoded dev seed password & `'native-key'` fallback (`R40`), ms-epoch Admin HMAC-JWT (`R41`), unregistered Google RISC receiver (`R42`), and `PublicRateLimitGuard` fail-open Redis pipeline (`R46`). **Mitigated on 2026-08-09:** `R17` (User `deletedAt`/`bannedAt` + Redis revocation), `R29` (`POST /identity/logout` global sign-out), `R32` (JWT `alg`/`iss`/`aud`/`nbf`/`iat` validation), `R55` (`AuthMiddleware` logs `userId` only, not email).
  - **GDPR Privacy & Erasure (`R22–R25`, `R34–R38`, `R51–R54`, `R56`):** Hard-purge FK failure on financial child rows (`R22`), unredacted `BusinessEvent` PII snapshots (`R23`, `R36`), surviving `MediaAsset`/`ContactMedia` S3 objects (`R24`), PII left in `ON DELETE SET NULL` child tables (`R25`), `ContactAuditEntry` retaining IP/UA/email (`R34`), export of soft-deleted contacts (`R35`), unredacted `AiExecutionLog` (`R37`), missing retention workers (`R38`), un-throttled export download (`R51`), duplicate `ConsentRecord`s (`R52`), transactional email ignoring soft-deleted contacts (`R53`), and missing `ACL: 'private'` / `ServerSideEncryption` on S3 uploads (`R56`).
  - **2026-08-30 Deep-Scan Follow-ups (`R57–R64`, `LIB-00281`):** Onboarding deep-link/intake resume (`R57`), CRM sequence scheduler missing dispatch listener (`R58`), cashflow forecast querying nonexistent `expense.nextRunDate` (`R59`), faked `ProjectPlanExecutor` (`R60`), React-only project milestones/notes/deliverables (`R61`), mock `/app/document-intelligence` (`R62`), `/key-connector` shell & 16 `PULL_SYNC_NOT_IMPLEMENTED` connectors (`R63`), Windows Prisma EPERM rename (`R64`).

---

## C05.5 Target Architecture, Migration Plan & Inactive Successor Programme (`LIB-00289`, `LIB-00403`)

- **Six guiding principles (`LIB-00403`):** Domain boundaries over file count; public interfaces as contracts; events over direct service calls; non-optional tenant isolation; isolated buildable workspace packages; small reversible steps (non-goals: no NestJS/Next.js/Prisma rewrite, no microservices).
- **Target boundaries & Phases 1–6 + 2B (`LIB-00289`, `LIB-00403`):** Server split into `bootstrap/`, `core/`, `domains/` (10 bounded contexts), `ai-platform/`, `key-agent/`, `integrations/`; retire legacy `apps/web/src/lib/client.ts` in favor of `src/lib/api/<domain>.ts`; reduce `key-cortex` below 120 files, cut `forwardRef` cycles by 30%, reduce orphaned routes below 100.
- **Inactive Platform & Workflow Convergence Successor (`LIB-00289`, `LIB-00403`):** 63-packet DAG (`P0–P11`: `KF-PLAT-AUTO`, `KF-INFRA`, `KF-DATA`, `KF-STAGE`, `KF-DEPLOY`, `KF-RESILIENCE`, `KF-OBS`, `KF-GOV/CI/SEC`, `KF-CONFIG`, `KF-AGENT`, `KF-IAC`, `KF-QUAL`) targeting Vercel Next.js frontend + immutable GHCR SHA-pulled API/workers + single Postgres data plane + isolated staging + PITR backups + Sentry/OTel + OpenTofu/Ansible IaC. **Explicitly INACTIVE** — requires a formal activation directive and never supersedes live human gates.

---

## C05.6 Operating Layer (`architecture/os/`) — Halted Constitution, Playbooks & Ledgers (`LIB-00291`, `LIB-00292`, `LIB-00393`–`LIB-00399`)

- **Owner halt (`LIB-00291`):** **`ALL CYCLES ARE HALTED` since `2026-09-12`** by the repo owner (`status: HALTED`, `writers: [human]`). Scheduled Claude cloud routines (`truth`, `audit`, `burndown`, `reflect`) must immediately exit with `halted by OS.md`; only the repo owner may lift the halt.
- **Design preserved as architectural standard `[LC]` / `[HISTORICAL]` (`LIB-00291`, `LIB-00292`, `LIB-00393`–`00396`):**
  - **8-kind document taxonomy** (`constitution`, `playbook`, `state`, `ledger`, `generated`, `journal`, `inbox`, `snapshot`), each paired with a named rot mode and honesty check.
  - **Prime rule & 5-layer defense against gate weakening:** *"A failing gate is information. A cycle may never make a gate pass by editing the gate."* Enforced by playbook rules, nightly ledger monotonicity (`scripts/os/ledger-sizes.mjs`), mandatory negative-control transcripts on burndown PRs, agent-trailer commit attribution (`gate-integrity` issues), and human-only PR merge.
  - **Four playbooks:** `truth` (nightly: clean build incl. `db:generate`, DB-free `pnpm test:unit` 0 skips, regenerate 4 artifact families, re-derive `STATE.md`, check monotonicity & gate-file diff), `audit` (6-hourly: direct prod health/route-parity probe or CI fallback via `uptime-monitor.yml` & `deploy-drift.yml`, drain `inbox/*.jsonl`), `burndown` (weekly Sat: <=3 shrink-only ledger fixes via PR with negative controls), `reflect` (weekly Sun: distill corrections into `AGENTS.md` / playbooks, prune journals >8 weeks).
  - **Shrink-only ledgers preserved (`LIB-00397`, `LIB-00398`, `LIB-00399`):**
    - `STATE.md`: tracks 14 monotonic ledgers (`tenant.acknowledged_unscoped` 13, `tenant.never_scope` frozen 3 / actual 10 `#71`, `tenant.business_id_models` 326, `events.known_dead` 10, `providers.unreachable` 8 incl. unwired `RequestTimeoutInterceptor` & `IdempotencyInterceptor`, `billing.unpriced` 43, `billing.unenforced_limits` 19, `auth.public_handlers` frozen 219 / actual 223 `#72`, `auth.public_controllers` 53, `web.known_fabricated` 0, `trpc.unchecked` 0, `ai.handler_coverage_floor_pct` 39, `docs.debt` 2, `routes.parity_absent` 6).
    - `DOC_DEBT.md` (`2` rows): stale R3/R21 in `architecture-risks.md` and stale 245/439 headline counts in `CAPABILITY_MAP_2026-08-09.md`.
    - `ROUTE_PARITY.md` (`6` known-absent endpoints): 5 WhatsApp manage-drawer paths (`/whatsapp/businesses/:id/{status,conversations,conversations/:id,templates,messages}`) + `/commerce/businesses/:id/recurring-invoices/:invoiceId/history`.

---

## C05.7 Surfaced `[OPEN]` Conflicts & Remaining Queue

1. **`[OPEN]` `architecture/os/` halt & open gate-integrity issues (`LIB-00291`, `LIB-00399`):** `OS.md` remains `HALTED` since `2026-09-12`; issues `#71` (`tenant.never_scope` 3 -> 10), `#72` (`auth.public_handlers` 219 -> 223), and `#73` (`commit-drift`) were open at halt time and must be reconciled against later `C06` delivery waves.
2. **`[OPEN]` `packages/db` encryption startup guard & env-var divergence (`LIB-00280`, `LIB-00281` R5):** `packages/db/.../token-encryption.ts` still lacks a production startup throw when keys are unset and does not read `DRIVE_TOKEN_ENCRYPTION_SECRET` (diverging from `core/crypto/token-crypto.ts`).
3. **`[OPEN]` tRPC surface disposition (`LIB-00280`, `LIB-00402`):** `packages/api` (82 procedures) is mounted at exact path `/trpc` (sub-paths 404) and `req.business` is never assigned; confirm whether `/trpc` should be retired or properly mounted behind `trpc.module.spec.ts`.
4. **`[OPEN]` Unwired safety interceptors & missing WhatsApp/recurring-invoice routes (`LIB-00280`, `LIB-00398`):** `RequestTimeoutInterceptor` and `IdempotencyInterceptor` remain unreachable; 6 client routes in `ROUTE_PARITY.md` have no server handler.
5. **`[OPEN]` Security/GDPR backlog verification (`LIB-00281`, `LIB-00401`):** Many `R16–R64` items from August 2026 were subsequently addressed in v1/V2 waves (`C06`); verify live `main` status before reopening any mitigated row.

---

## C05.8 Batch Absorption Ledger (`ABSORB-C05-1` — 22 files, 245,930 B)

| `libId` | Path | Bytes | `sha256[:12]` | Absorbed Section(s) |
| --- | --- | ---: | --- | --- |
| `LIB-00279` | `architecture/README.md` | 2,418 | `4d7f941114e3` | `C05.1` |
| `LIB-00280` | `architecture/VERIFIED_STATE_2026-08-11.md` | 18,462 | `22762f59b7a9` | `C05.2`, `C05.7` |
| `LIB-00281` | `architecture/architecture-risks.md` | 31,963 | `76813b159280` | `C05.2`, `C05.4`, `C05.7` |
| `LIB-00285` | `architecture/data-model.md` | 8,227 | `f8465cefe320` | `C05.3` |
| `LIB-00286` | `architecture/dependency-map.md` | 10,365 | `c4378e423f92` | `C05.3` |
| `LIB-00287` | `architecture/execution-paths.md` | 39,268 | `714babc6c83a` | `C05.3` |
| `LIB-00289` | `architecture/migration-plan.md` | 19,332 | `4a40fdfaa81d` | `C05.5` |
| `LIB-00290` | `architecture/module-registry.md` | 15,835 | `05aa818033df` | `C05.1` |
| `LIB-00291` | `architecture/os/OS.md` | 7,700 | `c5bfd6406ba5` | `C05.2`, `C05.6`, `C05.7` |
| `LIB-00292` | `architecture/os/inbox/README.md` | 1,605 | `f6f2afcca3b4` | `C05.6` |
| `LIB-00393` | `architecture/os/playbooks/audit.md` | 7,588 | `fdb78c299eb7` | `C05.6` |
| `LIB-00394` | `architecture/os/playbooks/burndown.md` | 2,504 | `8c079b1f1ffd` | `C05.6` |
| `LIB-00395` | `architecture/os/playbooks/reflect.md` | 2,288 | `f5018848dd9b` | `C05.6` |
| `LIB-00396` | `architecture/os/playbooks/truth.md` | 5,455 | `caf32752dc32` | `C05.6` |
| `LIB-00397` | `architecture/os/state/DOC_DEBT.md` | 1,118 | `e977d1282ae7` | `C05.6` |
| `LIB-00398` | `architecture/os/state/ROUTE_PARITY.md` | 3,284 | `1e004f7e9d28` | `C05.6`, `C05.7` |
| `LIB-00399` | `architecture/os/state/STATE.md` | 9,948 | `90d4a5585fc8` | `C05.2`, `C05.6`, `C05.7` |
| `LIB-00400` | `architecture/repository-map.md` | 11,401 | `e579a497448c` | `C05.1` |
| `LIB-00401` | `architecture/security-tenant-privacy-audit.md` | 19,003 | `c03afae9b385` | `C05.2`, `C05.4`, `C05.7` |
| `LIB-00402` | `architecture/system-overview.md` | 5,466 | `2565b1bc6da0` | `C05.1`, `C05.7` |
| `LIB-00403` | `architecture/target-architecture.md` | 6,761 | `1b88f230e0dd` | `C05.5` |
| `LIB-00404` | `architecture/user-flows.md` | 15,939 | `6d3ee0548b7e` | `C05.3` |
