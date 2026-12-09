# Chapter C03 — Product Vision, Domains, and User Experience

- **Revision:** `C03-r1` (DRAFTED by `Antigravity`, 2026-12-09 UTC; awaiting non-author two-key review by Claude or ChatGPT under `LC-D11c` / `LC-D12b`)
- **Chapter scope:** Complete code-verified application specification (`docs/KEYFLOWOS_APP_SPEC.md`), repository product overview (`README.md`), CRM flagship execution specification (`KEYFLOW_CRM_SPEC.md`), and the founding five-pillar Master Execution Blueprint (`KEYFLOW_BLUEPRINT.md`).
- **Claim vocabulary:** Every material claim carries a `C01.6` truth class (`[LC]`, `[PROVEN]`, `[IMPLEMENTED]`, `[TARGET]`, `[HISTORICAL]`, `[EXTERNAL]`, `[INFERENCE]`, `[OPEN]`, `[DEPRECATED]`) and its exact source `LIB-xxxxx`. Where founding blueprint specs (`LIB-00269`) diverge from code-verified implementation (`LIB-00437`), live code wins and the delta is recorded explicitly.
- **Batch absorbed in `C03-r1` (`ABSORB-C03-1`, 4 core files, 207,506 B):** `LIB-00269`, `LIB-00270`, `LIB-00274`, `LIB-00437`. Remaining `90` PENDING `C03` files (`1,720,600 B`, plus `2` exact `DUPLICATE` rows: product plans, UX/IA docs, domain specs, and system-map domain slices) are queued for `ABSORB-C03-2+`.

---

## C03.1 Product Identity, Market Position & Five Founding Pillars (`LIB-00269`, `LIB-00274`, `LIB-00437`)

### Product Definition & Market Wedge `[IMPLEMENTED]` / `[TARGET]` (`LIB-00274`, `LIB-00437`)
- **What KEYFLOWOS is:** A vertically integrated, multi-tenant **AI-native business operating system for SMBs** unifying CRM, commerce/invoicing, payments, double-entry finance, bookings/calendar, projects, marketing, documents, contracts, omnichannel communications, public storefront/presence, and the embedded AI assistant **KEY** (`LIB-00274`, `LIB-00437`).
- **Core promise ("World-Plugged OS"):** Let an owner plug their business into their real world — phone/camera/voice, WhatsApp, calls, email, Google Workspace, files, storefront, invoices/payments, customers, social, team, operations, accounting, reviews/referrals, and community — filling 13 roles (command center, secretary, CRM, commerce engine, financial flow, calendar/time system, storefront, automation/bot/flow builder, omnichannel inbox, device-native capture assistant, integration hub, growth network, AI worker) (`LIB-00437`).
- **Caribbean SMB positioning & pricing (`LIB-00437`):** Positioned against **Zoho One + QuickBooks + Mailchimp** at a fraction of the price with Caribbean localization (WiPay gateway, `TTD` currency, Trinidad & Tobago compliance rules). Published plan tiers: **FREE** (`$0`), **FLOW** (`TTD 99` / ~USD 15), **KEYFLOW** (`TTD 249` / ~USD 39). Differentiators: double-entry accounting + bank reconciliation, Caribbean payment/tax fit, AI-native governed tools, embeddable widgets. Known product gaps: no native mobile app (PWA only), brand awareness, field-service GPS/routing, POS hardware (`LIB-00437`).

### Founding Five Pillars `[HISTORICAL]` / `[TARGET]` (`LIB-00269`)
Absorbed from `LIB-00269` (`KEYFLOW_BLUEPRINT.md`, 130,282 B — the original Master Execution Blueprint):
1. **Market Readiness (The Wedge):** Pre-opinionated **Playbooks** delivering value within 60 seconds (e.g., connect Calendar + WhatsApp -> live public booking link; automated 5-star review flow) (`LIB-00269`).
2. **Cutting-Edge Vision (The Moat):** AI as event-driven operational brain (`Observe -> Plan -> Create -> Act -> Learn`) powering a living **Cockpit** (`Flow Graph` + conversational `Flow Feed`) (`LIB-00269`).
3. **Adaptability (The Platform):** Businesses are composable flows, not silos — internal event bus + visual flow builder + future Flow Marketplace (`LIB-00269`).
4. **Ease of Use (Dual Interface):** Separate **Studio** (build/configure) from **Cockpit** (run day-to-day via Flow Feed & `Cmd+K` command bar) (`LIB-00269`).
5. **Virality (The Loop):** Client-side implicit loop (`Powered by KeyFlow` on booking links and payment pages) + creator-side Flow Marketplace loop (`LIB-00269`).

