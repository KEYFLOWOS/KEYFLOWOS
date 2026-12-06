# RND-PRODUCT-FORM-LEAVE-WHILE-SAVING: a product write cancelled by a reload or a page change

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Follow-up **FU-PRODUCT-FORM-LEAVE-WHILE-SAVING**
(lane web, size S, P1, `rnd.cluster` null). Read on 2026-12-06 against `origin/main` `34e3ddd4e`; line numbers are on
that commit. This record was written from the code and from the two packet RETURNs that found the gap
(#273 7437611401 and 7438213283). **Nothing was reproduced for this record**: no stack was started and no browser was
run. Every claim that rests on browser or server behaviour that was not observed here is marked *unverified*.

Round 2 (2026-12-06): revised after the correctness and security reviews of `e6d52594e` (both CHANGES_REQUESTED).
Blocking items B1 and B2 (correctness) and SEC-PFL-1 and SEC-PFL-2 (security) are answered in sections 4, 5.1, 5.2
and 6; the non-blocking items are folded in where they apply (list in section 9).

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
  do not honour `beforeunload` (iOS Safari, *unverified*), recorded only for an allow-list of member writes, as a fixed
  label plus resource ids, scoped to the member and business. Failing tests first on the products page over a held
  global `fetch` and the real `lib/api.ts`; the guard is a census of `lib/api.ts`'s exported transports plus a **new**
  census of raw non-GET `fetch(` call sites.

## 1. Evidence

### 1.1 The product writes and their state

| Write | Where | In-flight state | Closes / ends on |
|---|---|---|---|
| Save (edit) | `apps/web/src/app/app/commerce/hooks/use-products.ts:284-313`, `updateProduct` -> `apiPatch` | `saving` (`:152`, set at `:286`, cleared in `finally` `:311`) | success only: `closeProductForm()` `:300`; a refusal keeps the form open with `formError` `:294-297` |
| Save (new) | same handler, `create()` `:255-282` (POST, then the opening-stock write `:274-280`) | `saving` | success only `:307` |
| Save and add another | `:315-329` | `saving` | success |
| Archive | `page.tsx:211-222` -> `handleArchiveProduct` (`handleDeleteProduct`, `use-products.ts:410-427`, exported at `:453`) -> `apiDelete` | `archiving` (`page.tsx:62`) | success only: `setArchiveTarget(null)` `:217`; while archiving the backdrop (`:347`) and Cancel (`:369`) refuse, and the Archive button is disabled (`:377`) |
| Activate / deactivate | `use-products.ts:357-372` -> `apiPatch` | none | toast |
| Duplicate | `use-products.ts:333-355` -> `createProduct` (POST); **not wired on the products page**: `ProductsPanel` shows Duplicate only when given `onDuplicate` (`products-panel.tsx:381-384`, `product-detail-panel.tsx:685`), `page.tsx:302-324` passes none, and `handleDuplicateProduct` has no caller in `apps/web/src` | none | toast |
| Inline save (detail panel) | `use-products.ts:377-403` -> `apiPatch`; wired through `products-panel.tsx:367-374` when an `onInlineSave` is passed (the products page passes none today, so its detail Save opens the form) | none | toast |
| Bulk activate / deactivate / archive | `products-panel.tsx:333-353` -> `apiPatch .../products/bulk` | `bulkLoading`, **panel** state (`products-panel.tsx:213`), not page state | toast |

So the screen already knows when some writes are in flight (`saving`, `archiving`, `bulkLoading`) and already refuses
to close the form (`product-form-modal.tsx:322-331`, `if (saving) return;`) or the archive dialog (`page.tsx:347,
369`) while they are. That hold stops at the edges of the dialog. Nothing holds the **page**. Activate has no in-flight state
at all; Duplicate and inline save have none either, but neither is reachable from this page today. This record does
not propose wiring them in.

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
- `lib/api.ts` exports the JSON write transports `apiPost` (`:200`), `apiPostOnce` (`:230`), `apiPatch` (`:347`),
  `apiDelete` (`:366`), `apiPostSimple` (`:389`), `apiPut` (`:393`), and the Response-returning
  `fetchWithAuthRetry` (`:457`), which takes the caller's method. `lib/client.ts:2-13` **imports** them (renamed
  `sendPost`, `sendPatch`, ...) and wraps them privately with its own business-id check; it does not re-export them.
  Most authenticated writes go through these, including the product writes, but not all: `fetchWithAuthRetry` carries
  writes for `lib/client.ts` (e.g. `:1999`, `:2048`, `:3656`; `KeyAwarenessPanel.tsx:170, 198` use it for GET reads
  only), and about 16 files outside `lib/api.ts` send non-GET
  requests with a raw `fetch(` (section 6.2). A hold at the transport layer covers every screen that uses it.
