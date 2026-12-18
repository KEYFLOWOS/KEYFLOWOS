# Chapter C03 — Product Vision, Domains, and User Experience

- **Revision:** `C03-r5` (ABSORBED 100% by `Antigravity` / `Antigravity-verifier` under `LC-D33`, 2026-12-10 UTC; repairs `LIB-00437` tRPC router count `12 tRPC routers (tRPC v10)` & sections `C03.1`–`C03.7`, `C03.12`, verifies all `19` remaining rows against `origin/main@7e14a152`, closing `C03` at `94` `ABSORBED` + `2` `DUPLICATE` = `96 / 96` = 100%; receipt `constitution/verification/AG-LC-VERIFY-C03-r1.json`)
- **Chapter scope:** Complete product, UI/UX, brand, domain, journey, auth/RISC, catalog/revenue, capability-audit, and historical roadmap specification across all 96 files routed to `C03` (`94` `ABSORBED` + `2` closed `DUPLICATE`s = **100% closed**, 0 `DRAFTED`, 0 `PENDING`).
- **Claim vocabulary:** Every material claim carries a `C01.6` truth class (`[LC]`, `[PROVEN]`, `[IMPLEMENTED]`, `[TARGET]`, `[HISTORICAL]`, `[EXTERNAL]`, `[INFERENCE]`, `[OPEN]`, `[DEPRECATED]`) and its exact source `LIB-xxxxx`. Proposals, unverified overhaul specs, archived snapshots, and superseded runbooks are explicitly labeled `[TARGET]` / `[HISTORICAL]` / `[DEPRECATED]` (never `[LC]` or `[PROVEN]`). All personal emails, customer names, tenant CUIDs, and legacy Replit UUIDs flagged during full reading have been redacted.
- **Batches in `C03` (`94` ABSORBED + `2` DUPLICATE = `96 / 96` = 100% closed; 0 DRAFTED, 0 PENDING):**
  - `ABSORB-C03-1` (4 core files, 207,506 B, drafted in `C03-r1`): `LIB-00269`, `LIB-00270`, `LIB-00274`, `LIB-00437`.
  - `ABSORB-C03-2` (18 files, 269,612 B): `LIB-00001`, `00256`, `00271`, `00405`–`00407`, `00409`–`00416`, `00418`–`00421`.
  - `ABSORB-C03-3` (3 files, 255,940 B): `LIB-00422`–`00424`.
  - `ABSORB-C03-4` (13 files, 242,914 B): `LIB-00425`–`00427`, `00429`, `00432`, `00434`–`00436`, `00438`, `00440`–`00443`.
  - `ABSORB-C03-5` (16 files, 267,011 B): `LIB-00445`–`00460`.
  - `ABSORB-C03-6` (15 files, 263,059 B): `LIB-00461`, `00464`, `00467`, `00472`–`00475`, `00491`, `00492`, `00498`–`00503`.
  - `ABSORB-C03-7` (15 files, 256,495 B): `LIB-00507`, `00508`, `00511`, `00512`, `00514`–`00518`, `00520`–`00522`, `00535`–`00537`.
  - `ABSORB-C03-8` (10 files, 131,429 B): `LIB-00538`–`00542`, `01124`, `01125`, `01215`, `01216`, `01232`.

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

### Four-Layer Organ Completeness & Design Rules `[TARGET]` / `[IMPLEMENTED]` (`LIB-00437`)
- **Universal Business Organism (28-section completeness checklist `[TARGET]` / `[IMPLEMENTED]`):** An organ is complete only when four layers exist and agree: (1) tenant-scoped **Data** (`businessId`), (2) tenant-scoped **Service** logic, (3) full **Manual UI**, and (4) governed **KEY tools** with `ToolRisk` + CI-enforced `manualEquivalentRoute` (`check-tool-routes.ts`) (`LIB-00437`).
- **Manual parity principle (`[TARGET]` / `[IMPLEMENTED]`):** **"KEY is optional, never mandatory."** Users can execute every business verb manually without AI (`LIB-00437`).
- **Reflex test (`[TARGET]`):** `signal -> classified -> owner assigned -> evidence gathered -> decision -> action -> result measured -> knowledge retained` (`LIB-00437`).
- **No internal tiers exposed (`[TARGET]` / `[IMPLEMENTED]`):** Users see one seamless product (never "Manual OS / AI Tier / Tier 1–3"). Human-in-the-loop by default, autonomous by explicit per-business/per-domain/per-tier grant (`Safe`, `Needs review`, `Approval required`, `Owner approval required`, `Blocked`) (`LIB-00437`).
- **Standard page grammar (`[TARGET]`):** `ModuleHeader` (name + business-outcome subtitle + primary action + Capture + Ask KEY) -> `BusinessPulseStrip` (4–6 metrics) -> `Command/Action Zone` -> `Main Workspace` -> `Context Rail`, paired with outcome-based empty states and value-reinforcing success messages (`LIB-00437`).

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

### CRM & Relationship Intelligence `[TARGET]` / `[IMPLEMENTED]` (`LIB-00270`, `LIB-00437`)
- **Flagship CRM spec `[TARGET]` (`LIB-00270`):** Undated target specification defining normalized email/phone ingestion, soft-delete safety, behavioral lead scoring (14-day bookings, paid/unpaid invoices, overdue tasks), service affinity views, auto-generated segments, Cockpit CRM search (`leadScore>70`, `#segment:`), shared timeline, next-action queue, and explicit event hooks (`contact.created/updated/merged/task.completed/segment.updated`, `invoice.sent/paid/overdue`, `booking.created/confirmed/cancelled`).
- **Live CRM implementation (`/crm`, 9 controllers, ~45 providers, `[IMPLEMENTED]`, `LIB-00437`):** Contacts (`tsvector` search, delta polling, soft-delete + undo), revertible merge (`MergeOperation` with snapshot + expiry), nightly data-quality scanner (`ContactDataIssue`), notes/tasks (`evidenceRequired`), next actions, saved views, OCR/link/file import, conversations, nightly best-channel prediction, Deals (stages, forecast, velocity, health/bottleneck), Accounts (domain dedupe + merge wizard), graph-based Sequences (email/WhatsApp/SMS/wait/branch + sticky A/B z-test winner detection), Relationship Health (`HOT -> WARM -> COLD -> DORMANT -> AT_RISK`), typed Contact Network Graph + referrals, Apollo enrichment, Google Contacts OAuth import, and full **GDPR privacy** (tamper-evident audit trail, token-gated export ZIP, forget/purge window, consent records) (`LIB-00437`).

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

## C03.5 Connector Framework, Voice & Realtime (`LIB-00437`) `[IMPLEMENTED]`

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

## C03.6 Web Application Shell, Navigation & Design System (`LIB-00274`, `LIB-00437`) `[IMPLEMENTED]`

- **Stack & Shell (`apps/web`, Next.js 16 App Router, React 19, `202` `page.tsx` files, port `5000`, `LIB-00274`, `LIB-00437`):** PWA with Geist fonts, offline IndexedDB write queue + Background Sync (self-unregistering SW on localhost for Turbopack defense), `RequireAuth` (`/identity/me` cookie mirror), `KeyChatProvider`, `GenomeProvider`, keyboard shortcuts (`Ctrl+K` palette, `Shift+K` launcher, `j` talk to KEY, `1/2/3` disclosure modes: `startup | growth | enterprise`), and mobile swipe gestures.
- **Navigation (`apps/web/src/lib/nav-config.ts`, `LIB-00437`):** Primary rail: **Cockpit** (`/app/command-center`), **KEY** (`/app/key/chat`, `/app/key`), **Operate** drawer (KEY, Money + `/app/finance/*`, Customers, Schedule, Work, Marketing, Compliance, Strategy), **Build** drawer (Business incl. `/app/genome`, System, Connect `/app/key-connect`, Automate), and **Me** drawer. Separate HMAC-JWT `/admin/*` platform console.
- **Public surfaces (`LIB-00437`):** `/`, `/pricing` (TTD/USD), `/site/[slug]`, `/site/preview/[token]`, `/directory`, `/book/[slug]`, `/pay/[invoiceId]`, `/pay/link/[token]`, `/quote/[token]`, `/order/[token]`, `/me/refer`, and `/widgets/{booking,cart,pay}`.
- **Design System (`globals.css`, `LIB-00437`):** Brand orange `--kf-accent1` (`#F97316`) + teal `--kf-accent2` (`#14B8A6`), luminous `LauncherTone` tokens (violet/gold/rose/mint/sky), global `prefers-reduced-motion`, 59 `ui/` primitives, 38 `key/` files, ~48 typed REST clients in `lib/api/`.

---

## C03.7 Founding Blueprint vs Live Shipped Reality (`LIB-00269` vs `LIB-00437`)

