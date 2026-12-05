# RND-E2E-G9-DESKTOP: "Your page has a preview of /book/<slug>" (journey G9, desktop, ai-disabled)

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Ledger row **V1-SWP-STORE-FRAME-R2** (P0,
journey step G9). Read on 2026-12-05 at `origin/main` `e99062eb0`. Diagnosis plus reproductions on a private local
stack (production standalone build, real API, Postgres and Redis, its own database, dropped afterwards). No production
system was touched and no provider traffic was sent. Probes were throwaway edits to the spec and were never committed.

## Verdict

| Step | Cause | Kind | Confidence |
|---|---|---|---|
| G9 "Your page's preview shows the store" (`g-sell-online.spec.ts:814` on `e99062eb0`; line 811 in the failing runs) | The spec lists Your page's doors right after `settle()`. Its `networkidle` can resolve before the page sends its own reads, while the page is still its skeleton, which has no doors. The only match for `/^launch/i` is then the off-screen KF Store drawer's "Launch & First Revenue", whose trial click fails after 10 s. By the `/^design/i` pass the page has loaded, so the spec clicks **Design**. The Launch tab holds the preview, and the spec never opens it. | Test race (doors listed before the page has loaded) | High: the mechanism is shown in a network trace, the CI failure was reproduced without a probe (2/20) and on demand with a CPU-throttle probe (3/6), and the CI timing matches |

