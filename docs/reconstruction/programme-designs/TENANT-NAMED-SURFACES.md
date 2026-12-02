# Surfaces named after a test business: list and rename plan

Packet: GEN-NO-TENANT-HARDCODE. Ruling: D-388 (2026-12-02). Status: **proposal, awaiting the owner's decision.
Nothing is renamed by this packet.**

D-388: Continental HVAC, Med Domain and Caribbean Hearing Solutions are test businesses. KEYFLOWOS and KEY
must serve any business that runs like them, and a business-specific value comes from that business's own
settings. A named business may appear in fixtures, seed data, journeys, e2e, tests and evidence, never as a
branch in product code.

## 1. What the census found on main (dd6fdb05a)

The census (`scripts/ci/tenant-hardcode-census.spec.mjs`, scanner `scripts/ci/tenant-hardcode-census.mjs`)
scans 2,961 product files in `apps/server/src`, `apps/web/src` and `packages/*/src`, leaving out specs,
tests, e2e, fixtures and seed data.

- **Branches on a named business in product code: none.** No product code compares a business name, slug
  or id with a test business, and no identifier is named after one.
- **Named surfaces: one module, `continental-ops`.** It is named after a test business but holds general
  trade and stock operations. 44 string literals in 15 product files name it. ALLOW lists each one with the
  reason "rename pending owner decision (D-388)".
- **One false positive:** `chs=` in the QR chart URL in `apps/web/src/components/ui/share-link-modal.tsx` is
  the chart image-size parameter. It is not a business name, and ALLOW lists it with that reason.
- **Comment mentions (16): information only.** Comments in `governance/relationship-crm.*` and
  `continental-ops/serial-warranty.types.ts` name the three businesses as the source of a requirement.
  Comments in `stock-lock-order.ts`, `flow-tool-registry.ts`, `inventory/page.tsx` and the
  continental-ops services name the module. None of them changes behaviour. They could be reworded when
  the module is renamed.

ALLOW can only shrink. A stale entry fails the spec, and `ALLOW_CEILING` pins the number of entries. Each
rename below removes its entries.

## 2. The surfaces

The module holds six controllers and six services. None of them is specific to an HVAC importer: the
operations are delivery notes, goods receipts (GRN), payment receipts, stock counts, serial numbers and
warranties with import SLAs, and field dispatch with QR bookings. Any business that buys, stocks, sells
and services goods runs these.

| # | Surface | Current name | Where it is referenced |
|---|---|---|---|
| S1 | Server module directory and class | `apps/server/src/modules/continental-ops/`, `ContinentalOpsModule` | `apps/server/src/app.module.ts` (import and `imports:`). Tests import its files: `apps/server/test/marketplace-routing-concurrency.integration.test.ts`, `apps/server/test/sweep-inventory-storefront-scope.integration.test.ts` and the specs in the directory |
| S2 | REST prefix | `continental-ops/businesses/:businessId/{delivery-notes,receipts,goods-receipts,stock-counts,serial-warranty,dispatch}` | The six `@Controller(...)` decorators in the module. The web client is `apps/web/src/lib/api/continental-ops.ts` (19 calls). Tests: `apps/server/test/census-hidden.integration.test.ts:639` and `apps/server/test/sweep-inventory-storefront-scope.integration.test.ts:413,449` |
| S3 | Hidden-module key | `continental_ops` (label "Continental operations") | `packages/shared/src/v1-modules.ts:324` and `@HiddenModuleWrites('continental_ops', 'revenue')` on `ReceiptController`. Tests: `apps/server/src/core/config/rest-scope-census.spec.ts:3007` and `apps/server/test/census-hidden.integration.test.ts:156`. This is not a permission scope (the write scope is `revenue`) and no database row stores it |
| S4 | Web pages | `/app/continental-ops/{delivery-notes,goods-receipts,receipts,stock-counts}` | `apps/web/src/app/app/continental-ops/*/page.tsx`. Links in `apps/web/src/app/app/financial-flow/page.tsx:523-526`. Route table `apps/web/src/lib/app-page-routes.ts:55-58`. The hidden route `/app/continental-ops` in `v1-modules.ts`. Tests: `apps/web/src/lib/__tests__/nav-reachability.spec.ts:89-92` and `apps/server/test/v1-module-usage-count.integration.test.ts:426` |
| S5 | Web API client module | `@/lib/api/continental-ops` | The four pages in S4 |
| S6 | Architecture records (generated or declarative) | `continental-ops` | `architecture/module-registry.yaml:306`, `architecture/route-registry.yaml:93-99`, `architecture/data-ownership.yaml`, `architecture/inventory.json`, `architecture/dependencies.json`, `architecture/journeys/module-manifest.json` and the `serverModule`/`webRoute` fields of the CHS and Continental journey files |

