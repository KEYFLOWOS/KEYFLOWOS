# RND-SETTINGS-ROOT-SCROLL: the app shell's root scrolls on Settings > Business profile

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Follow-up **FU-S2-03** (minor, web; source:
`docs/reconstruction/sweep-checkpoints/step-2.md` section 4.8 and its section 5 table, SWEEP-RERUN-S2 at `55144cfe3`).
Round 1 read and measured `origin/main` `36dc23cf7` (PR #516). Round 2 (section 9) answers the two reviews of
`c57e58c73` (correctness CHANGES_REQUESTED, one blocker and six minors; security CONFIRMED, five minors) and measured
again on a stack built at `origin/main` `9542caf67` (PR #518). Between those two commits no file cited below changed
(`git diff --stat 36dc23cf7 9542caf67` over `layout.tsx`, `app/app/profile/`, `accordion-section.tsx` and `e2e/` is
empty), so line numbers are valid on both. `layout.tsx` below is `apps/web/src/app/app/layout.tsx`,
`my-business-section.tsx` is `apps/web/src/app/app/profile/components/my-business-section.tsx`, and
`accordion-section.tsx` is `apps/web/src/app/app/store/components/accordion-section.tsx`.

Measured, not only read: a local stack (API and standalone web build, a private database and Redis index,
`AI_DISABLED=1`, no provider key, nothing off localhost) driven by Playwright probes in the journey harness
(`E2E_LIVE=1`, a fresh tenant per test, Playwright 1.59.1, Chromium). In round 1 the stack was served from a build made
elsewhere at `36dc23cf7`; in round 2 it was built from scratch in a dedicated worktree at `9542caf67`. The probes were
scratch files outside the repository. They were removed once the record was final (round 3), and the record cites no
probe path. The census method is described in full in 1.1 and 1.6, so the packet rebuilds it for its proof step
(section 5.2). No product or spec file was changed. Section 8 lists what was only read.

## 0. Verdict

**A product defect in the app shell. Separately, a spec race makes the sweep's "covered" finding intermittent. The race
is the spec's own accordion click, not a product redraw. Confidence: high for both mechanisms (measured at both
widths and named by element).**

1. **Shell (product).** The Business profile form holds an always-present, empty live region styled `sr-only`
   (`position: absolute`). No ancestor between it and the shell is positioned. So its containing block is the shell's
   `flex h-full relative` box (`layout.tsx:72`), **outside** the page's scroll root (`data-scroll-root="app"`,
   `layout.tsx:120`), and the scroll root does not clip it. The region therefore grows the scrollable area of the
   shell root (`h-dvh ... overflow-hidden relative`, `layout.tsx:64`). That root is a scroll container:
   `overflow: hidden` stops the wheel and the scrollbar, not programmatic scrolling. Any `scrollIntoView` with
   `block: "center"` scrolls the root as well, and the whole shell slides up. That includes the app's own scroll
   to its refusal message on this form, measured in isolation in section 1.2.
2. **Spec race.** `sweep-profile-save.spec.ts` opens "Team & Scale" and treats it as open as soon as its select has a
   box. The accordion mounts its panel at height 0 and animates it to full height (`accordion-section.tsx:84-91`,
   framer-motion, 0.2 s). Under load, the animation can run after the covered check has centred Save, which pushes
   Save down by up to 175 px (measured; the element is named in section 1.4). On main, the shell root has already
   scrolled by 379 px. Save pushed below y = 521 then lands on the bare root, which is the sweep's finding. No
   product redraw was observed (section 1.4).

## 1. Evidence

### 1.1 The overflow, measured

