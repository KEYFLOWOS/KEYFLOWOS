# Browser sweep checkpoint after step 3 (SWEEP-RERUN-S3)

Packet SWEEP-RERUN-S3 (step 3, lane gate). Write set: this file only. No ledger, plan or census file is edited; findings
that need work are listed under "Follow-ups proposed". The method is the one SWEEP-RERUN-S2 used
(`docs/reconstruction/sweep-checkpoints/step-2.md`).

## 0. Readiness: SWEEP-RERUN-S2 reads todo but is merged

The bundle (`node scripts/agent-memory/bundle.mjs SWEEP-RERUN-S3`, at `36dc23cf7`) says NOT READY because one dependency,
SWEEP-RERUN-S2, reads todo. That reading is a counting gap, not a missing delivery: S2's checkpoint is on main (wave
v1-sweep-rerun-s2, PR #516, merge `36dc23cf7`), but `status.mjs` does not count docs-only commits, which is the open
owner question OQ-ALIAS2-02 (ORCHESTRATOR-STATE section 3, "Done on main but not countable yet"). Every other dependency
reads done. This checkpoint therefore treats S2 as delivered and the packet as ready; nothing here depends on S2 beyond
its method and its follow-up ids FU-S2-01 to FU-S2-05.

## 1. What was swept

- **Head swept:** main `36dc23cf759bb5e9a54d985340585923c21b08f9` (origin/main when the run started, 2026-12-06
  05:30 UTC). Every run below started and ended on that commit (checked before and after each run). Code changed since
  S2's head `55144cfe3`: TOF-TIER-PRICING-WEB only (PR #514); the rest of the delta is docs.
- **Where:** one Linux container, Node 22.23.4, Playwright 1.59.1 with the preinstalled Chromium, local Postgres 16
  (a database made for this run, migrated at the head) and local Redis (its own database index). Real
  `pnpm install --frozen-lockfile --offline` in a fresh worktree; workspace packages, server and web built at the head.
- **How (the e2e-live.yml and ci-cd.yml e2e-mocked paths, run locally, per LIVE-PROOF-RUNBOOK.md section 3):**
  - API: `node dist/main.js` under an `env -i` allow-list, `NODE_ENV=test AI_DISABLED=1 DISABLE_SCHEDULERS=1
    HIBP_DISABLED=true`, a per-run HS256 secret, no provider key of any kind; `KEY_DISABLED=1` for the key-disabled
    variant. No provider traffic; nothing left localhost.
  - Web for the live runs: `next build` with the API base URL pointing at the local API and empty Supabase and site
    URLs (production flags, no `NEXT_PUBLIC_FF_*`), served by the standalone server.
  - Web for the mocked runs: `next build` with `NEXT_PUBLIC_API_BASE_URL=http://api.test.local`, standalone server.
  - FU-S2-05's two caveats were applied: `E2E_DATABASE_URL` pointed at the run's own database for every live run (both
    expense sweeps were green first time), and the standalone server (it shows as `next-server`) was stopped by its own
    process, checked by its working directory, before the mocked build was served on the same port.
- **Machine load:** other jobs ran on the same four-core machine during the runs (load average up to about 25). One of
  them flushed the Redis database index this run used, at about 06:20 to 06:28 UTC, during the ai-disabled sweep run
  (06:13 to 06:35). Section 4.8 shows that no result below depends on it.
- **Not run:** see section 6.

## 2. Step-3 packets and what they name

The bundle lists 35 step-3 dependencies (plus SWEEP-RERUN-S2); all are done on main. The plan's other step-3 packets
(W1F-MEMORY-COPIES, W1F-PERCEPTION-MODULE-SCOPE, W1F-KEY-EVIDENCE-WRITE, BIZ-SETTINGS-ADMIN-DOOR,
FU-DELIVERY-TOKEN-DECRYPT, FU-SEED-SUPERADMIN-PLACEHOLDER, FU-UNIT-MOCK-ISOLATION, FU-FINANCE-SETTINGS-SCOPE) are not
dependencies of this packet and are not claimed here.

