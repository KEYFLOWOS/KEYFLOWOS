# Browser sweep checkpoint after step 2 (SWEEP-RERUN-S2)

Packet SWEEP-RERUN-S2 (step 2, lane gate). Write set: this file only. No ledger, plan or census file is edited; findings
that need work are listed under "Follow-ups proposed".

## 1. What was swept

- **Head swept:** main `55144cfe3330e63b96224835af2a7269300171c0` (origin/main when the run started, 2026-12-06
  02:40 UTC). Every run below started and ended on that commit (checked before and after each run). Main moved to
  `ce900d639` during the run (TOF-TIER-PRICING-WEB and docs); that change is **not** covered here.
- **Where:** one Linux container, Node 22.23.4, Playwright 1.59.1 with the preinstalled Chromium, local Postgres 16
  (a database made for this run) and local Redis (its own database index). Real `pnpm install --frozen-lockfile
  --offline` in a fresh worktree; workspace packages, server and web built at the head.
- **How (the e2e-live.yml and ci-cd.yml e2e-mocked paths, run locally):**
  - API: `node dist/main.js` under an `env -i` allow-list, `NODE_ENV=test AI_DISABLED=1 DISABLE_SCHEDULERS=1
    HIBP_DISABLED=true`, a per-run HS256 secret, no provider key of any kind; `KEY_DISABLED=1` for the key-disabled
    variant. No provider traffic; nothing left localhost.
  - Web for the live runs: `next build` with the API base URL pointing at the local API and empty Supabase and site
    URLs (production flags, no `NEXT_PUBLIC_FF_*`), served by the standalone server.
  - Web for the mocked runs: `next build` with `NEXT_PUBLIC_API_BASE_URL=http://api.test.local`, standalone server.
- **Not run:** see section 6.

## 2. Step-2 packets and what they name

All seven step-2 packets are on main (V1-STATUS: step 2 is 6 done plus this packet).