| Dimension | Founding Blueprint (`LIB-00269`) `[HISTORICAL]` / `[DEPRECATED]` | Shipped Code Reality (`LIB-00437`, `LIB-00274`) `[IMPLEMENTED]` |
| --- | --- | --- |
| Build strategy | Modular-isolationist Phases 0–5 (7 core modules), then Phase X synchronous booking->invoice coupling & EventBus | ~101 NestJS modules, 441 Prisma models, 202 web pages, 276 events (`EventEmitter2` + `BusinessEvent` BullMQ) |
| API transport | tRPC (`nestjs-trpc`) as sole web<->server contract | **REST** is the real web<->server API; 12 tRPC routers (tRPC v10) in `packages/api` exist mounted at `/trpc` with **zero web consumer** |
| Background jobs | External Trigger.dev (`apps/scheduler`) | Redis + **BullMQ** queues + ~52 `setInterval` & 26 `@Cron` idempotent loops |
| Social OAuth | Nango OAuth proxy + Supabase Storage | First-party `core/connectors/` (22 connectors, AES-256-GCM credentials) + S3/MinIO/R2 object storage |
| AI orchestration | LangChain.js + Vercel AI SDK | First-party `ModelGatewayService` (7 providers + BYOK), `FLOW_TOOLS` (287), `KeyCortex`, `KeyAutonomy` |
| DB middleware & migrations | Prisma `$use` `softDeleteMiddleware` + `pnpm db:push` | Prisma 6 client extensions (ALS tenant isolation, 14-model soft delete, AES-256-GCM field encryption); **`prisma db push` banned** in favor of migrations (`C09.2`) |
| UI & Charts | Next.js 14+, Storybook `packages/ui`, FullCalendar, Tremor, React Flow | Next.js 16 App Router, React 19, Tailwind HSL design system (`globals.css`), 59 `apps/web` `ui/` primitives |

---

---

## C03.8 Workspace Overhaul Specs, Design System Tokens, Navigation IA & UI Mount Registry (`LIB-00405`–`00416`, `00418`, `00434`, `00455`, `00467`, `00500`, `00501`, `01232`)

### 1. Design System v2 & Live Typography Override (`LIB-00501`, `LIB-00467`, `LIB-00418`) `[IMPLEMENTED]` / `[TARGET]` / `[HISTORICAL]`
- **Design System v2 ("Playful Luminous", `LIB-00501` `[TARGET]`):** Brand primary orange `#F97316` (`hsl(24 95% 53%)`), secondary teal `#14B8A6` (`hsl(173 58% 39%)`), KEY orange->teal gradient; 5 accents (`violet #7C5CFF` AI/KEY, `gold #F5C542` milestones, `rose #F43F7A` urgent, `mint #34D399` ready, `sky #38BDF8` info); Light/Dark surfaces (`#FAF8F5/#131316` bg, `#FFFFFF/#1C1C21` card, `#FFFFFF/#23232A` elevated, `#F2F0EC/#25252C` muted, `#E8E4DD/#2E2E36` border); 8-step type scale (`12..40px`); radii (`16px` card, `24px` hero, `12px` button/input, `9999px` floating); motion tokens (`120/200/350ms`, spring & flow eases); **no emojis anywhere (Lucide icons + geometric SVGs)**; minimum `4.5:1` contrast for body text, `2px` violet focus ring, `>=44x44px` touch targets, `prefers-reduced-motion`, 11 `ui-v2` component families.
- **Typography supersession (`LIB-00467`, `2026-07-23` `[IMPLEMENTED]`):** Replaced `LIB-00501`'s `Fredoka`/`Nunito` fonts in `layout.tsx`, `tailwind.config.js`, and `globals.css` with **Geist** & **Geist Mono** (`--font-geist`, `--font-geist-mono`; display tracking `-0.02em`, `tnum` tabular numerals for finance/KPIs) and switched local serving from cold-compile webpack dev (~27s/route) to `next build && next start`.
- **Contact Detail UI Refactor (`LIB-00500`, Task `#412` `[IMPLEMENTED]`):** Consolidated 10+ cards into 4 top-level sections across 6 `components/contacts/*` files: (1) Momentum + Next Action (`MomentumPrimaryCTA`, `NextBestActionCard`), (2) clickable Financial KPIs (Revenue/Outstanding/Invoices/Bookings drill-downs), (3) Contact & Channels (inline `Marketing Opt-In`/`Do Not Contact` confirm dialogs, single `"More details"` expander), (4) Recent Activity (last 3 events + Timeline link).

### 2. Twelve Attached Workspace & Continuity Overhaul Proposals (`LIB-00405`–`00416`, `LIB-00418`) `[TARGET]`
> **Posture:** All 12 `attached_assets/keyflow_*_spec_*.md` files are undated target-state implementation proposals without built-state verification; personal/example customer names in `LIB-00406`/`00414` are redacted.

| `LIB` | Target Surface / Mission | Proposed IA, Modes, Models & Non-Negotiable UX Contracts `[TARGET]` |
| --- | --- | --- |
| `LIB-00418` | Master UI Overhaul | 4 master surfaces (`Cockpit`, `Workspaces` [Clients/Calendar/Revenue/Content/Messages/Flows], `Studio` [replacing Settings], `Public`), 7-item left rail, 12-col grid, 4 layout templates, deep neutral/graphite restrained tone (anti-neon/anti-playful), 3-tier disclosure. |
| `LIB-00405` | Calendar / Bookings | Sidebar `Calendar`, title `Bookings` (`Schedule, booking health, and capacity`), 3 modes (`Schedule`, `Performance`, `Setup` [Services/Staff/Availability/Hours]), KPI strip + action queue + calendar grid + right `BookingInspector`. |
| `LIB-00406` | Clients (CRM) | Standardize label `Clients` (resolving "Contacts" drift), 3-zone layout (Nav / List-triage / Right inspector), Core vs Support rail split, `SegmentChips`, 10-section `InspectorAccordion`, 7-tab `ClientTimelineTabs`, stage selector tied to workflow consequences. |
| `LIB-00407` | Content (Marketing) | Sidebar/title `Content` (over "Marketing"), modes `Create & Schedule` (Compose/Campaigns/Posts/Scheduled), `Calendar`, `Audiences & Forms` (6 audience health states + lead-capture forms). |
| `LIB-00409` | Expenses | Modes `Transactions`, `Budgets`, `Categories`, `Insights` (future `Vendors`); links Revenue margin, Projects cost pressure, Reports P&L, and 6 Flows triggers/actions. |
| `LIB-00410` | Flows (Automations) | Standardize label `Flows` (over "Automations"), 3 tabs (`My Flows`, `Templates`, `Activity Log`), dismissible secondary entitlement banner, step-block builder (18 triggers / 11 conditions / 14 actions). |
| `LIB-00411` | Mission 1: Outbound & Social | 5-layer unified outbound comms (`ChannelConnection` 7 health states -> `ChannelDestination` 11 flags -> `OutboundContent`/`Variant` -> `OutboundDelivery` 10 statuses -> `DeliveryEvent`); Phase 1 FB/IG/Email/WhatsApp (template-compliant, not feed post), Phase 2 TikTok/LinkedIn/X; contextual setup drawer preserving drafts. |
| `LIB-00412` | Mission 2: Commerce & Fulfillment | 6-layer fulfillment (`Supplier Product -> Normalized Product -> Listing -> Order -> Fulfillment`), 6 mandatory fulfillment models (`local_stock`, `dropship`, `preorder`, `manual`, `hybrid`, `bundle`), 16 models, 4 adapters, 7 internal tabs (`Catalog`, `Listings`, `Orders`, `Fulfillment`, `Inventory`, `Suppliers`, `Insights`), landed-cost & margin intelligence. |
| `LIB-00413` | Profile & Intelligence | 5 modes (`Overview`, `Business`, `Professional`, `Documents & Intelligence` [4 maturity lanes, 8-section IntelligencePackage], `Security & Preferences` isolated from planning). |
| `LIB-00414` | Navigation Continuity | 3 surface classes (Working/Configuration/Detail), Task Continuity Layer, 5-step Redirect Pattern priority (`Inline Fix -> Contextual Drawer -> Modal Wizard -> Dedicated Setup w/ Return Banner -> Settings last resort`), origin-aware breadcrumbs & `ResumeTaskSystem`. |
| `LIB-00415` | Projects | Execution-first 6 delivery stages (`Not Started`, `In Progress`, `Waiting on Client`, `Review`, `Blocked`, `Completed`), 10-tab `ProjectDetailWorkspace`, templates with due offsets. *(Conflicts with `LIB-00424` §3.4 refusal of deep PM.)* |
| `LIB-00416` | Revenue (Commerce) | Mandate user-facing title `Revenue` (keep "Commerce" internal), 3 modes (`Operations` [Invoices/Quotes/Payments/Recurring], `Catalog`, `Setup`), `RevenueCommandStrip`, elevated quote conversion pipeline. |

