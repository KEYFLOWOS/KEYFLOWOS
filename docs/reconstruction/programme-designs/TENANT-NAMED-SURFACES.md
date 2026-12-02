# Surfaces named after a test business: list and rename plan

Packet: GEN-NO-TENANT-HARDCODE. Ruling: D-388 (2026-12-02). Status: **proposal, awaiting the owner's decision.
Nothing is renamed by this packet.**

D-388: Continental HVAC, Med Domain and Caribbean Hearing Solutions are test businesses. KEYFLOWOS and KEY
must serve any business that runs like them, and a business-specific value comes from that business's own
settings. A named business may appear in fixtures, seed data, journeys, e2e, tests and evidence, never as a
branch in product code.

## 1. What the census found on main (dd6fdb05a)

The census (`scripts/ci/tenant-hardcode-census.spec.mjs`, scanner `scripts/ci/tenant-hardcode-census.mjs`)
scans 2,985 product files: `apps/<app>/src` (server, web, voice-agent), `packages/<pkg>/src`,
`apps/server/scripts` (operator scripts run against production), `apps/server/api`,
`apps/web/next.config.ts`, `apps/web/sentry.*.config.ts` and the `.js` files under `apps/web/public`. It
leaves out spec and test files, `__tests__`/`__fixtures__`/`__mocks__` directories and the two web test
harness directories (`apps/web/src/test/`, `apps/web/src/test-fixtures/`). Only JS, TS and JSON files are
scanned; `.md`, `.css` and other files are not (none names a business today). Any tracked JS, TS or JSON
file under `apps/` or `packages/` that product code imports by a relative path, the web `@/` alias or a
`@keyflow/*` workspace path is scanned too, even when it is excluded or outside those directories (none is
today). Imports resolve as TypeScript resolves them (`./x.js` reaches `x.ts`, a directory its `index`
file); third-party packages and other aliases are not followed. It searches string literals, template
text, regex-literal bodies, identifiers and JSX text for the business names, slugs, journey ids, test ids
and the single words `chs` and `continental`. Strings are also read with `.`, `/`, `,`, `@`, URL encoding
(`%20`) and regex syntax as separators, after one level of JS escaping is undone, so
`new RegExp('med.?domain')`, `new RegExp('med\\s+domain')`, `'med.domain.bb'` and `'med%20domain'` are
found.

- **Branches on a named business in product code: none.** No product code compares a business name, slug
  or id with a test business, in a string, a regex or an identifier.
- **Named surfaces: one module, `continental-ops`.** It is named after a test business but holds general
  trade and stock operations. 47 hits name it: 44 string literals in 15 product files, and the
  `ContinentalOpsModule` class name 3 times (its declaration and two uses in `app.module.ts`). ALLOW lists
  each with the reason "rename pending owner decision (D-388)".
- **One false positive:** `chs=` in the QR chart URL in `apps/web/src/components/ui/share-link-modal.tsx` is
  the chart image-size parameter. It is not a business name, and ALLOW lists it with that reason.
- **Comment mentions (16): information only.** Comments in `governance/relationship-crm.*` and
  `continental-ops/serial-warranty.types.ts` name the three businesses as the source of a requirement.
  Comments in `stock-lock-order.ts`, `flow-tool-registry.ts`, `inventory/page.tsx` and the
  continental-ops services name the module. None of them changes behaviour. They could be reworded when
  the module is renamed.

ALLOW can only shrink. Three gate ledgers in `scripts/os/ledger-sizes.mjs` hold it there:
`tenant.named_business_allow` (12 entries) and `tenant.named_business_allow_ceiling` (12) pin the entries,
and `tenant.named_business_allowed_hits` (48) pins the hits the entries let through. Each entry also
carries the exact count of hits it lets through, and the spec checks every count, so moving a hit from one
entry to another without editing the counts fails, even when the total stays 48. A directory entry may only
be one of the two named-surface directories (the server module and the web pages under
`/app/continental-ops`), and the spec pins the sorted list of entry paths. A word in an entry that no
longer matches anything fails the spec.

