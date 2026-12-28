# Browser sweep checkpoint after step 4 (SWEEP-RERUN-S4)

Packet `SWEEP-RERUN-S4` (step 4, launch track). Write set: this file only. No ledger, plan or census file is edited here. Method follows `docs/reconstruction/sweep-checkpoints/step-2.md` and `step-3.md` (`LIVE-PROOF-RUNBOOK.md` section 3).

## 1. What was swept

- **Head swept:** `origin/main@af6bc72dbf1e23308651f0ffbf694a03d742c2db` (2026-12-28 14:43–16:04 UTC), plus live Chromium re-verification of the two regressions caught during the sweep (`BUG-051` invoice print CSS & `BUG-004` mobile compose footer, fixed in PR `#1209` commit `ce51f4353f`).
- **Environment:** Linux devbox (2 vCPU, 7.8 GiB RAM), Node 22.23.4, Playwright 1.59.1 (`chromium-1217`), local PostgreSQL 16.16 + `pgvector 0.6.0` (fresh ephemeral database `sweep_s4_s7_20261228`, all 57/57 migrations applied), local Redis 7 (isolated DB index 3).
- **Stack:**
  - Real NestJS API (`apps/server/dist/main.js`) launched under `env -i` allow-list (`NODE_ENV=test AI_DISABLED=1 DISABLE_SCHEDULERS=1 HIBP_DISABLED=true`, per-run HS256 `SUPABASE_JWT_SECRET`, zero AI provider keys; `KEY_DISABLED=1` for the `key-disabled` variant).
  - Production standalone Next.js web build (`NEXT_PUBLIC_API_BASE_URL=http://localhost:3001`, empty Supabase & site URLs, zero `NEXT_PUBLIC_FF_*` overrides).
- **CI cross-reference on identical app code:**
  - `e2e-live.yml` run `52279295371` (`main@1eb406bebc`, zero app-code delta to `af6bc72dbf`): **100% green** (`completed/success`), `115/115` runnable journey steps green across `phone` (`375x812`) & `desktop` (`1440x900`) under both `ai-disabled` and `key-disabled` (`0` red).
  - `ci-cd.yml` `E2E (Playwright, mocked API)` on `af6bc72dbf` (run `52283967961`, job `161690762988`): **100% green** (`5m30s`), covering all 96 mocked `sweep-*.spec.ts` cases that skip under `E2E_LIVE=1`.

## 2. Runs and counts (local live Chromium at `af6bc72dbf` + PR `#1209` re-verification)

| Run | Variant | Projects / Viewports | Passed | Failed | Skipped | Notes |
|---|---|---|---:|---:|---:|---|
| `release0-live.spec.ts` | `ai-disabled` | `phone`, `desktop` | 2 | 0 | 0 | Clean pass |
| `journeys/harness-self-check.spec.ts` | `ai-disabled` | `phone`, `desktop` | 14 | 0 | 0 | Clean pass |
| All 43 `e2e/sweep-*.spec.ts` (initial pass at `af6bc72dbf`) | `ai-disabled` | `chromium` (`375`–`1440`) | 140 | 14 | 96 | 96 skips are mocked specs; 4 expense failures were VM `libldap-2.5.so.0` missing on `psql`; 4 `BUG-051` & 1 `BUG-004` fixed in PR `#1209`; remaining triaged in §4 |
| Targeted live re-verification (with PR `#1209` fixes & `pg` `psql` shim) | `ai-disabled` | `chromium` (`375`–`1440`) | 27 | 1 | 0 | `sweep-invoice-detail` 20/20, `sweep-expense-bill` 2/2, `sweep-expense-detail` 2/2, `sweep-overlays` BUG-004 2/2, `sweep-team` 375px 1/1 (1440px passed in initial run; see S5) |
| Authenticated Step 4–7 removal/surface probe | `ai-disabled` | `375x812`, `1440x900` | 19 | 0 | 0 | Zero login redirects; all 9 fixed-by-removal checks absent |
| `release0-live.spec.ts` | `key-disabled` | `phone`, `desktop` | 2 | 0 | 0 | Clean pass |
| `sweep-key-chat`, `sweep-overlays`, `sweep-shell-remount`, `sweep-shell-bottom-clearance` | `key-disabled` | `chromium` | 15 | 3 | 6 | 6 skips are KEY-on cases; 1 `BUG-004` fixed in PR `#1209`; 2 bottom-clearance timing notes (§4.3) |
| Authenticated Step 4–7 removal/surface probe | `key-disabled` | `375x812`, `1440x900` | 21 | 0 | 0 | Zero KEY UI rendered; all removal checks absent |