Web shell and web packets:

| Packet | Lane | Bugs it names | How this sweep covers it |
|---|---|---|---|
| SWP-LAYERS | web | BUG-004, BUG-041 | `sweep-overlays` 14/14 (ai-disabled), its KEY-off cases under key-disabled; journeys C1, D, F, K2 and `smoke` |
| FAILURE-KIT | web | none (root of 009/031/032/063/064/095/097) | journey J6 ("No access, ask the owner", never zeros), C3 (refusal keeps the form open), `sweep-notifications-refused` 3/3, `sweep-team` 2/2 |
| WA-HELPER | web | none | journeys C-WA1, D-WA1 and the D/E/F WhatsApp steps |
| NAV-A1 | web | none | every journey's navigation; J5 (a staff member's menu shows only the hubs they may open); probe: the three stub routes answer 307 to /app/command-center |
| FIX-CONTACT-PARAMS | web | BUG-038 | journey C4 (every link opens /app/crm/contacts/<id>) |
| MARKETING-REDIRECT-GATE | web | none | probe: /app/marketing lands on /app/communicate/campaigns, which shows "Content is coming soon" (the dormant state), not the marketing UI |
| SWP-PROFILE-TEAMSIZE | both | BUG-006 | `sweep-profile-save` 4/4 |
| BIZ-SETTINGS-WEB | web | BUG-077 | journeys A3 (manual form; currency is TTD/USD only), A4 (the "what you sell" answer is saved) |
| SWP-KEY-CHAT-WEB | web | BUG-040, BUG-042, BUG-043 | journeys K3, K4, A3; `sweep-key-chat` 2/2 |
| SWP-KEY-SHELL-SMOKE | both | none | journeys A9, K1 (key-disabled), K2; `smoke` both variants |
| SWP-BOOKING-SLOTS | web | BUG-122 | journey F2 |

Server packets (their browser reach):

| Packet | Bugs it names | How this sweep covers it |
|---|---|---|
| SWP-TEAM-INVITE-SERVER | BUG-016 | journey J1, J4; `sweep-team` 2/2 |
| SWP-ORDERBY-SINGLE-KEY | BUG-012, BUG-036 | journey C5 (Tasks tab); probe: Settings > KEY loads, its skills read answers 200; the contact tasks read answers 200 |
| SWP-SEC-AUDIT-TRUTH (both) | BUG-065 | probe: Settings > Security (owner and a member without settings access) |
| SWP-COA-UNIQUE-CODE | BUG-111 | probe: Finance settings > Chart of Accounts, the same code twice |
| SWP-CRM-SEARCH | BUG-081, BUG-083 | probe: Customers search box, tag and phone spellings, with a control contact |
| WA-E164-SERVER | none | journeys C2 (stored E.164), C3 (duplicate phone refused); probe: a duplicate in another spelling is refused |
| BIZ-SETTINGS-SERVER, W11-OWNER-HELPER-D11, W11-OWNER-HELPER-REST | none | journeys A4, J1 to J9 (owner-only writes, member refusals) |
| TOF-CONTACT-AUDIT-AWAIT, TOF-WEBSITE-ENRICHMENT | none | journey C writes; enrichment needs outbound traffic and is not driven |
| TOF-GRAPH-SCOPE-ARRAY, W11-OWNER-MAP-UNMAPPED-TOOLS, W11-CORTEX-INSIGHT-QUERIES, W11-CORTEX-SESSION-SNAPSHOT-SCOPE, W11-DISPATCH-REFUSAL-FINAL, W11-KEY-TRANSFER-INTEGER, TOF-FINANCE-CANONICAL-TOOLS, TOF-KEY-SELF-MODEL, TOF-KNOWLEDGE-UPLOAD, KEY-TOOL-ALLOWLIST, KEY-CRONS-FLAGS | none | KEY server chains: reachable in the browser only with AI on (journey K5 to K8), which is not run here (section 6). With AI disabled, K2 to K4 and `sweep-key-chat` drive the drawer's reads and sends only |
| W11-PROVIDER-OUTAGE-503, W11-PROVIDER-OUTAGE-CONNECT | none | need a provider outage; no provider is reached in this run. Not driven |

