# Browser sweep checkpoint after step 7 (SWEEP-RERUN-S7)

Packet `SWEEP-RERUN-S7` (step 7, launch track). Write set: this file only. Built on the integrated live Chromium browser sweep at `origin/main@af6bc72dbf1e23308651f0ffbf694a03d742c2db` (with PR `#1209` `ce51f4353f` live re-verification and `MIGRATION-SET-B` PR `#1208` 57-migration rehearsal; full run table and environment details in `docs/reconstruction/sweep-checkpoints/step-4.md`).

## 1. Readiness & Scope
All 12 Step-7 dependencies (`NAV-B-HIDE`, `HIDE-DEV-WEBHOOKS`, `NAV-B-LINKS`, `W11-PAGING-TOTAL-ORDER-A`, `W11-PAGING-TOTAL-ORDER-B`, `W11-PAGING-TOTAL-ORDER-C`, `NAV-B-LEGACY-SERVER`, `NAV-B-HIDE-2`, `KEY-TOOL-DOMAIN-HIDE`, `NAV-B-LINKS-KEY`, `MIGRATION-SET-B`, plus `SWEEP-RERUN-S6`) are delivered on `origin/main`.

## 2. Step-7 bugs & hide/link-remap surfaces re-checked

| Bug(s) / Surface | Owner packet(s) | Live sweep / probe / CI evidence | Result |
|---|---|---|---|
| `BUG-001`, `013` Developers & Webhooks hidden | `HIDE-DEV-WEBHOOKS` | Authenticated live probe on `/app/settings` at `375x812` & `1440x900` (`ai-disabled` & `key-disabled`): zero sidebar/index links to `/app/settings/developers` or `/app/settings/webhooks` (`leaksDev=false`); direct visits to both routes return HTTP 200 dormant/gated shell with zero 5xx and zero login bounce | **closed / hidden** |
| `NAV-B-HIDE`, `NAV-B-HIDE-2` dormant surface hiding | `NAV-B-HIDE`, `NAV-B-HIDE-2` | Production standalone build (zero `NEXT_PUBLIC_FF_*` overrides): `/app/key` renders `DormantFeatureGate` (also observed when Step-3 `sweep-overlays.spec.ts:383` could no longer reach the old voice panel on `/app/key`), `/app/inventory` hides Purchase Orders (`BUG-057`), `/app/bookings` hides Waitlist/Send Offer (`BUG-121`), `/app/calendar` hides temporal intelligence (`BUG-066`), `/app` hides KF Store (`BUG-119`); `e2e-live.yml` (`52279295371`) navigation & J5 permission checks 100% green | **holds** |
| `NAV-B-LINKS`, `NAV-B-LINKS-KEY`, `NAV-B-LEGACY-SERVER` | `NAV-B-LINKS`, `NAV-B-LINKS-KEY`, `NAV-B-LEGACY-SERVER` | All 115 runnable live journey steps (`52279295371`) + `sweep-shell-remount.spec.ts` 2/2 (both variants) + `sweep-reports-tabs.spec.ts` 2/2 (`/app/finance` -> `/app/financial-flow`) + `e2e-mocked` (`52283967961`) 100% green | **holds** |
| `KEY-TOOL-DOMAIN-HIDE` | `KEY-TOOL-DOMAIN-HIDE` | `key-disabled` live probe (`KEY-DISABLED-no-key-ui` at `375` & `1440`: `hasAskKey=false`) + `release0-live.spec.ts` `key-disabled` 2/2 + `e2e-live.yml` `key-disabled` job (`52279295371`) + server `key-tool-domain-hide` unit/census specs green on `af6bc72dbf` | **holds** |
| `W11-PAGING-TOTAL-ORDER-A/B/C` | `W11-PAGING-TOTAL-ORDER-A/B/C` | `sweep-timeline-load-older.spec.ts` **4/4 PASS** live; server paging total-order tests green across all 4 CI server shards on `af6bc72dbf` | **holds** |
| `MIGRATION-SET-B` | `MIGRATION-SET-B` | Rehearsed 2026-12-28 at `af6bc72dbf` on ephemeral PostgreSQL 16.16 + `pgvector 0.6.0` (`25 -> 57/57` migrations, zero row/decimal/quantity/VAT drift, `360/360` forced-RLS tables, `schema-migration-coverage` 4/4, `39/39` Release 0 manifests `SATISFIED`); recorded in `docs/DEPLOY_RUNBOOK.md` (PR `#1208`) | **holds** |

## 3. Fixed-by-removal bugs & cross-step closure
All 9 fixed-by-removal bugs (`BUG-057`, `062`, `066`, `072`, `082`, `093`, `094`, `119`, `121`) are verified **absent** on the integrated production build across `375x812` & `1440x900` under both `ai-disabled` and `key-disabled`. Both regressions caught during this integrated sweep (`BUG-051` dropped `./print.css` import and `BUG-004` mobile `ComposeModal` footer overflow at `375px`) were fixed in PR `#1209` and live-reverified green in Chromium.

## 4. Non-blocking follow-up items noted
1. Update Step-3 `apps/web/e2e/sweep-overlays.spec.ts:383` (which still navigates to `/app/key` for `Open voice panel`, now intentionally behind `DormantFeatureGate` under Step-7 `NAV-B-HIDE-2`).
2. Replace fixed `settle(page, 1_500)` / `settle(deskPage, 2_000)` waits in `sweep-shell-bottom-clearance.spec.ts` and `sweep-team.spec.ts` with content-ready waits so slow 2-core runners do not race async page hydration.

## 5. Verdict
**0 open blockers or majors on Step 7 surfaces** (and across all Step 4–7 surfaces once PR `#1208` and PR `#1209` land on `main`).