---

## C03.2 Universal Business Organism, Manual Parity & Interface Grammar (`LIB-00437`)

### Four-Layer Organ Completeness & Non-Negotiable Rules `[LC]` / `[IMPLEMENTED]` (`LIB-00437`)
- **Universal Business Organism (28-section completeness checklist):** An organ is complete only when four layers exist and agree: (1) tenant-scoped **Data** (`businessId`), (2) tenant-scoped **Service** logic, (3) full **Manual UI**, and (4) governed **KEY tools** with `ToolRisk` + CI-enforced `manualEquivalentRoute` (`check-tool-routes.ts`) (`LIB-00437`).
- **Manual parity law:** **"KEY is optional, never mandatory."** Users can execute every business verb manually without AI (`LIB-00437`).
- **Reflex test:** `signal -> classified -> owner assigned -> evidence gathered -> decision -> action -> result measured -> knowledge retained` (`LIB-00437`).
- **No internal tiers exposed:** Users see one seamless product (never "Manual OS / AI Tier / Tier 1–3"). Human-in-the-loop by default, autonomous by explicit per-business/per-domain/per-tier grant (`Safe`, `Needs review`, `Approval required`, `Owner approval required`, `Blocked`) (`LIB-00437`).
- **Standard page grammar:** `ModuleHeader` (name + business-outcome subtitle + primary action + Capture + Ask KEY) -> `BusinessPulseStrip` (4–6 metrics) -> `Command/Action Zone` -> `Main Workspace` -> `Context Rail`, paired with outcome-based empty states and value-reinforcing success messages (`LIB-00437`).

---

## C03.3 Money Flow & Finance OS (FIN1–FIN8) (`LIB-00437`)

Absorbed from `LIB-00437` §§4, 6.
- **Quote -> Invoice -> Payment -> Double-Entry Ledger `[IMPLEMENTED]` (`LIB-00437`):**
  1. **Quote:** `DRAFT -> SENT` (mints public `viewToken`) -> customer views/accepts at `/quote/[token]` -> atomic conversion of `ACCEPTED` quote to `DRAFT` invoice (`quoteId` backlink).
  2. **Invoice:** `DRAFT -> SENT` via `InvoiceWorkflowService.transition` (`ALLOWED_TRANSITIONS`; illegal transitions return `409`). On `ACCRUAL` basis, finalizing posts `Dr ACCOUNTS_RECEIVABLE / Cr REVENUE[_SERVICE|_PRODUCT|_PACKAGE]` synchronously in the same Prisma transaction (`CASH` basis posts on payment). A 15-min scheduler flips past-due `SENT` invoices to `OVERDUE`.
  3. **Payment:** Public `/pay/[invoiceId]` checkout (Stripe Checkout, PayPal Orders, WiPay redirect; signed webhook + `WebhookEvent` idempotency) or manual `recordPayment` posts `Payment` + ledger entries atomically -> `PARTIALLY_PAID` / `PAID` (with atomic `Dr COGS / Cr INVENTORY_ASSET`).
  4. **Double-entry discipline (`FIN1–FIN7`):** All monetary movements route through `PostingService.post()` (>=2 entries, debit XOR credit, balanced within `±0.0001`, deterministic `externalRef` idempotency, append-only with offsetting `reverse()`, locked upon reconciliation). System COA seeded per business (`ChartOfAccountsSeederService`).
  5. **Refunds, Credit Notes & Void:** Provider refund webhooks write negative `REFUNDED` payments + ledger reversals and reopen invoice to `PARTIALLY_PAID`; `VOID` reverses accrual recognition. *(Known caveat: credit notes flip invoice status bypassing `InvoiceWorkflowService`.)*
  6. **Downstream of `invoice.paid`:** Receipt email (business Gmail), landed-cost margin snapshots, storefront attribution, CRM timeline (`RevenueEventListener`), outbound webhooks, nightly T&T-anchored tax rollups (monthly VAT/Sales Tax, quarterly Business Levy; filed/paid periods recompute into `AMENDED` siblings), bank auto-matching (`±0.01`, `±3` days, description score `>=0.5`), and accounting period close locks.
