# RND-E2E-F7B-G5: "a paid deposit confirms the booking" (journey F7b) and "2 in the cart" on phone (journey G5)

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Follow-ups **FU-E2E-F7B-DEPOSIT-PENDING** and
**FU-E2E-G5-CART-QTY-PHONE**. Read on 2026-12-05: product code at `origin/main` `f21203745`; the local stack built
from `48a8a84ce` (between that commit and `f21203745` the only changes are in `apps/server/test/helpers`, the genome
figures, so the product code and both specs are the same). Read-only diagnosis plus local reproductions on a private
stack: nothing was edited in the repository, no production system was touched and no provider traffic was sent. Probes
ran from scratch files outside the repository; their logs stayed with the session that ran them and are not in the
repository (the file names below are kept as labels only).

**Outcome (added in docs wave P45):** both fixes below are spec-only and in build in the Claude lane (follow-ups
in progress): F7b polls the same booking read until CONFIRMED; G5's `openCart` waits for the sheet's finite animations.

## Verdicts

| Step | Cause | Kind | Confidence |
|---|---|---|---|
| F7b (f-bookings.spec.ts:535) | The spec reads the booking once, right after the deposit payment POST answers. "Paid confirms the booking" is a post-commit `invoice.paid` listener that the request does not wait for, so that read can come before the confirmation is written. | Test race (read after an async write) | High: the mechanism is proven and reproduced 3/3 on demand |
| G5 phone (g-sell-online.spec.ts:430-431) | The spec presses the cart line's + while the cart sheet is still sliding in (`slideUp 300ms`). When the animation start is pending, Playwright's stability check passes. The press lands on +, the sheet then moves, and the release lands on another element. The browser sends `click` to the common ancestor, so +'s onClick never runs and Playwright still reports success. | Test race (input during an entrance animation) | Medium-high: the exact CI signature is reproduced with a harness. The CI trigger (a pending animation start on a loaded runner) is inferred from measurements, not caught in a CI trace. |

Neither step points to a product defect that a user would hit. The product notes are in each section below.

---

## F7b

### Evidence from CI (workflow `E2E Live (Release 0 journey)`, id 416675596, branch main)

I read 84 job logs (42 runs, 2026-12-03 to 2026-12-05). Every intermittent failure has the same signature:

```
F7b ... > Complete (a paid deposit has already confirmed the booking)
Error: a paid deposit confirms the booking
Expected: "CONFIRMED"   Received: "PENDING"      (f-bookings.spec.ts:535)
```

Failing executions, job id (project):
- 144503247996 (phone), run 47176373910
- 144868846038 (phone), run 47281764666
- 144984841797 (desktop), run 47316451410
- 145329002272 (desktop), run 47415218758
- 145384006894 (phone), run 47431018243
- 145717903360 (phone and desktop), run 47534053375

Passing examples: 145717903244 (same run, ai-disabled, both projects), 145713347417 and 145713347534 (run 47532744306,
both projects).

- The failing attempts run for 2.3-3.0 s, against about 7-12 s for passing ones. They stop at the first read, before any
  browser work.
- The earlier failures, up to run 47074880960 (2026-12-03 09:19), are a different, deterministic cause: the booking
  offered no Complete button. That one has since been fixed.
- Observation I have not explained: all six intermittent failing jobs are the **key-disabled** variant. Over the same
  period the ai-disabled variant had none. The mechanism below does not depend on the variant. One possibility is that
  the variant changes the set or cost of `invoice.paid` listeners competing for the pool. I did not verify this.

### Code

- `depositBooking` (f-bookings.spec.ts:168-209) posts `POST /commerce/businesses/:id/invoices/:inv/payments` and
  returns. F7b then reads `GET /bookings/businesses/:id` once, at line 535.
- `CommerceService.recordPayment` (commerce.service.ts around lines 4085-4135) commits the payment, then
  `this.events.emit(...)` for the buffered `invoice.paid`, then answers.
- The confirmation is `FlowListener.handleInvoicePaid`, `@OnEvent('invoice.paid')` (flow.listener.ts:134-149). It calls
  `BookingsService.confirmBookingForPaidInvoice` (bookings.service.ts:1990-2014): a `findFirst`, then an `updateMany`
  PENDING -> CONFIRMED.
  - EventEmitter2 `emit` does not await an async handler, so the HTTP response does not wait for this write.
  - 22 other listeners take `invoice.paid` (grep `@OnEvent('invoice.paid'`). They run at the same moment and compete
    for the Prisma pool. The CI `DATABASE_URL` sets no `connection_limit`, so the pool is small on a 2-vCPU runner.
  - One of them, `BookingPaymentStatusListener` (booking-payment-status.listener.ts:254, `async: true`), opens a
    transaction that takes `FOR NO KEY UPDATE` on the same booking row. The confirmation's `updateMany` waits for that
    lock.
- The server's own test drives this the same way: booking-settlement.integration.test.ts:328-334 `settle()` emits, then
  `await deliverPaid(...)` explicitly. The server contract is "confirmed after the event is handled", not "confirmed
  when the payment request answers".

