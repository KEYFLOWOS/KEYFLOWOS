# RND-H-HYGIENE: the missing sweep wave S3, and the continental-ops rename

Gap R&D record under D-398 (`rnd/README.md`). Cluster `RND-H-HYGIENE`. Sources, all read on 2026-12-02:
- code on `origin/main` at `dd6fdb05a`;
- the open wave branch `wave/v1-wave-m202` at `6d04a0751` (PR #409), which carries the named-business census
  (`scripts/ci/tenant-hardcode-census.mjs` and its spec) and
  `docs/reconstruction/programme-designs/TENANT-NAMED-SURFACES.md`;
- the board branch `coord/board` at `066c5e5b2`;
- the control-room comments #273 7267860888 and 7268687162.

Read-only: nothing was changed and no test suite was run. Line numbers are on `origin/main` unless a branch is named.

Public repository: test-business names appear only as the existing module and route name `continental-ops`, which the
public design document already names (D-388).

Gaps in this record:
- **FU-L-025** (P3, docs, source S2): "Retire sweep S3 in writing".
- **FU-L-059** (P2, both, source D-394): "Rename continental-ops to trade-ops (option A of TENANT-NAMED-SURFACES.md),
  old routes and module key kept as aliases, `business_events` rows never rewritten (D-394, OQ-HB-13, D-388)".

## 0. Summary

1. **FU-L-025's premise is refuted. Sweep wave S3 has a record, and its work is not on main.**
   - D-383 (D) says: wait for **the server lane's** pointer; retire in writing if there is none. PROGRAMME-PLAN-001
     records the answer to `H1-Q11` as "ruled (D-383): wait for the server lane; retire in writing if no record".
   - The server lane gave no pointer. The record found is the Claude lane's own sweep plan, #273 7268687162
     (2026-11-30). Its wave table reads "S3 deps / monitoring | P323 | 20 files". P378 was held back behind a
     CONTRADICTION.
   - The conclusion still holds: `H1-Q11`'s recorded answer turns on whether a record exists ("retire in writing if no
     record"), not on which lane wrote it. A record exists, so S3 is not retired.
   - P323 (FU-WEB-SENTRY-NEVER-INIT: the web's Sentry setup never runs) is `returned` on the board. Its branch
     `pkt/V1-FU-WEB-SENTRY-NEVER-INIT` (`2e43e1c4c`, R5, never reviewed) is not merged and is 502 commits behind main.
     No commit subject on main names P323 or P378. Every other sweep packet (P240, P241, P262, P270, P338, P348, P31,
     P347, P243, P319, P371, P327, P339) has commits on main.
   - Neither P323 nor P378 is in `WORK-LEDGER.json`, `PROGRAMME-PLAN-001.json` or `V1-PLAN-RECUT.json`.
   - So "retire" would drop a launch-track web gap that is still open: on main, `apps/web` has
     `sentry.*.config.ts` but no `instrumentation.ts`, no `instrumentation-client.ts` and no `withSentryConfig`. The
     server already has a basic scrubber (`core/sentry/sentry.module.ts:15-33`: three headers and two body keys); only
     the web scrubber is missing from main.
   - The same comment chain answers the other half of `H1-Q11`: the "sw.js" item is "`sw.js` cache busting" in the
     owner's approval, #273 7267860888. RND-F already folds that into H1-S1-SWJS-HARDENING, whose `scope` already
     cites that comment; only its `existing_state` is stale.
   - Recommendation:
     - answer `H1-Q11` in writing inside the plan's own reconcile packet, H1-S1-SWEEP-RECONCILE (no new docs packet);
     - re-cut P323 as a web packet;
     - keep P378 as its own ledger row (`rnd.cluster: RND-H-HYGIENE`): RND-F packet 5 does not cover its high runtime
       advisories;
     - add a guard so a board row can no longer be lost when the ledger replaces the board. BOARD-REFRESH is in flight
       and would do exactly that: by a text match, about 110 open board rows are named nowhere in the ledger or the two
       plans.
2. **FU-L-059 is confirmed and measured.** The rename touches:
   - 19 product files with 48 matching lines (outside tests, excluding the four service header comments; the census
     counts 47 hits in 11 entries for this module);
   - 7 test files;
   - a 19-file module directory;
   - 6 REST prefixes carrying 42 handlers (30 of them writes);
   - 4 web pages;
   - 1 hidden-module key;
   - 0 named events;
   - 7 architecture records (3 of them gated in CI) and 6 generated system-map files.
   Production `business_events` rows carry the old route in `metadata.route` for each write the module served. They
   are never rewritten, and no reader keys on this prefix today. The design's alias plan holds, with four corrections
   found by reading the code:
   - (i) `rest-scope-census.spec.ts:193` reads a controller's first argument as one quoted string, so the design's
     array prefix `@Controller([new, old])` would be misread by the route census. Recommended: one rewrite middleware
     instead, the same contract with one prefix in the route table;
   - (ii) the repository's redirect convention is 307 (`permanent: false`, `apps/web/next.config.ts:116-142`), not the
     308 the design proposed, because a cached 308 cannot be moved later and option C may move these pages again;
   - (iii) RFC 9745's `Deprecation` header carries a date (`@<epoch-seconds>`), not `true`;
   - (iv) `scripts/ci/verify-journey-maps.mjs` (gating in `ci-cd.yml`) checks that every `serverModules` and `webRoutes`
     entry in `architecture/journeys/module-manifest.json`, and each journey step's `serverModule` and `webRoute`,
     exists on disk, so each packet must update the manifest and the journey steps for what it moves.
   Two packets (server, then web) and a later alias-removal packet. The census allow-list shrinks 12/48 → 8/36 →
   4/4 → 2/2 (entries/hits), with the legacy prefix constant beside the middleware in `app-bootstrap.ts` and the key
   alias in `legacy-modules.service.ts` (two files, so two entries; section 3 lists each).

Verdicts: FU-L-025 refuted as worded (the record exists); the underlying gap (P323 unmerged and untracked) is
confirmed. FU-L-059 confirmed, with four corrections to the design.

## 1. Inventory

| Gap | What is wrong (verified) | Verdict | Packet |
|---|---|---|---|
| FU-L-025 | `H1-Q11` treats S3 as unrecorded; the record is the Claude lane's own sweep plan, #273 7268687162 (S3 = P323; P378 held back). P323's branch is unmerged; P323 and P378 are in no ledger or plan. `H1-S1-SWEEP-RECONCILE.existing_state` says "no S3 branch"; `H1-S1-SWJS-HARDENING.existing_state` says no record names the sw.js item (its `scope` already cites 7267860888). `H1-BETA-OBSERVABILITY`'s `existing_state` says "Sentry scrubbing exist[s]": the server's scrub covers three headers and two body keys (`sentry.module.ts:15-33`), but the web scrubbing is only on P323's branch | Premise refuted; the gap behind it confirmed | Folded into H1-S1-SWEEP-RECONCILE; new `WEB-ERROR-REPORTING-RECUT`; P378 its own ledger row; guard folded into BOARD-REFRESH |
| FU-L-059 | The module, its 6 REST prefixes, its key `continental_ops`, its label and 4 web pages are named after a test business (D-388) | Confirmed | `TRADE-OPS-RENAME-SERVER`, `TRADE-OPS-RENAME-WEB`, later `TRADE-OPS-ALIAS-REMOVAL` |

## 2. Evidence by gap

### 2.1 FU-L-025: sweep wave S3

- **Evidence.**
  - Record of S1-CLAUDE-WEB-SWEEP (`V2-BETA-CONVERGENCE-PLAN.json:355`, "waves S1-S6 (15 branches) + Web Tier 1
    hardening (... sw.js)"): #273 7268687162 lists S1 (P240, P241), S2 (P338, P348, P262, P270), S3 (P323), S4 (P347,
    P31, P243), S5 (P319, P371, P327) and S6 (P339), and says P378 "waits on its CONTRADICTION #273 7252511660 and a
    re-scope". That is 14 packets plus P378: the "15 branches".
  - `git log origin/main` matches every sweep packet id except P323 and P378.
  - `coord/board`: P323 `returned` (R4 recorded in the row; R5 `2e43e1c4c` "not yet recorded" per 7268687162), P378
    `returned`. P407 (scrub residuals) and P368 (unused `web-vitals` after P323) are follow-ups of P323, both open.
  - `pkt/V1-FU-WEB-SENTRY-NEVER-INIT` vs main: 21 files, among them `apps/web/src/instrumentation.ts`,
    `instrumentation-client.ts`, `lib/sentry-options.ts`, `next.config.ts`, ten `sentry-*.test.ts` files and
    `pnpm-lock.yaml`. None of these is on main.
  - Main's `apps/web/sentry.client.config.ts:3-15` calls `Sentry.init` with Replay `maskAllText: false,
    blockAllMedia: false`. Nothing loads that file today (no `withSentryConfig`, no instrumentation file), so it is
    inert. A later change that wires it as written would record unmasked screen text. P323's rounds ruled "Replay off"
    and added scrubbing (board row).
  - The plan text built on the assumption:
    - `PROGRAMME-PLAN-001.json` `H1-Q11` ("Neither has a board row, branch or commit on main");
    - `H1-S1-SWEEP-RECONCILE.existing_state` ("no S3 branch and no S3 commit subject was found on main");
    - `H1-S1-SWJS-HARDENING.existing_state` ("no board row ... names a service worker change"; the record is
      7267860888, which the packet's `scope` already cites, so only `existing_state` is stale);
    - `H1-BETA-OBSERVABILITY.existing_state`, beginning "partial: admin-analytics, diagnostics and Sentry scrubbing
      exist": the web scrubbing is only on P323's branch; the server's scrub (`core/sentry/sentry.module.ts:15-33`)
      covers three headers (`authorization`, `x-api-key`, `cookie`) and two body keys (`password`, `token`).
- **Root cause.**
  - The sweep's wave grouping lived in one control-room comment, and its packets lived on the board.
  - When the programme moved to PROGRAMME-PLAN-001 and then to the ledger (D-391), board rows were not imported. The
    plan writer searched branches and commit subjects for "S3", which is a wave label and was never in a subject.
  - The test-of-record was "is it on main", not "is it anywhere we track".
- **Prior art inside.**
  - H1-S1-SWEEP-RECONCILE already exists for exactly this (docs, XS, RED: "a script check lists every returned sweep
    branch whose test files are absent from main").
  - RND-F packet 5 `DEP-ADVISORY-REGISTER` owns an overrides register on main, with no live advisory read; its
    per-advisory register is for moderate and low findings, and it keeps the high blocking level with the live check
    left to the watchdog. P378 is about high runtime advisories on `apps/web` paths (board row), which packet 5's RED
    and GREEN do not mention. P378's branch (`b37b5bc9e`, 502 commits behind) is stale against today's lockfile.
- **Prior art outside.** Sentry's Next.js manual setup (the instrumentation files are what call `init`):
  <https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/>. Session Replay privacy defaults (mask
  all text):
  <https://docs.sentry.io/platforms/javascript/session-replay/privacy/>.
- **Options.**
  - (1) Retire S3 as worded. This loses P323, which is a real gap.
  - (2) Answer `H1-Q11` with the record, correct the plan text, and track P323 and P378.
  - (3) As (2), plus a board-to-ledger import check so the class cannot recur.
- **Recommendation: (3).**
  - FU-L-025 folds into H1-S1-SWEEP-RECONCILE, whose table names S3 = P323 (P378 held back) and the sw.js record.
  - New packet `WEB-ERROR-REPORTING-RECUT` (section 3).
  - P378 stays its own ledger row, with `rnd.cluster: RND-H-HYGIENE` and `rnd.state: needed`, rather than a fold into
    RND-F packet 5, which as written would lose it. The row's work: re-measure P378's high runtime advisories on
    `apps/web` paths on main, and fix each or register it with an exit.
  - The guard folds into BOARD-REFRESH.

### 2.2 FU-L-059: rename continental-ops

- **Evidence (measured on main; the same counts on M202).**

  | What | Count | Where |
  |---|---|---|
  | Product files naming it | 19 files, 48 lines (matching `continental[-_ ]?ops` or "Continental operations" outside tests, excluding the four service header comments) | Server 10 (`app.module.ts`, `module.ts`, 6 controllers, 2 comments in `stock-lock-order.ts` and `flow-tool-registry.ts`); web 8 (4 pages, `financial-flow/page.tsx:523-526`, `inventory/page.tsx` comment, `lib/api/continental-ops.ts` with 20 calls, `app-page-routes.ts` 4 rows); shared 1 (`v1-modules.ts:324-327`) |
  | Test files naming it | 7 files, 23 lines | `rest-scope-census.spec.ts:3007`, `census-hidden.integration.test.ts:156` and `:639`, `sweep-inventory-storefront-scope.integration.test.ts`, `marketplace-routing-concurrency.integration.test.ts`, `v1-module-usage-count.integration.test.ts:426`, `inventory-tools.spec.ts` (comment), `nav-reachability.spec.ts:89-92` |
  | Module directory | 19 files (15 source, 4 specs) | `apps/server/src/modules/continental-ops/` |
  | REST prefixes | 6, carrying 42 handlers (30 writes, 12 reads) | delivery notes 7, dispatch 9, goods receipts 6, receipts 5, serial-warranty 9, stock counts 6. All behind `AuthGuard` and `BusinessGuard`; none public |
  | Module keys | 1, `continental_ops` | `v1-modules.ts:324` (hidden, `defer-v1plus`), `@HiddenModuleWrites('continental_ops', 'revenue')` (`receipt.controller.ts:7`). No permission scope, no database row, no feature flag yet |
  | Events | 0 named events; 30 write handlers recorded through `BusinessEventInterceptor` | The interceptor stores `metadata.route = req.route.path` (`business-event.interceptor.ts:212, :242`); the audit label comes from entity segments and the verb, not the prefix (`:280-300`). Readers of `metadata.route`: `business-event.service.ts:96` and `contact-privacy.service.ts:1181`, both for contact routes only. Production row count not measured (no production access, by rule) |
  | Records | 7 architecture files, 6 system-map CSVs | `architecture/journeys/module-manifest.json:9, :12-14, :25, :29` and two journey files (checked by `verify-journey-maps.mjs` in `ci-cd.yml`); `module-registry.yaml`, `route-registry.yaml`, `data-ownership.yaml`, `inventory.json`, `dependencies.json` (generated or declarative, not gated); `docs/system-map/data/*.csv` (generated). About 11 dated docs keep the old name as written |
  | Census (M202) | 12 entries, 48 hits (11 entries / 47 hits for this module, 1 / 1 for the QR `chs=` parameter) | `tenant-hardcode-census.mjs:108-195`; ledgers `tenant.named_business_allow`, `_allow_ceiling`, `_allowed_hits` (`scripts/os/ledger-sizes.mjs:111-113`), all shrink-only |

  Path-keyed machinery that an alias must not split:
  - `RateLimitGuard` keys on the handler name (`rate-limit.guard.ts:25`), which is safe under any alias;
  - `IdempotencyInterceptor` keys on `req.route.path` (`idempotency.interceptor.ts:60`), but no handler in this module
    uses it;
  - `LoggingInterceptor` labels by route pattern (`logging.interceptor.ts:23`), so metrics split under a dual prefix.

- **Root cause.** The module was built for one test business's requirements (the S2-E1/E2 and S2-E3 epics) and named
  after it. Until GEN-NO-TENANT-HARDCODE (M202), nothing checked product code for business names. D-388 now forbids
  it, and D-394 ruled the rename (OQ-HB-13, OQ-RENAME-CONTINENTAL-OPS: "rename, keep old links as aliases").
- **Prior art inside.**
  - `TENANT-NAMED-SURFACES.md` sections 2 to 5 (M202): the surface table, option A, and the alias plan. This record
    adopts it except for the four corrections below.
  - The web redirect convention: `next.config.ts:116-142`, 307s since NAV-A1.
  - The hidden-module key validation: `legacy-modules.service.ts:20`, `KNOWN_MODULE_KEYS`.
  - The census and its shrink-only ledgers.
- **Prior art outside.**
  - Expand and contract (parallel change): <https://martinfowler.com/bliki/ParallelChange.html>.
  - `Deprecation` header, RFC 9745: <https://www.rfc-editor.org/rfc/rfc9745>.
  - `Sunset`, RFC 8594: <https://www.rfc-editor.org/rfc/rfc8594>.
  - `successor-version` link relation, RFC 5829: <https://www.rfc-editor.org/rfc/rfc5829>.
  - 307 and 308 semantics, RFC 9110 sections 15.4.8 and 15.4.9:
    <https://www.rfc-editor.org/rfc/rfc9110#section-15.4.8>.
  - Next.js redirects: <https://nextjs.org/docs/app/api-reference/config/next-config-js/redirects>.
- **Corrections to the design.**
  1. **REST alias mechanism.** The design uses `@Controller([new, old])`.
     - `rest-scope-census.spec.ts:191-193` takes `args(controller)[0]` as text and unquotes it, so an array literal
       becomes one malformed prefix and neither path is listed.
     - Eight more specs read `@Controller` by AST (`public-surface.spec.ts`, `public-surface-ast.spec.ts`,
       `rest-read-scope-census.spec.ts`, `route-shadowing.spec.ts`, `webhook-ingress-census.spec.ts`,
       `key-cortex-tenant-binding.spec.ts`, `key-cortex-audit.controller.spec.ts`, `job-role-tool-families.spec.ts`).
       Not each was checked, and no controller on main uses an array.
     - The alternative keeps one prefix in the route table: an Express middleware registered in `configureNestApp`
       (`app-bootstrap.ts`, which runs before Nest's own middleware is bound at listen). It rewrites
       `^/continental-ops/businesses/` to `/trade-ops/businesses/` and sets `Deprecation: @<epoch>`,
       `Link: <...>; rel="successor-version"` and a counter.
     - Guards, scopes, the hidden-module decorator, every census and the audit label then see one route.
     - New `business_events` rows store the new prefix whichever URL was called. Old rows keep the old one, so a
       `normaliseLegacyRoute` helper is the one place a future reader maps them.
     - This is the same contract as the design's section 4.1. D-394 item (13), OQ-HB-13 and OQ-RENAME-CONTINENTAL-OPS
       rule only "renamed to `trade-ops` with old routes and keys kept as aliases", not the array mechanism, so the
       middleware is within the ruling.
     - `req.originalUrl` keeps the old path after the rewrite. Its two readers on main
       (`phone-voice.controller.ts:157`, `whatsapp.controller.ts:513`) are outside this module.
     - Packet 2's alias specs must mount `configureNestApp`, as `call-log-list-paging.integration.test.ts` does; a
       suite that builds the app without it does not see the alias.
  2. **Web redirect.** `{ source: '/app/continental-ops/:path*', destination: '/app/trade-ops/:path*', permanent: false }`.
     This is a 307, as every redirect in the file is: `next.config.ts:116-122` explains that a cached 308 cannot be
     moved, and option C may move these pages again.
  3. **Header value.** `Deprecation` takes an RFC 9651 date (`@1767225600`), not `true`. A `Sunset` date is added when
     the removal packet is scheduled.
  4. **Journey manifest.** `verify-journey-maps.mjs:45-68` collects `apps/server/src/modules/*` and the web app routes
     from disk and fails on a manifest entry that does not exist; `validateJourneyArtifacts` (around :244-249) also
     checks each journey step's `webRoute` and `serverModule`. Packet 2 must change `serverModules` (and the two
     journey files' `serverModule`) in the same commit as the `git mv`. Packet 3 must do the same for the manifest's
     `webRoutes` and for the four `/app/continental-ops/*` step `webRoute`s (`continental-hvac.journey.json:29, :37,
     :65`; `caribbean-hearing-solutions.journey.json:73`).
  Also, from the hidden-module wiring:
  - `v1-modules.ts` routes must list both `/app/trade-ops` and `/app/continental-ops` from packet 2 until packet 3's
    redirect is live, or the old pages lose their hidden-module gating while they still render;
  - `GET .../legacy-modules` answers both keys during the window, through a `MODULE_KEY_ALIASES` read in
    `legacy-modules.service.ts`, so an open tab on the old bundle still sees the module;
  - if NAV-B-HIDE adds a build flag for this module, its name follows the key (`NEXT_PUBLIC_FF_TRADE_OPS`), so the
    rename should land first.
- **Options.**
  - (A) `trade-ops` now, aliases, two packets. This is what D-394 ruled.
  - (B) `goods-ops`.
  - (C) Dissolve the module into its owning domains.
  The ruling picks A. C stays possible later, and the 307 keeps that door open.
- **Recommendation: A, in two packets plus a removal**, in section 3.

## 3. Recommendation: packets, in order

| # | Id | Lane | Size | Gaps | RED (fails on main) | GREEN | Rulings |
|---|---|---|---|---|---|---|---|
| — | H1-S1-SWEEP-RECONCILE (plan packet, no new packet) | docs | XS | FU-L-025 | Its own RED (returned sweep branches whose tests are absent from main): lists P323 (and P378) today | Table: S1 to S6 with merge commits; S3 = P323, record 7268687162, open as `WEB-ERROR-REPORTING-RECUT`; P378 as its own ledger row; the sw.js record 7267860888. `H1-Q11` answered with that record (D-383 (D) waits for the server lane's pointer, and none came; the recorded answer, "retire in writing if no record", decides: a record exists, the Claude lane's own, so no retirement). The four `existing_state` texts in 2.1 corrected | D-383, D-378, D-347, D-391 |
| 1 | `WEB-ERROR-REPORTING-RECUT` (re-cut of P323) | web | S | P323 (via FU-L-025) | P323's tests ported to main: `sentry-init`, `sentry-no-dsn-noop`, `sentry-scrub*` and `sentry-*-envelope`. They fail on main: there is no instrumentation file, `init` is never called, and there is no web scrubber (the server's is unaffected). Plus a pin that Replay is off (main's config sets Replay with masking off) | P323's design re-cut on main (`withSentryConfig`, the two instrumentation files, one options module with the bounded scrubber, Replay off); `init` only with a DSN; at most 50 files; two reviews (R5 was never reviewed). P368 rides along if it stays in the write set; P407 stays a row | D-331, D-24, D-395; owner question 1 |
| 2 | `TRADE-OPS-RENAME-SERVER` | both (server and shared) | M | FU-L-059 | Real HTTP on Postgres: (a) `POST /trade-ops/businesses/:id/receipts` by an owner is 201 (404 on main); (b) the old path still answers, with the same status and body plus `Deprecation` and `Link`; (c) a member without revenue write is 403 on both paths, and the hidden-module write rule holds on both; (d) a write on the old path stores `metadata.route` with the new prefix, and `normaliseLegacyRoute` maps an old row; (e) `legacy-modules` answers `trade_ops` and `continental_ops` for a business with receipts. Census ceilings lowered to 8/36 (fails on main's 12/48) | 19 files `git mv`'d to `modules/trade-ops/`; `TradeOpsModule`; the rewrite middleware, its legacy prefix constant and its spec in `app-bootstrap.ts`; `MODULE_KEY_ALIASES` in `legacy-modules.service.ts`; key `trade_ops`, label "Trade operations" with the help text from the design; `v1-modules.ts` routes list both page paths; `module-manifest.json` and the journey `serverModule` fields; the rows for the moved routes in the two path-gated census documents, `REST-SCOPE-CENSUS-2026-11-13.md` (17 lines, matched by path in `rest-scope-census.spec.ts`) and `REST-READ-SCOPE-CENSUS.md` (12 lines, exact rows required by `rest-read-scope-census.spec.ts` RCEN-02); the server tests repointed; comments reworded in the touched files. Census entries: removed, the module directory (6), the receipts key (1), the class (1), both `app.module.ts` entries (2 and 2) and the label (1), 6 entries and 13 hits; changed, `v1-modules.ts` 2 → 1 (old route kept, key gone); added, the legacy prefix constant in `app-bootstrap.ts` (1) and `continental_ops` in `MODULE_KEY_ALIASES` in `legacy-modules.service.ts` (1). Result 8 entries, 36 hits: `v1-modules.ts` 1, `lib/api/continental-ops.ts` 20, the page directory 4, `financial-flow/page.tsx` 4, `app-page-routes.ts` 4, the QR parameter 1, the prefix 1, the alias 1 | D-388, D-394, D-152, D-331 |
| 3 | `TRADE-OPS-RENAME-WEB` | web (plus records) | S-M | FU-L-059 | (a) A web unit test: `next.config.ts` redirects `/app/continental-ops/:path*` to `/app/trade-ops/:path*` with `permanent: false` (absent on main); (b) `nav-reachability.spec.ts` lists the four `/app/trade-ops/*` pages; (c) census ceilings 4/4 | Pages moved, `lib/api/trade-ops.ts` on the new prefix, the links and route rows updated, the old route dropped from `v1-modules.ts` (the redirect now covers it), `webRoutes` in the manifest and the four journey step `webRoute`s (`continental-hvac.journey.json:29, :37, :65`; `caribbean-hearing-solutions.journey.json:73`), in the same commit as the page move; census entries removed: `v1-modules.ts` (1), `lib/api/continental-ops.ts` (20), the page directory (4), `financial-flow/page.tsx` (4) and `app-page-routes.ts` (4); added: the `next.config.ts` redirect (1). Result 4 entries, 4 hits: the QR parameter, the prefix, the alias and the redirect; the architecture YAML edited and the generated files (`inventory.json`, `dependencies.json`, system-map CSVs) regenerated. If that passes 50 files, the generated records go to the next docs wave | D-388, D-394, D-331 |
| 4 | `TRADE-OPS-ALIAS-REMOVAL` | server | XS | FU-L-059 | The deprecation counter shows zero old-prefix requests for one release (read-only check, owner-run, like D-148's usage count); a spec that the old prefix answers 404 | The rewrite middleware with its prefix constant, and the key alias, removed (entries for the prefix and the alias go); the web redirect kept; census 2/2 (the redirect and the QR parameter) | D-394 |

**Ordering and write sets.**
- Packets 2 to 4 wait for M202 (#409), which brings the census.
- They should follow RND-F packet 9 (`TENANT-CENSUS-R5`, FU-L-081), so the census is complete before its ledgers drop.
  Both edit `tenant-hardcode-census.mjs`.
- Packet 2 then packet 3.
- Packet 2 overlaps in-flight work through the two census documents in its write set: IA-012-A and IA-012-B edit
  `REST-SCOPE-CENSUS-2026-11-13.md`, and IA-012-B and P443 edit `REST-READ-SCOPE-CENSUS.md`. Whichever lands second
  re-cuts those rows on main.
- Packet 2 is ordered after RND-A packet 2 (FU-L-069), which re-scopes the receipts reads
  (`continental-ops/receipt.controller.ts`) and their read-census rows, a file packet 2 moves. The alternative is to
  cut both in one wave.
- M202 and in-flight FU-REMINDER-HONESTY-WEB both edit `financial-flow/page.tsx`, so packet 3 is cut after them.
- Tell the server lane on #273 before packet 2 moves the server module.
- The rename lands before NAV-B-HIDE adds any flag for this module.
- Packet 1 is independent. The owner sets the production DSN after owner question 1, not in the packet.
- Each packet keeps the shrink-only ledgers moving down, never up: 12/48, then 8/36 after packet 2, 4/4 after packet
  3, 2/2 after packet 4. This sequence assumes the placement above: the prefix constant in `app-bootstrap.ts` and the
  key alias in `legacy-modules.service.ts`, two files and so two entries. Were both in one file, it would be 7/36 →
  3/3 → 2/2.

Proof level: real HTTP on Postgres for packet 2; unit for packets 1 and 3 (and the CI `verify-journey-maps` run);
packet 4's traffic check is read-only and owner-run.

## 4. Guards

| Class | Guard (packet) | Fails when | Measured today |
|---|---|---|---|
| Work lost between trackers | Board import check, folded into BOARD-REFRESH (in flight, Claude lane) | Before the board is generated from the ledger, a `coord/board` row whose status is not merged, closed, moot or absorbed has no ledger row, plan id or written retirement. `next.mjs --check` fails, naming the row | About 110 open board rows (`returned`, `open`, `todo`, `claimed`, `blocked`) by a text match, P323 and P378 among them; not checked one by one |
| Named business in product code | The M202 census, ledgers 12/48 shrinking to 2/2 (2 to 4) | A new name hit, or an entry or count above the ledger | 12 entries, 48 hits |
| Old links and stored routes | Packet 2's alias spec and `normaliseLegacyRoute` | The old prefix stops answering inside the window; a new `metadata.route` reader keys on the prefix without the helper | 0 readers keyed on the prefix |
| Records against disk | `verify-journey-maps.mjs` (existing, gating) | A manifest route or module that is not on disk | Green on main; turns red if a move is not mirrored |

## 5. Owner questions

1. **Web error reporting and the processor list (packet 1).** P323 sends web errors to Sentry once a DSN is set.
   D-394 (OQ-HB-07) allows only providers with a signed data-processing agreement to hold the healthcare tenants'
   data, and error events can carry request data even after scrubbing. Is Sentry on that list?
   *Recommended default:* ship packet 1 inert without a DSN (the no-DSN test pins it), with Replay off and scrubbing
   on. The owner sets the production DSN only once Sentry is on the OQ-HB-07 list. The same applies to the server's
   existing `SENTRY_DSN` (`core/sentry/sentry.module.ts`). No code waits on the answer.

No owner question is needed for:
- the S3 record (D-383 (D) covers it: a record exists, so no retirement);
- the rename and its aliases (D-394);
- the alias mechanism (the same contract as the ruled design);
- the 307 (the repository's own convention).

## Second reader (D-398)

Verdict: **REVISE**, 2026-12-02. Applied in this revision:
- D-383 (D) quoted exactly ("the server lane's pointer"); the record found is the Claude lane's own sweep plan, and
  the conclusion holds because `H1-Q11`'s answer ("retire in writing if no record") turns on whether a record exists.
  H1-S1-SWJS-HARDENING's `scope` already cites 7267860888; only its `existing_state` is stale.
- Only the web scrubber is missing from main; the server scrubs three headers and two body keys
  (`sentry.module.ts:15-33`). The stale plan packet is named: `H1-BETA-OBSERVABILITY`.
- P378 is kept as its own ledger row (`rnd.cluster: RND-H-HYGIENE`): RND-F packet 5 does not cover its high runtime
  advisories.
- Packet 3 also updates the four journey step `webRoute`s that `verify-journey-maps` checks.
- The conditional about D-394 ruling the array form is removed: it ruled the rename with aliases, not the mechanism.
- Census arithmetic fixed to 12/48 → 8/36 → 4/4 → 2/2 (prefix constant and key alias in two files), with each entry
  and count listed in packets 2 and 3.
- Packet 2's write set adds `REST-SCOPE-CENSUS-2026-11-13.md` and `REST-READ-SCOPE-CENSUS.md`; it overlaps in-flight
  IA-012-A, IA-012-B and P443, and is ordered after RND-A packet 2 (receipts read scopes).
- Product-file count corrected to 48 lines, not 47.