## 3. Runs and counts

Live, ai-disabled variant:

| Run | Projects | Passed | Failed | Skipped | Notes |
|---|---|---|---|---|---|
| `release0-live.spec.ts` | phone, desktop | 1 | 1 | 0 | desktop: a fixture-id collision between the two projects (4.6); green 2/2 in the key-disabled run on the same build |
| `journeys/harness-self-check.spec.ts` | phone, desktop | 14 | 0 | 0 | |
| `journeys/` (less `@harness`) | phone, desktop | 213 | 4 | 3 | E4 x2, L3 x2 (known red); skipped: K1 x2 (KEY-off only), L7 desktop (phone-only step) |
| every `sweep-*.spec.ts` (live) | chromium | 143 | 11 | 96 | the 96 skips are the mocked specs, which skip under E2E_LIVE; failures triaged in 4.4 and 4.5 |
| re-run of `sweep-deposit-totals` and `sweep-invoices-list`, `--repeat-each 2` | chromium | 4 | 4 | 0 | deposit-totals 4/4 green alone; invoices-list 4/4 red (FU-S2-02) |
| probe (throwaway, not committed): step-3 bugs no committed spec names, 375 and 1440 | chromium | 10 | 0 | 0 | 4.1; 8 passed in the first run; the 2 tag and phone cases failed there on a probe error (they read the wrong response key and had no control contact) and passed when re-run with both fixed |
| probe (throwaway): fixed-by-removal surfaces, phone and desktop | chromium | 2 | 0 | 0 | 4.2 |

A first ai-disabled sweep run was cut off by a tool time limit after 130 of 250 tests; it is not counted. Its
failures (the 8 FU-S2-01 cases and the deposit-totals desktop case) all recur in the counted run.

Live, key-disabled variant:

| Run | Projects | Passed | Failed | Skipped | Notes |
|---|---|---|---|---|---|
| `release0-live.spec.ts` | phone, desktop | 2 | 0 | 0 | |
| `journeys/harness-self-check.spec.ts` | phone, desktop | 14 | 0 | 0 | |
| `journeys/` (less `@harness`) | phone, desktop | 207 | 6 | 7 | E4 x2, L3 x2 as above; D1 phone (owned race, 4.7) and D7 phone (4.5) once, both green on re-run on both projects; skipped: K2 to K4 x2 (KEY-on only), L7 desktop |
| `sweep-key-chat`, `sweep-overlays`, `sweep-shell-remount`, `sweep-shell-bottom-clearance` | chromium | 18 | 0 | 6 | the 6 skips are the KEY-on cases: `sweep-key-chat` x2 and the four `sweep-overlays` cases that open KEY |
| removal probe (throwaway) | chromium | 2 | 0 | 0 | 4.2 |
| D1 and D7 re-run | phone, desktop | 4 | 0 | 0 | |

Mocked (the ci-cd.yml e2e-mocked list, 18 specs, standalone mocked build):

| Run | Passed | Failed | Skipped | Notes |
|---|---|---|---|---|
| the e2e-mocked list | 153 | 0 | 2 | same as S2 |
| `sweep-undo-toast-signout.spec.ts` (outside CI, ledgered in playwright-spec-exemptions.json) | 4 | 2 | 0 | UTB-01 at 768 and 1440: known and ledgered (P287-followup-toast-overlap), as in S2; not new |

