# RND-PRODUCT-FORM-LEAVE-WHILE-SAVING: a product write cancelled by a reload or a page change

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Follow-up **FU-PRODUCT-FORM-LEAVE-WHILE-SAVING**
(lane web, size S, P1, `rnd.cluster` null). Read on 2026-12-06 against `origin/main` `34e3ddd4e`; line numbers are on
that commit. This record was written from the code and from the two packet RETURNs that found the gap
(#273 7437611401 and 7438213283). **Nothing was reproduced for this record**: no stack was started and no browser was
run. Every claim that rests on browser or server behaviour that was not observed here is marked *unverified*.

## 0. Summary

- **The gap.** Sales > Products sends Save (PATCH or POST) and Archive (DELETE) with a plain `fetch` that is not tied to
  the page. If the document is unloaded while that request is pending (reload, typing a URL, a full navigation, closing
  the tab), the browser cancels it. Nothing on the page asks the member to wait, and nothing on the next load says the
  change may not have been saved. `useUnsavedChanges` exists but the products page does not use it, and it only
  knows "dirty", not "in flight".
- **Lost or unconfirmed?** Both, depending on how far the request got. The server does not watch for the client going
  away, so a request that **reached** it is committed even if the browser abandoned it: the change is saved but
  **unconfirmed**. A request cancelled **before** it reached the server is **lost**. Because the API is cross-origin
  and sets no preflight cache lifetime, a PATCH or DELETE is usually preceded by an `OPTIONS` preflight, so the window
  in which the write is really lost is at least one full round trip (section 1.3). The B1 RETURN recorded the lost
  case: "The database showed the update never arrived".
- **In-app navigation does not lose it.** A client-side route change (sidebar link, Next router) keeps the JavaScript
  realm, so the `fetch` runs to completion and its toast still shows (section 1.4). The loss is a document unload.
- **Recommendation (section 5).** Hold the page at the **transport**: `lib/api.ts` counts its own write requests in
  flight and one `beforeunload` listener asks the browser to keep the page while the count is above zero, and the
  same counter feeds `useUnsavedChanges`. Add a "may not have been saved" notice on the next load for browsers that
  do not honour `beforeunload` (iOS Safari, *unverified*). Failing test first on the products page; the guard is a
  census of `lib/api.ts`'s write transports.

## 1. Evidence

### 1.1 The product writes and their state

| Write | Where | In-flight state | Closes / ends on |
|---|---|---|---|
| Save (edit) | `apps/web/src/app/app/commerce/hooks/use-products.ts:284-313`, `updateProduct` -> `apiPatch` | `saving` (`:152`, set at `:286`, cleared in `finally` `:311`) | success only: `closeProductForm()` `:300`; a refusal keeps the form open with `formError` `:294-297` |
| Save (new) | same handler, `create()` `:255-282` (POST, then the opening-stock write `:274-280`) | `saving` | success only `:307` |
| Save and add another | `:315-329` | `saving` | success |
| Archive | `page.tsx:211-222` -> `handleDeleteProduct` `use-products.ts:410-427` -> `apiDelete` | `archiving` (`page.tsx:62`) | success only: `setArchiveTarget(null)` `:217`; the dialog disables Cancel and backdrop while archiving `:347, 369, 377` |
| Activate / deactivate | `use-products.ts:357-372` -> `apiPatch` | none | toast |
| Bulk activate / deactivate / archive | `products-panel.tsx:333-353` -> `apiPatch .../products/bulk` | `bulkLoading` | toast |

So the screen already knows when a write is in flight (`saving`, `archiving`, `bulkLoading`) and already refuses to
close the form or the archive dialog while it is (`product-form-modal.tsx:322-331`, `if (saving) return;`). That hold
stops at the edges of the dialog. Nothing holds the **page**.

Side note found on the way, not part of this row: Cmd/Ctrl+Enter calls `onSave()` with no `saving` check
(`product-form-modal.tsx:336-347`), and `handleSaveProduct` has no single-flight ref, so a second key press during a
slow save sends a second write. Noted for the fix packet (the quote editor has the pattern: RND-QUOTE-EDIT-SAVE
section 8, "one save at a time").

### 1.2 The hook that exists

`apps/web/src/hooks/use-unsaved-changes.ts:5-16` (16 lines): one `beforeunload` listener that calls
`preventDefault()` and sets `returnValue = ""` when `isDirty` is true. It has three users:
`components/contacts/contact-form.tsx:344` (react-hook-form `isDirty`), `app/app/profile/page.tsx:175`,
`app/app/settings/business/use-business-settings.ts:130`. It does **not** watch in-app route changes (the Next app
router has no route-blocking API) and it has no notion of a write in flight. The products page and
`ProductFormModal` do not call it (`grep useUnsavedChanges apps/web` lists only the three above).

Incidental prior art: those three forms already hold the page **during** a save, by accident of ordering. Each stays
dirty until the answer arrives (`contact-form.tsx:391-395`: `await onSubmit(...)`, then `reset(data)` on an accepted save;
`use-business-settings.ts:209`: `setInitialForm` after the save). The product form has no dirty flag for an edit at
all (`hasUnsavedData` at `product-form-modal.tsx:318-320` is only consulted for a new product).

### 1.3 What cancels the request, and whether the server still commits

Web side:

- `apiPatch` / `apiDelete` / `apiPost` (`lib/api.ts:200, 347, 366`) call `fetchWithRefresh` -> `fetchWithTimeout`
  (`:111-117`) -> `fetchWithRetry` (`lib/fetch-with-retry.ts`). The only `AbortController` is the per-attempt
  30 s timeout (`fetch-with-retry.ts:176-180`). No signal is tied to the component, the route or the page, and no
  request sets `keepalive`. A write is never retried (`DEFAULT_RETRY_METHODS` is GET, HEAD, OPTIONS: `:17`).
- So React unmount does **not** abort it, and a client-side route change does **not** abort it. A **document
  unload** does: browsers cancel the document's pending non-keepalive fetches when it is unloaded (Fetch standard,
  "fetch group" termination; established behaviour, not observed here).