### 3. Historical Navigation Proposals & Pre-v1 UI Mount Registry (`LIB-00434`, `LIB-00455`, `LIB-00467`, `LIB-01232`) `[HISTORICAL]` / `[TARGET]`
- **`INFORMATION_ARCHITECTURE.md` (`LIB-00434`, `2026-05-12` `[TARGET]`):** 4 surfaces (`Cockpit` [4 sections only: `URGENT`, `TODAY`, `PULSE`, `KEY COMMAND`], `Workspaces` [MONEY/TIME/PEOPLE], `Studio` [10 items], `Public`); 52px rail / 208px drawer; zero URL changes; single `Cmd+K` KEY Command Bar retiring 5 scattered AI triggers.
- **`NAVIGATION_OVERHAUL_PLAN.md` (`LIB-00455`, `2026-05-25` `[TARGET]`):** 4-icon rail (`Cockpit | Operate [6 sections, 29 items] | Build [4 visible + 5 dormant More] | Me`) + 39-row 301 redirect map to `/app/{money,people,work,schedule,communicate,intelligence,build}/*`.
- **`UI_MODULE_MAP_AND_IA_REVIEW.md` (`LIB-00467`, `2026-07-23` `[HISTORICAL]`):** Inventoried ~95 page routes (~40 orphans) on 5-item rail (`Cockpit`, `KEY`, `Operate` 47 links, `Build` 16 links, `Me`), caught broken/duplicate links (`Deals -> contacts`, `Tasks -> approvals`, `fetch_seo_* -> /app/marketing/seo` 404, 308 middleware drift), proposed utility/frequency regroup + Command-K palette.
- **`docs/ui-surfaces.md` (`LIB-01232`, undated pre-v1 mount registry `[HISTORICAL]`):** Documented 5-item rail (`Cockpit /app/keyflow-command`, `Store`, `Workspaces` 16 items, `Studio` 7 items, `Public` 4 items) and 10 canonical routes with below-the-fold `next/dynamic({ ssr: false })` convention — superseded by `LIB-00538` (`D-152`/`D-153`) hiding ~45 screens for v1.

---

## C03.9 Code-Verified Product Reality, Capability Audits & Historical Scorecards (`LIB-00419`, `00422`–`00425`, `00427`, `00440`, `00445`, `00448`, `00449`, `00454`, `00457`, `00464`, `00474`, `00475`, `00521`, `00536`, `00537`)