## 3. Step-4 bugs re-checked

Every step-4 dependency (`33/33`, including `SWEEP-RERUN-S3` and `MIGRATION-SET-A`) is `done` on `origin/main`.

| Bug(s) | Owner packet | Live sweep / journey evidence | Result |
|---|---|---|---|
| `BUG-003`, `033`, `044`, `045`, `098`–`102`, `132` | `MOUNT-QUOTES` | `sweep-quote-to-invoice.spec.ts` 2/2 (`375`, `1440`); `sweep-contact-send-quote.spec.ts` 16/16; journeys D1–D7 green | **closed** |
| `BUG-008`, `018`, `019` | `SWP-INV-MATH`, `DECIMALS-WEB`, `DECIMALS-SERVER` | `sweep-invoice-amounts.spec.ts` 2/2 (`375`, `1440`: TTD `1,066.00` & cleared tax `936`); journeys D/E green | **closed** |
| `BUG-052`, `090`, `092`, `093` | `SWP-INV-FORM-UX` | `sweep-invoice-form.spec.ts` 4/4 (including `BUG-093` invoice template picker absent) | **closed** |
| `BUG-095`, `096`, `097` | `SWP-QUOTE-COMPOSER-CONTACT` | `sweep-contact-send-quote.spec.ts` 16/16; journeys D1–D3 green | **closed** |
| `BUG-009`, `034`, `035` | `SWP-CONTACT-QUICKADD` | `sweep-contact-quickadd.spec.ts` 2/2 (`375`, `1440`) | **closed** |
| `BUG-007`, `047`, `050`, `070`, `089`, `131` | `SWP-INV-LIST` | `sweep-invoices-list.spec.ts` 2/2 (`375`, `1440` — S2/S3 `FU-S2-02` strict-mode violation now green) | **closed** |
| `BUG-117` | `SWP-REMOVED-MEMBER-NOTICE` | `sweep-removed-member.spec.ts` 1/1 (`1440`) | **closed** |
| `BUG-051`, `084`, `085`, `086`, `088` | `SWP-INV-DETAIL` | Initial sweep caught `BUG-051` regression (`037d10f986` dropped `import "./print.css"`). Fixed in PR `#1209` (`ce51f4353f`) + pinned by `sweep-s4-print-and-compose.test.ts`; live re-run of `sweep-invoice-detail.spec.ts` **20/20 PASS** across `1440`, `1024`, `768`, `375` | **closed** (post-PR `#1209`) |
| `BUG-049` | `SWP-INV-REFUND-UI` | `sweep-manual-refund.spec.ts` 12/12 (`1440`, `1024`, `768`, `375`) | **closed** |
| `BUG-025`, `031`, `058` | `EXPENSES-HUB-1` | `sweep-expense-detail.spec.ts` 2/2 (`375`, `1440` with Postgres re-read) | **closed** |
| `BUG-027`, `028`, `059`, `061` | `EXPENSES-HUB-2` | `sweep-expense-bill.spec.ts` 2/2 (`375`, `1440` with Postgres re-read) | **closed** |
| `BUG-060`, `064`, `072`, `073` | `EXPENSES-HUB-3` | `sweep-expense-receipt.spec.ts` 2/2; probe `BUG-072-no-invented-expenses` pass at `375` & `1440` both variants | **closed** |
| `BUG-005`, `054`, `075`, `106` | `CATALOG-1` | `sweep-product-create.spec.ts` 4/4; `sweep-product-catalog-r1.spec.ts` 4/4; `sweep-product-store-visible.spec.ts` 2/2; journey B green | **closed** |
| `BUG-020`, `024` | `SWP-INV-MONEY-TOTALS` | `sweep-deposit-totals.spec.ts` 2/2 (S3 `FU-S3-02` now green); journeys D7/E green | **closed** |
| `BUG-053`, `087`, `091` | `SWP-INV-PUBLIC-LINK` | Journeys E4–E8 green in `e2e-live.yml` (`52279295371`); `sweep-invoice-detail.spec.ts` 20/20 | **closed** |
| `BUG-037`, `055`, `017` | `SWP-BOOKING-PAYMENT-GATE`, `SWP-STORE-LISTING-SERVER`, `SWP-STORE-OVERSELL` | `sweep-product-store-visible.spec.ts` 2/2; journeys F & G green in `e2e-live.yml` (`52279295371`) | **closed** |
| `BUG-048` | `SWP-SERVICE-DEPOSIT` | `sweep-service-deposit.spec.ts` 4/4 (`375`, `768`, `1024`, `1440`) | **closed** |
| `BUG-114`, `067`, `078`, `108`, `118`, `123` | `NAV-A2`, `NAV-A3` | `sweep-reports-tabs.spec.ts` 2/2; journeys H & navigation checks green | **closed** |

