# RND-E2E-F9-PLACE-ORDER-COVERED: "Place Order is covered" on desktop (journey F9)

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Follow-up **FU-E2E-F9-PLACE-ORDER-COVERED**.
Read on 2026-12-05 against `origin/main` `48a8a84ce` (no product or spec change between the failing `8add0b8b5` and it
in `checkout-flow.tsx`, `journey-helpers.ts` or `globals.css`). Line numbers are on that commit. Read-only diagnosis
plus a local reproduction on a private stack (no production, no provider traffic). The live failure is e2e-live run
47532744306 at main `8add0b8b5` (job 145713347534, ai-disabled, desktop).

**Outcome (added in docs wave P45):** the recommended fix was built as V1-FU-E2E-COVER-HELPER-SCROLL and merged in
wave `v1-fu-e2e-cover-helper-scroll`, PR #490, merge `84f235af2` (2026-12-05; reviewed head `31fed3c95`, both lenses
CONFIRMED, RETURN #273 7441251599). The open review notes are follow-up FU-E2E-COVER-SPEC-MARGIN.

## Verdict

**Spec (helper) race, not a product defect. Confidence: high.**
`coveringElement` (apps/web/e2e/journeys/journey-helpers.ts:817) scrolls the button with `scrollIntoView` and sleeps a fixed
150 ms, then reads the box with `boundingBox()`, then hit-tests the box's points with `elementFromPoint` in a *later*
`evaluate`. The app sets `html { scroll-behavior: smooth }` (apps/web/src/app/globals.css:680), so that `scrollIntoView`
is an animated scroll. When the animation is still running at 150 ms (a loaded runner), the box is read mid-scroll and the
hit-test runs further along the scroll, after the button has moved up: the stale points land in the empty 24 px
`space-y-6` gap below the button, i.e. on the button's own ancestor container.

## Evidence

1. **CI failure text.** Job 145713347534: `Place Order is covered by <div "Previous StepInformationSchedule3Payment"
   class="relative max-w-2xl mx-auto px-4"> at (884, 847); ... (790, 847); ... (977, 847)`. The "cover" is
   `div.relative.max-w-2xl.mx-auto.px-4.py-8.space-y-6` (checkout-flow.tsx:595), the checkout's outer column, which is the
   **ancestor** of the Place Order row (checkout-flow.tsx:1481). Its label is just its first 40 chars of textContent
   (Previous Step button + stepper labels). An ancestor cannot paint over its descendant; `elementFromPoint` returning it
   means the sampled point was *outside* the button, in the column's padding/gap.
2. **Geometry.** Desktop viewport 1440x900 (harness-settings.ts JOURNEY_VIEWPORTS). Column 672 px wide centred, px-4:
   Back and Place Order flex-1 with gap-3 put Place Order at x 726..1040, so the 0.2/0.5/0.8 points are x 790/884/977,
   exactly the CI points: the box's x was right, only y was stale.
   Measured locally (probe): payment step `scrollHeight` 1096, max scroll 196; at rest after the scroll Place Order is
   top 761 / bottom 813 (centre 787). The CI box centre 847 (top ~821) is a mid-scroll position: the local sample 61 ms
   into the same scroll read top 820 / bottom 872. At rest, y=847 hits the "Powered by KeyFlowOS" div, not the column; the
   column is hit only while the button bottom is in 823..847 (the 24 px gap), i.e. while the page is still scrolling.
3. **Reproduction of the exact signature.** Running the helper's own steps (smooth `scrollIntoView`, sleep W,
   `boundingBox`, separate `elementFromPoint` evaluate) with W standing in for a slower scroll:
   W=0/20 ms: points below the viewport; **W=40 ms: `relative max-w-2xl mx-auto px-` at (884, 896); (790, 896); (977, 896)**,
   the CI message shape; W>=60 ms: clean. With an instant scroll and the rect + hit-test read in one evaluate after two
   rAFs: 0/20 red.
4. **Not reproducible at 150 ms locally.** F9 unmodified at main, desktop, ai-disabled, `--repeat-each=5`: **5/5 passed**.
   The helper on Place Order 20x from the step's start scroll: 0/20 red, also with CDP CPU throttling x4
   and x10 (the smooth scroll is time-based on the compositor, so main-thread throttling does not stretch it). Locally the
   scroll finishes in ~150-200 ms; the 150 ms sleep sits right on the edge, so a slow CI frame tips it.