Journey step state against the committed census (`docs/reconstruction/journeys/JOURNEY-STEP-CENSUS.json`, recorded at
`e43c87add`, run 47583059387): the census records E4 and L3 red and every other untagged step green. This sweep agrees on
every step: E4 and L3 are red in both variants and on both projects; D1 phone (key-disabled, once) is the owned
D1 phone race (4.7) and D7 phone (once) the load-dependent read of 4.5; both green on re-run. No step recorded green there is red here. H1 is green in both variants, but every
run here started after 04:00 UTC, outside the window in which the known zoned-range server defect shows (S2 4.4), so this
says nothing about that defect.

## 4. Triage

### 4.1 Bugs named by the step-3 packets: re-checked

| Bug | Owner packet | Journey step(s) (ai-disabled; key-disabled) | Sweep spec or probe | Result |
|---|---|---|---|---|
| BUG-016 invite email case | SWP-TEAM-INVITE-SERVER | J1: pass; pass | `sweep-team` 2/2 | **closed** |
| BUG-012 AI skills read | SWP-ORDERBY-SINGLE-KEY | n/a | probe: Settings > KEY loads at 375 and 1440, its skills read answers 200 (ai-disabled; the page is not offered under key-disabled, K1) | **closed** |
| BUG-036 contact tasks read | SWP-ORDERBY-SINGLE-KEY | C5: pass; pass | probe: the contact tasks read answers 200 | **closed** |
| BUG-065 security audit claims MFA | SWP-SEC-AUDIT-TRUTH | n/a | probe: the MFA check is "not tracked" and outside the score; the page says "not tracked" and claims no MFA percentage; a member without settings access is refused (403) and told "No access, ask the owner", at both widths | **closed** |
| BUG-111 duplicate account code | SWP-COA-UNIQUE-CODE | n/a | probe: Finance settings > Chart of Accounts, the second account with the same code is refused (409) with "Account code ... is already used by ... Choose a different code."; one active row holds the code, at both widths | **closed** |
| BUG-081 tag search | SWP-CRM-SEARCH | n/a | probe: "christmas" in the Customers search box finds the contact tagged "Christmas 2026" and hides the untagged control contact, at both widths | **closed** |
| BUG-083 phone spellings | SWP-CRM-SEARCH | C3 (same spelling): pass; pass | probe: "868-xxx-xxxx" finds the contact saved as "+1 868 xxx xxxx" and hides the control; a new contact with that number in the other spelling is refused (409) | **closed** |
| BUG-004 covered primary buttons | SWP-LAYERS | `smoke`, K2, D, F: pass; pass | `sweep-overlays` 14/14 (ai-disabled), 10/10 of its KEY-off cases (key-disabled) | **closed** |
| BUG-041 New > Contact covered | SWP-LAYERS | C1: pass; pass | `sweep-overlays` (New > Contact topmost) | **closed** |
| BUG-038 contact page "Missing id" | FIX-CONTACT-PARAMS | C4: pass; pass | `sweep-invoice-detail` (FCP-COR-1, customer link opens the contact) 4/4 | **closed** |
| BUG-006 profile team size | SWP-PROFILE-TEAMSIZE | n/a | `sweep-profile-save` 4/4 | **closed** |
| BUG-077 currency free text | BIZ-SETTINGS-WEB | A3, A4: pass; pass | n/a | **closed** |
| BUG-040 KEY Send | SWP-KEY-CHAT-WEB | K3: pass (ai-disabled; KEY-on only, skipped under key-disabled by design) | `sweep-key-chat` 2/2 | **closed** (the send request; AI is off, so no answer is judged) |
| BUG-042 sessions read loop / manual form | SWP-KEY-CHAT-WEB | K4 (ai-disabled), A3: pass; A3 pass | `sweep-key-chat` 2/2 | **closed** |
| BUG-043 messages scroll the app root | SWP-KEY-CHAT-WEB | K4 / A3 as above | `sweep-key-chat` ("only the messages scroll") 2/2 | **closed** |
| BUG-122 booking slots | SWP-BOOKING-SLOTS | F2: pass; pass | n/a | **closed** |