- The FOLLOW3-D11 note in `lib/api/business-scope.spec.ts:887-901` **names** the escapes (`fetchWithAuthRetry`, "the
  screens' raw fetch() sites") in a comment. It is not a census: its one test checks the empty-id refusal of the six
  transports, and no test in `apps/web` or `scripts/` enumerates `fetch(` call sites.
- `lib/workspace.ts`: `purgeOnboardingTranscripts` (`:336`), called from `clearStoredBusinessId` (`:436-439`) and
  `selectBusiness` (`:476-490`), is the pattern for purging per-session browser storage on sign-out, sign-in and
  business switch; `clearAdminSession` (`:369`) runs before every sign-in and sign-out.
- The held-promise test pattern: `app/app/commerce/hooks/__tests__/use-products-switch-r5.test.tsx` (`held()`). It
  mocks `@/lib/client`, and `products/__tests__/products-page.test.tsx:20-31` replaces `apiPatch`/`apiDelete` in
  `@/lib/api` with `vi.fn()`; neither setup can be reused as is for this row's tests (section 5.1).
- RND-QUOTE-EDIT-SAVE section 8: one save at a time, a ref plus a `saving` state.

### 3.2 Outside the repo (from established practice; not re-read for this record)

Sources: HTML standard, unloading documents and `beforeunload`
(https://html.spec.whatwg.org/multipage/document-lifecycle.html#unloading-documents); MDN, Window: beforeunload event
(https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event); Fetch standard, `keepalive` and the
CORS-preflight cache (https://fetch.spec.whatwg.org/#request-keepalive-flag,
https://fetch.spec.whatwg.org/#http-access-control-max-age); MDN, Access-Control-Max-Age
(https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Access-Control-Max-Age); MDN, Navigator.sendBeacon
(https://developer.mozilla.org/en-US/docs/Web/API/Navigator/sendBeacon); MDN, Window: pagehide event
(https://developer.mozilla.org/en-US/docs/Web/API/Window/pagehide_event).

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
| A | Products page only: `useUnsavedChanges(saving \|\| archiving \|\| bulkLoading \|\| writing)`, with `bulkLoading` lifted out of `ProductsPanel` (or reported up by a callback) and a new `writing` state covering Activate (the only other product write the page can trigger; Duplicate and inline save are unwired, 1.1) | desktop reload / close / URL change on this page | Smallest (S). Fixes this row and nothing else; the next screen repeats the class. Nothing on iOS Safari. Every new product write must remember to set a flag. |
| B | Extend the hook: `useUnsavedChanges(isDirty, { inFlight })` and wire it per form | every form that remembers to pass it | Same per-form adoption that let the gap in; a census of forms would be by hand. |
| C | **Transport hold**: `lib/api.ts` keeps a count of its write requests in flight; one `beforeunload` listener, added when the count goes 0 -> 1 and removed at 1 -> 0, prevents unload while it is above 0. `useUnsavedChanges` reads the same counter so the three dirty forms keep working. Detail in section 5.2. | every screen, every counted write through `lib/api.ts`, on browsers that honour `beforeunload` | App-wide behaviour change. (1) E2E: `waitForResponse` resolves on the network response, while the count drops only when the transport's promise settles, so a spec that reloads or navigates straight after the response (B1 archive `b-catalog.spec.ts:341-343`, B6 `:551-556`; no e2e spec registers a dialog handler) can meet a `beforeunload` and become flaky; Playwright's handling of an unhandled `beforeunload` on `reload`/`goto` is *unverified*. Mitigation in 5.2. (2) Long-running non-mutating POSTs (AI generation and analysis through `apiPost`, e.g. `lib/client.ts:3989` `aiGenerateFlow`) would hold the page with a leave prompt for tens of seconds; they need the opt-out. A call that creates or changes a record stays counted even when it is AI-driven (e.g. `lib/client.ts:4046-4049` `keyBuildCalendar` creates a calendar event). (3) `fetchWithAuthRetry` and `refreshAccessToken` have no timeout (5.2 C item 5), so a hold through them can last as long as the browser's own network timeout. |
| D | **Say it on the next load**: before an **allow-listed member write** is sent, record a fixed operation label and resource ids (never a path, query, body or answer), scoped to the member and business, with an expiry; remove the entry when the answer arrives. On the next app load an entry still present means a write may have been cut off: show "A change you made just before leaving may not have been saved. Check it before you continue." Detail in section 5.2. | every browser, including iOS Safari where C does nothing; with `localStorage`, also a closed tab | Cannot know whether it was saved (section 1.3), so the words must say "may not". Request paths are **not** safe to store: public pages carry credentials in their paths, and other write paths carry query strings, so only a fixed label plus resource ids is stored. Browser storage survives an in-place sign-out, a sign-in as another member and a business switch, so entries must be scoped and purged (5.2). |
| E | `keepalive: true` on writes | makes more writes land | Answer unreadable after unload; preflight support uneven; 64 KiB cap. Turns "lost" into "unconfirmed" at best. Not recommended alone. |

## 5. Recommendation

**One web packet, `V1-FU-PRODUCT-FORM-LEAVE-WHILE-SAVING`, lane web, size M: C plus D, products page as the
proof screen.** The ledger row says S; S fits option A only. C plus D (transport counter, opt-outs, census, scoped
pending-write store with purge in three places, tests for each) is M; whoever sets `rnd.state` to done should update
the row's size or record the difference. C holds the page where the browser allows it, D tells the truth where it does not. C lives in
`lib/api.ts`, so no screen has to opt in. D does not cover every write: it reports only the operations on its
allow-list, which in this packet are the product writes the page triggers (edit, create, archive, activate, bulk);
another screen is covered once its operations are added. If the owner wants the smallest blast radius first, A is a valid first step
(the RED test below fails on main and passes with A), with C and D as the next packet; A alone does not meet the guard.

Rulings and constraints to respect: D-388 (general capability, not a special case: hence the transport, not the
product page); D-398 (this record, a second reader before build); no server change; no change to request or response
shapes; nothing is retried automatically (a write is not idempotent today).

Also in scope: the Cmd/Ctrl+Enter double save (section 1.1), a single-flight ref in `handleSaveProduct` and
`handleSaveAndAddAnother`. The ref is reset in `finally` (a refused or throwing save must not lock Save for the life of
the page) and on a business switch, next to the existing `businessRef` guard (SEC-PFL-6).

### 5.1 Failing test first (vitest, jsdom)

New file `apps/web/src/app/app/commerce/products/__tests__/products-page-leave-while-saving.test.tsx`. It must use
the **real** `@/lib/api` and `@/lib/client` and hold the **global `fetch`** (`vi.stubGlobal("fetch", ...)` routing by
method and path). The stub answers **every GET** the page makes at once (the product list, the business and its
currency, the invoices and quotes the panel reads for product stats; any other GET gets an empty 200), and holds only
the write under test with a held promise in the style of `held()`. The held promise **rejects with an `AbortError`
when `init.signal` aborts**, so the transport's 30 s timeout can settle it under fake timers. Only `@/lib/workspace` (stored business and token, `refreshAccessToken`), `next/navigation`
and `sonner` are mocked. The stored access token is a **JWT-shaped string with a string `sub`** (`tokenSubject`,
`lib/token-subject.ts:7-17`, returns null for anything else) and `kf_admin_token` is **absent**; otherwise D records
nothing and tests 6 to 8 can never go green. The fixture covers whichever read D uses: the mocked `getStoredToken`, or
`localStorage` directly if D reads it there (the packet states which, and the fixture sets both). The existing products-page setup (`products-page.test.tsx:20-31`, which replaces `apiPatch`
and `apiDelete` with `vi.fn()`) and the `@/lib/client` mock of `use-products-switch-r5.test.tsx` cannot be reused:
under option C the counter lives inside the real transports, so with either mock it never moves and a correct fix
stays red.

1. **RED on main: edit.** Render the products page with one product; open Edit; change the price; press Save while
   the `PATCH .../products/<id>` `fetch` is held. Dispatch `new Event("beforeunload", { cancelable: true })` on
   `window`: expect `defaultPrevented === true`. Resolve the held `fetch` with a 200 and the product: once the form
   has closed, dispatch again and expect `false`.
2. **RED on main: archive.** Same, with the `DELETE .../products/<id>` `fetch` held after the archive dialog's Archive.
3. **RED on main: Activate**, with the `PATCH` held. (Duplicate is not on the page, 1.1; its `POST` through
   `apiPost` is covered by test 8, and optionally by a hook-level test of `handleDuplicateProduct` with the real
   `@/lib/client` and `@/lib/api` over the same held global `fetch`. The bulk `PATCH` may be added the same way as
   Activate.)
4. **Control (green on main, must stay green):** with nothing in flight and nothing typed, a `beforeunload` is not
   prevented; a held **GET** (the list re-read) does not prevent it.
5. **Refusal releases the hold:** a held save answered with a 400 or 403 stops preventing unload; so does a `fetch`
   that rejects (network error) and one that passes the 30 s attempt timeout (fake timers, with the signal-aware held
   stub above; a stub that ignores `init.signal` never settles and would leave the test red for the wrong reason).
6. **D (RED on main):** with the write held, end the first document and start a second one, then assert the notice.
   **Do not release** the old copy's held write, ever: its `fetch` stays pending for the rest of the test, and the
   fake-timer advance stays **under the 30 s write timeout**, or a correct D would see the write settle (answer or
   timeout) and remove the entry, and the test would be red for the wrong reason.
   Because both "documents" share one JS realm, and Node 22's global `BroadcastChannel` delivers between instances
   in the same thread, the old module copy would otherwise stay alive and answer the new document's ping. So the test
   ends the old document explicitly. **Preferred:** the in-memory channel pair of test 7b (the shared test helper: a test
   double of `BroadcastChannel` installed with `vi.stubGlobal`, one registry per test, microtask delivery), on which
   the first document's endpoint is closed. This file uses the same helper, so the same `afterEach` applies here:
   close every endpoint opened in the case and restore the global. **Alternative:** a test-only teardown exported by the D module (e.g.
   `__endDocumentForTests()`), which closes that instance's channel and clears its in-memory tab id only. Either way
   the teardown clears in-memory state only: it **never touches `localStorage` or `sessionStorage` and never calls the
   report path**. If the export is used, it is a module export only, never attached to `window` or any other global,
   never called from app code (a census or lint check in the packet), and gated to the test environment (or
   tree-shaken from the production bundle). Then `vi.resetModules()`, re-import, mount the notice host, and advance
   fake timers past the liveness wait (and still under 30 s). Expected: the "may not have been saved" notice
   shows once, as text, naming the product only if the current list holds it, and is cleared once dismissed; a write
   that was answered leaves nothing behind. **The test must not delete `BroadcastChannel`, nor replace it with anything that
   skips the ping-and-answer logic, to reach green**: that would exercise only the absent-channel fallback (covered on
   its own in test 7b (iv)). The in-memory channel pair of test 7b, installed with `vi.stubGlobal`, is allowed: it
   delivers messages, honours `close()`, and the full liveness path still runs.
7. **D scoping and purge (RED on main), `lib/__tests__/pending-writes.test.ts`:** an entry written for member A or
   business A is dropped unread when read as member B or business B; an expired entry is dropped; a malformed entry is
   dropped; `clearStoredBusinessId()`, `clearAdminSession()` and `selectBusiness(other)` each remove every entry (one
   test each); a write that is not on the allow-list records nothing; a write made from a public page records
   nothing; the stored value never contains a `/` or `?` (no path or query). A public-page write (a pay-page `POST`
   with a token-shaped fixture value in its path) is made, and that fixture string must appear in **no** storage key or
   value. The leg first asserts that the stubbed `fetch` received the pay-page `POST` whose path contains the fixture
   (so the pay flow really reached its write and the absence check is not vacuous), then enumerates **every** key and
   value of `localStorage` and `sessionStorage` with `Storage.length` and `key(i)` (not only the `kf_pending_write:`
   prefix) and asserts the fixture string is in none. An id that is not a UUID is never captured. Nothing is recorded when no
   member id can be read from the access token, or when an admin token is in use.
7b. **D liveness (RED on main), same file, two D module instances per case, fake timers past the wait.**
   *Delivery rule:* answers must arrive **before** the wait expires. Node's `BroadcastChannel` delivery is not driven
   by fake timers: on Node 22 a ping and its answer take two real event-loop turns, while
   `vi.advanceTimersByTimeAsync` yields to the real loop only once before firing the 500 ms wait, so with real channels
   a correct fix leaves (i) and (iii) red and lets (v) and (vi) pass vacuously (answers land after the decision). So
   7b uses an **in-memory channel pair**: a test double of `BroadcastChannel` installed with `vi.stubGlobal`, one
   registry per test, kept in **one shared test helper** used by both test files. Required behaviour of the double:
   it delivers each message **in a microtask** (not synchronously) to every other open endpoint of the same name,
   **skipping the sending endpoint**; it dispatches an event `{ data }` to both `onmessage` and every `'message'`
   listener; it delivers a **structured clone** of the data (so a receiver cannot mutate the sender's object); and it
   honours `close()` (a closed endpoint neither sends nor receives). The helper's `afterEach` closes **every** endpoint
   opened in the case and restores the global (`vi.unstubAllGlobals()`; the web vitest config does not set
   `unstubGlobals`). Real channels with a wait loop are not used: a `setImmediate` loop would work only when just
   `setTimeout`, `clearTimeout` and `Date` are faked, and it gives no condition to wait on in the cases where no valid
   answer comes. This is not "stubbing away" the channel: the ping and answer logic runs in full. Each case mints a
   **fresh tab id** (a fresh module instance per document).
   Cases: (i) another live tab holds the entry's `tab` and answers: the entry is **not** reported; (ii) nobody answers
   within the wait: it **is** reported, and **just before** the wait ends (advance to the wait minus 1 ms) no notice is
   shown, so an implementation with no real wait fails; (iii) a duplicated tab (a second instance started while the
   first is alive, so a new tab id and the first's entry in storage): the duplicate does **not** report the first's
   live write; (iv) `BroadcastChannel` absent (`vi.stubGlobal("BroadcastChannel", undefined)` in this case only): the
   entry **is** reported; (v) same harness and timing as (i), with answers posted by a **raw test endpoint** and **no
   live D instance holding that tab id**: a malformed answer, an answer for another tab id, or an answer of the wrong
   shape is ignored and the entry **is** reported, with a **control** inside the case (a valid answer for the right
   tab, posted by the same raw endpoint at the same time, suppresses the notice), so (v) cannot pass because answers
   arrive late, nor fail because a live D answered; (vi) same harness and timing, valid answer posted by a raw test
   endpoint and no live D instance holding that tab id: after the answer the entry is unchanged in storage (an answer
   never deletes or changes an entry); (vii) the pinged side: a raw test endpoint pings a tab id that is not the live
   document's own and observes no `alive` message, with a **positive control** in the same case (a ping for the
   document's own tab id does produce a valid `alive` answer). Because (v), (vi) and (vii) share (i)'s harness and
   timing, (i) and the controls passing prove answers arrive in time.
8. **Transport unit, `lib/__tests__/api-writes-in-flight.test.ts`:** for each counted transport, the count is 1 while
   the stubbed `fetch` is pending (including across the 401 refresh re-send) and 0 after it settles,
   rejects, throws or times out; a request refused by `unsendableRequest` never counts; `apiGet` never counts; an
   opted-out request never counts. The "times out" case applies to the `fetchWithRetry`-based transports only:
   `fetchWithAuthRetry` has no timeout (5.2 C item 5), so for it the cases are settle, reject and throw.

**Test rules.** The new tests carry no `skip`, `todo` or `only`; no `expect` sits inside a `catch` that swallows its
failure; and no e2e fixture or spec adds a blanket dialog accept (`page.on("dialog", (d) => d.accept())` or an
automatic `beforeunload` accept), which would make the live proof ("stops at the leave prompt") and guard 3 vacuous.
A spec that must leave during a write accepts that one dialog explicitly and asserts it was shown.

Tests 1 to 3 are written against the hold's observable effect (`defaultPrevented`), not the counter, so under a held
`fetch` they pass with option A or C and fail on main.

**GREEN:** tests 1 to 8 pass; the existing products-page and `use-products-*` suites pass unchanged; the three
existing `useUnsavedChanges` users keep their behaviour.

**Proof level:** unit (above) plus one live journey run of B at both widths, with the product writes held 3 s **and**
the pre-#482 spec shape (reload at once): expected now to stop at the browser's leave prompt or to show the
"may not have been saved" notice, never a silent old price. Also one full `e2e-live` run of every journey, both jobs,
before merge, to find specs that reload or navigate straight after a write (option C's risk, 5.2 item 4). Both are
*to be run*; neither was run for this record.

### 5.2 Design constraints for C and D (from the reviews)

**C, the in-flight count.**

1. Incremented once per logical request, before the first attempt, after `unsendableRequest` has passed (a refused
   request never counts); decremented in a `finally` on every path (success, error answer, network error, abort,
   timeout, throw), so a leaked count cannot hold every unload for the rest of the tab. The decrement runs when the
   response has arrived, before the body read, so the hold ends as close to the network response as possible.
2. Counted: `apiPost`, `apiPostSimple`, `apiPatch`, `apiPut`, `apiDelete`, and `fetchWithAuthRetry` when its method is
   not GET/HEAD (it carries writes for `lib/client.ts`; `KeyAwarenessPanel.tsx` uses it for GET reads only).
3. Not counted, each with its reason written in the census list: `apiPostOnce` (the sign-out logout and push release:
   a member closing the tab during sign-out should not meet a prompt; deliberate, SEC-PFL-4); `apiGet`; and an
   explicit opt-out option on `apiPost` (and `fetchWithAuthRetry`) for long-running **non-mutating** POSTs: AI
   generation, analysis and suggestion calls (e.g. `lib/client.ts:3989` `aiGenerateFlow`), which would otherwise hold
   the page for tens of seconds. Rule: a call that creates or changes a record stays counted even when it is
   AI-driven (`keyBuildCalendar`, `lib/client.ts:4046-4049`, creates a calendar event and stays counted). The packet
   lists every opted-out call site with the reason.
4. E2E: the specs that navigate on the network response must wait for the UI outcome before navigating (the dialog
   closed, the row updated or gone, the success toast), as B1 edit already does (`b-catalog.spec.ts:277`). B1 archive
   (`:341-343`) and B6 (`:551-556`) do not, and must gain that wait in the same packet. The full `e2e-live` run above
   decides whether other specs need it.
5. The bound of a hold is per transport, not one number. Through `fetchWithRetry` (`apiPost`, `apiPatch`, ...) an
   attempt times out at 30 s and a write is not retried, but the 401 path calls `refreshAccessToken`
   (`lib/workspace.ts:277`), a raw `fetch` with no timeout, before the re-send. `fetchWithAuthRetry`
   (`lib/api.ts:457-474`) uses raw `fetch` for both attempts with no timeout at all (uploads go through it). So a hold
   can last until the browser's own network timeout (*unverified per browser*). Effect: the leave prompt can be shown
   for a long upload or a stalled refresh (the member can always choose Leave); and no time bound can tell a dead
   tab's entry from a live tab's, which is why D's cross-tab rule (D item 2) uses a liveness check, not a time bound.
   The packet measures the bounds; it may add a timeout to `refreshAccessToken` only if its own review agrees (not
   released by this record).
6. The count is per tab, not per member: a write of member A still in flight after a client-side sign-out holds the
   page for a few seconds under member B. No data is exposed; accepted.

**D, the pending-write record.**

1. Shape: `{ op, ids, startedAt, tab }` where `op` is a fixed label from an explicit allow-list of member write
   operations (e.g. `product.update`, `product.archive`, `product.activate`, `product.bulk`) and `ids` are resource
   ids only. `product.bulk` (`PATCH .../products/bulk`, `lib/client.ts:2367-2372`) carries its product ids in the body,
   which D never stores, so a bulk entry holds only the business id and its notice is the generic sentence with no
   product named. Each allow-list entry is a method plus a full-path pattern anchored at both ends (e.g.
   `PATCH ^/commerce/businesses/<uuid>/products/<uuid>$`); ids are captured only from that pattern's named groups and
   each must match the UUID format, so nothing token-shaped can ever be captured as an id. A write not on the allow-list records nothing. No raw path, query, body or answer is ever stored. Writes
   made from public, unauthenticated pages (pay, booking, storefront) record nothing: public pages carry credentials in
   their paths (SEC-PFL-1).
2. Storage: `localStorage`, so that a closed tab is covered (`sessionStorage` dies with the tab and would not cover the
   "closing the tab" case in section 0; it is also copied by "Duplicate tab", which would show a false notice). The key
   is scoped by the signed-in member id and the business id (`kf_pending_write:<memberId>:<businessId>:<entryId>`).
   `tab` is a random id (`crypto.randomUUID()`, never derived from the member) minted **on each document load and
   kept in memory only**, so a reload, a reopened tab and a duplicated tab each get a new one (an id in
   `sessionStorage` would be inherited by "Duplicate tab" and by reopen-closed-tab, and the copy would report the
   original tab's live write at once). On load, for each in-scope entry whose `tab` is not its own, the page asks
   whether that tab is still alive (a `BroadcastChannel` ping answered by the live document whose in-memory tab id
   equals the entry's `tab`; a short wait, e.g. 500 ms); an entry nobody answers for is reported, one that is answered for is
   left alone. Where `BroadcastChannel` is absent, entries are reported (a possible false "may not" to the same
   member in the same business; accepted). No time bound is used, because a hold has none (C item 5). *Rule and wait
   to be measured in the packet* (its RED/GREEN cases are test 7b).
   **Liveness messages:** one fixed channel name (e.g. `kf-pending-write-liveness`). A ping is
   `{ type: "ping", tab }` and an answer `{ type: "alive", tab }`, where `tab` is the random tab id and nothing else
   crosses the channel (no member id, business id, `op` or resource ids). A document answers only a ping whose `tab`
   equals its own in-memory tab id. Both sides validate the shape (exact keys, known `type`, `tab` in UUID format) and
   ignore anything else. An answer can only suppress the notice for that entry; it never deletes or changes an entry.
   **Member id source:** the subject of the stored access token, read with `tokenSubject` as `refreshAccessToken`
   already does (`lib/workspace.ts:254, 261`); not the user cache, which `selectBusiness` removes and which may be
   absent on load. Nothing is recorded when the subject is unknown or when an admin token is in use (`getAuthHeaders`
   prefers it, `lib/api.ts:100-107`); at read the entry's member is compared with the same source.
3. Read: every entry is untrusted (same-origin writable). It is parsed and validated (known `op`, id format, numeric
   `startedAt`); an entry for another member or business, a malformed one, or one older than its expiry (e.g.
   10 minutes) is dropped unread and deleted.
4. Purge: every entry is removed in `clearStoredBusinessId` and `clearAdminSession` (so every sign-out, the forced
   401 sign-out and every sign-in clear them) and in `selectBusiness` (business switch), mirroring
   `purgeOnboardingTranscripts`, with a test for each (5.1 item 7) (SEC-PFL-2).
5. Notice: rendered as text only (never a link or HTML), from the fixed label and, for a product, a name looked up in
   the current, scoped product list; never from anything stored (SEC-PFL-5).
6. No change to CORS (`Access-Control-Max-Age` stays unset; if a later packet adds it, keep it short and
   production-only), no `keepalive`, no change to request or response shapes.

## 6. Guard

1. **Transport census** (in `lib/__tests__/api-writes-in-flight.test.ts`): read `lib/api.ts`'s exports, take every
   function that can send a method other than GET (today `apiPost`, `apiPostOnce`, `apiPatch`, `apiDelete`,
   `apiPostSimple`, `apiPut`, `fetchWithAuthRetry`), and fail unless each is either in the test's list of counted
   transports (and covered by item 8 of 5.1) or in its list of excluded transports with a written reason (`apiPostOnce`
   today). A new write transport cannot ship without a decision.
2. **Raw-fetch census, new**: no such census exists today (section 3.1); this packet builds it. A source-reading test
   over `apps/web/src` finds every `fetch(` whose method is POST, PATCH, PUT or DELETE outside `lib/api.ts`, and fails
   on any site not in its allow-list, each entry with a reason. The starting allow-list is not small: at `34e3ddd4e`
   about 16 files send non-GET requests with a raw `fetch(`, plus the presence SDK (`lib/workspace.ts`,
   `lib/client.ts`, `hooks/use-upload.ts`, `components/upload/ObjectUploader.tsx`, `components/key/chat/use-key-stream.ts`,
   `components/key/KeySuggestionCards.tsx`, `components/tts/tts-engine.ts`, `components/device/capture-sheet.tsx`,
   the three `app/auth/*` pages, `app/admin/system/page.tsx`, `marketplace/components/inventory-command-center.tsx`,
   `key-connect/components/sheets/sheets-manage-drawer.tsx`, `marketing/components/unified/unified-composer.tsx`,
   `app/api/ai/suggest/route.ts` (a server route), `app/_lib/presence-sdk.ts`). Moving any of them onto the
   transports is out of scope; the census freezes the list so it can only shrink. The exact matcher (multi-line
   `fetch(` calls, a method held in a variable) is to be built and measured in the packet.
3. **Journey rule**: a step that writes waits for the UI outcome, not only the network response, before it reloads or
   navigates (5.2 C item 4). With C in, a spec that does not may meet the leave prompt, so the class shows up as a red
   or flaky step that names the cause instead of a silent wrong read-back.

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
- The D cross-tab rule (5.2 D item 2) and the expiry value; the raw-fetch census matcher's precision.

## 9. Review round 2: what changed

- Correctness B1: tests 1 to 3 hold the global `fetch` and use the real `lib/api.ts` and `lib/client.ts` (5.1).
- Correctness B2: guard 2 is a new census with its real starting allow-list; `fetchWithAuthRetry` is counted when it
  writes, `apiPostOnce` is excluded with a reason, and guard 1 matches (5.2, 6).
- Security SEC-PFL-1: D stores a fixed label plus resource ids for allow-listed member writes only, nothing from
  public pages; the claim that paths are not personal data is withdrawn (4, 5.2).
- Security SEC-PFL-2: D entries are scoped by member and business, validated at read, expired, and purged in
  `clearStoredBusinessId`, `clearAdminSession` and `selectBusiness`, with a test each (5.1, 5.2).
- Correctness minors: 1 `lib/client.ts` imports and wraps the transports (3.1); 2 Duplicate and inline save added,
  `bulkLoading` is panel state (1.1, option A); 3 archive citations corrected (1.1); 4 e2e flake risk and the
  wait-for-UI rule (option C, 5.2, 6.3); 5 AI/KEY long POSTs and `apiPostOnce` opt-outs (5.2); 6 size M with the
  reason (5); 7 links for outside prior art (3.2); 8 `localStorage` chosen so a closed tab is covered (5.2).
- Security SEC-PFL-3 to 7: unconditional decrement and no count for refused requests; `apiPostOnce` decided; notice
  as text from the scoped list; single-flight ref reset in `finally` and on business switch; duplicate-tab false
  notice addressed by `localStorage` plus a per-tab id (5, 5.2); round 3 corrects this (below).

### Round 3 (2026-12-06, reviews of `160d21a6f`: correctness CHANGES_REQUESTED, security CONFIRMED with minors)

- Correctness BLOCKING-1: Duplicate is marked unwired on the page in 1.1 (as inline save); option A's `writing` covers
  Activate only; test 3 drops the Duplicate leg, and its `POST` is covered by test 8 or a hook-level test over the
  real transports. Wiring Duplicate in is not proposed.
- Correctness minor 1: `KeyAwarenessPanel.tsx:170, 198` are GET reads; 3.1 and 5.2 C item 2 now name `lib/client.ts`
  only for writes through `fetchWithAuthRetry`.
- Correctness minor 2: `lib/client.ts:4048` (`keyBuildCalendar`) is a write and stays counted; the opt-out example is
  `:3989` only, with the rule that a record-changing call stays counted even when AI-driven.
- Correctness minor 3 and security minor 5: the held `fetch` rejects with an `AbortError` when `init.signal` aborts,
  so test 5's timeout leg can settle.
- Correctness minor 4: the stub answers every GET the page makes (empty 200 by default) and holds only the write.
- Correctness minor 5: "no screen has to opt in" is now said of C only; D's coverage is its allow-list.
- Security minor 1: the hold bound is per transport; `refreshAccessToken` and both `fetchWithAuthRetry` attempts have
  no timeout; test 8's timeout case excludes `fetchWithAuthRetry`; the effect on the prompt and on the cross-tab rule
  is stated (5.2 C item 5).
- Security minor 2: "avoided" withdrawn; the tab id is now minted per load and kept in memory, with a
  `BroadcastChannel` liveness check instead of a time bound, marked to be measured (5.2 D item 2).
- Security minor 3: ids come only from full-path anchored allow-list patterns and must be UUIDs; test 7 adds a
  pay-page write with a token-shaped fixture that must appear in no storage key or value.
- Security minor 4: the member id is the access token's subject (`tokenSubject`, as the refresh code uses); nothing is
  recorded when it is unknown or an admin token is in use.
- Security minor 6: test rules stated (no skip/todo/only, no `expect` in a swallowed `catch`, no blanket dialog
  accept in e2e) (5.1).

### Round 4 (2026-12-06, reviews of `7da62f82f`: correctness CHANGES_REQUESTED, security CONFIRMED with minors)

- Correctness BLOCKING-1 (part 1): test 6 now ends the old document explicitly (a test-only teardown that closes its
  channel and clears its in-memory tab id, or a per-document stubbed channel pair), then advances fake timers past the
  liveness wait; deleting `BroadcastChannel` to reach green is forbidden.
- Correctness BLOCKING-1 (part 2) and security MINOR-B: new test 7b covers the liveness rule: a live tab answers (not
  reported), nobody answers (reported), a duplicated tab, `BroadcastChannel` absent (reported), a malformed or
  other-id answer ignored, and an answer never changing an entry.
- Security MINOR-A: the liveness messages are specified (fixed channel name, ping and answer carry only the tab id, a
  document answers only for its own tab id, shapes validated, an answer can only hide a notice); D item 2 says `tab`.
- Security MINOR-C: test 7's token leg asserts the pay-page `POST` reached the stubbed `fetch`, then enumerates every
  key and value of both storages.
- Correctness MINOR-1: the page test's stored token is a JWT with a `sub` and no admin token is present (5.1).
- Correctness MINOR-2: a `product.bulk` entry stores only the business id and shows the generic notice (5.2 D item 1).

### Round 5 (2026-12-06, reviews of `541aeefb4`: correctness CHANGES_REQUESTED, security CONFIRMED with minors)

- Correctness BLOCKING-1: test 7b now requires answers to arrive before the wait expires: an in-memory channel pair
  that delivers at once (or awaiting real delivery before advancing timers). It notes that Node `BroadcastChannel`
  delivery is not driven by fake timers. Cases (v) and (vi) are built on (i)'s setup, and (v) has a valid-answer
  control.
- Security MINOR-2: new case 7b (vii): a document does not answer a ping for another tab id.
- Correctness MINOR-1: test 6 restores "do not release": the old held write is never released and the timer advance
  stays under the 30 s write timeout. The teardown clears in-memory state only, never touches either storage, and
  never calls the report path.
- Correctness MINOR-2: `afterEach` closes every channel endpoint, and each case mints a fresh tab id.
- Consistency: test 6's rule now forbids deleting `BroadcastChannel` or replacing it with anything that skips the
  ping-and-answer logic, and explicitly allows 7b's in-memory channel pair.
- Security MINOR-1: the in-memory channel pair is preferred for test 6. A teardown export, if used, is a module export
  only, never on `window` or any global, never called from app code, gated to the test environment, and does not
  touch storage.

### Round 6 (2026-12-06, reviews of `6cfc84a8c`: both CONFIRMED with minors)

- Correctness M1: 7b (v) and (vi) use the same harness and timing as (i), with answers posted by a raw test endpoint
  and no live D instance holding that tab id.
- Correctness M2: the in-memory pair delivers in a microtask, skips the sending endpoint, dispatches `{ data }` to
  `onmessage` and `'message'` listeners, clones the data, and honours `close()`; the `setImmediate`-loop alternative
  is dropped, with the reason.
- Correctness M3: 7b (vii) has a positive control: a ping for the document's own tab id produces an answer.
- Security M1: 7b (ii) asserts no notice just before the wait ends.
- Security M2: the pair lives in one shared helper whose `afterEach` closes every endpoint and restores the global,
  used by test 6's file too (the vitest config does not set `unstubGlobals`).