This is not a product defect and not a server problem. The framing headers (SWP-STORE-FRAME, PR #471) are not involved,
because the step fails before it reaches the frame.

## Evidence from CI (workflow `E2E Live (Release 0 journey)`, branch main)

| Run | Head | ai-disabled G9 desktop | ai-disabled G9 phone | key-disabled G9 (both) |
|---|---|---|---|---|
| 47450606132 | `4fb162609` | ✘ 38.3 s | ✓ 11.4 s | ✓ 11.8 s / 13.3 s |
| 47506069894 | `004acce85` | ✘ 36.1 s | ✓ 12.8 s | ✓ |
| 47534053375 | `48a8a84ce` | ✘ 38.5 s | ✓ 12.7 s | ✓ |
| 47532744306 | `8add0b8b5` | ✓ 12.5 s | ✓ 11.5 s | ✓ |
| 47545438292 | `84f235af2` | ✓ 11.2 s | ✓ 12.0 s | ✓ |

All three failures show the same error at the same line:

```
Error: Your page has a preview of /book/<slug>
expect(locator).toBeAttached() failed ... Timeout: 15000ms ... element(s) not found
> 811 |       await expect(preview.first(), `Your page has a preview of /book/${slug}`).toBeAttached();
```

The timing points to the mechanism. A passing run takes about 12 s, with no failed trial click. A failing run takes
about 37 s: the same 12 s, plus one 10 s trial click that failed (the off-screen drawer item), plus the 15 s
`toBeAttached` timeout. A failed trial click on the Launch tab itself cannot cost exactly one 10 s wait and still let a
later door be clicked, unless the tab was not in the list at all. The CI trace artifacts could not be downloaded from
this environment, because the artifact storage host is not allowed. The table above is read from the job logs.

## Mechanism (code)

1. `apps/web/e2e/journeys/journey-helpers.ts:965-968`: `settle()` waits for `networkidle` (no request for 500 ms),
   then waits 1 s.
2. `apps/web/e2e/journeys/g-sell-online.spec.ts:797-812` (base): `goto("/app/store")`, `settle(page, 1_000)`, then
   for each of `/^share/i, /^launch/i, /^design/i, /preview/i`, lists the matching tabs and buttons **once**
   (`door.all()`) and clicks the first one whose trial click succeeds.
3. `apps/web/src/app/app/store/page.tsx:165`: while `useStoreData().loading` is true, the page renders
   `StoreSkeleton`, which has no tabs, no Share button and no Launch tab. `loading` turns false only after both read
   batches have answered (`hooks/use-store-data.ts:365-385`: `fetchStorePrimary` then `fetchStoreSecondary`, in
   order). Those reads start only after the client has hydrated and `initWorkspace` has run (`use-store-data.ts:192-235`).
4. `apps/web/src/app/app/layout.tsx:162` mounts `KeyflowOSStoreDrawer` outside `<main>` (`layout.tsx:89-123`).
   When the drawer is closed it is translated off-screen (`components/keyflowos-store-drawer.tsx:225-226`), but it is
   still "visible" to Playwright. Its "Launch & First Revenue" button (`keyflowos-store-drawer.tsx:68`) matches
   `/^launch/i`. Its trial click fails ("outside of the viewport") after 10 s (FU-L-035).
5. Design mode (`store/components/design-mode.tsx`) has no iframe of `/book/<slug>` and no door named "Preview". Only
   Launch mode has the iframe (`store/components/launch-mode.tsx:156`).

**Network trace (local probe, desktop, CPU under load).** Times are in ms from `goto`:

```
149  < /app/store              (document)
348  goto done                 (load event)
656  networkidle   tabs=0      <- settle() resolves here
696  > GET /identity/me        <- the app's first API read
1498 > GET .../services, staff, products, store/graph   (fetchStorePrimary)
1954 > GET .../storefront, analytics, delivery-config, store/readiness   (fetchStoreSecondary)
2332 < .../store/readiness     -> loading false, tabs drawn
```

The load event fired at 348 ms, and nothing was requested between it and hydration. So `networkidle` resolved at 656 ms,
before the app had sent a single read. When the runner is slow, the page's reads end more than about 1 s after that
point. The doors are then listed while the page is still its skeleton, and steps 2 to 5 follow. Only timing makes the
step pass or fail. Desktop ai-disabled is the configuration that most often loses the race in CI. Desktop draws more of
the shell, and only ai-disabled renders the KEY UI (key-disabled renders none). This last point is inferred, not
measured. The phone run fails the same way under the probe (below).

## Reproduction

All runs were G9 only (`-g G9`), on a local stack built at `e99062eb0`, with API port 3101 and web port 5100.

| Run | Spec | Condition | Result |
|---|---|---|---|
| R0 | base | no load, desktop, 2 workers, `--repeat-each=15` | 15/15 pass |
| R0b | base + logging probe | 3 busy CPU loops, desktop, `--repeat-each=35` in total | 35/35 pass. In 4 runs the probe logged `settled tabs=0` (the skeleton when `settle` returned). Each time the page had loaded about 1 s later, in time for the first listing |
| **R1 (RED, no probe)** | base | 6 busy CPU loops, 4 workers, desktop, `--repeat-each=20` | **2 failed / 18 passed**, each with the CI message at the `toBeAttached` line |
| **R2 (RED, probe)** | base + `Emulation.setCPUThrottlingRate` 6× | desktop + phone, `--repeat-each=3` | **3 failed / 3 passed** (desktop 2, phone 1), each with the CI message |
| G1 (GREEN, probe) | fix + the same throttle probe | desktop + phone, `--repeat-each=5` | 10/10 pass |
| **G2 (GREEN, no probe)** | fix | 6 busy CPU loops, 4 workers, ai-disabled, desktop + phone, `--repeat-each=20` | **40/40 pass** |
| **G3 (GREEN, no probe)** | fix | as G2, key-disabled (API with `KEY_DISABLED=1`), `--repeat-each=10` | **20/20 pass** |

A held API read does not reproduce the failure: `page.route` with a 5 s delay on `store/graph` gave 6/6 passes. A
request that is still pending keeps `networkidle` from resolving, so `settle` waits it out. The race is in the gap
before the reads start, which is why the probe slows the CPU instead of the network.

## Prior art in the repository

- `6ccbbbf60` and `aea4bd48b` (FU-L-035): the trial-click filter that skips the off-screen drawer door. It is needed,
  but it does not help when the drawer door is the only match.
- `055f0fb6d` (this packet's earlier R2 head, also `7c572269d` on `pkt/V1-FU-E2E-H1-F1-REGRESSION`): it wraps the whole
  door search and click in `expect(...).toPass({ timeout: 90_000 })` and repeats it until the iframe is attached. Its
  diagnosis was right. Its fix repeats clicks, so it can click Design, then Share, then Launch, and it allows up to
  90 s. It hides a page that never loads behind retries for longer than a person would wait.
- RND-N-JOURNEYS-RED-18 (G9 rows and section 7, guard 2) recommended scoping G9's door locator to `main`.
- RND-E2E-F7B-G5: the same class of race (the spec acts before the page has settled), fixed with a web-first wait.

## Options

| Option | What | For | Against |
|---|---|---|---|
| **A. Web-first wait for Your page's doors, scoped to `<main>` (recommended)** | Before listing the doors, `await expect(doors(/^(share\|launch\|design)\|preview/i).first()).toBeVisible()`, where `doors` looks for tabs and buttons inside `getByRole("main")`. Keep the trial click. | Waits for the exact state the step needs: the page has loaded and drawn its doors. One click, no retries. Scoping to `main` removes the drawer from the candidates, so a missing tab can no longer cost a 10 s detour. No assertion changes. | Names `main` as the region of the page's own doors. That is true for every `/app/*` page (`layout.tsx:89`). |
| B. Retry the door search (`055f0fb6d`) | `toPass` for 90 s around the search and click | Works | Clicks more than one door, a long timeout, and retries mask a page that never loads |
| C. Make `settle()` wait for app readiness | For example, wait for no skeleton or for `aria-busy` | Fixes the same race in every journey | Changes a helper that every journey uses. It is wider than this packet and needs a readiness marker the app does not have. A candidate follow-up, see Open below |
| D. App: unmount the KF Store drawer, or make it `inert`, while it is closed | Shell change | Removes the off-screen door from every locator | Does not fix the race: the skeleton still has no doors, and Design would still be clicked later. Outside SWP-STORE-FRAME's write set |

## Recommendation and what was built

Option A, spec-only, on `pkt/V1-SWP-STORE-FRAME-R2`. `055f0fb6d` was not cherry-picked, because A supersedes it (see
Prior art). No expected value or assertion changed, there is no fixed wait, and the journey-sleep ratchet's ceilings
are unchanged.

## Guard

- `apps/web/src/__tests__/journey-specs-g-l.test.ts`, "G9 waits until Your page has drawn its doors before choosing
  one, and looks for them in the page's main region". It checks that, inside the step, a web-first `toBeVisible` on
  `doors(...)` comes before the door loop, that the doors are scoped to `getByRole("main")`, that each pass uses them,
  and that the step has no `waitForTimeout`. It fails on the base spec and passes with the fix.
- `scripts/ci/journey-sleep-ratchet.spec.mjs`: passes, with the ceilings unchanged.

## Open

- `settle()`'s `networkidle` can resolve before a client-rendered page sends its first read, so it is not a
  page-loaded signal. Any journey step that lists or counts elements right after `settle()` alone, without a web-first
  wait, has the same race. Candidate follow-up: list those steps (or add a ratchet), or give `settle()` a readiness
  signal (option C).
- Why CI loses the race mostly on desktop ai-disabled is inferred (desktop draws more of the shell, and only ai-disabled
  renders the KEY UI), not measured.