Packet claims with no bug id, checked in the browser:

| Claim | Evidence | Result |
|---|---|---|
| MARKETING-REDIRECT-GATE: the gated module never shows under production flags | probe: /app/marketing and /app/communicate/campaigns both show "Content is coming soon", at both widths | **holds** |
| NAV-A1: /app/keyflow-command, /app/control-tower and /app/briefing answer 307 to /app/command-center | probe: 307 with that location, all three | **holds** |
| NAV-A1: the Customers page h1 | the probe reads "Contacts" as the h1 and "Customers" in the menu. That is the owner's ruling D-394 (WORK-LEDGER owner_queue: "h1 stays Contacts, menu says Customers"), which replaced the plan's amendment; release0-live.spec.ts still expects "Contacts" | **as ruled**, not a finding |
| SWP-KEY-SHELL-SMOKE: no KEY UI when the server reports KEY disabled | K1 phone and desktop, `smoke` both projects (key-disabled) | **holds** |
| WA-HELPER: one wa.me builder, the customer's E.164 number | C-WA1, D-WA1 and the D/E/F WhatsApp steps, both variants | **holds** |

None is reopened.

### 4.2 Fixed-by-removal bugs (V1-PLAN-RECUT coverage note)

None of the nine sits on a step-3 packet; they are re-checked as the definition of done asks, with a throwaway probe for
a fresh owner at 375x812 and 1440x900 in both variants, plus the sweep specs that assert the removal.

| Bug | Owner packet | Evidence | Result |
|---|---|---|---|
| BUG-062 contact side-panel tabs | SWP-CONTACT-DETAIL | `sweep-contact-detail` 1/1 | **absent** |
| BUG-066 calendar "temporal intelligence" panel | SWP-CALENDAR-TRUTH | /app/calendar draws no such text, both widths, both variants | **absent** |
| BUG-121 Send Offer, Waitlist tab | SWP-CALENDAR-TRUTH | /app/bookings: no "Send Offer", no Waitlist tab, also with `?tab=waitlist` | **absent** |
| BUG-072 invented expense figures | EXPENSES-HUB-3 | /app/expenses: no "% of budget", "travel policy", "over policy" or "approval chain" | **absent** |
| BUG-082 empty Next Actions card | SWP-CRM-WEB-POLISH | `sweep-crm-web-polish` 8/8 | **absent** |
| BUG-093 invoice template picker | SWP-INV-FORM-UX | `sweep-invoice-form` 4/4 | **absent** |
| BUG-057 Purchase Orders tab, create-PO door | W11-WEB-INVENTORY-REFUSALS | /app/inventory: no Purchase Orders tab, text or create-PO button | **absent** |
| BUG-094 sample invoice for a new business | DEMO-PREVIEW (in progress) | a fresh, onboarded business lists 0 invoices. The FREE-count half was not checked | **absent** for the new-business half; packet not landed |
| BUG-119 KF Store drawer | HARNESS-REMOVAL (in progress) | the "KF Store" button is still in the desktop sidebar at 1440 (not visible at 375) | **still present**: its packet has not landed, so not a reopen (as in S2) |

### 4.3 New blockers or majors on a step-3 surface

**None.** Every step-3 bug is closed in the browser (4.1), and every failure in sections 3 and 4 is either known and
owned, a test-harness issue, or a load flake. The one product-side finding (FU-S3-02) sits on the Sales KPI strip, a
step-4 surface (SWP-INV-MONEY-TOTALS), and is minor.

### 4.4 Findings that repeat S2 (already proposed there)

- `sweep-contact-send-quote`: the 8 next-action cases fail exactly as in S2 4.6 (waiting for "Follow Up — <name>"
  on /app/crm/contacts, where the Action Center now sits in the collapsible "Insights and filters" panel). FU-S2-01.