Probe: open `/app/profile?tab=identity`, press the "Business profile" mode button, then read the shell root (the
grandparent of `[data-scroll-root="app"]`'s `main`). Census: every absolutely positioned element inside the scroll
root whose containing block lies outside it. The containing block is found by walking up to the nearest ancestor
that is positioned or has a transform, filter, perspective or containment, so HTML and SVG elements are both covered.

| Width | Before the Business mode | Business mode: root scrollHeight / clientHeight | The element that escapes |
|---|---|---|---|
| 1440x900 | 900 / 900 | **1495 / 900** (the checkpoint's figure; same in round 2) | the empty `<p role="status" class="sr-only">`, bottom at 1495, containing block `div.flex.h-full.relative` |
| 375x812 | 812 / 812 | **1705 / 812** | the same `<p>` |

The `<p>` is `loadStatus` in `BusinessSetupSettings` (`my-business-section.tsx:312-327`). Its comment reads: "One
live region, on the page from the first render and empty until there is a failure to say". It is `sr-only` unless the
load failed, and is rendered first in `<div className="space-y-4 p-1" aria-busy={loading}>` (`:342-343`), inside the
"What you sell & Advanced CRM" accordion (`:700-707`). Once the page is still, none of its ancestors up to the scroll
root is positioned. The scroll root has no `position` (`layout.tsx:120`), and `PageTransition`'s wrapper is only
`min-h-full` (`apps/web/src/components/transitions/page-transition.tsx:32`). For the few frames of the identity tab's
entrance, its `motion.div` (`identity-tab.tsx:298`, `initial={{ y: 8 }}`) carries a transform and is the containing
block. All figures here were read after that animation.

### 1.2 What scrolls the root, measured

| Action (Business mode, a change typed so Save is enabled) | 1440x900 | 375x812 |
|---|---|---|
| `scrollIntoView({ block: "center", behavior: "instant" })` on Save Business Info, as `coveringElement` does (`apps/web/e2e/journeys/journey-helpers.ts:863`) | root scrollTop **379** | root scrollTop **247** |
| `focus()` on Save Business Info (the keyboard path) | root 0 (only the scroll root moved) | 0 |
| **A refused save reached by a plain click (round 2, isolates the app's own scroll).** A STAFF member (D-11). Save is brought to mid-screen by scrolling the page scroller alone, with the shell root checked at 0. A `scroll` listener on the shell root records its largest `scrollTop`. Save is pressed with a mouse click at its centre (no Playwright scroll). The read is taken after the `role="alert"` refusal's box has been still for 10 frames | root scrollTop 0 before the click; **largest after: 332**; header top **-332** | 0 before; **largest after: 168**; header top **-168** |

The refusal row is the app's own `refusalRef.current?.scrollIntoView({ block: "center", behavior: "smooth" })`
(`my-business-section.tsx:461-463`), with no test helper scrolling first. A person meets the same thing: a member
whose save is refused sees the header and sidebar slide off the top of the screen and a bare band at the bottom (on the
desktop, the lowest 332 px hit-test to the shell root). It stays until a reload, because the wheel cannot scroll an
`overflow: hidden` box back. The checkpoint's "keyboard Tab" claim did **not** reproduce: `focus()` scrolls only the
nearest scroller. Find-in-page and fragment navigation were not measured.

### 1.3 How the sweep's red arises (measured)

`sweep-profile-save.spec.ts` presses Save through `coveredButtonFindings` (`:89-96`). That helper centres the button
with `scrollIntoView`, waits until the box is still for three frames, and hit-tests three points over 150 ms
(`journey-helpers.ts:858-930`). The spec's owner case, desktop width, `--repeat-each 8`, 4 workers:

| Batch | Result | The finding |
|---|---|---|
| round 1, main, twice | 1 failed / 7 passed, then 8/8 | step "clearing the team size clears it": `covered by <div class="h-dvh ... overflow-hidden"> at (1033, 591)` |
| round 2, main, instrumented (section 1.4) | **1 failed** / 7 passed | the same step and cover, at (1033, 625) |

With the root scrolled by 379, the shell ends at y = 900 - 379 = 521. Save, centred near y = 450 and then pushed down
175 px by the accordion (1.4), sits at about 625 and hits the root.

### 1.4 What moves Save: the Team & Scale panel's opening animation (measured, round 2)

Instrument: from the moment `openBusinessProfile` returns, a per-frame logger records Save's position inside the page
content (independent of scrolling). On every shift it records the deepest earlier elements whose height changed, plus
every node added to or removed from the scroll root. 24 owner-case runs (three batches of 8) gave 57, 56 and 56 save
logs.

| Observation | Count |
|---|---|
| saves where Save moved after the check had centred it, main, no wait | 6 of 57 (batch 1), 5 of 56 (with option B injected) |
| the element whose height changed in such shifts | the Team & Scale panel or its contents. In most shifts the logged element is the panel itself; in one shift with B injected (+92 px) the probe listed only the Team Size label (+4) and a chevron path, because its "deepest changed" filter drops the ancestors of changed nodes. That label sits inside the panel, and the rest of the shift equals the panel's growth, so the panel is inferred there rather than read. The panel: `div.rounded-xl.overflow-hidden` "Team & Scale ..." and its animated `div.overflow-hidden` ("0/1 complete Powers staffing ..."), growing in steps (+68, +73, +34 in the red run; +98, +77 in others) to **+175** in total, with its chevron rotating at the same frames |
| the form or a section removed and drawn again (a remount) before the check | **0** in all three batches: no removal of the form, of a section or of Save before centring; Save's node is replaced only after a save answers, when its label goes "Saving..." and back |
| other shifts | the page's "Business info updated" banner disappearing after its 4 s timer (`apps/web/src/app/app/profile/page.tsx:150`) moves Save **up** 58 px; the "Loading these settings..." line ending moves it up 5 to 9 px |

Why: `teamSizeSelect` (`sweep-profile-save.spec.ts:72-79`) clicks "Team & Scale" when the select is not visible, then
waits for `expect(select).toBeVisible()`. The accordion mounts its panel inside `AnimatePresence`, with
`initial={{ height: 0, opacity: 0 }}` and `animate={{ height: "auto", opacity: 1 }}` (`accordion-section.tsx:84-91`).
The select has a box of its own while its wrapper is still 0 px tall (its `overflow-hidden` clips the paint, not the
box), so Playwright calls it visible straight away. The spec selects the option and saves, and the covered check
centres Save. Under load the 0.2 s height animation can then still be running, or not yet started, and Save moves down
by up to the panel's height.

The "drawn again (closed)" in the spec's own comment (`:68-71`) was not seen in 48 openings. The mechanism above
accounts for what the comment describes: a click that lands while the panel is mid-animation. **No product finding
is raised for the accordion.** Mounting a panel and then animating its height is ordinary disclosure behaviour; the
spec reads it too early.

Round 1 also reported, once, Save at y = 967 with option B injected (a shift of about 500 px). Round 2 did not
reproduce it: the largest shift in 24 runs was 175 px. That figure stays **unexplained** (section 8).

### 1.5 Fix candidates, injected and measured (no product file changed)

Each candidate was injected into the built page as a stylesheet.

| Candidate | Business mode: root scrollHeight | Save centred: root scrollTop | Refused save (round 1 probe, after the helper) | Spec owner case x8, 4 workers |
|---|---|---|---|---|
| main | 1495 / 1705 | 379 / 247 | 332 / 168 | 1 red in 8 (twice in three batches) |
| B: `[data-scroll-root="app"] { position: relative }` | **900 / 812** | 0 / 0 | 0 / 0, header at 0 | round 1: 1 red (y = 967, 1.4); round 2: 8/8 |
| C: shell root `overflow: clip` | 1495 / 1705 (the overflow remains, but the box is no longer a scroll container) | 0 / 0 | 0 / 0, header at 0 | round 1: 8/8 |
| the spec wait of section 5 step 3, on main | n/a | n/a | n/a | **8/8**, and 0 of 56 saves with Save moving after centring |
| the spec wait plus B | 900 / 812 | 0 / 0 | n/a | **8/8**, 0 of 56 saves moving down after centring (one moved up 58 px: the banner timer) |

### 1.6 Other screens (measured census, round 2)

Probe: a fresh tenant (one business, no records), closed states, at 1440x900 and 375x812. Each route was waited on
until `[data-scroll-root="app"]` exists, then for the network to be quiet plus 2 s. There are **24 routes**:

`/app`, `/app/settings`, `/app/settings/profile`, `/app/settings/team`, `/app/crm/contacts`, `/app/commerce`,
`/app/commerce?tab=pipeline&view=quotes`, `/app/bookings`, `/app/bookings?tab=catalog`, `/app/money`,
`/app/money/expenses`, `/app/finance/settings`, `/app/reports`, `/app/genome`, `/app/store`, `/app/inventory`,
`/app/calendar`, `/app/notifications`, `/app/whatsapp`, `/app/inbox`, `/app/payments`, `/app/profile?tab=identity`,
`/app/profile?tab=account`, `/app/profile?tab=preferences`.

The 25th state is the Business mode of `/app/profile?tab=identity`. That makes 50 measurements, all with a scroll
root. (Round 1 said "22 routes" while naming 24; it also read SVGs through `offsetParent`, which SVG lacks. Both are
corrected here.) The shell root overflowed **only** in Business mode. Elements whose containing block is outside
the scroll root:

| State | Element | Effect today |
|---|---|---|
| Profile, Business mode | the empty `role="status"` `<p class="sr-only">` (`my-business-section.tsx:312-327`) | overflows the root (above) |
| `/app/money/expenses` | `<input type="file" class="sr-only" aria-label="Upload receipt">` (`apps/web/src/app/app/expenses/page.tsx:630-638`), bottom at 290 (1440) / 365 (375) | latent: above the fold for a fresh tenant |

No SVG and no other HTML element escaped. So the cause is a class of defect: an absolutely positioned element in page
content with no positioned ancestor inside the scroll root. The census found one live instance and one latent one.
Not walked: open popovers, menus and inline messages; tenants with data; dialogs. A static survey finds **60**
inline (non-portaled) absolutely positioned dropdown-style elements in **44** files under `app/app` and `components`
(`absolute` with `top-full`, `bottom-full`, `mt-1` or `mt-2`). Each would be visibly misplaced today if it had no
positioned ancestor, so they most likely all have one. That is unproven, and section 5.2 makes it a proof step.

## 2. Root cause

The shell makes its root `overflow: hidden` to stop it scrolling, and puts the page in an inner scroller. That inner
scroller is not a containing block (`position: static`). So absolutely positioned page content, including every
`sr-only` element without a positioned parent, is laid out against the shell and can grow the shell root's
scrollable area. `overflow: hidden` still allows programmatic scrolling, so `scrollIntoView({ block: "center" })`
moves the shell.

Process:
- The shell contract ("the root never scrolls; pages scroll in `data-scroll-root`") is neither written down nor
  pinned. FU-SHELL-BOTTOM-PADDING pinned the scroll root's padding and the layer table pinned z-index, but nothing
  measures the shell root's scroll.
- The sweep spec that passed over this page checks only that its own alert is in the viewport, not that the shell
  stayed put.
- The spec race comes from a visibility check standing in for "the panel has opened".

## 3. Prior art

### 3.1 Inside the repo

- **The scroll root contract, partly pinned:** FU-SHELL-BOTTOM-PADDING.
  - `apps/web/src/components/transitions/__tests__/shell-bottom-clearance.test.tsx` holds SBP-01 (the `min-h-full`
    page wrapper) and SBP-02 (reads `layout.tsx`'s scroll-root classes from source).
  - The live sweep `apps/web/e2e/sweep-shell-bottom-clearance.spec.ts` scrolls `[data-scroll-root="app"]` to its end on
    **12 pages**: the 10 in `PAGES` (`:47`) plus a seeded contact timeline and expense detail (`:145`). It runs **at
    375x812 only** and visits no Business mode of the profile. It is in the `e2e-mocked` job's list in
    `.github/workflows/ci-cd.yml` (`:663`), where it skips without `E2E_LIVE`.
  - Its `@harness` block (`:186-222`) already builds synthetic scroll roots with `setContent`.
- **Code that already assumes the root does not scroll:** `apps/web/src/lib/use-return-navigation.ts:20`,
  `sweep-push-optin.spec.ts:145-151`, and the KEY chat fix (`components/key/chat/key-chat-messages.tsx:37`, BUG-043:
  "scrollIntoView also scrolls every scrollable ancestor"). BUG-043 is this same mechanism, fixed locally in one
  component.
- **Covering checks:** `coveringElement` / `coveredButtonFindings` (`journey-helpers.ts:858-962`), hardened by
  V1-FU-E2E-COVER-HELPER-SCROLL (PR #490) and FU-E2E-COVER-SPEC-MARGIN, with their `@harness` spec
  `apps/web/e2e/journey-helpers-covering.spec.ts` (in the mocked CI list). They report the cover correctly. Their
  documented limit, "a cover it reaches only after the 150 ms window can be missed", is the other side of 1.4: a box
  that starts moving after the still window.
- **Waiting for a sheet to stop moving:** `untilStill` (`journey-helpers.ts:940`; used by
  `sweep-public-booking.spec.ts:123`) polls `getAnimations()`. Framer-motion animates height to `auto` with its own
  frame loop, so `getAnimations()` cannot be relied on here. The wait in section 5 reads the result (the wrapper's
  height) instead.
- **Readiness waits (FU-E2E-SETTLE-READINESS):** `expectTodayLoaded` and its siblings (`journey-helpers.ts:971-`) are
  web-first and conjunctive, catch nothing, and pass neither on the loading state nor on an error state. The wait in
  section 5 follows that shape.
- **The status region's own tests:** `apps/web/src/app/app/profile/components/__tests__/my-business-settings.test.tsx`,
  in particular COR4-3, "the failure is said in a region that was already on the page, so it is announced". These
  must stay green: options B and C change neither the region's markup nor its classes.
- **Layers:** SWP-LAYERS (`overlay-stacking.test.tsx`) and V1-FU-OVERLAY-LAYER-TABLE (PR #469) own z-index only. This
  gap is geometry. B adds `position: relative` with no z-index, so no stacking context is created and the header's
  `relative z-[var(--kf-z-header)]` menus stay above page content (both reviews checked this).
- **Ownership:** no row in `docs/reconstruction/WORK-LEDGER.json`, `V1-PLAN-RECUT.json` or `BUILD-MAP-001.md` names
  FU-S2-03, the shell root's scroll or `sr-only` overflow (searched 2026-12-06). The nearest rows (FU-SHELL-BOTTOM-PADDING,
  V1-FU-OVERLAY-LAYER-TABLE, V1-FU-E2E-COVER-HELPER-SCROLL) do not own it. **Nothing to merge into: a new row is
  needed.**
- `sweep-profile-save.spec.ts` is exempt from CI as a live sweep (`scripts/ci/playwright-spec-exemptions.json:215`).

### 3.2 Outside the repo (cited from knowledge, not fetched in this session)

- CSS Overflow Module Level 3, `overflow: hidden` vs `clip`
  (https://www.w3.org/TR/css-overflow-3/#valdef-overflow-hidden): a `hidden` box is still a scroll container and can
  be scrolled programmatically; `clip` forbids all scrolling. MDN `overflow`
  (https://developer.mozilla.org/en-US/docs/Web/CSS/overflow): `clip` is supported in Chrome 90+, Firefox 81+ and
  Safari 16+. Older engines ignore it, so `hidden` must stay as the fallback.
- CSS 2.1 sections 10.1 and 11.1.1, and MDN "Layout and the containing block"
  (https://developer.mozilla.org/en-US/docs/Web/CSS/Containing_block): an absolutely positioned box is placed against
  its nearest positioned ancestor. Overflow clips descendants "except those whose containing block is the viewport or
  an ancestor of the element".
- Tailwind CSS `sr-only` (https://tailwindcss.com/docs/screen-readers): `position: absolute; width: 1px; height: 1px;
  ...`. Tailwind 3.4 (the repo's `^3.4.13`) ships `overflow-clip` and the `supports-[...]` variant.
- CSSOM View `scrollIntoView` (https://drafts.csswg.org/cssom-view/#dom-element-scrollintoview): it scrolls every
  scrolling box ancestor.
- WCAG 2.2 SC 4.1.3 Status Messages (https://www.w3.org/TR/WCAG22/#status-messages). The `role="status"` region is
  how this form meets it. Overflow clipping (`hidden` or `clip`) does not remove an element from the accessibility
  tree; only `display: none`, `visibility: hidden`, `hidden` and `aria-hidden` do. So B and C keep the region
  announced. (Round 1 cited SC 2.4.11 Focus Not Obscured; that criterion concerns a focused control hidden by other
  content, not a sliding shell, so the citation is withdrawn.)
- Playwright actionability and visibility (https://playwright.dev/docs/actionability): "visible" means a non-empty
  bounding box without `visibility: hidden`. An element clipped by a 0 px-tall `overflow: hidden` ancestor still
  counts as visible, which is why `toBeVisible` passes before the panel has opened (1.4).

## 4. Options

| Option | What | Cost / risk | Verdict |
|---|---|---|---|
| A. Local | `relative` on `BusinessSetupSettings`'s wrapper (`:342`) and on the expenses upload label | Fixes the two census rows only. The next `sr-only` under a static parent brings it back. Not a general capability (D-388, as the README frames it). | Rejected as the fix. |
| B. Contain page content in the scroll root | `relative` on the scroll root (`layout.tsx:120`) | One class. Measured: root scrollHeight back to the viewport, no root scroll (1.5). No stacking context. It moves every page element whose containing block was the shell; the census found two, both `sr-only` with no offsets. Open states were not walked (1.6), so the census is a proof step (5.2). | **Chosen, with C.** |
| C. Make the root unscrollable | shell root `overflow-hidden supports-[overflow:clip]:overflow-clip` (`layout.tsx:64`) | One class. Measured: the root never scrolls (1.5). Also covers overflow from outside the page. `hidden` stays for engines without `clip`. | **Chosen, with B.** |
| D. Avoid `block: "center"` | change `my-business-section.tsx:462` and `coveringElement` | Treats the symptom. Other programmatic scrolls (fragments, find-in-page) remain. | Rejected. |
| E. Spec: wait for the settings block to load | round 1's step 3 | Wrong mover: the settings block keeps its structure while loading (1.4, correctness B1). | Withdrawn. |
| F. Spec: wait for Team & Scale to finish opening | section 5 step 3 | Measured: 0 of 56 saves moving down after centring (1.5). | **Chosen** for the spec half. |

## 5. Recommendation

### 5.1 The packet

Packet **V1-FU-WEB-SHELL-ROOT-SCROLL** (lane web, size **S**). It folds in FU-S2-03 and has three parts: two shell
classes; the spec wait; and the guards, which are two source pins, one CI behaviour case and three live assertions.
The spec half stays in the same packet because the mover is the spec's own click, not product behaviour (1.4). If the
packet's runs show a remount after all, that becomes its own follow-up and does not grow this packet.

**Stop condition for every GREEN run of the packet.** Any covered finding, or any shift of Save larger than the
Team & Scale panel's own height (about 175 px at 1440x900), is a stop-and-report: record it in the RETURN and do
not retry or wait it away. Round 1's single unexplained shift of about 500 px (1.4) is the case this condition exists
for.

1. `layout.tsx:120`: the scroll root gains `relative` (option B).
2. `layout.tsx:64`: the shell root gains `supports-[overflow:clip]:overflow-clip`, keeping `overflow-hidden` (option C).
   A comment on both lines states the contract: the shell root never scrolls, and the page scrolls in
   `data-scroll-root`, which is also the containing block for page content.
3. `sweep-profile-save.spec.ts`, `teamSizeSelect` (`:72-79`): after the select is visible, wait until Team & Scale has
   **finished opening**. The exact condition, polled with `expect.poll` and caught nowhere: the region
   `getByRole("region", { name: /team & scale/i })` exists, its parent (the animated wrapper) is exactly as tall as the
   region (`Math.round` of both `getBoundingClientRect().height`), and the parent's computed `opacity` is `"1"`. This
   is false at the start of the animation (wrapper 0 px), false part way, and true only when the panel is fully open.
   Measured: 8/8 with 0 saves moving after centring (1.5). No settle, sleep or timeout override.
   - Round 1's wait on "What you sell & Advanced CRM" is **withdrawn** (it was the wrong mover). The block's state was
     measured for the STAFF member the refusal case signs in as: `aria-busy="false"`, the status region empty and
     `sr-only`, no "Try again". So its read answers for staff too. If a later packet waits on that block, the wait
     must be conjunctive (`aria-busy="false"` **and** the region empty **and** no "Try again"), because the failed
     branch has no `aria-busy` at all.
4. `sweep-profile-save.spec.ts`, new assertions, at both widths (the spec already runs 1440x900 and 375x812):
   - **owner case:** once in Business mode, the shell root's `scrollHeight` equals its `clientHeight`. RED on main:
     1495 vs 900, 1705 vs 812.
   - **refused save, isolating the app's own scroll:**
     - **Order:** the refusal witness runs **first** on a freshly opened page, before anything calls the covered
       check. Alternatively it runs after a reload (a new `page.goto`). On main, the covered-check helper alone
       scrolls the root by 379. Running the witness first means its pre-click assertion (root at 0) can only be
       broken by something before the click, and the post-click maximum can only be the app's own refusal scroll.
       The case's existing covered check and its other assertions follow the witness, on a second save attempt or
       after a reload.
     - **Preconditions, asserted before acting** (so the check cannot pass vacuously):
       - the element the listener is installed on is the shell root itself: the scroll root's ancestor whose computed
         `overflow-y` is `hidden` or `clip` and whose `clientHeight` equals the viewport height;
       - the page scroller actually moved to bring Save into view (its `scrollTop` > 0);
       - the shell root's `scrollTop` is 0 just before the click.
     - Press Save without the centring helper. Bring it into view by scrolling the page scroller only, then click at
       its centre with `page.mouse`.
     - Before the click, a `scroll` listener on the shell root keeps its largest `scrollTop` in the page.
     - Assert the `role="alert"` refusal was reached (visible, with the server's words). Once its box has been
       unchanged for 10 animation frames (polled; the refusal scroll is smooth), assert that the largest `scrollTop`
       is 0 and the header's top is 0.
     - RED on main: largest 332 and header -332 (1440), 168 and -168 (375), measured this way in round 2 (1.2).
5. `sweep-shell-bottom-clearance.spec.ts`: on each of its 12 pages (375x812), after scrolling the scroll root to its
   end, the shell root's `scrollTop` is 0 and its `scrollHeight` equals its `clientHeight`. This check does not
   include the Business mode, which step 4 covers at both widths. The desktop width is not added to that sweep: its
   subject is the phone's bottom bar.
6. **CI behaviour case (no API server, no tenant)**, `@harness`, in a spec on the `e2e-mocked` list in `ci-cd.yml`
   (a new `e2e/shell-root-scroll.spec.ts`, listed beside `journey-helpers-covering.spec.ts`). It uses the mocked job's
   own local standalone web server for the built stylesheet. It needs no API server, and nothing leaves the runner.
   - **The page holds no app code.** Load one page of the mocked build, with `page.route` aborting every request to the
     mocked API host. Read the hrefs of its stylesheet `<link>`s. Then `setContent` a fresh document that links only
     those stylesheets and holds the synthetic shell, with no app script. This way no failed auth check can navigate
     away or re-render over the shell. (A route with no API-driven redirect would also do; the fresh document is the
     sturdier choice.)
   - **The class lists are read sturdily from `layout.tsx` source**, as SBP-02 does. Anchor on markers that a comment
     cannot split: the shell root as the first `className="..."` that contains `h-dvh` and `overflow-hidden` after
     `<MobileGestureProvider>` (whatever lies between), and the scroll root by its `data-scroll-root="app"` attribute.
     Read the intermediate wrappers too (the `flex h-full relative` box and `main`) rather than hard-coding them: the
     prototype hard-coded them, which would let a changed wrapper go unnoticed.
   - **Preconditions, asserted before acting** (so the case cannot pass vacuously):
     - both class lists are non-null and contain their expected tokens (`h-dvh` and `overflow-hidden`;
       `overflow-y-auto`);
     - the shell root's computed `overflow-y` is `hidden` or `clip`, and its `clientHeight` equals the viewport height
       (the stylesheet loaded);
     - the empty `<p role="status" class="sr-only">` has computed `position: absolute`;
     - after the action, the page scroller's `scrollTop` is > 0 (the action happened).
   - **The action:** a minimal shell built from those classes, with a header, the scroll root, a tall page, the empty
     `sr-only` status line below the fold, and a button further down. Call `scrollIntoView({ block: "center" })` on
     the button.
   - **The assertions, and what each pins:**
     - the shell root's `scrollTop` stays 0: pins **B or C**, since either one stops the root scrolling;
     - its `scrollHeight` equals its `clientHeight`: pins **B**, since with C alone the overflow is still there and
       measurable.
     - Both fixes ship, so both assertions hold at the packet's head.
   - **Prototyped in round 2** against the `9542caf67` build at 1440x900:
     - **RED on main:** scrollHeight 1508 (80 header + 24 padding + 1400 page + 4 `p-1`), scrollTop 114.
     - **GREEN** with `relative` added to the scroll root: 900, 0.
     - C's class is in the stylesheet only once the packet's `layout.tsx` uses it, so the prototype checked C with an
       inline style (scrollTop 0).
     - The prototype ran without the `page.route` abort and without the preconditions, and its output was not kept,
       so the packet's RETURN records the RED run's actual figures.
   - This makes the guard behavioural in every CI run, not only class names.

### 5.2 RED first, GREEN, proof

- **Source pins (CI, vitest)** in `shell-bottom-clearance.test.tsx`, beside SBP-02: SRS-01, the
  `data-scroll-root="app"` classes contain `relative`; SRS-02, the shell root's classes contain `overflow-hidden`
  **and** `supports-[overflow:clip]:overflow-clip`. RED on main.
- **CI behaviour (mocked Playwright):** step 6, RED on main as prototyped; GREEN with steps 1 and 2.
- **Live, the defect:** step 4's two assertions, RED on main at both widths (figures above); GREEN gives 0 and equal.
- **Live, the race:** the owner case, `--repeat-each=10` at 1440x900 with 4 workers.
  - GREEN with the packet: 10/10.
  - Separately, with steps 1 and 2 reverted **and step 4's shell assertions left out** (the base spec plus the step-3
    wait only), the covered check must pass 10/10. Step 4's assertions are left out of this run because they fail on
    every run with the shell fix reverted, by design. This run shows that the wait alone removes the cover, which
    matches the round-2 measurement: 8/8, with no post-centre shift.
  - The race's RED is recorded too: a no-wait run on main, or a mover-style count of post-centre shifts.
  - The stop condition of 5.1 applies to every one of these runs.
- **Census as a proof step (B changes every element positioned against the shell):**
  - Before merge, re-run the census of 1.6 (the containing-block walk, HTML and SVG) on the 24 routes and the
    Business mode, at both widths, on main and at the packet's head, and record both results in the RETURN.
  - Also open each inline popover the packet's reviewers can reach on those routes (the 60 dropdown-style elements of
    1.6, at least those on the swept routes), and each inline refusal or permission message, in its open state.
    Record any whose containing block was the shell, and confirm none is clipped at the head.
  - The census covers a fresh tenant only; say so in the RETURN.
- **Unit:** the web suite, including `my-business-settings.test.tsx` (COR4-3 and the rest) and SBP-01 and SBP-02,
  unchanged and green.
- **Proof level:** web unit suite, `tsc --noEmit -p tsconfig.json --types node`, eslint on changed files, `next
  build`, the mocked step 6 spec, and the two live sweeps on a local stack per
  `docs/development/agent-memory/LIVE-PROOF-RUNBOOK.md` section 3 (ai-disabled variant): `sweep-profile-save` at both
  widths, `sweep-shell-bottom-clearance` at 375x812. A RED for each assertion is recorded in the RETURN (a base build
  with the new spec copied in). No production system and no provider traffic.

**Rulings and rules it must respect:**
- D-398 (this loop).
- D-11: the profile is the owner's; the STAFF refusal case is the witness and is not changed.
- The layer table of V1-FU-OVERLAY-LAYER-TABLE and SWP-LAYERS: no z-index change.
- FU-SHELL-BOTTOM-PADDING's SBP-01 and SBP-02 stay green.
- The e2e eslint rules of PR #511 (`e2e/**/*.ts`: no floating promises, no swallowed expects, no new `eslint-disable`).
- The journey sleep ratchet (`scripts/ci/journey-sleep-ratchet.spec.mjs`) scans only `apps/web/e2e/journeys/**`,
  so it does **not** police these two sweep specs or the new harness spec. "No new `settle`, `waitForTimeout` or other
  sleep" in them is a **review obligation** of the packet's two reviews.

## 6. Guard (the class: page content that escapes the page scroller and moves the shell)

What runs in CI, plainly:
- SRS-01 and SRS-02: source pins on two class names.
- Step 6's `@harness` behaviour case, which measures the real classes with the real stylesheet in the mocked job.

Everything else is **live-only** and runs in the browser sweeps, not in CI:
- step 4's assertions in `sweep-profile-save.spec.ts` (CI-exempt);
- step 5's shell check in `sweep-shell-bottom-clearance.spec.ts`, which skips without `E2E_LIVE`.

The census probe (5.2) is a proof step of this packet, not a standing guard. Making it a standing sweep is left to the
owner of the sweep list.

## 7. Owner question

None: two shell classes and spec checks, all within the web lane.

## 8. Not verified here

- The checkpoint's run at `55144cfe3`. Round 1 measured `36dc23cf7`, round 2 measured `9542caf67`, and both gave 1495.
- The CI frequency of the sweep's red. Locally it was 1 in 8, in two batches out of three, under 4 workers on a 4-CPU
  container.
- Keyboard Tab, find-in-page and fragment navigation as root-scroll triggers. Only `focus()` was measured, and it did
  not scroll the root.
- Round 1's single y = 967 (a shift of about 500 px) with B injected: not reproduced in round 2, and unexplained.
- The census (1.6): a fresh tenant and closed states only. Open popovers (60 elements in 44 files, found by grep),
  tenants with data, and dialogs were not walked.
- Safari: browser support for `clip` is from MDN; no WebKit run was made.
- The STAFF member's settings read was read off the page state (`aria-busy="false"`, an empty region, no "Try
  again"). The HTTP status of that read was not logged.

## 9. Round 2 (reviews of `c57e58c73`)

| Finding | Fix in this record |
|---|---|
| Correctness B1: the mover was pinned on `BusinessSetupSettings` | Measured per frame and named: the Team & Scale panel's opening animation (+175 px at most), started by the spec's own click and read as open too early (1.4). No remount in 48 openings, so no product finding. The settings-block wait is withdrawn; step 3 now waits for the panel to finish opening, with an exact, non-catching condition, measured 8/8 with no post-centre move. |
| Correctness M1: 332/168 did not isolate the app's scroll | Re-measured with a plain mouse click and no centring helper. The root is 0 before the click and the largest value is 332/168 after (1.2). Step 4's refusal assertion uses that sequence. |
| Correctness M2: census count, re-runnable, fresh tenant | Re-run: 24 routes listed, plus Business mode, 50 measurements, HTML and SVG (1.6). Fresh tenant stated. Re-running it, with open states, is a proof step (5.2). Probes kept until the record is final. |
| Correctness M3 / security 4: the CI guard is pins only | Section 6 states what runs in CI and what is live-only. Added step 6, a `@harness` behaviour case on the real classes and stylesheet, prototyped RED on main and GREEN with B. |
| Correctness M4 / security 3: the clearance sweep's pages and width | 12 pages, 375x812 only, no Business mode (3.1, step 5). Business mode is covered by step 4 at both widths. |
| Correctness M5 / security 5: WCAG and the status region | SC 4.1.3 cited, with the accessibility-tree argument. SC 2.4.11 withdrawn. `my-business-settings.test.tsx` (COR4-3) named as must-stay-green. The open-state survey is scoped (60 elements in 44 files) and made a proof step. |
| Correctness M6: size | Kept at S: the mover is spec-side, so no separate product packet. |
| Correctness nit: the transient transform on the identity tab | Stated in 1.1. |
| Security 1: a readiness wait that passes on loading or error | The settings-block wait is withdrawn (B1). The STAFF read state was measured as ready. Any later wait on that block must be conjunctive (5.1 step 3). The new panel wait is conjunctive (height equal **and** opacity 1) and is false while loading. |
| Security 2: a single read during a smooth scroll | A scroll listener records the largest `scrollTop`; the assertion runs after the alert's box is still for 10 frames (5.1 step 4). Measured that way (1.2). |
| Security 3: the sleep ratchet's reach | Stated: it scans `e2e/journeys/**` only. No new sleeps in the sweep and harness specs is a review obligation. The PR #511 eslint rules do apply (5.2). |

## 10. Round 3 (reviews of `7bb09dcb6`, both CONFIRMED with minors)

No new measurement: this round changes wording and the packet's definition of done only.

| Finding | Fix in this record |
|---|---|
| Correctness 1: the race's GREEN gate could not be met (step 4's assertion fails on every run with the shell fix reverted) | 5.2 restated: with steps 1 and 2 reverted **and step 4's shell assertions left out** (the base spec plus the wait), the covered check passes 10/10. The race's RED (a no-wait run or a shift count) is recorded too. |
| Correctness 2: an unexplained cover is only routed for a remount | 5.1 adds a stop condition for every GREEN run: any covered finding, or any Save shift larger than the panel (about 175 px), is stop-and-report, never retried or waited away. |
| Correctness 3: the order in step 4 was ambiguous | Step 4 states the order: the refusal witness runs first on a freshly opened page, or after a reload, before anything calls the covered-check helper. The existing covered check and its assertions follow. |
| Correctness 4: harness details | Step 6 now covers each point: (a) intermediate wrappers are read, not hard-coded; (b) class lists are anchored on markers a comment cannot split; (c) the `page.route` abort is used; (d) the scrollTop assertion pins B or C, and the scrollHeight assertion pins B; (e) the 1508/114 prototype figures were not kept, so the RETURN records the RED run's figures. |
| Correctness 5: "every such shift" over-stated | 1.4 says "the panel or its contents". In the one +92 px shift with B injected, the panel is inferred, because the probe's filter drops the ancestors of changed nodes. |
| Security 1: "(no server)" was imprecise; the app's code could disturb the synthetic shell | Step 6 is labelled "no API server, no tenant": it uses the mocked job's local web server, and nothing leaves the runner. It reads the build's stylesheet links and `setContent`s a fresh document with no app script, so no auth redirect or re-render can wipe the shell. |
| Security 2: no non-vacuity preconditions | Step 6 asserts, before and after acting: (a) both class lists non-null with their expected tokens; (b) the shell root's `overflow-y` is hidden or clip and its height equals the viewport; (c) the status line is `position: absolute`; (d) the page scroller moved. Step 4's refusal witness asserts that the listener sits on the shell root (overflow hidden or clip, viewport height), that the page scroller moved, that the root is at 0 before the click, and that the alert was reached. |