### Local proof (private local stack, removed afterwards)

1. **Order in the API log** (`rnd-f7b-g5-logs/api-payment-vs-confirm-order.log`). Every time, `POST .../payments 201` is
   logged **before** `Booking <id> confirmed via invoice.paid`. The response leaves before the confirmation is written.
2. **Without load** (`f7b.probe.ts`, 16 bookings): the spec's next read saw CONFIRMED 16/16. The confirmation lands about
   60-120 ms after the 201, which is faster than the next GET locally. F7b unmodified, x3 per project: 6/6 passed
   (`f7b-run1.log`). So locally the race is won by timing alone.
3. **Reproduction on demand** (`f7b-lock.probe.ts`, `f7b-lock.log`). A separate session holds the booking row for 1.5 s
   (`SELECT ... FOR UPDATE`), as the payment-status listener's transaction or a busy pool does on CI.
   - The payment POST still answers 201 in about 300 ms.
   - **The spec's immediate read sees `PENDING`, 3/3**: the CI signature.
   - An `expect.poll` on the same read reaches `CONFIRMED` in about 1 s, 3/3.

### Fix (spec only, the assertion is unchanged)

In F7b's first step (f-bookings.spec.ts:535), wait for the asynchronous confirmation instead of reading once:

```ts
await expect
  .poll(async () => (await bookingById(request, owner, booked.id))?.status, { message: "a paid deposit confirms the booking", timeout: 15_000 })
  .toBe("CONFIRMED");
```

The assertion is the same: the booking must become CONFIRMED, now within 15 s of the payment instead of before an
arbitrary next request. Optional and stronger: do the same poll at the end of `depositBooking`, and include
`paymentStatus: "DEPOSIT_PAID"`. Then F7c and F7e also start from the settled state. Today they act while the listeners
may still be running, and pass only because the UI walk takes seconds.

### Red-first test

Turn the lock probe into a check alongside the journey, or run it as a one-off harness. Hold the booking row, outside
the API, for about 1.5 s around the payment POST.
- RED at main: F7b's step 1 fails "Received: PENDING".
- GREEN with the poll.

For CI, keep a server integration test that pins the asynchronous contract the e2e must respect. Through the real
controller with the live bus, while `confirmBookingForPaidInvoice` is held on a deferred, the payment answers 201 with
the booking still PENDING. After the deferred is released, the booking is CONFIRMED.

Product note, not a defect: if the owner wants "payment recorded" and "booking confirmed" to be atomic, the confirmation
would have to move into the payment transaction. That is a design change, outside this fix.

---

## G5 (phone): "2 in the cart"

### Evidence from CI

- **Failing, the cart-quantity signature:** job 145717903360 (run 47534053375, key-disabled, phone):
  ```
  Error: 2 in the cart   Expected: 2   Received: 1
  Call Log: Timeout 15000ms exceeded while waiting on the predicate   (g-sell-online.spec.ts:431)
  ```
  The `increaseOf(cart).click()` at :430 **returned without error**. The quantity then stayed 1 for 15 s.
- **Count:** in the 84 jobs this signature appears **once**. I could not find a second occurrence on main within the
  logs still available. The rate is therefore roughly 1 in 80+ phone executions. The same job was loaded: E4, F7b
  (twice) and L3 also failed in it.
- **Other G5 failures are a different signature, on desktop:** 145360808254, 144984841797 and 144912898421, all
  `page.waitForResponse ... checkout` timeout at :396. Place Order did not send its POST.
  - That is the Place Order step, where `placeCashOrder` uses `coveredButtonFindings` and then `click({ force })`.
  - It is likely tied to the F9 smooth-scroll race fixed in PR #490. I did not verify this; it is outside this note.
- **Passing:** every other phone G5 in the sample, for example 145717903244 (same run, ai-disabled) and 145713347417.

### Code

- The cart sheet is `cart-drawer.tsx:166-187`, `role="dialog" aria-label="Shopping cart"`. On a phone it enters with
  `animation: slideUp 300ms cubic-bezier(0.16,1,0.3,1)`, from `translateY(100%)`. The cart line's + is
  `cart-drawer.tsx:478-486`, with `onClick={() => onUpdateQuantity(..., 1)}`.
- The cart state cannot lose an increment once onClick runs:
  - `updateQuantity` (page.tsx:310-331) is a functional `setCart` with a stock cap. The cap is 20 here, so the button
    is enabled.
  - No later write puts the quantity back: `withFreshStock` only copies stock fields, and `loadCart` runs only when the
    slug changes.
  - So a final quantity of 1 means **onClick never ran**.
- The spec: `openCart` (g-sell-online.spec.ts:322-337) returns as soon as the dialog is visible. Line 430 presses +
  immediately.
- Playwright 1.59.1 (`injectedScriptSource.js`, `server/dom.js`, `crPage.js`):
  - "Stable" means two consecutive rAF reads of the same rect (`rafCountForStablePosition() = 1` on Chromium).
  - The hit-target interceptor checks only the **first** pointer event (`if (result === void 0 && point)`). After that,
    `mouse.click` sends move, down and up as separate CDP calls. A target that moves between down and up is not
    detected.