- **Finance OS capabilities (`LIB-00437`):** General ledger, trial balance, AR/AP aging, manual & recurring journals, bank import (`CSV`/`OFX`/`QFX`/`MT940`/`QIF`) + rules + reconciliation PDF/CSV, exchange rates (`frankfurter.app` with TTD fallback), fixed-asset depreciation (`straight_line` | `reducing_balance`), accountant export ZIP (P&L, cashflow, balance sheet PDFs + AR CSV via Resend), **safe-to-spend** (`cash - tax reserved - 30d bills - payroll - debt - buffer`), cash reserves, cashflow forecast, money-moves recommendations, unified checkout (WiPay `TTD/JMD/BBD/GYD/XCD`; PayPal `USD`; Stripe `USD/EUR/GBP/CAD/AUD`), and QuickBooks/Xero push (`LIB-00437`).

---

## C03.4 Core Business Domain Modules (`LIB-00270`, `LIB-00437`)

### CRM & Relationship Intelligence `[IMPLEMENTED]` (`LIB-00270`, `LIB-00437`)
- **Flagship CRM spec (`LIB-00270`):** Established normalized email/phone ingestion, soft-delete safety, behavioral lead scoring (14-day bookings, paid/unpaid invoices, overdue tasks), service affinity views, auto-generated segments, Cockpit CRM search (`leadScore>70`, `#segment:`), shared timeline, next-action queue, and explicit event hooks (`contact.created/updated/merged/task.completed/segment.updated`, `invoice.sent/paid/overdue`, `booking.created/confirmed/cancelled`).
- **Live CRM implementation (`/crm`, 9 controllers, ~45 providers, `LIB-00437`):** Contacts (`tsvector` search, delta polling, soft-delete + undo), revertible merge (`MergeOperation` with snapshot + expiry), nightly data-quality scanner (`ContactDataIssue`), notes/tasks (`evidenceRequired`), next actions, saved views, OCR/link/file import, conversations, nightly best-channel prediction, Deals (stages, forecast, velocity, health/bottleneck), Accounts (domain dedupe + merge wizard), graph-based Sequences (email/WhatsApp/SMS/wait/branch + sticky A/B z-test winner detection), Relationship Health (`HOT -> WARM -> COLD -> DORMANT -> AT_RISK`), typed Contact Network Graph + referrals, Apollo enrichment, Google Contacts OAuth import, and full **GDPR privacy** (tamper-evident audit trail, token-gated export ZIP, forget/purge window, consent records) (`LIB-00437`).

### Bookings, Calendar & Projects `[IMPLEMENTED]` (`LIB-00437`)
- **Bookings (`/bookings`):** Plan-limit gated CRUD, public `/book/[slug]` + embeddable widget (honeypot + rate limit), staff weekly availability, FIFO **Waitlist** (auto-match on cancel/reschedule -> `WAITING -> OFFERED -> CONVERTED`), no-show tracking, schedule optimizer, Google Calendar conflict resolution, 5-min reminder loop, and booking-linked invoices (deposit + `BOOKING|COMPLETION` timing) (`LIB-00437`).
- **Calendar (`/calendar`):** Canonical `CalendarEvent` projection fed by 7 domain listeners (`businessId, sourceType, sourceId`), two-way Google Calendar sync (90d push / 60d pull, hourly scheduler with error backoff), daily plan, weekly capacity, and KEY NL calendar ops (`LIB-00437`).
- **Projects (`/projects`):** Kanban tasks, milestones, deliverables, budgets, templates, billable `TimeEntry` -> invoice-from-time, revenue listener auto-advancement, and **AI Plan Generator** (`IN_APP` tool steps vs `OUT_APP` manual steps with dependency gating -> materialize into Project) (`LIB-00437`).

