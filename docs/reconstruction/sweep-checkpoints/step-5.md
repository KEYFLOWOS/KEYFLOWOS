# Browser sweep checkpoint after step 5 (SWEEP-RERUN-S5)

Packet `SWEEP-RERUN-S5` (step 5, launch track). Write set: this file only. Built on the integrated live Chromium browser sweep at `origin/main@af6bc72dbf1e23308651f0ffbf694a03d742c2db` (with PR `#1209` `ce51f4353f` live re-verification; full run table and environment details in `docs/reconstruction/sweep-checkpoints/step-4.md`).

## 1. Readiness & Scope
All 23 Step-5 dependencies (`W11-RUNWAY-LEDGER-CASH`, `W11-CASH-READERS-LEDGER`, `W11-RUNWAY-BURN-CURRENCY`, `SWP-FIN-OVERVIEW-TRUTH`, `SWP-FIN-CASH-SOURCES`, `TODAY-AGGREGATE`, `DEMO-PREVIEW`, `CLAIM-LOOP`, `READY-TO-SEND`, `OWNER-ALERTS-SERVER`, `OWNER-ALERTS-WEB`, `TODAY-4BLOCK`, `KEY-PASTE-BOX`, `SWP-CONTACT-DETAIL`, `SWP-CRM-WEB-POLISH`, `SWP-TEAM-WEB`, `SWP-FIN-WEB-CRASHES`, `SWP-UI-COPY`, `SWP-CALENDAR-TRUTH`, `SWP-SHELL-MINOR`, `BIZ-SWITCHER`, `TOF-PAYROLL-DISCARD`, plus `SWEEP-RERUN-S4`) are delivered on `origin/main`.

## 2. Step-5 bugs re-checked

| Bug(s) | Owner packet | Live sweep / journey evidence | Result |
|---|---|---|---|
| `BUG-021`, `112` | `W11-RUNWAY-LEDGER-CASH`, `SWP-FIN-OVERVIEW-TRUTH` | `sweep-cash-forecast.spec.ts` 4/4 (`375`, `1440`); journeys H1–H4 green in `e2e-live.yml` (`52279295371`) | **closed** |
| `BUG-022`, `023`, `110` | `W11-CASH-READERS-LEDGER`, `SWP-FIN-CASH-SOURCES` | `sweep-cash-forecast.spec.ts` 4/4; journeys H green (`52279295371`) | **closed** |
| `BUG-010`, `069`, `074`, `125` | `TODAY-AGGREGATE`, `TODAY-4BLOCK` | Journeys A, D7, E, I (Today 4-block & live aggregates) 100% green across `phone` & `desktop` in both variants (`52279295371`) | **closed** |
| `BUG-094` | `DEMO-PREVIEW` | Live API probe on freshly onboarded businesses (`ai-disabled` & `key-disabled`): `GET /commerce/businesses/:id/invoices` returns `0` invoices (no sample invoice) | **closed / absent** |
| `BUG-068`, `133` | `OWNER-ALERTS-WEB`, `SWP-SHELL-MINOR` | `sweep-owner-alerts.spec.ts` 13/13; `sweep-notifications-refused.spec.ts` 3/3; `sweep-shell-remount.spec.ts` 2/2 (both variants) | **closed** |
| `BUG-038`, `062`, `127`, `128`, `129` | `SWP-CONTACT-DETAIL` | `sweep-contact-detail.spec.ts` 1/1; `sweep-timeline-channels.spec.ts` 4/4; `sweep-timeline-load-older.spec.ts` 4/4; `sweep-invoice-detail.spec.ts` (`FCP-COR-1`) 4/4; journey C green | **closed** |
| `BUG-080`, `082`, `130` | `SWP-CRM-WEB-POLISH` | `sweep-crm-web-polish.spec.ts` 8/8 (`BUG-082` empty Next Actions card absent) | **closed** |
| `BUG-063`, `115`, `116`, `135` | `SWP-TEAM-WEB` | `sweep-team.spec.ts` passed `1440x900` in full sweep & `375x812` in targeted re-verify (`BUG-063` refusal, `BUG-115` role reset, `BUG-116` Invited badge/counts, `BUG-135` toggle copy); journeys J1–J9 100% green (`52279295371`). Note: `sweep-team.spec.ts:65` uses a fixed `settle(deskPage, 2_000)` that can race under 2-core load (test-harness timing note, not a product defect). | **closed** |
| `BUG-039`, `114` | `SWP-FIN-WEB-CRASHES` | `sweep-reports-tabs.spec.ts` 2/2 (`375`, `1440`: rapid Books tab switching never crashes; `/app/finance` -> `/app/financial-flow`) | **closed** |
| `BUG-124` | `SWP-UI-COPY` | `e2e-mocked` (`52283967961`) & live journeys (`52279295371`) green; zero banned copy regressions | **closed** |
| `BUG-066`, `120`, `121` | `SWP-CALENDAR-TRUTH` | Authenticated live probe at `375x812` & `1440x900` (`ai-disabled` & `key-disabled`): `/app/calendar` has no `"temporal intelligence"` (`BUG-066`); `/app/bookings?tab=waitlist` has no `"Send Offer"` or Waitlist tab (`BUG-121`); journey F green | **closed / absent** |

Additional Step-5 non-bug packets verified:
- `CLAIM-LOOP` & `READY-TO-SEND`: journeys E7–E8 & D3–D6 green across both variants (`52279295371`).
- `KEY-PASTE-BOX`: covered by `e2e-mocked` (`52283967961`) and journeys K green (`52279295371`).
- `BIZ-SWITCHER`: multi-business switching & tenant isolation verified in `release0-live.spec.ts` (4/4 across both variants) and journey I/J (`52279295371`).
- `TOF-PAYROLL-DISCARD`: server-side discard verified in CI server test shards (`af6bc72dbf`).

## 3. Fixed-by-removal bugs
All 9 fixed-by-removal bugs (`BUG-057`, `062`, `066`, `072`, `082`, `093`, `094`, `119`, `121`) re-checked and verified **absent** in both `ai-disabled` and `key-disabled` variants (full table in `step-4.md` §4.2).

## 4. Verdict
**0 open blockers or majors on Step 5 surfaces.** Every Step-5 bug is closed (with only a non-blocking test-harness fixed-2s settle note on `sweep-team.spec.ts:65`).