| Packet | Lane | Surface | Bugs it names | How this sweep covers it |
|---|---|---|---|---|
| GATE-HARNESS | gate | journey harness, `playwright.config.ts`, e2e-live.yml | none (expected RED: KEY UI under KEY_DISABLED; BUG-004 covered Create) | `harness-self-check` and `smoke` in both variants, both projects |
| GATE-JOURNEYS-A-F | gate | journeys A-F | expected RED: B1 BUG-005, D convert BUG-003, E preview total BUG-018, F slots BUG-122, A manual form BUG-042 | journeys A-F, both projects, both variants |
| GATE-JOURNEYS-G-L | gate | journeys G-L | expected RED: G oversell BUG-017, H forecast BUG-022, I Today 27 sections, J invite case BUG-016, K Send BUG-040, L no quick-sale route | journeys G-L, both projects, both variants |
| SWP-CENSUS-HIDDEN | server | hidden-module controller writes | none | server lane; no browser surface (the modules are hidden in v1). Browser side: the harness self-check's "member refused by module scope, not tenancy" (green) |
| SWEEP-P0-FOLLOWUP | server | credential bindings, export receivers, census | none | server lane; no browser step drives these routes |
| W1F-KEYCHAT-OWNSESSION | server | KEY chat session ownership | none (SEC-W11KCSB-1) | journey K2-K4 and `sweep-key-chat` (the drawer's session reads and sends) in ai-disabled: green |
| SWEEP-RERUN-S2 | gate | this checkpoint | none | n/a |

The `bugs` field of every step-2 packet is empty in V1-PLAN-RECUT.json. The bugs above are the ones the two journey
packets name as their expected RED steps; they are owned by later-step packets (MOUNT-QUOTES, CATALOG-1, SWP-INV-MATH,
SWP-BOOKING-SLOTS, SWP-KEY-CHAT-WEB, SWP-STORE-OVERSELL, W11-CASH-READERS-LEDGER, SWP-TEAM-INVITE-SERVER, TODAY-4BLOCK,
QUICK-SALE-WEB). This checkpoint re-checks each in the browser.

## 3. Runs and counts

Live, ai-disabled variant:

| Run | Projects | Passed | Failed | Skipped | Notes |
|---|---|---|---|---|---|
| `release0-live.spec.ts` | phone, desktop | 2 | 0 | 0 | |
| `journeys/harness-self-check.spec.ts` | phone, desktop | 14 | 0 | 0 | |
| `journeys/` (less `@harness`) | phone, desktop | 211 | 6 | 3 | E4 x2, L3 x2 (known red), H1 x2 (known zoned-range server defect, 4.4); skipped: K1 x2 (KEY-off only), L7 desktop (phone-only step) |
| every `sweep-*.spec.ts` (live) | chromium | 139 | 15 | 96 | the 96 skips are the mocked specs, which skip under E2E_LIVE; failures triaged in 4.5 to 4.8 |
| re-run of the five failing sweep specs, with `E2E_DATABASE_URL` set | chromium | 15 | 11 | 0 | both expense specs green once their Postgres re-read pointed at the run's database (4.5) |
| H1 re-run at 04:01 UTC | phone, desktop | 2 | 0 | 0 | 4.4 |

Live, key-disabled variant:

| Run | Projects | Passed | Failed | Skipped | Notes |
|---|---|---|---|---|---|
| `release0-live.spec.ts` | phone, desktop | 2 | 0 | 0 | |
| `journeys/harness-self-check.spec.ts` | phone, desktop | 14 | 0 | 0 | |
| `journeys/` (less `@harness`) | phone, desktop | 206 | 7 | 7 | E4 x2, L3 x2, H1 x2 as above; G4 phone once (cart door not found), green on re-run on both projects; skipped: K2-K4 x2 (KEY-on only), L7 desktop |
| `sweep-key-chat`, `sweep-overlays`, `sweep-shell-remount`, `sweep-shell-bottom-clearance` | chromium | 18 | 0 | 6 | the 6 skips are the KEY-on cases: `sweep-key-chat` x2 and the four `sweep-overlays` cases that open KEY |
| G4 re-run | phone, desktop | 2 | 0 | 0 | |

Mocked (the ci-cd.yml e2e-mocked list, 18 specs, standalone mocked build):

| Run | Passed | Failed | Skipped | Notes |
|---|---|---|---|---|
| the e2e-mocked list | 153 | 0 | 2 | |
| `sweep-undo-toast-signout.spec.ts` (outside CI, ledgered in playwright-spec-exemptions.json) | 4 | 2 | 0 | UTB-01 at 768 and 1440: the Sonner Undo toast covers the header's User menu. Known and ledgered (P287-followup-toast-overlap); not new |

Two mocked attempts before these did not count: a stale live-build web server from this run was still answering on
the port (the standalone server renames its process to `next-server`), so the mocked specs loaded the wrong build's
chunks. It was stopped and the mocked list re-run against the mocked build; only that run is counted.

Journey step state against the committed census (`docs/reconstruction/journeys/JOURNEY-STEP-CENSUS.json`, recorded at `e43c87add`): the census
records E4 and L3 red and every other untagged step green. This sweep agrees on every step once H1 (the known
zoned-range server defect, 4.4) and G4 phone (single flake, green on re-run) are accounted for. No step recorded green there is red here.

## 4. Triage

### 4.1 Bugs named by the step-2 packets: re-checked

| Bug / step | Journey step(s) (ai-disabled; key-disabled) | Sweep spec | Result |
|---|---|---|---|
| BUG-005 product create | B1: pass phone and desktop; pass both | `sweep-product-create` 4/4 | **closed** |
| BUG-003 quote convert | D6: pass; pass | `sweep-quote-to-invoice` 2/2 | **closed** |
| BUG-018 preview total vs saved | E1: pass; pass | `sweep-invoice-amounts` 2/2 | **closed** |
| BUG-122 booking slots | F2: pass; pass | n/a | **closed** |
| BUG-042, two symptoms: (a) the open KEY drawer read `flow/sessions` in a loop; (b) journey A's manual onboarding form (GATE-JOURNEYS-A-F's expected RED) | (a) K4 "one session-list request per open": pass in ai-disabled (KEY UI is on there; skipped under key-disabled, where KEY UI is absent). (b) A3: pass; pass | (a) `sweep-key-chat` 2/2, run in ai-disabled only (it needs KEY UI) | **closed** (both symptoms) |
| BUG-040 KEY Send | K3: pass (ai-disabled; KEY-on only, skipped under key-disabled by design) | `sweep-key-chat` 2/2 | **closed** (the send request; AI is off, so no answer is judged) |
| BUG-017 oversell | G3: pass; pass | n/a | **closed** |
| BUG-022 forecast opens at 0 | H2: pass; pass | `sweep-cash-forecast` 4/4 (BUG-023, BUG-110) | **closed** |
| BUG-016 invite email case | J1: pass; pass | `sweep-team` 2/2 | **closed** |
| I: Today had 27 sections | I1 "exactly 4 blocks, one server read": pass; pass | n/a | **closed** |
| L: no quick-sale route | L1, L2, L4-L6 pass (L7 phone pass); L3 fails | n/a | **closed** for the route; L3 (stock and COGS posting) stays red on QUICK-SALE-WEB, as the census records |
| GATE-HARNESS RED: KEY UI under KEY_DISABLED; covered Create (BUG-004) | `smoke`: pass, both projects, both variants; K1 KEY-off pass | `sweep-overlays` 14/14 (BUG-004, BUG-041) | **closed** |