### 1. Chronological Audit Trajectory `[HISTORICAL]` / `[IMPLEMENTED]`
| Date / Anchor | Source(s) | Measured Footprint & Headline Verdict |
| --- | --- | --- |
| `2026-05-13..19` (Archived/Superseded) | `LIB-00445`, `00440`, `00422`, `00474`, `00475` | Early May baseline (~46 modules, 180+ models, 60–96 tools): "Category B+ platform with Category D UX" (`00445`), 7.0/10 KEY score (`00474`, archived), 7 architectural gaps (`00440`: missing `BusinessEvent`, `Evidence`, `ApprovalRequest`, `ContentRequest`, polymorphic tasks, `CallLog`), stale `audit-plan.md` (`00475`, archived). `00422` claimed invoice PDF and 22 connectors, later contradicted by `00424` `[INFERENCE]`. |
| `2026-07-20..23` | `LIB-00448`, `00449`, `00419` | `KEY_CAPACITY_MAP` (`00448`, `2840eb2`): 77/97 tasks covered (79%), 13 partial, 7 missing; closed 4 Phase-0 security holes & added `StaffChatBridgeService`/Procurement/Structure tools. `00449` claimed ~95 pages, 196 tools, 28/175 replaceable roles (~4–8 FTEs), Geist UI. `00419` (Kimi Playwright audit; PII/CUID redacted) caught `/app/crm`/`/app/finance` timeouts, 500 on `TemporalOverviewService`, aggressive polling, and proposed gamified "business ship" aesthetic. |
| `2026-08-03..06` | `LIB-00425`, `00423`, `00454` | Direct measurements: 101 modules, 428–430 models, 2,125 routes, 118->137 `FLOW_TOOLS`, 202–259 pages, 3,107–3,126 tests green (`00425`, `00423`, `00454`). Proved `KeyCortexEthicsService` denies 0/78 write tools (left unwired), fixed lying tools & 17 hidden settings screens, added 10–19 standing gates, and noted nothing had touched prod since `2025-11-30`. |
| `2026-08-07` (`400e74f8`) | `LIB-00427` | `CRITICAL_ANALYSIS_2026-08.md` (Rev 3): **5.3/10** overall (722k LOC, 428 models, 77/340 scoped, 0 Postgres RLS, 154 tools, 76/203 nav-unreachable routes, 3,177 CI tests). Surfaced **Caribbean SMB wedge** (`TTD 0/99/249`, WiPay, TTD/VAT) and unbounded "Unlimited" AI unit-economics risk (`PlanLimitGuard` absent on chat). |
| `2026-08-09` (`f502aee4`) | `LIB-00424`, `LIB-00457` | **Highest-authority Aug capability baseline (`00424`, 96 findings):** 722k LOC, 110 modules, 439 models, 209 `/app` pages (132 writable/77 read-only), 100 nav entries (95 hrefs; 86/176 static routes doorless; 5 broken hrefs), **245** tools naming only 40 routes (`0` web renders of `manualEquivalentRoute`), 0 Radix/shadcn deps (`dialog.tsx` lacks focus trap; 2,169 `useState` vs 1 `react-hook-form`), 19/25 SMART actions unimplemented yet logging `success`, 2/22 connectors pulling real data (`gmail`, `google_forms`), 5/18 money modules posting to ledger, 3 disconnected role systems, **23% weighted / 27% unweighted vision score**. Proposed `[TARGET]` **AGPL network-sidecar license rule** and **11 explicit refusals** (no T&T statutory payroll engine, custom workflow engine, BI builder, ESP, growing `helpdesk` over Chatwoot, connector #23, new `key-cortex` subsystem, new domain module, Asana PM depth, premature multi-entity, forking MinIO). `00457` logged first live `main` deploy (2,174 routes) + top 3 operational risks (`sw.js` hardcoded `kf-*-v3` cache, VPS-only `.env.production`, single-instance crons) & `/app/document-intelligence` fabricated screen. |
| `2026-08-10` | `LIB-00464` | `STRATEGIC_AUTOMATION_MAP.md` (with §9 code-verified corrections): **282** `FLOW_TOOLS`, **8** `RoleEngineService` personas (3 disconnected role systems), closed at-rest token encryption (`798a651f`), 3 genuine greenfield gaps (waitlist/staff reassignment, staff availability/capacity, paid social/ads) + unreachable Twilio voice backend, 5 priority bounded autonomy domains (AR, scheduling, L1 support, expenses, lead routing). |
| `2026-08-30` | `LIB-00536`, `LIB-00537` | `e2e-hardening-plan.md` (20 same-day fixes, 6 E2E smoke journeys, 7 open decisions) & `feature-inventory.md` (**285** tiered features across 15 domains: 202 Working / 43 Partial / 5 Broken / 16 Stub / 19 Orphaned — printed total `284` is an arithmetic slip; 3,366 server + 180 web tests; Native DAST `V1-13`/`V1-30` required; 157 `/app/**` routes unlinked). |
| `2026-10-21` (`98ee0202`) | `LIB-00521` | Historical Programme Appraisal (`2026-11-12` banner: "read it as history"): ~790k LOC, 110 modules, ~2,190 routes, 441 models, 251 pages (~37% unreachable), 286 tools, 260 npm advisories (12 critical, 107 high); scores Product 4.5/10, Craft 7/10, Control safety 8/10, Throughput 2/10; KEY 7/10 copilot / 3/10 autonomous employee; 5/35 app packets checkpointed, 63 inactive Platform DAG packets. |

---

## C03.10 Authoritative Auth, RISC, v1 Scope, Catalog, Revenue & Operational Contracts (`LIB-00420`, `00421`, `00426`, `00429`, `00452`, `00453`, `00456`, `00459`–`00461`, `00491`, `00522`, `00535`, `00538`–`00540`, `00542`, `01124`, `01125`, `01216`)

### 1. Authentication, Ownership & Google RISC Security Contract (`LIB-00491`, `LIB-00421`, `LIB-00539`, `LIB-00542`) `[IMPLEMENTED]`
- **Frontend & Backend Auth Journeys (`LIB-00491`, `LIB-00421`):** Frontend routes `/auth/{start,signup,login,callback,reset-password}` + `<RequireAuth>` + `handleLogout()`. Backend endpoints `/identity/{signup,login,logout,refresh,resend-verification,forgot-password,reset-password,change-password,me,bootstrap,admin/auth-audit}`. Passwords `>=12` chars + HIBP k-anonymity (`HIBP_DISABLED=true` in Release 0); `KEYFLOW_DEV_AUTH_BYPASS` hard-fails boot; Release 0 leaves `SUPABASE_JWT_SECRET` empty so `getUserFromToken` calls `supabase.auth.getUser(token)` (`D-02` Option C / `R0-SEC-02`); `AUTH_REQUIRE_EMAIL_VERIFICATION` on by default in production unless set `false` (requires `RESEND_API_KEY` + `EMAIL_FROM_ADDRESS`); Postgres sliding-window rate limits (Login 10/8 per 15m, Signup 5/3 per hr, Resend 10/5, Forgot 8/4, Reset 10, Refresh 120, Change-pw 5 -> `429 rate_limited`); 4 build-failing gates (`no-direct-supabase-auth`, `public-surface`, `identity-password`, `env-documented`).
- **Owner Membership Single Rule (`LIB-00539`, `D-104`):** `Membership` row is the sole authority for business access; `Business.ownerId` alone is refused everywhere (`POST /identity/bootstrap` returns `403 OWNER_MEMBERSHIP_REQUIRED`, never auto-heals; backfill via `pnpm backfill:owner-memberships`).
- **Google RISC Cross-Account Protection (`LIB-00491`, `LIB-00542`, `D-97`/`D-113`):** `POST /webhooks/risc` (JWKS verified, `risc_events` `jti` dedupe) handles 7 event types (8 table rows; account-disabled split by reason), writes 24h Redis + durable monotonic `users.meta_data.signInCutoffAt` (503 on failure), deletes `Session` rows, enforces 401 cutoff codes (`password_reset_required`, `google_or_email_link_required`, `signed_in_before_cutoff`), 90-day GDPR retention cron + `eraseForUser(userId)`, and `pnpm backfill:google-identities`.
- **Known Auth Residuals (`LIB-00421`, `LIB-00491` `[OPEN]`):** Shared Supabase per-IP bucket (capacity 30) DoS risk (Defect #3); `/auth/callback` missing explicit UI mapping for `account_email_in_use`/`invite_email_unverified`; `signin_unavailable` misleading copy; silent `localhost:5000` forgot-password fallback when base URL envs unset; no MFA/TOTP or account lockout; unbranded Supabase recovery emails; Google OAuth bypasses Nest rate-limit/audit.

### 2. v1 Hidden-Module Scope (`D-152`/`D-153`), Shared Catalog (S1) & Revenue Audit (R0) (`LIB-00538`, `LIB-01125`, `LIB-01216`) `[IMPLEMENTED]`
- **v1 Scope & Operator Cleanup (`LIB-00538`, `D-152`/`D-153`):** v1 hides **~45 screens** via single canonical list `packages/shared/src/v1-modules.ts` (`automations`, `presence_pages` `/site/<slug>`, `connectors` except Gmail/payments/WhatsApp, `accounting_sync`, `whatsapp`, `goals`, `performance`, `legal` [genesis docs stay under Settings > Business profile], `evidence`, `payroll` [D-144 Safe-to-Spend disclosure], `api_keys`, `webhooks`, `projects`, `contracts`, plus hubs); tenants with existing rows receive read-only access (`NAV-B-HIDE`) and WhatsApp auto-confirm stays active (`D-153`). Documents 7 dry-run-by-default scripts (`cleanup:custom-field-values`, `backfill:timeline-contacts`, read-only `usage:v1-modules` [never publish `--per-business`], `cleanup:memory-copies` (also deletes every copy of a BYOK-bearing `settings` row), `backfill:phone-keys` defaulting `+1 868` T&T, `cleanup:storefront-reservations`, `cleanup:planted-stock-rows`).
- **Shared Catalog Migration S1 (`LIB-01125`):** `CatalogService` is sole owner of `Product` & `Service` (`catalog.boundary.spec.ts`), exposing canonical `/catalog/businesses/:businessId/{products,services}` & `/catalog/public/businesses/:id/products` + `catalog.{product,service}.*` events; 11 deprecated pass-through routes under `/commerce` & `/bookings` deferred for removal post-S5.
- **Revenue Audit R0 (`LIB-01216`):** 1:1 non-mocked mapping of 11 KPI rows (10 from `CommerceStatsService`, insights from `CommerceInsightsController`) to the KPI strip (`commerce-kpi-strip.tsx`) and insights tab; 8-state `InvoiceWorkflowService` (`409` on illegal transitions); pure 2dp `computeBalance` (`TTD/USD/JMD`); 2-layer webhook idempotency (`WebhookEvent` + `Payment.providerPaymentId`) with mandatory Stripe HMAC-SHA256 / PayPal API / WiPay MD5 verification.

### 3. Operational Runbooks, Plugins & Infrastructure Reality (`LIB-00420`, `00426`, `00429`, `00452`, `00453`, `00456`, `00459`–`00461`, `00522`, `00535`, `00540`, `01124`) `[IMPLEMENTED]` / `[HISTORICAL]`
- **AI Usage Monitoring (`LIB-00420`):** 18 AI services -> `AiUsageService` -> `AiUsageAlertSchedulerService` (disabled via `AI_USAGE_ALERT_SCHEDULER_DISABLED=1`; `50%`/`80%` `budget_threshold` in-app + email warnings, `100%` `credit_depleted` in-app + email with AI features blocked; `/admin/ai-usage` console + 6 `SUPER_ADMIN` `/api/admin/ai-usage/*` endpoints).
- **Shipped Dark-by-Default Plugins (`LIB-00459`):** (1) Langfuse zero-SDK HTTP shim in `model-gateway.service.ts`; (2) GrowthBook `GrowthBookModule` (distinct from DB `FeatureFlagsService`); (3) Native DAST (`native-dast.yml`, `V1-13`/`V1-30`) required PR gate + manual-only HawkScan (`D-22`) + Vanta MCP; (4) Apollo CRM enrichment (`POST crm/businesses/:id/contacts/:id/enrich`, fill-blanks-only, 7d guard).
- **Connectors, Sequence Dispatch & Launch/DB Baseline (`LIB-00426`, `00429`, `00452`, `00453`, `00456`, `00460`, `00461`, `00522`, `00535`, `00540`, `01124`):** Google Suite & Meta/WhatsApp fail-closed HMAC setup (`00426`); `06e8652a` CRM sequence dispatch fix (`00535`: Gmail/Resend + WhatsApp live, SMS unwired); Zod env spec (`00429`); single Ubuntu 24.04 VPS Docker Compose launch checklist (`00452`), third-party fixed cost ~$45–$110/mo (`00522`), off-Replit proxy `/__api` checklist (`00456`, Replit UUID redacted), unchecked pre-flight checklist (`00460`), and `0_baseline` pgvector migration reset (`00540`, superseding `01124`). **Historical DB alert (`00461`, `2026-08-03`):** `/readyz` reported `ok: true` while prod `public` schema was frozen at 29/433 tables (since `2025-11-30`) alongside 19 real `auth` accounts; `00453` (`2026-06-03` `"PRODUCTION READY"`) is contradicted by `00461` and `00454` `[INFERENCE]`.

---

## C03.11 Product Roadmaps, KEY Evolution Plans, Repo Hygiene & Cross-Routed Control-Plane Records (`LIB-00001`, `00256`, `00271`, `00432`, `00435`, `00436`, `00438`, `00441`–`00443`, `00446`, `00447`, `00450`, `00451`, `00458`, `00472`, `00473`, `00492`, `00498`, `00499`, `00502`, `00503`, `00507`, `00508`, `00511`, `00512`, `00514`–`00518`, `00520`, `00541`, `01215`)

- **Completed Product/KEY Milestones & Stabilization Plans `[IMPLEMENTED]` / `[HISTORICAL]` / `[TARGET]`:**
  - `LIB-00271` (`KEY_10_ROADMAP_v2.md`, root): Phases A–E complete (279 tests / 20 files; `PromptVersion`, `CognitionMemory`, 7-task gateway, `AdaptiveRouter`, `KeyBiEngineService`, `KeyCortexLearningService`, evals). *(Compare `LIB-00515` `docs/development/KEY_10_ROADMAP_v2.md` with internal status contradiction between header `Completed` vs §4 `In progress` / §8 `Land Phase 0 first`.)*
  - `LIB-00442` (Phases 11–16 Summary: Executive Brief, Living Constitution v2, Document Pack, 8 KEY Executive Modes, Permission-Based Autonomy, Command Center aggregator — records "does not execute actions inline" as a known limitation) & `LIB-00458` (Phase 17 Stabilization Plan `[TARGET]`: 7 workstreams `17.1–17.24`, smoke tests, empty-state copy, sets no inline Command Center mutation as an acceptance criterion).
  - `LIB-00443` (`feat/key-phase-d-proactive`, `2026-06-28..29`, 1,753 tests): wired real Command Spine actions (`SNOOZED`, inline `CommandQueue`/`CommandCard`), Cockpit snapshot, Meta/Twilio fail-closed signatures, Device Capture `publicUrl`, `JarvisVoice` session sync, Flow Studio test runs, and 8 `next.config.ts` redirects.
  - `LIB-00502` (`key-cortex-role-aware-cognition.md`, `2026-11-12` banner): **Implemented in `PR #51`** (`KeyCortexExpertiseLensService`): 4 orthogonal axes (`Persona`, deterministic `ExpertiseLens` from `JobRole` names with `generalist` fallback, 7 `ReasoningMode`s, `Module`) & 5 output formats; strictly NOT a permissions gate.
  - `LIB-00520` (`PHASE_0_BASELINE.md`, `2026-06-26`): 9/9 Phase 0 checks green (45 files / 330 tests; `BusinessAutonomyProfile` kill switch & TTD caps, `IdempotencyKey`, `SagaExecution`, unified memory).
- **Target / Mixed-Status Product Roadmaps `[TARGET]` / `[HISTORICAL]`:**
  - `LIB-00432` (Freelancer Hardening: 6 unchecked phases — Time Tracking, Kanban/Gantt, Retainers, `/portal/:token`, Budgets, Change Orders); `LIB-00435` (100% Roadmap `$46.5k`, 14–18w, USD `$0/$29/$79/$149` proposal); `LIB-00436` (10/10 Construction Manual — self-reported done [Phases 1–10 in §26.1], disputed by `LIB-00443` §3: no internal tier terms, 20 universal components, 7 semantic colors, 20 models); `LIB-00438` (Automation/Bot/Flow Master Plan: 5 engines, 11 agent types, 45 playbooks, 36 templates); `LIB-00441` (Implementation Plan: 9 models, 38 endpoints, 8 KEY tools); `LIB-00446` (World-Plugged OS Master Plan — §21 marks Phases 0–1 done, Phases 3/7/9 backend done, Phase 2 in progress: 9 blueprints, 7 KEY modes, 10-tab `BusinessObjectDrawer`, 20 integrations); `LIB-00447` (KEYPORTAL v1.0 `2026-06-18`: 7 models, `/portal/[slug]`, `/app/keyportal` 12 tabs, 6 open questions — cross-ref `C04.9`); `LIB-00450` (KEY Genome 12-domain 10-phase roadmap); `LIB-00451` (`2026-06-26` Mind/Soul/Evolution 72-week plan auditing 10 blockers incl. live `processQuery` autonomy bypass, 5 overlapping approval services, `$queryRawUnsafe`, 3 conflicting autonomy settings); `LIB-00514` (12–18m 10-system / 13-department / 7-phase `KEY_10_10_ROADMAP`); `LIB-00516` (15 Replaceable + 20 Tier-1 Partially Replaceable role plans & 7 cross-cutting UI principles).
- **Repository Hygiene & Consolidation History (`LIB-00472`, `00473`, `00492`, `00498`, `00499`, `00503`, `01215`) `[IMPLEMENTED]` / `[HISTORICAL]` / `[DEPRECATED]`:**
  - `LIB-00492` (`2026-05-02` Branch Hygiene Policy `[HISTORICAL]`): `main` is sole integration branch (`develop` retired), 14-day stale PR closure, archive-first `archive/<branch>-<date>` tags, `branch-divergence.yml` guardrail (25 commits / 50 files, nightly 06:00 UTC) — supersedes `LIB-01215` (`develop`/Vercel consolidation runbook `[DEPRECATED]`).
  - `LIB-00472` (archived branch cleanup of 115 `subrepl-*`, `replit-agent`, `develop`), `LIB-00473` (archived `2026-05-02` Health Report: 0 critical CVEs post-patch, `xlsx->exceljs` on server, 1,497 web ESLint debt), `LIB-00498` (Cursor Cloud tmux bootstrap), `LIB-00499` & `LIB-00503` (Tasks `#238/#239` `develop->main` selective triage: `/auth/start`, `robots.ts`, `#F97316` PWA themeColor, `TRACKING_HMAC_SECRET`, same-origin OAuth `state.next`, `main` precedence over `develop`; author names redacted).
- **Cross-Routed Engineering Control-Plane & Recovery Docs (`LIB-00001`, `00256`, `00507`, `00508`, `00511`, `00512`, `00517`, `00518`, `00541`, cross-ref `C10`/`C04`) `[IMPLEMENTED]` / `[HISTORICAL]` / `[TARGET]`:**
  - Active repo controls: `LIB-00001` (`.agent-control/README.md`: `active-packet.yaml`, `claude-return.yaml`, `programme-state.yaml`, per-wave `waves/<name>.yaml` under `P288`/`D-331`), `LIB-00256` (`.claude/hooks/README.md`: `session-guard.mjs` `PreToolUse` guards, 46 verified cases, `RR-HOOK-PACKET-SCOPE`, 30m file claims / 45m session reap; explicitly fails open on malformed input/corrupt registry and notes Bash file writes via `sed -i`/heredocs/redirects are not seen by the edit hook), `LIB-00511` (`KEYFLOWOS_AUTONOMOUS_AGENT_ROLES.md`: *"Claude writes. Copilot reviews. CI proves. ChatGPT admits. GitHub records."*).
  - Historical / non-authoritative / deferred records (explicit banners preserved): `LIB-00507` (`2026-11-06` Control-Plane Recovery Evidence: `#80` 1,830 comments, 5/35 checkpoints, 3 malformed Oct 30 REVIEWs, `merge_authority: false`), `LIB-00508` (`DRAFT-DIRECTIVES-UNSTICK-001` inert drafts), `LIB-00512` (`IRP-01..08` proposed recovery programme — never activated, superseded by `BUILD-MAP-001`), `LIB-00517` (`KF-AGENT-PARALLEL-ORCHESTRATION-PLAN-001` — never adopted), `LIB-00518` (`KF-MEMORY-CONTEXT-GENOME-PLAN-001` `DEFER V1+` with 3 code-verified tie-off corrections at `f5d58ef7` matching `C04.3`), and `LIB-00541` (`WORKER-OWNERSHIP-HARDENING-PROPOSAL-001` Rev 3 `DOCUMENT_ONLY_PROPOSAL`, `implementation_authorized: false`, 31 test cases & 5 contradictions following the Oct 30 dual-worker collision).

---

## C03.12 Surfaced `[OPEN]` Contradictions, Stale Claims & Owner Decisions

1. **`[OPEN]` Top-level Navigation & Naming Conflicts (`LIB-00437` vs `00418` vs `00406` vs `00416` vs `00419` vs `00434` vs `00455` vs `00424` vs `01232` vs `00538`):** Competing IA proposals (`Cockpit/Workspaces/Studio/Public` vs `Cockpit/Operate/Build/Me` vs 7-group shipped nav vs 5-item rail) and user-facing workspace naming (`Revenue` vs `Money` vs `Commerce`; `Clients` vs `Contacts`; `Flows` vs `Automations`; `/app/command-center` vs `/app/keyflow-command`; `/app/finance -> /app/money` vs `/app/financial-flow`; canonical Documents hub `/app/documents` vs `/app/profile?tab=outputs` vs Settings > Business profile). Meanwhile `LIB-00538` (`D-152`/`D-153`) hides ~45 screens for v1.
2. **`[OPEN]` Brand Casing & Visual Aesthetic Conflict (`LIB-00418`/`00467` vs `00419`/`00501`):** Four casing variants (`KEYFLOWOS`, `KEYFLOW OS`, `KEYFlowOS`, `KeyFlowOS`); calm restrained graphite + Geist UI (`LIB-00418`, `LIB-00467`) vs gamified illustrative "business ship" (`LIB-00419`) and superseded `Fredoka`/`Nunito` fonts (`LIB-00501`).
3. **`[OPEN]` Pricing & AI Unit-Economics Conflict (`LIB-00427`/`00437` vs `00435`/`00445`):** Shipped repo prices in `TTD 0/99/249` (~USD 0/15/39) with "Unlimited" AI credits and WiPay, whereas May roadmaps propose `USD $0/$29/$79/$149`; `PlanLimitGuard` is absent on chat and `llm-cost.service.ts` logs `$0` for unlisted models (`LIB-00424`, `LIB-00427`).
4. **`[OPEN]` Module Scope Refusals vs Early Overhaul Specs (`LIB-00424` §3.4 vs `00415`/`00422`/`00432`):** Reconcile `LIB-00424`'s 11 explicit refusals (no Asana-depth PM, replace `helpdesk` with Chatwoot sidecar, no T&T statutory payroll engine, no BI builder) against earlier overhaul/freelancer roadmaps.
5. **`[OPEN]` Command Center Execution Boundary (`LIB-00443` vs `00442`/`00458`):** Phase D (`LIB-00443`) wired inline Approve/Execute buttons on `/app/command-center`, whereas `LIB-00458` sets no inline mutation outside `/app/key-autonomy` as an acceptance criterion and `LIB-00442` records "does not execute actions inline" as a known limitation.
6. **`[OPEN]` Live Code & Security Caveats (`LIB-00437`, `00424`, `00457`, `00491`, `00537`):** Auth Defect #3 (shared Supabase per-IP bucket 30), `/auth/callback` error mapping, no MFA/lockout, `sw.js` hardcoded cache version, 86–157 doorless routes, 19/25 unimplemented SMART actions logging `success`, 3 disconnected role systems, 13/18 money modules not posting to ledger, 5 broken + 16 stub + 19 orphaned items in `LIB-00537` (plus arithmetic slip `284` vs `285` and internal FX contradiction), `LIB-00515` internal status contradiction, and operator rotation of historical audit/Supabase credentials (`D-30`, `LIB-00454`, `LIB-00461`).
7. **`[OPEN]` Public Surface & Governance Questions (`LIB-00447`, `00502`, `00536`, `00541`):** `/site/[slug]` vs `/portal/[slug]` vs `/book/[slug]`; expertise-lens user visibility (`LIB-00502`); LiveKit full-duplex disposition (`LIB-00536`); `NO_STATE_CHANGE` release channel Decision A vs B (`LIB-00541`).
8. **`[OPEN]` Direct Capability Contradictions Between `LIB-00437` and `LIB-00424`:** Four `[IMPLEMENTED]` claims in `LIB-00437` directly conflict with `LIB-00424`'s code audit: (a) two-way Google Calendar sync (`C03` line 68, `LIB-00437`) vs `LIB-00424` ("Nothing comes back in"); (b) SMS/website/lead-form/comment inbox channels (`C03` line 73, `LIB-00437`) vs `LIB-00424` ("Seven declared channels have no inbound producer"); (c) `tsvector` search (`C03` line 64, `LIB-00437`) vs `LIB-00424` (column "permanently NULL"); (d) payroll in safe-to-spend (`C03` line 56, `LIB-00437`) vs `LIB-00424` (`payrollReserved = 0`).

- **Remaining `C03` queue:** `0` PENDING, `0` DRAFTED (`94` ABSORBED + `2` DUPLICATE = **`96 / 96` = 100% closed** under `LC-D33`; receipt `constitution/verification/AG-LC-VERIFY-C03-r1.json`).

---

## C03.13 Complete Chapter Absorption Ledger (`ABSORB-C03-1`..`ABSORB-C03-8` + 2 `DUPLICATE`s = 96 files)

| `libId` | Batch | Source | Path | Bytes | `sha256[:12]` | Absorbed Section(s) |
| --- | --- | --- | --- | ---: | --- | --- |
| `LIB-00001` | `ABSORB-C03-2` | `repo-main` | `.agent-control/README.md` | 2,602 | `0c0129fe4f4e` | `C03.11`, `C03.12` |
| `LIB-00256` | `ABSORB-C03-2` | `repo-main` | `.claude/hooks/README.md` | 7,451 | `dd7cc2e7d7aa` | `C03.11`, `C03.12` |
| `LIB-00269` | `ABSORB-C03-1` | `repo-main` | `KEYFLOW_BLUEPRINT.md` | 130,282 | `2fe02429b3f9` | `C03.1`, `C03.7` |
| `LIB-00270` | `ABSORB-C03-1` | `repo-main` | `KEYFLOW_CRM_SPEC.md` | 6,366 | `dedfbf0cd35c` | `C03.4` |
| `LIB-00271` | `ABSORB-C03-2` | `repo-main` | `KEY_10_ROADMAP_v2.md` | 11,050 | `b2103b4a1e2a` | `C03.11`, `C03.12` |
| `LIB-00274` | `ABSORB-C03-1` | `repo-main` | `README.md` | 5,938 | `0e57c2fdcd9e` | `C03.1`, `C03.6`, `C03.7` |
| `LIB-00405` | `ABSORB-C03-2` | `repo-main` | `attached_assets/keyflow_calendar_workspace_overhaul_spec_1776032545522.md` | 16,574 | `1e407bbd94c9` | `C03.8`, `C03.12` |
| `LIB-00406` | `ABSORB-C03-2` | `repo-main` | `attached_assets/keyflow_clients_workspace_overhaul_spec_1776028475404.md` | 17,393 | `536bbc089dd1` | `C03.8`, `C03.12` |
| `LIB-00407` | `ABSORB-C03-2` | `repo-main` | `attached_assets/keyflow_content_workspace_overhaul_spec_1776040536877.md` | 17,565 | `3822b33e0ba7` | `C03.8`, `C03.12` |
| `LIB-00408` | `DUPLICATE` | `repo-main` | `attached_assets/keyflow_content_workspace_overhaul_spec_1776040957146.md` | 17,565 | `3822b33e0ba7` | `DUPLICATE` (closed) |
| `LIB-00409` | `ABSORB-C03-2` | `repo-main` | `attached_assets/keyflow_expenses_workspace_overhaul_spec_1776087442546.md` | 14,747 | `3fc1e766acb0` | `C03.8`, `C03.12` |
| `LIB-00410` | `ABSORB-C03-2` | `repo-main` | `attached_assets/keyflow_flows_workspace_overhaul_spec_1776043944831.md` | 16,653 | `e82db869c436` | `C03.8`, `C03.12` |
| `LIB-00411` | `ABSORB-C03-2` | `repo-main` | `attached_assets/keyflow_mission1_social_connections_publishing_spec_1776092065169.md` | 22,849 | `9c2c372dbcf9` | `C03.8`, `C03.12` |
| `LIB-00412` | `ABSORB-C03-2` | `repo-main` | `attached_assets/keyflow_mission2_commerce_fulfillment_spec_1776092497610.md` | 20,960 | `035f6bc57eb7` | `C03.8`, `C03.12` |
| `LIB-00413` | `ABSORB-C03-2` | `repo-main` | `attached_assets/keyflow_my_profile_workspace_overhaul_spec_1776046609376.md` | 18,567 | `08d602babd9f` | `C03.8`, `C03.12` |
| `LIB-00414` | `ABSORB-C03-2` | `repo-main` | `attached_assets/keyflow_navigation_continuity_overhaul_spec_1776088283739.md` | 16,494 | `b8b5e2e0beb1` | `C03.8`, `C03.12` |
| `LIB-00415` | `ABSORB-C03-2` | `repo-main` | `attached_assets/keyflow_projects_workspace_overhaul_spec_1776045374326.md` | 16,307 | `d46662488352` | `C03.8`, `C03.12` |
| `LIB-00416` | `ABSORB-C03-2` | `repo-main` | `attached_assets/keyflow_revenue_workspace_overhaul_spec_1776036943198.md` | 16,575 | `0a78b17150d0` | `C03.8`, `C03.12` |
| `LIB-00417` | `DUPLICATE` | `repo-main` | `attached_assets/keyflow_revenue_workspace_overhaul_spec_1776038622801.md` | 16,575 | `0a78b17150d0` | `DUPLICATE` (closed) |
| `LIB-00418` | `ABSORB-C03-2` | `repo-main` | `attached_assets/keyflow_ui_overhaul_spec_1776023837448.md` | 14,404 | `353ddd1ed06a` | `C03.8`, `C03.12` |
| `LIB-00419` | `ABSORB-C03-2` | `repo-main` | `audit-output/KEYFLOWOS-AUDIT-REPORT.md` | 18,028 | `2b917e420029` | `C03.9`, `C03.12` |
| `LIB-00420` | `ABSORB-C03-2` | `repo-main` | `docs/AI_USAGE_MONITORING_RUNBOOK.md` | 7,750 | `9d1861aa55f8` | `C03.10`, `C03.12` |
| `LIB-00421` | `ABSORB-C03-2` | `repo-main` | `docs/AUTHENTICATION.md` | 13,643 | `543839f325e4` | `C03.10`, `C03.12` |
| `LIB-00422` | `ABSORB-C03-3` | `repo-main` | `docs/BUSINESS_CAPABILITIES_ASSESSMENT.md` | 12,291 | `7e2ce34b0b24` | `C03.9`, `C03.12` |
| `LIB-00423` | `ABSORB-C03-3` | `repo-main` | `docs/CAPABILITY_MAP.md` | 32,782 | `1f4d77409518` | `C03.9`, `C03.12` |
| `LIB-00424` | `ABSORB-C03-3` | `repo-main` | `docs/CAPABILITY_MAP_2026-08-09.md` | 210,867 | `41ade5fedbc8` | `C03.9`, `C03.12` |
| `LIB-00425` | `ABSORB-C03-4` | `repo-main` | `docs/CODEBASE_MAP.md` | 21,060 | `ddda37d6231a` | `C03.9`, `C03.12` |
| `LIB-00426` | `ABSORB-C03-4` | `repo-main` | `docs/CONNECTORS_SETUP.md` | 4,703 | `16d795bb01fb` | `C03.10`, `C03.12` |
| `LIB-00427` | `ABSORB-C03-4` | `repo-main` | `docs/CRITICAL_ANALYSIS_2026-08.md` | 33,666 | `8d214078fc17` | `C03.9`, `C03.12` |
| `LIB-00429` | `ABSORB-C03-4` | `repo-main` | `docs/ENVIRONMENT.md` | 6,650 | `20fcc8aabf24` | `C03.10`, `C03.12` |
| `LIB-00432` | `ABSORB-C03-4` | `repo-main` | `docs/FREELANCER_HARDENING_ROADMAP.md` | 7,701 | `4d459dfc3f3d` | `C03.11`, `C03.12` |
| `LIB-00434` | `ABSORB-C03-4` | `repo-main` | `docs/INFORMATION_ARCHITECTURE.md` | 11,183 | `f4d6cab8aab2` | `C03.8`, `C03.12` |
| `LIB-00435` | `ABSORB-C03-4` | `repo-main` | `docs/KEYFLOWOS_100_PERCENT_ROADMAP.md` | 16,716 | `1d14f02954bc` | `C03.11`, `C03.12` |
| `LIB-00436` | `ABSORB-C03-4` | `repo-main` | `docs/KEYFLOWOS_10_OUT_OF_10_CONSTRUCTION_MANUAL.md` | 50,519 | `fdc757295f53` | `C03.11`, `C03.12` |
| `LIB-00437` | `ABSORB-C03-1` | `repo-main` | `docs/KEYFLOWOS_APP_SPEC.md` | 64,920 | `d24371fdbefa` | `C03.1`–`C03.7`, `C03.12` |
| `LIB-00438` | `ABSORB-C03-4` | `repo-main` | `docs/KEYFLOWOS_AUTOMATION_BOT_FLOW_AGENT_MASTER_PLAN.md` | 27,894 | `2f82072f0b90` | `C03.11`, `C03.12` |
| `LIB-00440` | `ABSORB-C03-4` | `repo-main` | `docs/KEYFLOWOS_GAP_ANALYSIS.md` | 16,043 | `8ad116fd28a1` | `C03.9`, `C03.12` |
| `LIB-00441` | `ABSORB-C03-4` | `repo-main` | `docs/KEYFLOWOS_IMPLEMENTATION_PLAN.md` | 20,768 | `588a0ca692c2` | `C03.11`, `C03.12` |
| `LIB-00442` | `ABSORB-C03-4` | `repo-main` | `docs/KEYFLOWOS_PHASE_11_16_SUMMARY.md` | 3,462 | `3b96d382bd8f` | `C03.11`, `C03.12` |
| `LIB-00443` | `ABSORB-C03-4` | `repo-main` | `docs/KEYFLOWOS_PHASE_D_REMAINING_WORK_PLAN.md` | 22,549 | `766267826518` | `C03.11`, `C03.12` |
| `LIB-00445` | `ABSORB-C03-5` | `repo-main` | `docs/KEYFLOWOS_STRATEGIC_CROSS_REFERENCE.md` | 36,482 | `5063e41488e8` | `C03.9`, `C03.12` |
| `LIB-00446` | `ABSORB-C03-5` | `repo-main` | `docs/KEYFLOWOS_WORLD_PLUGGED_OS_MASTER_PLAN.md` | 18,172 | `c19feb1f00a7` | `C03.11`, `C03.12` |
| `LIB-00447` | `ABSORB-C03-5` | `repo-main` | `docs/KEYPORTAL_IMPLEMENTATION_PLAN.md` | 26,702 | `8bf02ef625e1` | `C03.11`, `C03.12` |
| `LIB-00448` | `ABSORB-C03-5` | `repo-main` | `docs/KEY_CAPACITY_MAP.md` | 22,199 | `06c2be2bd235` | `C03.9`, `C03.12` |
| `LIB-00449` | `ABSORB-C03-5` | `repo-main` | `docs/KEY_COMPLETION_STATUS_2026-07-23.md` | 8,366 | `5ccca94a649c` | `C03.9`, `C03.12` |
| `LIB-00450` | `ABSORB-C03-5` | `repo-main` | `docs/KEY_GENOME_ROADMAP.md` | 34,350 | `7c87822b23a8` | `C03.11`, `C03.12` |
| `LIB-00451` | `ABSORB-C03-5` | `repo-main` | `docs/KEY_MIND_SOUL_EVOLUTION_MASTER_PLAN.md` | 32,412 | `d580ebd27e52` | `C03.11`, `C03.12` |
| `LIB-00452` | `ABSORB-C03-5` | `repo-main` | `docs/LAUNCH_CHECKLIST.md` | 3,420 | `26edd04367f8` | `C03.10`, `C03.12` |
| `LIB-00453` | `ABSORB-C03-5` | `repo-main` | `docs/LAUNCH_GUIDE.md` | 4,146 | `56cce192c945` | `C03.10`, `C03.12` |
| `LIB-00454` | `ABSORB-C03-5` | `repo-main` | `docs/MASTER_ROLLOUT_PLAN.md` | 9,340 | `a7cdd3e9936d` | `C03.9`, `C03.12` |
| `LIB-00455` | `ABSORB-C03-5` | `repo-main` | `docs/NAVIGATION_OVERHAUL_PLAN.md` | 24,772 | `432c9ed5c9ed` | `C03.8`, `C03.12` |
| `LIB-00456` | `ABSORB-C03-5` | `repo-main` | `docs/OFF_REPLIT_MIGRATION.md` | 8,527 | `3ba11c06b4a6` | `C03.10`, `C03.12` |
| `LIB-00457` | `ABSORB-C03-5` | `repo-main` | `docs/OPEN_GAPS_2026-08-09.md` | 6,736 | `8e2b95805e9f` | `C03.9`, `C03.12` |
| `LIB-00458` | `ABSORB-C03-5` | `repo-main` | `docs/PHASE_17_STABILIZATION.md` | 16,860 | `c4d97e4df9e6` | `C03.11`, `C03.12` |
| `LIB-00459` | `ABSORB-C03-5` | `repo-main` | `docs/PLUGIN_INTEGRATION_ROADMAP.md` | 10,321 | `13263139ebfa` | `C03.10`, `C03.12` |
| `LIB-00460` | `ABSORB-C03-5` | `repo-main` | `docs/PRODUCTION_READINESS.md` | 4,206 | `b55fd1b4204c` | `C03.10`, `C03.12` |
| `LIB-00461` | `ABSORB-C03-6` | `repo-main` | `docs/PRODUCTION_STATE.md` | 4,796 | `828bd2a125ee` | `C03.10`, `C03.12` |
| `LIB-00464` | `ABSORB-C03-6` | `repo-main` | `docs/STRATEGIC_AUTOMATION_MAP.md` | 30,120 | `1c43baf86156` | `C03.9`, `C03.12` |
| `LIB-00467` | `ABSORB-C03-6` | `repo-main` | `docs/UI_MODULE_MAP_AND_IA_REVIEW.md` | 11,477 | `7b4272d41111` | `C03.8`, `C03.12` |
| `LIB-00472` | `ABSORB-C03-6` | `repo-main` | `docs/archive/BRANCH_CLEANUP_REPORT.md` | 23,233 | `a7bfa177de09` | `C03.11`, `C03.12` |
| `LIB-00473` | `ABSORB-C03-6` | `repo-main` | `docs/archive/HEALTH_REPORT.md` | 9,898 | `b22cd9136da0` | `C03.11`, `C03.12` |
| `LIB-00474` | `ABSORB-C03-6` | `repo-main` | `docs/archive/KEY_AI_CAPABILITY_ASSESSMENT.md` | 18,008 | `887e75f977ad` | `C03.9`, `C03.12` |
| `LIB-00475` | `ABSORB-C03-6` | `repo-main` | `docs/archive/audit-plan.md` | 3,897 | `a299b5c71f4d` | `C03.9`, `C03.12` |
| `LIB-00491` | `ABSORB-C03-6` | `repo-main` | `docs/auth-pathway.md` | 85,021 | `75e7234f1c7d` | `C03.10`, `C03.12` |
| `LIB-00492` | `ABSORB-C03-6` | `repo-main` | `docs/branch-hygiene-policy.md` | 9,026 | `77e7d23e6c90` | `C03.11`, `C03.12` |
| `LIB-00498` | `ABSORB-C03-6` | `repo-main` | `docs/cloud-app-usage.md` | 1,295 | `52a55eedfd48` | `C03.11`, `C03.12` |
| `LIB-00499` | `ABSORB-C03-6` | `repo-main` | `docs/consolidation-pr-summary.md` | 10,326 | `c0d8fe651c7d` | `C03.11`, `C03.12` |
| `LIB-00500` | `ABSORB-C03-6` | `repo-main` | `docs/contact-view-audit.md` | 7,952 | `e7295b06585b` | `C03.8`, `C03.12` |
| `LIB-00501` | `ABSORB-C03-6` | `repo-main` | `docs/design-system-v2.md` | 4,816 | `1d2db61a29fd` | `C03.8`, `C03.12` |
| `LIB-00502` | `ABSORB-C03-6` | `repo-main` | `docs/design/key-cortex-role-aware-cognition.md` | 4,500 | `90fce7560e95` | `C03.11`, `C03.12` |
| `LIB-00503` | `ABSORB-C03-6` | `repo-main` | `docs/develop-vs-main-triage.md` | 38,694 | `5b8f2143d24b` | `C03.11`, `C03.12` |
| `LIB-00507` | `ABSORB-C03-7` | `repo-main` | `docs/development/CONTROL-PLANE-RECOVERY-EVIDENCE-2026-11-06.md` | 10,672 | `098a2c3542d0` | `C03.11`, `C03.12` |
| `LIB-00508` | `ABSORB-C03-7` | `repo-main` | `docs/development/DRAFT-DIRECTIVES-UNSTICK-001.md` | 6,127 | `80e6a878355f` | `C03.11`, `C03.12` |
| `LIB-00511` | `ABSORB-C03-7` | `repo-main` | `docs/development/KEYFLOWOS_AUTONOMOUS_AGENT_ROLES.md` | 4,030 | `e134dde6d8b9` | `C03.11`, `C03.12` |
| `LIB-00512` | `ABSORB-C03-7` | `repo-main` | `docs/development/KEYFLOWOS_INTEGRATED_EXECUTION_RECOVERY_PROGRAMME.md` | 39,112 | `ace9f5536cb0` | `C03.11`, `C03.12` |
| `LIB-00514` | `ABSORB-C03-7` | `repo-main` | `docs/development/KEY_10_10_ROADMAP.md` | 16,268 | `eee9e5bffb30` | `C03.11`, `C03.12` |
| `LIB-00515` | `ABSORB-C03-7` | `repo-main` | `docs/development/KEY_10_ROADMAP_v2.md` | 12,530 | `ff9469161b3e` | `C03.11`, `C03.12` |
| `LIB-00516` | `ABSORB-C03-7` | `repo-main` | `docs/development/KEY_ROLE_IMPLEMENTATION_PLANS.md` | 34,699 | `482525425cb5` | `C03.11`, `C03.12` |
| `LIB-00517` | `ABSORB-C03-7` | `repo-main` | `docs/development/KF-AGENT-PARALLEL-ORCHESTRATION-PLAN-001.md` | 14,797 | `401cda08552f` | `C03.11`, `C03.12` |
| `LIB-00518` | `ABSORB-C03-7` | `repo-main` | `docs/development/KF-MEMORY-CONTEXT-GENOME-PLAN-001.md` | 13,807 | `d9d075f872bd` | `C03.11`, `C03.12` |
| `LIB-00520` | `ABSORB-C03-7` | `repo-main` | `docs/development/PHASE_0_BASELINE.md` | 4,658 | `f2ccbe7a71ae` | `C03.11`, `C03.12` |
| `LIB-00521` | `ABSORB-C03-7` | `repo-main` | `docs/development/PROGRAMME-APPRAISAL-2026-10-21.md` | 31,072 | `e7b75af7619e` | `C03.9`, `C03.12` |
| `LIB-00522` | `ABSORB-C03-7` | `repo-main` | `docs/development/THIRD_PARTY_ACCOUNTS.md` | 10,243 | `794fa2bbb88a` | `C03.10`, `C03.12` |
| `LIB-00535` | `ABSORB-C03-7` | `repo-main` | `docs/development/deploy-notes/2026-08-30-crm-sequence-dispatch.md` | 1,963 | `211deb7df06a` | `C03.10`, `C03.12` |
| `LIB-00536` | `ABSORB-C03-7` | `repo-main` | `docs/development/e2e-hardening-plan.md` | 23,644 | `bbf7c65ffd37` | `C03.9`, `C03.12` |
| `LIB-00537` | `ABSORB-C03-7` | `repo-main` | `docs/development/feature-inventory.md` | 32,873 | `3655149501c6` | `C03.9`, `C03.12` |
| `LIB-00538` | `ABSORB-C03-8` | `repo-main` | `docs/development/operator-data-cleanup-scripts.md` | 40,233 | `e7df918625cc` | `C03.10`, `C03.12` |
| `LIB-00539` | `ABSORB-C03-8` | `repo-main` | `docs/development/owner-membership-backfill.md` | 7,594 | `30be46ba1ba4` | `C03.10`, `C03.12` |
| `LIB-00540` | `ABSORB-C03-8` | `repo-main` | `docs/development/prisma-migration-repair.md` | 3,548 | `0843cea2bb9e` | `C03.10`, `C03.12` |
| `LIB-00541` | `ABSORB-C03-8` | `repo-main` | `docs/development/proposals/WORKER-OWNERSHIP-HARDENING-PROPOSAL-001.md` | 49,447 | `49c4d0af1fc7` | `C03.11`, `C03.12` |
| `LIB-00542` | `ABSORB-C03-8` | `repo-main` | `docs/development/risc-setup.md` | 10,963 | `54a4ccc216a1` | `C03.10`, `C03.12` |
| `LIB-01124` | `ABSORB-C03-8` | `repo-main` | `docs/migrations/2026-06-17-shadow-db-marketplace-orders-debt.md` | 3,078 | `b7dad8f77c70` | `C03.10`, `C03.12` |
| `LIB-01125` | `ABSORB-C03-8` | `repo-main` | `docs/migrations/shared-catalog.md` | 4,290 | `3ae24c8e5b7b` | `C03.10`, `C03.12` |
| `LIB-01215` | `ABSORB-C03-8` | `repo-main` | `docs/repo-consolidation-runbook.md` | 2,142 | `c3590aeaa4ec` | `C03.11`, `C03.12` |
| `LIB-01216` | `ABSORB-C03-8` | `repo-main` | `docs/revenue-audit.md` | 6,365 | `c0bb2e68bcbb` | `C03.10`, `C03.12` |
| `LIB-01232` | `ABSORB-C03-8` | `repo-main` | `docs/ui-surfaces.md` | 3,769 | `7607e34e8c70` | `C03.8`, `C03.12` |

---

## C03.14 Post-Cutoff Intercepted Deltas: `PR #698` Historical-Archive Banners on Legacy Roadmaps & Checklists (`DELTA-00106`, `DELTA-00107`) `[HISTORICAL]` / `[LC]`

1. **Source provenance (`origin/main@7b1fd04df`, PR `#698` `chore/wave4-constitution-529-truth-and-legacy-archive`, merged `2026-12-18T06:41:13Z`):**
   - Intercepted and verified under `LC-D33` via `tools/lc_sync.py` (`C03-r6`, `verificationReceipt`: `constitution/verification/AG-LC-DELTA-20261218-r1.json`):
     - **`DELTA-00106` (`ABSORBED`, extends `LIB-00432`):** `docs/FREELANCER_HARDENING_ROADMAP.md` (`8,080` B, sha256 `438fdf2f27158ba3f959f2b984b0f828dabe829f15bb8e4d2cef2979dad78e8a`) prepends an explicit `HISTORICAL ARCHIVE (Superseded Plan)` banner instructing readers never to treat its 85 unticked pre-reconstruction boxes as active backlog and redirecting to `architecture/CANONICAL-STATE.md` and `docs/reconstruction/handoff/V1-STATUS.md`. `[HISTORICAL]` / `[LC]` (`DELTA-00106`)
     - **`DELTA-00107` (`ABSORBED`, extends `LIB-00460`):** `docs/PRODUCTION_READINESS.md` (`4,634` B, sha256 `d90eb53e83dce46345c8278d936eb75894912e50bc8c593aeae9eb1acdb40328`) prepends an explicit `HISTORICAL ARCHIVE (Legacy Checklist)` banner declaring its 58 unticked boxes superseded by automated CI gates, `.github/workflows/e2e-live.yml`, `docs/VPS_HYGIENE_AND_BACKUP_RUNBOOK.md` (note: the banner text in `main` cites `scripts/deploy/VPS_HYGIENE_AND_BACKUP_RUNBOOK.md` while the committed runbook lives at `docs/VPS_HYGIENE_AND_BACKUP_RUNBOOK.md` per `DELTA-00089`, preserved as `[OPEN]` citation drift), and canonical trackers `architecture/CANONICAL-STATE.md` / `docs/reconstruction/handoff/V1-STATUS.md`. `[HISTORICAL]` / `[LC]` / `[OPEN]` (`DELTA-00107`)