5. **History.** Census (docs/reconstruction/journeys/JOURNEY-STEP-CENSUS.json, F9): green on both variants/projects in jobs
   145630515430/631. The four previous completed e2e-live runs (47506069894, 47514074386, 47520506803, 47526571986): F9
   passed phone and desktop in both variants (8/8 desktop). This run: phone passed, key-disabled desktop passed; only
   ai-disabled desktop failed: 1 failure in 10 recent desktop executions, timing-only, not variant-specific.
6. **Product.** No sticky/fixed/z-index/negative margin on the column or stepper (the stepper items' `z-10` is inside a
   `relative` block at the top of the column, ~700 px above the button). The step slide-in (`stepForward` 350 ms
   translateX) is horizontal and already waited out by `measure()`'s stillness poll. At rest every sample point on Place
   Order hits the button itself. A real user can press Place Order.

Not obtained: the run's Playwright trace (artifact 15938478437, 1.1 GB): the artifact download host is not reachable from
the session that did this work.

## Root cause

`coveringElement` assumes `scrollIntoView` finishes within a fixed 150 ms and takes geometry and hit-test in two separate
round trips. With the app's CSS smooth scrolling the scroll is animated, so on a slow runner the box is stale by the time
of the hit-test and the helper reports the button's own container as a cover. The `measure()` stillness poll in F9 does not
help: it runs before the helper's own scroll. Every caller of `coveringElement`/`coveredButtonFindings` (c-customer,
cd-whatsapp-capture, d-quote-deposit, h-money, f-bookings) shares the race whenever the button needs scrolling.

## Recommendation (spec/helper only)

In `coveringElement`, inside a single `target.evaluate`:
1. `el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" })` (explicit behavior overrides the CSS
   smooth default; a user's own scroll is not what the check is about);
2. wait until the rect is still: read `getBoundingClientRect()` each animation frame until two consecutive reads match
   (cap ~2 s), which also covers late layout shifts;
3. hit-test the three points from that same rect in the same task, before returning.
Drop the `waitForTimeout(150)` and the separate `boundingBox()` read (keep a not-rendered assertion on a zero rect).
The semantics "a cover is not given time to leave" are kept: the hit-test still runs at the first still frame.

Optionally (separately) report a hit that is an ancestor of the target as "point outside the button (stale geometry)"
rather than a cover, so a future geometry race reads as such.

As built (PR #490): the helper scrolls instantly, waits for the box to be still for 3 frames (2 s cap), then samples
every frame for at least 150 ms, re-reading the box and hit-testing its current points on each sample, and reports the
union of covers; no `setTimeout`; a hidden page is refused with an error.

## Test that proves it red then green

A non-live Playwright spec on `page.setContent` (no stack needed):
- fixture: `html{scroll-behavior:smooth}`, a 2000 px tall column with padding, a button near the bottom followed by a 24 px
  gap and a footer; `Element.prototype.scrollIntoView` wrapped so that, unless `behavior === "instant"`, it scrolls via
  rAF over 600 ms (a stand-in for a slow runner's smooth scroll, deterministic);
- assert `coveredButtonFindings([{ what: "Place", locator }])` is `[]`;
- a second case with a real `position:fixed` bar over the button asserts the finding *is* reported (the helper must still
  catch real covers).
RED at main: case 1 reports the button's column as a cover (box read at 150 ms of a 600 ms scroll). GREEN with the fix.
Then F9 desktop `--repeat-each=10` on a local stack, and the next e2e-live run green on both variants.
As built: `apps/web/e2e/journey-helpers-covering.spec.ts` (@harness, in the mocked chromium job).

## Guard

The helper spec above runs in CI on every PR; the journey sleep ratchet keeps fixed waits from coming back.

## Local method

A private local stack per `docs/development/agent-memory/LIVE-PROOF-RUNBOOK.md` (a throwaway database, migrated and then
dropped; a Redis index flushed afterwards; API and web built from `48a8a84ce`, ai-disabled; Chrome). The probe was a
temporary test appended to f-bookings.spec.ts and reverted; no tracked file changed. Logs stayed with the session that
ran them and are not in the repository.