None is reopened.

### 4.2 Fixed-by-removal bugs (V1-PLAN-RECUT coverage note)

Checked in the browser for a fresh owner at 375x812 and 1440x900 (a throwaway probe, not committed), plus the sweep
specs that assert the removal and a read of the code.

| Bug | Owner packet (status) | Evidence | Result |
|---|---|---|---|
| BUG-062 contact side-panel tabs | SWP-CONTACT-DETAIL (done) | `sweep-contact-detail` 1/1 ("no tab strip") | **absent** |
| BUG-066 calendar "temporal intelligence" panel | SWP-CALENDAR-TRUTH (in progress; fix commit on main) | /app/calendar draws no "temporal intelligence" text or the made-up figures, both widths | **absent** |
| BUG-121 Send Offer, Waitlist tab | SWP-CALENDAR-TRUTH (as above) | /app/bookings: no "Send Offer", no Waitlist tab; `?tab=waitlist` shows no waitlist, both widths | **absent** |
| BUG-072 invented expense figures | EXPENSES-HUB-3 (done) | /app/expenses: no "% of budget", "travel policy", "over policy" or approval chain text, both widths | **absent** |
| BUG-082 empty Next Actions card | SWP-CRM-WEB-POLISH (done) | `sweep-crm-web-polish` 8/8 | **absent** |
| BUG-093 invoice template picker | SWP-INV-FORM-UX (done) | `sweep-invoice-form` 4/4 ("no template picker") | **absent** |
| BUG-057 Purchase Orders tab, create-PO door | W11-WEB-INVENTORY-REFUSALS (done) | /app/inventory: no Purchase Orders tab or text, no create-PO button; the code gates both on `useModuleVisible("procurement")` | **absent** |
| BUG-094 sample invoice for a new business | DEMO-PREVIEW (in progress) | a fresh, onboarded business lists 0 invoices. The FREE-count half (legacy demo rows not counted) was not checked | **absent** for the new-business half; packet not landed |
| BUG-119 KF Store drawer | HARNESS-REMOVAL (in progress) | the "KF Store" button is still in the desktop sidebar (visible at 1440) and the mobile drawer | **still present**: its packet has not landed, so this is not a reopen |

### 4.3 New blockers or majors on a step-2 surface

**None.** Journey H1 does sit on a step-2 surface (`h-money.spec.ts` is a GATE-JOURNEYS-G-L file), but its cause is
the known, owned server defect in 4.4, not a new finding, and not a regression. Every other finding below sits on a
surface no step-2 packet touched. None is a blocker or a major.

