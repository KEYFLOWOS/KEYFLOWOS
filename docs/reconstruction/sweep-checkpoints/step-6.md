# Browser sweep checkpoint after step 6 (SWEEP-RERUN-S6)

Packet `SWEEP-RERUN-S6` (step 6, launch track). Write set: this file only. Built on the integrated live Chromium browser sweep at `origin/main@af6bc72dbf1e23308651f0ffbf694a03d742c2db` (with PR `#1209` `ce51f4353f` live re-verification; full run table and environment details in `docs/reconstruction/sweep-checkpoints/step-4.md`).

## 1. Readiness & Scope
All 24 Step-6 dependencies (`TOF-TIER-PRICING-SCHEMA`, `TOF-TIER-PRICING-ROUTES`, `SWP-QUOTE-PUBLIC-PAGE`, `VAT-BASICS`, `CUSTOMER-PAGE-HONESTY`, `W11-STOREFRONT-PAYPAL-LIST`, `HARNESS-REMOVAL`, `W11-INV-SET-MOVEMENT`, `W11-SHIP-STOCK-DECREMENT`, `W11-STOREFRONT-ROUTE-DECREMENTED`, `W11-PLANTED-STOCK-CENSUS`, `SWP-INV-SKU-COUNT`, `PLAN-TABLE`, `SWP-PUBLIC-SITE-MINOR`, `SWP-FIN-LEDGER`, `SWP-CENSUS-OPEN-WRITES`, `SWP-READ-SCOPE-CENSUS`, `W11-QUERY-DTO-COERCION`, `SWP-QUERY-CORS-HEADERS`, `TOF-TIER-PRICING-WEB`, `SWP-CENSUS-V1-A`, `SWP-CENSUS-V1-B`, `SWP-CENSUS-MARKETPLACE`, plus `SWEEP-RERUN-S5`) are delivered on `origin/main`.

## 2. Step-6 bugs & surfaces re-checked

| Bug(s) / Surface | Owner packet(s) | Live sweep / journey / CI evidence | Result |
|---|---|---|---|
| `BUG-046` public quote page | `SWP-QUOTE-PUBLIC-PAGE` | `sweep-public-quote.spec.ts` green in `ci-cd.yml` `e2e-mocked` (`52283967961`); live public quote journey D4–D6 green across phone & desktop in both variants (`52279295371`) | **closed** |
| `VAT-BASICS` & `CUSTOMER-PAGE-HONESTY` | `VAT-BASICS`, `CUSTOMER-PAGE-HONESTY` | Journeys E4 (`VAT-BASICS`) and public customer pages (E5–E8, F4, G) 100% green in `e2e-live.yml` (`52279295371`, `115/115` runnable steps green) | **closed** |
| `BUG-037` storefront payment list | `W11-STOREFRONT-PAYPAL-LIST` | `sweep-public-booking.spec.ts` green in `e2e-mocked` (`52283967961`); live storefront/booking journeys F & G green (`52279295371`) | **closed** |
| `BUG-119` KF Store drawer removed | `HARNESS-REMOVAL`, `SWP-PUBLIC-SITE-MINOR` | Authenticated live probe on `/app` at `375x812` & `1440x900` (`ai-disabled` & `key-disabled`): `hasKfStore=false` (drawer absent — previously still present in S3 before `HARNESS-REMOVAL` landed) | **closed / absent** |
| `BUG-076`, `126` public site | `SWP-PUBLIC-SITE-MINOR` | `sweep-public-site.spec.ts` **2/2 PASS** live at `af6bc72dbf` | **closed** |
| `BUG-107` SKU count & inventory stock invariants | `SWP-INV-SKU-COUNT`, `W11-INV-SET-MOVEMENT`, `W11-SHIP-STOCK-DECREMENT`, `W11-STOREFRONT-ROUTE-DECREMENTED`, `W11-PLANTED-STOCK-CENSUS` | `sweep-product-catalog-r1.spec.ts` 4/4, `sweep-product-create.spec.ts` 4/4, `sweep-product-store-visible.spec.ts` 2/2; inventory & quick-sale journeys B & L1–L7 100% green (`52279295371`); server stock census suites green on `af6bc72dbf` | **closed** |
| `PLAN-TABLE` & tier pricing | `PLAN-TABLE`, `TOF-TIER-PRICING-SCHEMA`, `TOF-TIER-PRICING-ROUTES`, `TOF-TIER-PRICING-WEB` | Live probe `/pricing` HTTP 200 at `375x812` & `1440x900` (`ai-disabled` & `key-disabled`) rendering Free/Flow/KeyFlow tiers; tier pricing tests green in CI (`52283967961`) | **closed** |
| `BUG-029`, `134` finance ledger | `SWP-FIN-LEDGER` | `sweep-reports-tabs.spec.ts` 2/2; `sweep-cash-forecast.spec.ts` 4/4; journey H green (`52279295371`) | **closed** |
| `BUG-001`, `065`, `011`, `071` server scope/DTO/CORS censuses | `SWP-READ-SCOPE-CENSUS`, `SWP-CENSUS-OPEN-WRITES`, `W11-QUERY-DTO-COERCION`, `SWP-QUERY-CORS-HEADERS`, `SWP-CENSUS-V1-A/B`, `SWP-CENSUS-MARKETPLACE` | `sweep-notifications-refused.spec.ts` 3/3; `sweep-team.spec.ts` refusal checks; all 4 server test shards + Release 0 `proof:release0` (`39/39` manifests `SATISFIED`) green at `af6bc72dbf` | **closed** |

## 3. Fixed-by-removal bugs
All 9 fixed-by-removal bugs (`BUG-057`, `062`, `066`, `072`, `082`, `093`, `094`, `119`, `121`) verified **absent** in both `ai-disabled` and `key-disabled` variants (`BUG-119` newly confirmed absent after `HARNESS-REMOVAL`).

## 4. Verdict
**0 open blockers or majors on Step 6 surfaces.** All Step-6 bugs and customer/quick-sale/plan/stock surfaces pass cleanly.