- The API is another origin (`API_BASE`, `lib/api.ts:1-10`) and the request carries `Authorization` and
  `Content-Type: application/json`, so PATCH and DELETE need a CORS preflight. `app.enableCors`
  (`apps/server/src/app-bootstrap.ts:118-139`) sets no `maxAge`, so browsers cache a preflight for their default
  only (5 s in Chromium and Firefox per the Fetch standard's default; *unverified per browser*). In practice a Save
  pressed more than a few seconds after the last write sends `OPTIONS`, waits for the answer, and only then sends the
  PATCH. A reload inside that window cancels a request that never left the browser.
- A 401 adds another window: `fetchWithRefresh` (`lib/api.ts:123-158`) refreshes the token and re-sends.

Server side:

- `PATCH` and `DELETE .../products/:productId` (`apps/server/src/modules/commerce/commerce.controller.ts:358-381`)
  call `CommerceService.updateProduct` / `deleteProduct` (`commerce.service.ts:607, 626`). Nothing in the server
  listens for the request's `close` or `aborted` event (`grep` over `apps/server/src` finds such listeners only in
  websockets, a sandbox child process and two provider deadlines). A request whose body was received is processed
  and committed whether or not the browser still waits for it.

Therefore: **lost** when the unload lands before the PATCH/DELETE reaches the server (the preflight window, the token
refresh, a slow uplink on a phone); **saved but unconfirmed** when it lands after. In both cases the member sees no
message. On a reload the list is re-read, so an unconfirmed write shows up as saved, if the re-read is answered after
the commit (it can be answered before; the old B1 spec's red read-back is consistent with either case, *unverified
which one CI hit*).

### 1.4 In-app navigation