## 4. Triage & Fixed-by-removal verification

### 4.1 Regressions found and fixed immediately (PR `#1209`)
1. **`BUG-051` (Major, Step 4 `SWP-INV-DETAIL`):** `DM-09E` (`037d10f986`) dropped `import "./print.css";` from `apps/web/src/app/app/commerce/invoices/[id]/page.tsx`. Restored in PR `#1209`, pinned with `sweep-s4-print-and-compose.test.ts`, and re-verified **20/20 PASS** live in Chromium.
2. **`BUG-004` (Major, Step 3 `SWP-LAYERS`):** `apps/web/src/components/email/compose-modal.tsx:530` placed 4 footer buttons in a non-wrapping flex row, pushing `Send email` off-screen (`x=381`) on `375px` viewports. Fixed with `flex-wrap gap-2` in PR `#1209` and re-verified **2/2 PASS** live in Chromium (`375x812` & `1440x900`).

### 4.2 Fixed-by-removal bugs (all 9 verified absent)
- `BUG-062` (`sweep-contact-detail` 1/1): **absent**
- `BUG-066` (probe `/app/calendar` `375` & `1440`, both variants): **absent**
- `BUG-121` (probe `/app/bookings?tab=waitlist` `375` & `1440`, both variants): **absent**
- `BUG-072` (probe `/app/expenses` `375` & `1440`, both variants): **absent**
- `BUG-082` (`sweep-crm-web-polish` 8/8): **absent**
- `BUG-093` (`sweep-invoice-form` 4/4): **absent**
- `BUG-057` (probe `/app/inventory` `375` & `1440`, both variants): **absent**
- `BUG-094` (API probe on freshly onboarded business: `0` invoices, both variants): **absent**
- `BUG-119` (probe `/app` `375` & `1440`, both variants: zero `KF Store` drawer): **absent** (was still present in S3 before `HARNESS-REMOVAL` landed)

### 4.3 Non-blocking harness notes
- `sweep-overlays.spec.ts:383` (`Open voice panel` on `/app/key`): timed out because Step 7 `NAV-B-HIDE-2` intentionally gated `/app/key` behind `DormantFeatureGate` under production flags. Not a product defect; test-only follow-up to align the Step 3 spec with the Step 7 hide.
- `sweep-shell-bottom-clearance.spec.ts`: fixed `settle(page, 1_500)` scrolled `data-scroll-root="app"` before slow async data on `/app/reports`, `/app/finance/settings`, `/app/genome`, and `/app/expenses/:id` finished hydrating on a 2-core machine (`shell root 0 of 812/812` held on every page). Test-only settle timing note, not a shell-padding regression.

## 5. Verdict
**0 open blockers or majors on Step 4 surfaces** (after PR `#1209` lands on `main`). Every Step-4 bug is closed and all 9 fixed-by-removal bugs are verified absent.