The Prisma models (`DeliveryNote`, `GoodsReceipt`, `StockCount`, `Receipt`, serial and warranty tables)
already have general names. Their tables do not change, so no database migration is needed.

## 3. Proposed general name

| Option | Server dir / REST prefix | Module key | Label | For | Against |
|---|---|---|---|---|---|
| **A (recommended)** | `trade-ops` | `trade_ops` | "Trade operations" | Covers the whole module: buying (GRN), selling (delivery notes, receipts), stock, after-sale (serials, warranties) and field dispatch. Fits importers, distributors, clinics that sell devices and installers | Generic. The label needs one line of help text |
| B | `goods-ops` | `goods_ops` | "Goods operations" | Clear for the stock-moving half | Undersells payment receipts, warranties and dispatch, which are services, not goods |

**Recommendation: A, `trade-ops` / `trade_ops`.**

## 4. How old links keep working

The rename is additive first and subtractive later. No old link breaks during the deprecation window.

1. **REST (S2).** Each controller takes both prefixes. Nest accepts an array:
   `@Controller(['trade-ops/businesses/:businessId/receipts', 'continental-ops/businesses/:businessId/receipts'])`.
   The legacy prefix lives in one constant, for example `LEGACY_TRADE_OPS_PREFIX` in
   `modules/trade-ops/legacy-alias.ts`. A small interceptor adds `Deprecation: true` and
   `Link: </trade-ops/...>; rel="successor-version"` to responses served on the old prefix and logs a
   counter. The census ALLOW entries shrink to that one file. Guards, `@HiddenModuleWrites` and scope
   metadata attach to the class, so both prefixes are gated identically. The REST scope census and the
   hidden-module census must list both paths during the window.
2. **Web pages (S4).** Move the pages to `/app/trade-ops/...` and add permanent redirects in
   `apps/web/next.config.ts` `redirects()`, the same way `/app/control-tower/:path*` is handled there today:
   `{ source: '/app/continental-ops/:path*', destination: '/app/trade-ops/:path*', permanent: true }`.
   Bookmarks and links in old emails keep working.
3. **Module key (S3).** Rename the key in `v1-modules.ts` to `trade_ops`. Add a read alias
   (`MODULE_KEY_ALIASES = { continental_ops: 'trade_ops' }`) where a key is looked up, so a caller or a
   stored reference that uses the old key still resolves. No database row stores the key, so no data
   migration is needed. The hidden route list carries both `/app/trade-ops` and `/app/continental-ops`
   until the redirect is removed.
4. **Web client (S5).** Rename it to `@/lib/api/trade-ops` and point it at the new prefix. The web calls
   only its own server, so it needs no alias.
5. **Removal.** After one release with no traffic on the old prefix (from the deprecation counter), remove
   the REST alias and the key alias in a separate packet. Keep the web redirect, which costs nothing. Each
   removal deletes its census ALLOW entry and lowers `ALLOW_CEILING`.

## 5. What the migration would touch (estimate)

- Server: move 19 files (`git mv`, imports only), change 6 `@Controller` decorators and 1 `@HiddenModuleWrites`
  key, add 1 alias file, 1 interceptor and its spec, and update `app.module.ts`.
- Shared: 1 entry in `packages/shared/src/v1-modules.ts` (key, label, routes) and the alias map.
- Web: move 4 page directories, rename the API client and update its 19 paths, update 4 links in
  `financial-flow/page.tsx`, 4 rows in `app-page-routes.ts` and 1 redirect block in `next.config.ts`.
- Tests: `rest-scope-census.spec.ts`, `census-hidden.integration.test.ts`,
  `sweep-inventory-storefront-scope.integration.test.ts`, `marketplace-routing-concurrency.integration.test.ts`,
  `v1-module-usage-count.integration.test.ts` and `nav-reachability.spec.ts`. Add new tests that the old
  REST prefix and the old web path still resolve.
- Architecture records: regenerate `inventory.json` and `dependencies.json`, and edit
  `module-registry.yaml`, `route-registry.yaml`, `data-ownership.yaml`, `journeys/module-manifest.json` and
  the journey `serverModule`/`webRoute` fields. The journeys are fixtures and keep their business names.
- No database migration. No change to tables, permission scopes or stored settings.

About 45 to 50 files. That fits one packet under the 50-file limit, or two packets: server and shared,
then web and records.

## 6. Owner decisions requested

1. Approve the rename: option A `trade-ops` / `trade_ops` ("Trade operations"), or option B, or another name.
2. Approve the alias approach (dual REST prefix with a deprecation header, a permanent web redirect and a
   module-key read alias) and the removal rule (after one release with no traffic on the old prefix).
3. Optional: reword the 16 comment mentions to the general business type (for example "an importer that
   sells serialised units" instead of a business name) in the same rename packet.