A sidebar link or `router.push` does not unload the document. The pending `fetch` completes. `useProducts`' state
setters run on an unmounted component (a no-op). The `toast` calls still show, because the `<Toaster>` is mounted in
`components/providers.tsx:23`, above every page. So the write is saved and confirmed; what is lost is only an open
form after a **refusal** (its typed values unmount with the page, while the toast still says why). That is the same
class as RND-QUOTE-EDIT-SAVE's B and is not this row.

### 1.5 The journey specs

`apps/web/e2e/journeys/b-catalog.spec.ts`:

- B1 edit (`:268-280`): since PR #482, waits for the PATCH (`:273`), asserts it succeeded and the dialog closed, then
  `page.reload()` (`:278`). Before #482 it clicked Save and reloaded at once.
- B1 archive (`:335-345`): waits for the DELETE (`:337`), then reloads (`:343`).
- B6 (`:544-553`): since PR #485, waits for the DELETE (`:547`) before `page.goto('/app/commerce/invoices/new')`
  (`:556`). Before it navigated at once.

The RETURNs: with every product write held 3 s, the old specs failed 2 of 2, and for B1 "the database showed the update
never arrived". How the hold was made (a Playwright route in the browser, or a server delay) is not recorded in the
RETURN; if it was a browser-side route, it reproduces the "lost" case exactly, since the held request had not been
sent (*unverified*).

The specs are fixed. The app is not: a member who presses Save and then pulls to refresh, or taps a bookmark, does
what the old specs did.

## 2. Root cause

A write is a page-scoped `fetch` with no owner beyond the component that started it. The screen models "in flight"
(`saving`, `archiving`) only to disable its own buttons; nothing turns that state into a hold on the document, and
nothing records that a write was started and never answered. `useUnsavedChanges` was written for unsaved **fields**
and was adopted form by form, so it covers three forms and none of the product writes. Process: the journey caught
it as a flaky spec, and both packets were (correctly) scoped to the spec, so the product defect was deferred to this
row; there is no test at the unit level that dispatches `beforeunload` during a pending write anywhere in the web.

## 3. Prior art

### 3.1 Inside the repo

- `hooks/use-unsaved-changes.ts`: the `beforeunload` handler shape to reuse.
- `contact-form.tsx`, `use-business-settings.ts`, `profile/page.tsx`: hold the page while saving because dirty spans
  the request (section 1.2).
- `app/_lib/presence-sdk.ts:203-208, 228-229`: the only `keepalive: true` fetch, flushed on `beforeunload` and
  `pagehide`. Public, best-effort analytics; it carries no `Authorization`.
- `lib/api.ts`: every authenticated JSON write already goes through `apiPost`, `apiPostSimple`, `apiPatch`, `apiPut`,
  `apiDelete` (and `apiPostOnce`), and `lib/client.ts:2-13` re-exports them. The FOLLOW3-D11 guard
  (`lib/api/business-scope.spec.ts:895-901`) already treats these as "the transports" and names the escapes
  (`fetchWithAuthRetry`, raw `fetch()` sites). A hold at that layer covers every screen at once.
- The held-promise test pattern: `app/app/commerce/hooks/__tests__/use-products-switch-r5.test.tsx` (`held()`,
  mocked `@/lib/client`).
- RND-QUOTE-EDIT-SAVE section 8: one save at a time, a ref plus a `saving` state.

### 3.2 Outside the repo (from established practice; not re-read for this record)

- **`beforeunload`** (HTML standard; MDN "Window: beforeunload event"). Calling `preventDefault()` (and, for older
  Chromium, setting `returnValue`) asks the browser to show its own generic "Leave site?" prompt; custom text is
  ignored. Browsers show it only if the page has had sticky user activation (pressing Save counts). It does not fire
  for client-side route changes. **iOS Safari does not show the prompt** and mobile browsers may skip the event when
  a backgrounded tab is discarded; MDN recommends `pagehide`/`visibilitychange` for saving state. Registering a
  `beforeunload` listener also makes the page ineligible for the back/forward cache in some browsers, which is why it
  should be registered only while needed. (*Per-browser details unverified here.*)