### 4.4 H1 (journey H, both projects, both variants): the known zoned-range server defect, already owned

H1 failed with "This month's profit, as the P&L: expected -400, received 100" in the runs that started between
02:43 and 03:50 UTC, and passed on both projects when re-run at 04:01 UTC. This is the defect recorded in
`docs/reconstruction/rnd/RND-REPORTS-ZONED-RANGE.md`: `parseRange` in `reports.controller.ts` reads a date-only
`to` (`2026-12-06`) as 00:00 UTC, so between 00:00 and 04:00 UTC (20:00 to midnight in Trinidad) a payment made
"now" falls after `to` and the ledger read drops the 500 that the Overview correctly counts (100 = 500 - 150 - 250).
The rule is already decided: a date-only range is the business-zone day (BUG-029). The fix is owned by the in-flight
packets V1-FU-REPORTS-ZONED-RANGE-SERVER (server) and V1-FU-E2E-H1-F1-REGRESSION (spec), both in WORK-LEDGER.json,
and docs wave P47 already read CI live run 47589143379 as this defect. Not a regression and not a new finding; this
sweep adds only the local evidence (red before 04:00 UTC, green at 04:01 UTC, same head).

### 4.5 Expense specs: harness configuration, not a product failure

`sweep-expense-bill` and `sweep-expense-detail` re-read Postgres with psql against `E2E_DATABASE_URL`, defaulting to
the runbook's `keyflowos_e2e`. This run's API wrote to its own database, so the first run read the wrong one (bill
row null, 0 postings). With `E2E_DATABASE_URL` set to the run's database both are green (4/4).

### 4.6 `sweep-contact-send-quote`: stale spec after CONTACTS-LIST-FIRST

The 8 next-action cases (375, 768, 1024, 1440) fail waiting for "Follow Up — <name>" / "Send Quote — <name>". The
spec (2026-11-26 00:14) goes to /app/crm/contacts and expects the Action Center's next-action queue; CONTACTS-LIST-FIRST
(D-289, 2026-11-26 05:59) moved the Action Center into the collapsible "Insights and filters" panel. A probe that
opens that panel first passes all 8 cases (the member is not offered Send Quote; the owner's Send Quote opens New
Quote for that customer). The 8 Quick-actions cases pass as written. Product behaviour is correct. FU-S2-01.

### 4.7 `sweep-invoices-list`: two reminder entries on a part-paid row

The BUG-047 step clicks `getByRole("button", { name: "Remind" })`, which now matches two entries on a part-paid
invoice's row menu: "Remind" (WhatsApp with the balance, SWP-INV-LIST) and "Send reminder" (email composer,
`canRemindInvoice`, which includes PARTIALLY_PAID since FU-PENDING-OWED-WEB). The spec's selector predates or ignores
the second entry (it was most likely never re-run against the combined menu). A probe with an exact name passes the whole spec at both widths. FU-S2-02.

### 4.8 `sweep-profile-save` (desktop 1440x900): the app shell's root scrolls

The third save (clearing the team size) fails the "nothing covers Save Business Info" check. Diagnosed in a probe:
the app shell's root (`h-dvh ... overflow-hidden`) has a scrollHeight of 1495 at a 900 px viewport, and centring the
button (`scrollIntoView`) scrolls that root by 379 px as well as the page's own scroller, so the button's centre point
falls on the emptied root. A person cannot wheel-scroll an overflow-hidden root, but the browser scrolls it the same
way when focus moves to a control (keyboard Tab) or for find-in-page. The 375 px case and the first two saves pass.
FU-S2-03.

### 4.9 G4 phone (key-disabled, once)

"the cart opens": the cart button was not found within 20 s once; green on re-run on both projects. Recorded as a
flake, not a finding.

## 5. Follow-ups proposed