### Marketing, Communications, Storefront, Contracts & Operating Kernel `[IMPLEMENTED]` (`LIB-00437`)
- **Marketing & Outbound:** Campaign plans, public lead forms, email campaigns (open/click/bounce), unified outbound engine (`ChannelConnection -> Destination -> OutboundContent -> Variant -> Delivery -> DeliveryEvent`), Meta social publishing/ingestion, content ops, growth attribution (first/last-touch/linear); SEO dormant; `LandingPage` model orphaned (`LIB-00437`).
- **Communications:** **Key Inbox** (`/key-inbox`, idempotent threads across email, WhatsApp, SMS, Google Forms, IG/FB DM & comments, lead forms, website chat with AI intent/sentiment/urgency & one-click actions), **WhatsApp** (Twilio + Meta Cloud, claim-first scheduled dispatch), **Chatwoot** L1 bot bridge, **TransactionalEmailService** (~30 templates via business Gmail) + **SystemEmailService** (platform mail via Resend) (`LIB-00437`).
- **Site / Storefront / Presence (`/site`):** Public micro-site `/site/[slug]` (ISR + JSON-LD + SEO + `?ref=`), 24h S3-backed draft preview (`/site/preview/[token]`), public checkout/cart/promo/reviews, qualification flows, customer referrals, and embeddable iframe widgets (`/widgets/{booking,cart,pay}`) (`LIB-00437`).
- **Contracts & Documents:** Versioned contracts with 30/7/1-day expiry/renewal alerts + advisory **CUAD 41-label clause analysis** (Docling + GPT-4o, human-review routed); risk-tiered jurisdiction-aware Documents (GDPR + T&T Data Protection Act 2011) with profile-version **staleness detection** and Drive sync (`LIB-00437`).
- **Operating Kernel & Scale Sweep (`LIB-00437`):** Universal **Command Spine** (`CommandItem` uniting `SUGGESTION` vs `OBLIGATION` + `WORK_OBLIGATION_RAISED/SETTLED`), **Temporal Flow** chronological event spine + memory + 15-min genome bridge, **BusinessEvent** immutable BullMQ audit log (with anomaly detection `>=20` deletes/hr or `>=50` updates/hr), **Autopilot** (5 delegation loops: `payment_recovery`, `lead_reactivation`, `post_purchase`, `booking_prep`, `weekly_hygiene`), **Flow Studio** (12 seed templates), **Business Genome** (12 DNA sections, Three-Pillar Minimum `founder/business/market >= 50`, 7 stages `CONCEPT -> ENTERPRISE_READY`, fact/evidence/signal kernel, T&T compliance inference in Business Genesis), plus ~101 total server modules (`payroll`, `procurement`, `retainers`, `continental-ops`, `shopify`, `phone-voice`, `portal`, `trash`, `risc`, `admin-platform` GDPR Art. 17 erasure, etc.; `community`/`gamification`/`seo`/`salesPack` dormant) (`LIB-00437`).

---

## C03.5 Connector Framework, Voice & Realtime (`LIB-00437`)