- **`fetch(..., { keepalive: true })`** (Fetch standard): the request outlives the document, but the page cannot read
  the answer, the in-flight keepalive bodies share a 64 KiB budget, and support for keepalive requests that need a
  CORS preflight came late in some engines (*unverified which versions*). It can make the write land; it cannot
  confirm it to the member.
- **`navigator.sendBeacon`** (Beacon API): POST only, no custom headers (so no `Authorization`), same 64 KiB budget,
  no answer. It cannot carry PATCH or DELETE or this API's bearer token: not usable here.
- **Idempotency keys / outbox pattern**: the robust general answer is to make writes retry-safe and queue them
  (as the API already does for invoice and quote create with `Idempotency-Key`). Larger than this row.

## 4. Options

| | What | Covers | Cost and risk |
|---|---|---|---|
| A | Products page only: `useUnsavedChanges(saving \|\| archiving \|\| bulkLoading \|\| toggling)` (add a `toggling` state for Activate) | desktop reload / close / URL change on this page | Smallest (S). Fixes this row and nothing else; the next screen repeats the class. Nothing on iOS Safari. |
| B | Extend the hook: `useUnsavedChanges(isDirty, { inFlight })` and wire it per form | every form that remembers to pass it | Same per-form adoption that let the gap in; a census of forms would be by hand. |
| C | **Transport hold**: `lib/api.ts` keeps a count of its write requests in flight (incremented before the first attempt, decremented in a `finally`, so the preflight, the 401 refresh and the retry are all inside); one `beforeunload` listener, added when the count goes 0 -> 1 and removed at 1 -> 0, prevents unload while it is above 0. `useUnsavedChanges` reads the same counter so the three dirty forms keep working. An opt-out flag for writes that are background work. | every screen, every write through `lib/api.ts`, on desktop browsers | App-wide behaviour change: any e2e spec elsewhere that reloads or navigates straight after a write would now meet a `beforeunload` dialog instead of a silent race (Playwright's handling of an unhandled `beforeunload` on `reload`/`goto` must be measured: *unverified*; it is likely to turn hidden races red, which is the point, but it must be run before merge). Background writes (if any go through `lib/api.ts`) need the opt-out or they hold the page needlessly. |
| D | **Say it on the next load**: before a write is sent, record `{method, path, startedAt}` in `sessionStorage`; remove it when the answer arrives. On the next app load, an entry still present means a write was cut off: show "A change you made just before leaving may not have been saved. Check it before you continue." (and, for a product path, the product's name if the list holds it). | every browser, including iOS Safari where C does nothing | Cannot know whether it was saved (section 1.3), so the words must say "may not". Paths are tenant ids, not personal data, and `sessionStorage` is per tab; it must be cleared on sign-out. |
| E | `keepalive: true` on writes | makes more writes land | Answer unreadable after unload; preflight support uneven; 64 KiB cap. Turns "lost" into "unconfirmed" at best. Not recommended alone. |

## 5. Recommendation

**One web packet, `V1-FU-PRODUCT-FORM-LEAVE-WHILE-SAVING`, lane web, size S-to-M: C plus D, products page as the
proof screen.** C holds the page where the browser allows it, D tells the truth where it does not, and both live in
`lib/api.ts` so no screen has to opt in. If the owner wants the smallest blast radius first, A is a valid first step
(the RED test below fails on main and passes with A), with C and D as the next packet; A alone does not meet the guard.

Rulings and constraints to respect: D-388 (general capability, not a special case: hence the transport, not the
product page); D-398 (this record, a second reader before build); no server change; no change to request or response
shapes; nothing is retried automatically (a write is not idempotent today).

Also in scope: the Cmd/Ctrl+Enter double save (section 1.1), a single-flight ref in `handleSaveProduct` and
`handleSaveAndAddAnother`.

### 5.1 Failing test first (vitest, jsdom)

New file `apps/web/src/app/app/commerce/products/__tests__/products-page-leave-while-saving.test.tsx`, built on the
`held()` pattern and the existing products-page test setup:

1. **RED on main: edit.** Render the products page with one product; open Edit; change the price; press Save with
   `updateProduct` (or the underlying `fetch`) held. Dispatch `new Event("beforeunload", { cancelable: true })` on
   `window`: expect `defaultPrevented === true`. Release the answer (success): dispatch again, expect `false`.
2. **RED on main: archive.** Same, with `deleteProduct` held after the archive dialog's Archive.
3. **RED on main: Activate** with `updateProduct` held.
4. **Control (green on main, must stay green):** with nothing in flight and nothing typed, a `beforeunload` is not
   prevented.
5. **Refusal releases the hold:** a held save answered with an error stops preventing unload.
6. **D (RED on main):** with the write held, simulate the unload (do not release; clear module state, re-import, mount
   the app shell or the notice host): the "may not have been saved" notice shows once and is cleared once dismissed;
   a write that was answered leaves nothing behind.
7. Unit, `lib/__tests__/api-writes-in-flight.test.ts`: for each write transport, the counter is 1 while the stubbed
   `fetch` is pending (including across the 401 refresh re-send) and 0 after it settles, rejects or times out; `apiGet`
   never counts.

Tests 1 to 3 should be written against the hold's observable effect (`defaultPrevented`), not the counter, so they
pass with option A or C and fail on main.

**GREEN:** tests 1 to 7 pass; the existing products-page and `use-products-*` suites pass unchanged; the three
existing `useUnsavedChanges` users keep their behaviour.

**Proof level:** unit (above) plus one live journey run of B at both widths, with the product writes held 3 s **and**
the pre-#482 spec shape (reload at once): expected now to stop at the browser's leave prompt or to show the
"may not have been saved" notice, never a silent old price. Also one full `e2e-live` run of every journey to find
specs that reload straight after a write (option C's risk). Both are *to be run*; neither was run for this record.

## 6. Guard

1. **Transport census** (`lib/__tests__/api-writes-in-flight.test.ts`): read `lib/api.ts`'s exports, take every
   function that can send a method other than GET, and fail if one is not in the test's list of covered transports.
   A new write transport cannot ship without the hold.
2. **Escape census**: extend the existing raw-fetch census (the FOLLOW3-D11 list, `lib/api/business-scope.spec.ts`)
   so a new raw `fetch(` with `method: "POST" | "PATCH" | "PUT" | "DELETE"` outside `lib/api.ts` and an allow-list
   (presence SDK, uploads) fails until it is either moved onto the transports or listed with a reason.
3. **Journey rule**: the journey helpers already wait for a write's answer before a reload (B1, B6). With C in, a spec
   that does not would meet the leave prompt, so the class shows up as a red step instead of a flaky read-back.

## 7. Owner question

None blocking. One default to confirm in review: the browser's generic "Leave site?" prompt (its words cannot be
changed) is acceptable while a write is in flight, on every screen, not only Products. Recommended default: yes; a
member who chooses Leave gets the D notice on the next load.

## 8. Not verified for this record

- No reproduction: no stack, no browser. All behaviour in 1.3 and 3.2 that depends on a browser (cancel on unload,
  preflight cache default, iOS Safari ignoring `beforeunload`, keepalive with preflight) is from the standards and
  common practice, not observed here.
- How the RETURNs' 3 s hold was implemented (browser route or server delay).
- Whether the CI reds of B1 before #482 were the lost case or the re-read-before-commit case.
- Whether any background write in the web goes through `lib/api.ts` (affects option C's opt-out list).
- Playwright's behaviour on `page.reload()` / `page.goto()` when a `beforeunload` handler prevents unload and no
  dialog handler is registered.