- `sweep-invoices-list` at 375 and 1440: the strict-mode violation of S2 4.7 ("Remind" and "Send reminder" both
  match). Red in the counted run and in a re-run after the Redis flush (4/4 red). FU-S2-02.
- `sweep-profile-save` desktop: green 4/4 here; FU-S2-03's symptom (the app shell's root scrolls on a programmatic
  scroll) did not reproduce in this run. FU-S2-03 is not withdrawn: S2 diagnosed it in a probe, and this run did not
  re-probe it.
- The expense sweeps: green first time with `E2E_DATABASE_URL` set (FU-S2-05).

### 4.5 Sales (/app/commerce) read before it has loaded: D7 phone and `sweep-deposit-totals` desktop

Two reads of the Sales page failed only under load, and both pass when re-run:

- Journey D7 phone (key-disabled, once): the step read Sales as "REVENUE TTD 0 OWED TTD 0" (expected 400 and 600),
  while Today and Money > Overview on the same tenant read the right figures. D7 waits up to 15 s for "a figure after
  Owed", and the strip's "TTD 0" satisfies that wait.
- `sweep-deposit-totals` desktop, in both full sweep runs: `main`'s text was only the header ("⌘K New ⌘N ... Home
  Sales"); the spec reads it after a fixed `settle(page, 2_000)`. Alone it is green 4/4 (two repeats, both widths).