Four moves are protected by review, not by a ledger. Each is a visible diff in a rename-pending surface,
and none can reach a file that no entry names:
- inside one entry, removing a hit and adding one in another file that the same entry already covers;
- inside one entry, adding a word to its hits while removing an equal number of hits of another word (not
  possible on today's tree, where each word of a multi-word entry occurs once);
- moving a hit between entries while editing both counts, so that their sum and the ledger are unchanged;
- re-pointing an exact-file entry to another file and moving its hits there (this also edits the pinned
  path list in the spec).
Each rename below removes its entries and lowers the ledgers.

The scope cannot be narrowed by editing the scanner alone. The spec keeps its own literal copy of the
scanned extensions, the product directories and the exclusions, applies it to `git ls-files apps packages`,
and fails if any file it selects is not among the files the census scanned. A change to the scanner's
regexes, its path filter or the way it reads files therefore fails the spec. Narrowing the scope needs an
edit to the spec itself, which is a CI-gating file and a visible diff. There is no file-count window, so a
PR that adds or deletes product files needs no change to the census.

## 2. The surfaces

The module holds six controllers and six services. None of them is specific to an HVAC importer: the
operations are delivery notes, goods receipts (GRN), payment receipts, stock counts, serial numbers and
warranties with import SLAs, and field dispatch with QR bookings. Any business that buys, stocks, sells
and services goods runs these.

| # | Surface | Current name | Where it is referenced |
|---|---|---|---|
| S1 | Server module directory and class | `apps/server/src/modules/continental-ops/`, `ContinentalOpsModule` | `apps/server/src/app.module.ts` (import and `imports:`). Tests import its files: `apps/server/test/marketplace-routing-concurrency.integration.test.ts`, `apps/server/test/sweep-inventory-storefront-scope.integration.test.ts` and the specs in the directory. A comment in `apps/server/src/modules/ai/inventory-tools.spec.ts` names it |
| S2 | REST prefix | `continental-ops/businesses/:businessId/{delivery-notes,receipts,goods-receipts,stock-counts,serial-warranty,dispatch}` | The six `@Controller(...)` decorators in the module. The web client is `apps/web/src/lib/api/continental-ops.ts` (20 calls). Tests: `apps/server/test/census-hidden.integration.test.ts:639` and `apps/server/test/sweep-inventory-storefront-scope.integration.test.ts:413,449` |
| S3 | Hidden-module key | `continental_ops` (label "Continental operations") | `packages/shared/src/v1-modules.ts:324` and `@HiddenModuleWrites('continental_ops', 'revenue')` on `ReceiptController`. Tests: `apps/server/src/core/config/rest-scope-census.spec.ts:3007` and `apps/server/test/census-hidden.integration.test.ts:156`. This is not a permission scope (the write scope is `revenue`) and no database row stores it. It reaches the web only as a computed answer of `GET /identity/businesses/:businessId/legacy-modules`, and the owner-run usage-count report (`apps/server/scripts/v1-module-usage-count.ts`, D-148) is keyed by it |
| S4 | Web pages | `/app/continental-ops/{delivery-notes,goods-receipts,receipts,stock-counts}` | `apps/web/src/app/app/continental-ops/*/page.tsx`. Links in `apps/web/src/app/app/financial-flow/page.tsx:523-526`. Route table `apps/web/src/lib/app-page-routes.ts:55-58`. The hidden route `/app/continental-ops` in `v1-modules.ts`. Tests: `apps/web/src/lib/__tests__/nav-reachability.spec.ts:89-92` and `apps/server/test/v1-module-usage-count.integration.test.ts:426` |
| S5 | Web API client module | `@/lib/api/continental-ops` | The four pages in S4 |
| S6 | Architecture records and docs (generated or declarative) | `continental-ops` | `architecture/module-registry.yaml:306`, `architecture/route-registry.yaml:93-99`, `architecture/data-ownership.yaml`, `architecture/inventory.json`, `architecture/dependencies.json`, `architecture/journeys/module-manifest.json`, the `serverModule`/`webRoute` fields of the CHS and Continental journey files, and the generated system map `docs/system-map/data/{edges,files,models,modules,routes,web-api-calls}.csv` (from `scripts/system-map/generate.mjs`). About 11 older docs also name the module; they are dated records and stay as written |
| S7 | Stored audit rows | `/continental-ops/businesses/:businessId/...` in `business_events.metadata.route` | `BusinessEventInterceptor` is a global `APP_INTERCEPTOR` (`apps/server/src/app.module.ts:271`). For every POST/PUT/PATCH/DELETE with a `:businessId` it writes `metadata.route = req.route.path` (`business-event.interceptor.ts:212,242`). Every write to the module has stored the old prefix in this append-only table. `business-event.service.ts` reads by `metadata.route` (the CRM contact-child routes today, none of them in this module) |

The Prisma models (`DeliveryNote`, `GoodsReceipt`, `StockCount`, `Receipt`, serial and warranty tables)
already have general names. Their tables do not change, so no schema migration is needed.

Checked and not affected: no permission scope uses the name (the module's scopes are `storefront`,
`bookings` and `revenue`); no KEY tool name, analytics event name or Activity `module` value uses it (the
mentions in `flow-tool-registry.ts:1326` and `stock-lock-order.ts:56` are comments, and the module writes no
`module:` or `eventType` of its own); no business setting or JSON column stores the module key.

## 3. Proposed general name

| Option | Shape | Module key | Label | For | Against |
|---|---|---|---|---|---|
| **A (recommended)** | One module `trade-ops` | `trade_ops` | "Trade operations" | Covers the whole module in one packet: buying (GRN), selling (delivery notes, receipts), stock, after-sale (serials, warranties) and field dispatch. Fits importers, distributors, clinics that sell devices and installers | Generic, so the label needs one line of help text. "Trade" can also read as "the trades" (tradespeople), which echoes the HVAC origin; the help text should say "buying, stocking, selling and servicing goods" |
| B | One module `goods-ops` | `goods_ops` | "Goods operations" | Clear for the stock-moving half | Undersells payment receipts, warranties and dispatch, which are services, not goods |
| C | Dissolve the module into the domains that already own each operation | each owner's existing key | each owner's label | The cleanest end state: GRN to `procurement`/`supplier`, stock counts and serials to `core/inventory`, payment receipts and delivery notes to `commerce`, dispatch to `bookings`. No new generic name at all | Several packets, more files than one packet allows, and each move touches a module with its own invariants and ledgers (stock locks, balance arithmetic, booking scope). The hidden-module key and its usage history split across owners |

**Recommendation: A, `trade-ops` / `trade_ops`, now**, because it removes the test-business name in one
bounded packet with aliases and no behaviour change. C is the better long-term shape; it can follow later,
operation by operation, from `trade-ops` (each move is then a normal refactor, not a rename of a name
D-388 forbids). If the owner prefers to go straight to C, the alias steps below still apply to each moved
prefix.

## 4. How old links keep working

The rename is additive first and subtractive later. No old link breaks during the deprecation window.

1. **REST (S2).** Each controller takes both prefixes. Nest accepts an array:
   `@Controller(['trade-ops/businesses/:businessId/receipts', 'continental-ops/businesses/:businessId/receipts'])`.
   The legacy prefix lives in one constant, for example `LEGACY_TRADE_OPS_PREFIX` in
   `modules/trade-ops/legacy-alias.ts`. A small interceptor adds `Deprecation: true` and
   `Link: </trade-ops/...>; rel="successor-version"` to responses served on the old prefix and logs a
   counter. Guards, `@HiddenModuleWrites` and scope metadata attach to the class, so both prefixes are
   gated identically. The REST scope census and the hidden-module census must list both paths during the
   window.
2. **Stored audit rows (S7).** `business_events` rows written before the rename keep
   `metadata.route = /continental-ops/...` and are never rewritten (the table is append-only evidence).
   During the window both route forms are written. Any reader that selects or groups by `metadata.route`
   must accept both prefixes, normalising through `LEGACY_TRADE_OPS_PREFIX`. No such reader exists for
   this module today; the rename packet adds a spec that pins it. The audit label (subject type and
   action) is inferred from the route's entity segments and the HTTP verb (`inferEventMeta`), never from
   the prefix, and no route rule names this module, so the label is the same on both prefixes.
3. **Web pages (S4).** Move the pages to `/app/trade-ops/...` and add permanent redirects in
   `apps/web/next.config.ts` `redirects()`, the same way `/app/control-tower` is handled there today:
   `{ source: '/app/continental-ops/:path*', destination: '/app/trade-ops/:path*', permanent: true }`
   (`:path*` also matches the bare path). Bookmarks and links in old emails keep working.
4. **Module key (S3).** Rename the key in `v1-modules.ts` to `trade_ops`. Add a read alias
   (`MODULE_KEY_ALIASES = { continental_ops: 'trade_ops' }`) where a key is looked up, so a caller that
   uses the old key still resolves. No database row stores the key, so no data migration is needed. The
   hidden route list carries both `/app/trade-ops` and `/app/continental-ops` until the redirect is
   removed. During the window `GET .../legacy-modules` answers **both** keys when the module has live
   data, so a browser tab still running the old web bundle (the service worker does not cache `_next`
   chunks, but an open tab keeps its bundle) still sees the module.
5. **Usage counts.** The owner-run usage-count report (D-148) is keyed by module key. The first report
   after the rename shows `trade_ops`; compare it with earlier `continental_ops` reports as one module.
   The rename packet notes the mapping in the report's output.
6. **Web client (S5).** Rename it to `@/lib/api/trade-ops` and point it at the new prefix. The web calls
   only its own server, so it needs no alias.
7. **Removal.** After one release with no traffic on the old prefix (from the deprecation counter), remove
   the REST alias, the key alias and the dual `legacy-modules` answer in a separate packet. Keep the web
   redirect, which costs nothing.

**What the census still allows during the window.** The ALLOW entries do not shrink to one file. Until the
removal packet they cover: the legacy prefix constant file; the `MODULE_KEY_ALIASES` map; the hidden route
`/app/continental-ops` in `v1-modules.ts`; and the redirect in `next.config.ts` (now in the census scope).
Each gets a narrow entry under the D-388 reason, and the ledgers drop from 12 entries / 48 hits to about
4 entries / 5 hits. The removal packet deletes all but the `next.config.ts` redirect entry.

## 5. What the migration would touch (estimate)

- Server: move 19 files (`git mv`, imports only), change 6 `@Controller` decorators and 1 `@HiddenModuleWrites`
  key, add 1 alias file, 1 interceptor and its spec, update `app.module.ts`, make `legacy-modules` answer the
  old key during the window, and add a spec that a `metadata.route` reader accepts both prefixes.
- Shared: 1 entry in `packages/shared/src/v1-modules.ts` (key, label, routes) and the alias map.
- Web: move 4 page directories, rename the API client and update its 20 paths, update 4 links in
  `financial-flow/page.tsx`, 4 rows in `app-page-routes.ts` and 1 redirect block in `next.config.ts`.
- Tests: `rest-scope-census.spec.ts`, `census-hidden.integration.test.ts`,
  `sweep-inventory-storefront-scope.integration.test.ts`, `marketplace-routing-concurrency.integration.test.ts`,
  `v1-module-usage-count.integration.test.ts`, `nav-reachability.spec.ts` and the comment in
  `inventory-tools.spec.ts`. Add new tests that the old REST prefix and the old web path still resolve.
- Architecture records: regenerate `inventory.json`, `dependencies.json` and `docs/system-map/data/*.csv`,
  and edit `module-registry.yaml`, `route-registry.yaml`, `data-ownership.yaml`, `journeys/module-manifest.json`
  and the journey `serverModule`/`webRoute` fields. The journeys are fixtures and keep their business names.
- Census: replace the 12 ALLOW entries with the window entries above and lower the three shrink ledgers.
- No schema or data migration, and no change to permission scopes or stored settings. Stored audit rows
  (S7) keep the old route and are read with both prefixes.

About 50 files. That is at the 50-file packet limit, so plan two packets: server, shared and census first
(with the REST and key aliases), then web, records and the redirect.

## 6. Owner decisions requested

1. Approve the rename: option A `trade-ops` / `trade_ops` ("Trade operations", with help text saying
   "buying, stocking, selling and servicing goods"), or option B, or option C (dissolve into the owning
   modules over several packets), or another name. Recommended: A now, C later if wanted.
2. Approve the alias approach (dual REST prefix with a deprecation header, a permanent web redirect, a
   module-key read alias, `legacy-modules` answering both keys, and both route prefixes accepted by any
   reader of `business_events.metadata.route`) and the removal rule (after one release with no traffic on
   the old prefix).
3. Optional: reword the 16 comment mentions to the general business type (for example "an importer that
   sells serialised units" instead of a business name) in the same rename packet.