### Measurements (local, phone 375x812, isMobile and hasTouch, as the phone project)

- `g5-probe-raf.log`, per animation frame from the press on "Open cart":
  - For the first **2-3 frames** the sheet's animation is `pending` with `currentTime 0`. The + rect is frozen at
    y=1006, the from-keyframe.
  - It then moves: 828 -> 698 -> 610 -> 551 -> 485 -> 466 -> 454 -> 445 -> 439 -> 432 -> 430 ... and settles at 428.5
    at about 300 ms.
  - So a stable read during the animation is possible: two equal reads while the start is pending. On a loaded runner
    the following scroll-into-view, quad, hit-test and press round trips can then fall in the fast early part of the
    slide.
- G5 phone unmodified, x6 (`g5-run1.log`): 6/6 passed. Instrumented, without and with CPU throttling x8
  (`g5-probe0.log`, `g5-probe8.log`): every press landed on + at rest (y=450). It did not reproduce by itself locally,
  which matches about 1 in 80 on CI.

### Reproduction of the exact CI signature (`g5-hold-red.log`)

The harness is in the scratch copy of the spec only (`g5-probe.diff`). It stands in for the pending start or a slow
frame.
- When "Open cart" is pressed, it holds the sheet's slide once it is under way (`animation.pause()` at 50-67 ms, + on
  screen mid-slide).
- It finishes the slide on the first `pointerdown`, i.e. the sheet moves between press and release.

Event log:

```
held slide at 50ms
pointerdown path @(137,631)      <- on +'s icon: Playwright's hit-target check passes
slide finished
mousedown path @(137,631)
mouseup div.space-y-1.5 @(137,631)          <- + has moved up; the release lands on the totals
click div.relative.w-full.sm:w-[420px]      <- click goes to the common ancestor (the sheet), not +
```

Result: **2/2 failed with `Error: 2 in the cart, Expected: 2, Received: 1`**, the CI message. `click()` itself reported
no error.

### Fix (spec only, the assertion is unchanged)

In `openCart`, after `await expect(cart, "the cart opens").toBeVisible();`, wait for the sheet's entrance to finish before
returning:

```ts
// The cart slides in (cart-drawer.tsx slideUp 300 ms): nothing is pressed until its entrance has finished.
await cart.evaluate(async (el) => {
  for (let round = 0; round < 10; round++) {
    const moving = el.getAnimations({ subtree: true }).filter((a) => a.playState !== "finished" && a.effect?.getComputedTiming().endTime !== Infinity);
    if (!moving.length) return;
    await Promise.all(moving.map((a) => a.finished.catch(() => undefined)));
  }
});
```

- `getAnimations()` includes a pending animation, which closes the "stable at the from-keyframe" hole.
- Infinite animations (spinners) are skipped.
- `finished` rejects with AbortError when an animation is cancelled. The `.catch` is required: a first draft without it
  failed G3 once with `AbortError: The user aborted a request` (`g5-fix-nohold.log`).
- Every `openCart` caller benefits: G3's five presses, `toPaymentStep`, G5 and G7.

Results with the fix:
- With the harness: 4/4 passed (`g5-hold-green.log`, `g5-hold-green2.log`). The press came at rest: `pointerdown`,
  `mouseup` and `click` all on + at y=450.
- Without the harness: G3, G5 and G7 on phone, x3 each, 9/9 passed (`g5-fix2-nohold.log`).

Not run: the desktop project with the fix (the sheet slides in horizontally there, so the same reasoning applies), and
the key-disabled variant.

### Red-first test

Add the hold harness as a test hook, for example `e2e/journeys/tests/cart-press.spec.ts` on the real store page, or on a
`page.setContent` copy of the drawer markup with the same inline animation and an onClick counter.
- Hold the sheet's slide mid-flight when it opens, finish it on the first `pointerdown`, then call `openCart` and press +.
- **RED at main:** quantity 1, "2 in the cart". **GREEN with the fix.**
- The `setContent` variant needs no stack and is deterministic.

Product note, optional and separate: the drawer's inline animation ignores `prefers-reduced-motion`. Honouring it
(no slide under reduce) would let the journeys run with `reducedMotion: "reduce"` and remove this class of race app-wide.
A real user's tap during the 300 ms slide can be lost the same way, but that is minor UX, not the cause of this failure.

---

## Local method

- Stack per `docs/development/agent-memory/LIVE-PROOF-RUNBOOK.md`: a throwaway Postgres database (migrated, then
  **dropped**) and a Redis index (**flushed**).
- API: built from `48a8a84ce`, ai-disabled, with the request rate limit raised; stopped afterwards. The public-route
  rate-limit keys were cleared between probe iterations.
- Web: the standalone build, started and stopped by Playwright, in Chrome.
- Probes are scratch files outside the repository, run with the worktree's Playwright through `--config`. No tracked
  file changed.
- Not obtained: the runs' Playwright traces and error-context artifacts (the artifact download host is not reachable
  from the session that did this work).