Cause on the page, by reading the code at the head: `commerce-kpi-strip.tsx` shows figures computed in the browser from
the invoices and quotes it has been given (empty while they load, and counting only PAID invoices as revenue) until its
own server read answers, and keeps those figures if that read fails. So for a moment, or on a failed read, Sales shows
Revenue TTD 0 and Owed TTD 0 for a business that has money owed and received. That is a loading state drawn as zeros,
the shape FAILURE-KIT closed for refusals. The two specs then accept the placeholder: D7's wait is met by a zero, and the
sweep reads after a fixed delay. No owned row covers either half (the settle-readiness work, FU-E2E-SETTLE-READINESS,
covered the journey steps it listed and not D7's Sales read or the sweep specs). FU-S3-02.

### 4.6 `release0-live.spec.ts` desktop (ai-disabled, once): a fixture-id collision

The desktop case failed at its first step: `POST /identity/bootstrap` answered `isNewBusiness: false`. Both projects
loaded the spec in the same millisecond, and the spec's run id is its prefix plus `Date.now()` in base 36 at module load,
with no worker index (the journey harness adds `TEST_WORKER_INDEX`), so the phone and desktop cases minted the same
user ids and the desktop case found the phone case's business. Green 2/2 in the key-disabled run on the same build. A
test-harness flake that a CI run can also hit; no product failure. FU-S3-01.

### 4.7 D1 phone (key-disabled, once): the owned D1 phone race

"New quote" could not be clicked within 20 s ("element is not stable") while the machine's load average was about 25;
green on re-run on both projects. This is the race FU-QES-JOURNEY-D1-PHONE-RACE already owns (WORK-LEDGER.json at
`36dc23cf7`; record `docs/reconstruction/rnd/RND-QES-JOURNEY-D1-PHONE-RACE.md`: the helper reads the panel's New Quote
once on a page still loading and takes a fallback that cannot succeed on the phone). Its fix landed on main after the
head swept (PR #519). Not a new finding.

### 4.8 The Redis flush

Another job flushed this run's Redis database index at about 06:20 to 06:28 UTC, during the ai-disabled sweep run.
The journeys (finished 06:02) and the key-disabled runs (from 06:39) were outside it. Within the sweep run, every
failure is independent of it: the 8 FU-S2-01 cases and the deposit-totals desktop case also failed in the cut-off run
before the flush (06:02 to 06:12); the FU-S2-02 cases failed again in a re-run after it; and deposit-totals is green
alone after it. The API runs with a rate limit far above any spec's use, so a reset counter cannot have turned a
refusal into a pass.

## 5. Follow-ups proposed

| Id | Surface | Severity | Evidence |
|---|---|---|---|
| FU-S3-01 | `apps/web/e2e/release0-live.spec.ts` run id (prefix plus `Date.now()` at module load) | minor (test) | 4.6: phone and desktop minted the same tenant ids in one run at `36dc23cf7`; the desktop case read `isNewBusiness: false`. Add the worker index (as journey-helpers does) or another per-project part |
| FU-S3-02 | Sales KPI strip (`apps/web/src/app/app/commerce/components/commerce-kpi-strip.tsx`, /app/commerce); journey D7's Sales read; `apps/web/e2e/sweep-deposit-totals.spec.ts` | minor (web, plus test) | 4.5: under load Sales showed Revenue TTD 0 and Owed TTD 0 for a business owed 600 with 400 received (D7 phone, key-disabled), and the deposit-totals sweep read `main` before the page drew (desktop, both full runs); both green on re-run. Show a loading state, and a failure state on a failed read, instead of browser-computed zeros; make D7's wait and the sweep read wait for the strip's loaded figures |

Not proposed (already owned or already proposed): E4 (VAT-BASICS web half), L3 (QUICK-SALE-WEB), H1 (not exercised;
V1-FU-REPORTS-ZONED-RANGE-SERVER and V1-FU-E2E-H1-F1-REGRESSION, RND-REPORTS-ZONED-RANGE.md, BUG-029), FU-S2-01,
FU-S2-02, FU-S2-03, FU-S2-05 (step-2.md), the D1 phone race (FU-QES-JOURNEY-D1-PHONE-RACE, fixed by PR #519 after this head), BUG-119 (HARNESS-REMOVAL), BUG-094 FREE-count half (DEMO-PREVIEW), UTB-01 toast
overlap (ledgered P287 follow-up), the NAV-A1 h1 (ruled by D-394).

## 6. What did not run, and why

- **ai-on variant** (journey K-on legs K5 to K8, I2b, D1): needs a capped provider key and the staging authority; never
  run off staging. Not run. This leaves the step-3 KEY server chains (section 2, eleven packets) without browser
  evidence here; they rest on their server integration suites at merge.
- **Provider outages** (W11-PROVIDER-OUTAGE-503, W11-PROVIDER-OUTAGE-CONNECT) and **website enrichment**
  (TOF-WEBSITE-ENRICHMENT): need a provider or outbound traffic. Not driven.
- **`@staging` legs** (A2, E8c, E9, F5, G6, H4b, H9b) and **`@scheduler` legs** (E14, F8, H7b, I3b): skipped by the
  harness's own grep, as in CI.
- **Live sweep specs under key-disabled**: only the four KEY- and layer-related sweep specs ran there.
- **`release0-live.spec.ts` ai-disabled re-run** after the collision (4.6): not re-run in that variant (the live build
  had been replaced by the mocked build); its key-disabled run on the same live build is green 2/2.
- **H1's zoned-range window** (00:00 to 04:00 UTC): every run started after 05:30 UTC.
- **Specs outside both CI lists** (ledgered as stale or out of the gate in `scripts/ci/playwright-spec-exemptions.json`):
  not run, except `sweep-undo-toast-signout` (section 3).
- **Server suites and `proof:release0`**: not run by this packet; the step-3 server packets were proven by their
  integration suites at merge.
- **BUG-094 FREE-count half**: needs a business with legacy demo rows; not set up.
- **The census** is not re-recorded from these local runs: it records CI runs, and it is outside this packet's write set.
- **Posting the results.** The definition of done says "results posted to #80 with the head SHA". #80 is archived, so
  that post is owed on #273 (D-319), naming main `36dc23cf7` and this branch's head. The orchestrator posts it; this
  packet does not.