- **22 Connectors (`core/connectors/`, `LIB-00437`):** Unified `IConnector` contract (`ConnectorStatus.metadata.encryptedCredentials` AES-256-GCM, 15-min health monitor, 02:00 UTC nightly sync; payment/accounting/marketing `sync()` is `STATUS_ONLY` by design with real intake via OAuth/webhooks):
  - **Google Unified OAuth (6 services):** Gmail (history API, 30d backfill), Calendar, Drive (receipt/statement intake), Forms, Contacts (2-way), Business Profile (reviews/posts/insights); plus Microsoft Outlook contacts.
  - **Messaging/Social:** WhatsApp (Twilio + Meta Cloud), Meta Social (FB/IG), LinkedIn, TikTok, Twitter.
  - **Payments (`IPaymentGatewayConnector`):** Stripe, PayPal, WiPay (Caribbean; no links/refunds).
  - **Accounting / Email / Forms / Commerce:** QuickBooks, Xero, Mailchimp, Klaviyo, Typeform, Jotform, generic `webhook_form` (`x-keyflow-signature`), plus standalone `/shopify` module. Frontend placeholders (not connectable): `facebook_page`, `instagram`, `meta_messenger`, `slack`, `zapier`.
- **Voice & Realtime (`LIB-00437`):**
  1. **LiveKit Full-Duplex (`apps/voice-agent`):** LiveKit v1.9.12 + OpenAI Realtime `gpt-realtime` (`alloy`, `transfer_to_human` tool). *Caveat: `KeyLiveVoice` web control is mounted nowhere and transcripts are not persisted.*
  2. **TTS & Push-to-Talk STT:** `TtsEngine` (browser / OpenAI `gpt-4o-mini-tts` / ElevenLabs) + MediaRecorder RMS VAD -> Whisper STT; plus `phone-voice` Twilio Media Stream -> OpenAI Realtime receptionist.
  3. **Realtime transport:** Web uses **SSE + polling + `window` CustomEvents** (`kf:open-key`, `kf:key-state`, `kf:open-module-launcher`) — no general WebSocket client in `apps/web` (the server `/key-cortex` Socket.IO gateway has no web consumer).

---

## C03.6 Web Application Shell, Navigation & Design System (`LIB-00274`, `LIB-00437`)

- **Stack & Shell (`apps/web`, Next.js 16 App Router, React 19, `202` `page.tsx` files, port `5000`, `LIB-00274`, `LIB-00437`):** PWA with Geist fonts, offline IndexedDB write queue + Background Sync (self-unregistering SW on localhost for Turbopack defense), `RequireAuth` (`/identity/me` cookie mirror), `KeyChatProvider`, `GenomeProvider`, keyboard shortcuts (`Ctrl+K` palette, `Shift+K` launcher, `j` talk to KEY, `1/2/3` disclosure modes: `startup | growth | enterprise`), and mobile swipe gestures.
- **Navigation (`apps/web/src/lib/nav-config.ts`, `LIB-00437`):** Primary rail: **Cockpit** (`/app/command-center`), **KEY** (`/app/key/chat`, `/app/key`), **Operate** drawer (KEY, Money + `/app/finance/*`, Customers, Schedule, Work, Marketing, Compliance, Strategy), **Build** drawer (Business incl. `/app/genome`, System, Connect `/app/key-connect`, Automate), and **Me** drawer. Separate HMAC-JWT `/admin/*` platform console.
- **Public surfaces (`LIB-00437`):** `/`, `/pricing` (TTD/USD), `/site/[slug]`, `/site/preview/[token]`, `/directory`, `/book/[slug]`, `/pay/[invoiceId]`, `/pay/link/[token]`, `/quote/[token]`, `/order/[token]`, `/me/refer`, and `/widgets/{booking,cart,pay}`.
- **Design System (`globals.css`, `LIB-00437`):** Brand orange `--kf-accent1` (`#F97316`) + teal `--kf-accent2` (`#14B8A6`), luminous `LauncherTone` tokens (violet/gold/rose/mint/sky), global `prefers-reduced-motion`, 59 `ui/` primitives, 38 `key/` files, ~48 typed REST clients in `lib/api/`.

---

## C03.7 Founding Blueprint vs Live Shipped Reality (`LIB-00269` vs `LIB-00437`)