| Id | Surface | Severity | Evidence |
|---|---|---|---|
| FU-S2-01 | `apps/web/e2e/sweep-contact-send-quote.spec.ts`, next-action cases (/app/crm/contacts) | minor (test) | 4.6: 8/8 red as written at `55144cfe`; 8/8 green when the spec opens the "Insights and filters" panel first. The spec was never re-run after CONTACTS-LIST-FIRST |
| FU-S2-02 | Invoices list row menu on a PARTIALLY_PAID invoice; `apps/web/e2e/sweep-invoices-list.spec.ts` BUG-047 step | minor (test, plus a UX question) | 4.7: strict-mode violation, "Remind" and "Send reminder" both offered. Decide whether a part-paid row should offer both; then make the selector exact |
| FU-S2-03 | App shell root on Settings > Business profile (/app/profile?tab=identity), 1440x900 | minor (web) | 4.8: root scrollTop 379, scrollHeight 1495 vs clientHeight 900; Save Business Info reported covered after a programmatic scroll. Find what overflows the root and keep the root unscrollable |
| FU-S2-04 | withdrawn | n/a | Withdrawn as a duplicate: H1 is the owned zoned-range defect (4.4), already on V1-FU-REPORTS-ZONED-RANGE-SERVER and V1-FU-E2E-H1-F1-REGRESSION |
| FU-S2-05 | Live browser runbook (LIVE-PROOF-RUNBOOK.md section 3) | nit (process) | 3 and 4.5: the expense sweeps need `E2E_DATABASE_URL` when the run's database is not `keyflowos_e2e`; and the standalone web server shows as `next-server`, so a stop by the wrapper's PID can leave it serving an older build on the port |

Not proposed (already owned): H1 (the zoned-range server defect: RND-REPORTS-ZONED-RANGE.md,
V1-FU-REPORTS-ZONED-RANGE-SERVER and V1-FU-E2E-H1-F1-REGRESSION in WORK-LEDGER.json, live run 47589143379 read by
docs wave P47; rule decided, BUG-029), E4 (VAT number, VAT-BASICS web half), L3 (QUICK-SALE-WEB), BUG-119 (HARNESS-REMOVAL),
BUG-094 FREE-count half (DEMO-PREVIEW), UTB-01 toast overlap (ledgered P287 follow-up).

## 6. What did not run, and why

- **ai-on variant** (journey K-on legs K5-K8, I2b, D1): needs a capped provider key and the staging authority; never
  run off staging. Not run.
- **`@staging` legs** (A2, E8c, E9, F5, G6, H4b, H9b): need provider sandboxes. **`@scheduler` legs** (E14, F8, H7b,
  I3b): need the scheduler run. Skipped by the harness's own grep, as in CI.
- **Live sweep specs under key-disabled**: only the four KEY- and layer-related sweep specs were run there; the other
  live sweep specs ran in ai-disabled only.
- **Specs outside both CI lists** (auth-*, business-genesis-*, calendar-event-drawer, connect-*, event-drawer-*,
  inventory-xlsx-import, key-connect-smoke, live-journey, upload-*): ledgered as stale or out of the gate in
  `scripts/ci/playwright-spec-exemptions.json`; not run. `sweep-undo-toast-signout` (ledgered) was run, see section 3.
- **Server lane of step 2** (SWP-CENSUS-HIDDEN, SWEEP-P0-FOLLOWUP, W1F-KEYCHAT-OWNSESSION): proven by their server
  integration suites at merge; the browser cannot reach the hidden modules' writes. Server suites and
  `proof:release0` were not run by this packet.
- **BUG-094 FREE-count half**: needs a business with legacy demo rows; not set up.
- **The census** (`docs/reconstruction/journeys/JOURNEY-STEP-CENSUS.json`) is not re-recorded from these local runs: it records CI runs, and it is
  outside this packet's write set.
- **Posting the results.** The definition of done says "results posted to #80 with the head SHA". #80 is archived, so
  that post is owed on #273 (D-319), naming main `55144cfe3` and this branch's head. The orchestrator posts it; this
  packet does not.