| Dimension | Founding Blueprint (`LIB-00269`) `[HISTORICAL]` / `[DEPRECATED]` | Shipped Code Reality (`LIB-00437`, `LIB-00274`) `[IMPLEMENTED]` |
| --- | --- | --- |
| Build strategy | Modular-isolationist Phases 0–5 (7 core modules), then Phase X synchronous booking->invoice coupling & EventBus | ~101 NestJS modules, 441 Prisma models, 202 web pages, 276 events (`EventEmitter2` + `BusinessEvent` BullMQ) |
| API transport | tRPC (`nestjs-trpc`) as sole web<->server contract | **REST** is the real web<->server API; 12 tRPC routers in `packages/api` exist mounted at `/trpc` with **zero web consumer** |
| Background jobs | External Trigger.dev (`apps/scheduler`) | Redis + **BullMQ** queues + ~52 `setInterval` & 26 `@Cron` idempotent loops |
| Social OAuth | Nango OAuth proxy + Supabase Storage | First-party `core/connectors/` (22 connectors, AES-256-GCM credentials) + S3/MinIO/R2 object storage |
| AI orchestration | LangChain.js + Vercel AI SDK | First-party `ModelGatewayService` (7 providers + BYOK), `FLOW_TOOLS` (287), `KeyCortex`, `KeyAutonomy` |
| DB middleware & migrations | Prisma `$use` `softDeleteMiddleware` + `pnpm db:push` | Prisma 6 client extensions (ALS tenant isolation, 14-model soft delete, AES-256-GCM field encryption); **`prisma db push` banned** in favor of migrations (`C09.2`) |
| UI & Charts | Next.js 14+, Storybook `packages/ui`, FullCalendar, Tremor, React Flow | Next.js 16 App Router, React 19, Tailwind HSL design system (`globals.css`), 59 `apps/web` `ui/` primitives |

---

## C03.8 Surfaced `[OPEN]` Drift, Caveats & Remaining Queue

1. **`[OPEN]` Code-audited product caveats (`LIB-00437` §14):** Ethics gate deliberately unwired from execution path; 3 tool registries coexist (`FLOW_TOOLS` canonical); `KeyLiveVoice` UI unmounted & transcripts unpersisted; tRPC unused by web & `/key-connector` duplicates `core/connectors/`; `LandingPage` orphaned; `WebhookDeliveryLog` in-memory; `directory` mock-backed; `BankConnection` lacks live Plaid/Yodlee client; `86` of `441` Prisma models have zero server references; commerce money columns remain `Float` while Finance OS uses `Decimal(18,4)`; credit-note status flips bypass `InvoiceWorkflowService`; recurring invoices generate `SENT` with zero tax; daily autonomy spend cap is TTD-only; Genesis compliance inference is T&T-only.
2. **`[OPEN]` Navigation & SSE documentation drift (`LIB-00437` §14):** Older docs describe 7-item or 4-surface navigation vs the shipped Cockpit/KEY/Operate/Build/Me rail, and describe Cortex chat SSE as `POST` when Nest `@Sse` serves `GET` with query params.
3. **`[OPEN]` Remaining `C03` corpus (`90` PENDING files, `1.72 MB`):** Product plans, IA specs, feature audits, and domain system-map slices (`05-crm`, `06-commerce`, `07-finance`, `08-bookings`, etc.) remain queued for `ABSORB-C03-2+`.

---

## C03.9 Batch Absorption Ledger (`ABSORB-C03-1`)

| `libId` | Source | Path | Bytes | `sha256[:12]` | Absorbed Section(s) |
| --- | --- | --- | ---: | --- | --- |
| `LIB-00269` | `repo-main` | `KEYFLOW_BLUEPRINT.md` | 130,282 | `2fe02429b3f9` | `C03.1`, `C03.7` |
| `LIB-00270` | `repo-main` | `KEYFLOW_CRM_SPEC.md` | 6,366 | `dedfbf0cd35c` | `C03.4` |
| `LIB-00274` | `repo-main` | `README.md` | 5,938 | `0e57c2fdcd9e` | `C03.1`, `C03.6`, `C03.7` |
| `LIB-00437` | `repo-main` | `docs/KEYFLOWOS_APP_SPEC.md` | 64,920 | `d24371fdbefa` | `C03.1`–`C03.8` |
