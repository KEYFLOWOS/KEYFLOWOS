# RND-G-DATA-INTEGRITY: blueprint writers, a server-owned legal field, and a lock-probe sampler

Gap R&D record under D-398 (`rnd/README.md`). Cluster `RND-G-DATA-INTEGRITY`. Read from `origin/main` at `dd6fdb05a`
on 2026-12-02, plus the control-room record of waves M191, M193 and M197 on issue #273 (comments 7315124583,
7316373719, 7317827642, 7318441028, 7318786787, 7320721626 and 7322252233) and the open packet branches named below.
Read-only: no code was changed, no test suite was run, and production was not contacted. Line numbers are on
`origin/main`.

Public repository: one finding (the legal field) has its detail in the server lane's private brief (D-24 practice, as
for RND-C's FU-L-027). This record describes it by class and file only.

Gaps in this record:

- **FU-L-022** (P1, server, source M193). Its title joins three findings from two reviews:
  - (a) the disclaimer field should be server-owned (M193 review, follow-up 2);
  - (b) other blueprint writers still read and write outside the row lock (M193 review, follow-up 3, and the M193
    RETURN);
  - (c) a lock-probe in `business-meta-writers.integration.test.ts` "mixes a snapshot state with a live lock read" (M197
    review, the one low row).
- **FU-L-023** (P3, server, source M193). Two code comments in `blueprint.service.ts` overstate what the code does, and
  one test helper should release its transaction in a `finally` (M193 review, follow-up 4).
- Two fresh gaps found while tracing (b), called **G-NEW-1** and **G-NEW-2** until the ledger gives them ids.

## 0. Summary

1. **One root cause covers (a) and (b): the blueprint has one safe write path, and nothing makes callers use it.**
   M193 made `updateBlueprint` lock, read and merge in one step (`blueprint.service.ts:257-306`, the lock at
   `:1520-1527`). Its own comment states the remaining contract: a caller must patch only the keys it sets
   (`:239-241`). Nothing checks that contract. Measured on main:
   - one service writes a section directly, after an unlocked read (`autopilot-rules.service.ts:32-42`);
   - three callers pass a whole section, or a value built from one, that was read before the lock: the document pack
     (`genesis-document-pack.service.ts:33` read, `:388-415` write), the Genesis answers (`business-genesis.service.ts:450`
     read, `:483-500` write) and the roadmap (`:525-534`);
   - one compensating write restores an old value with no check that the field still holds what the action wrote
     (`key-cortex-compensation.service.ts:370-394`);
   - two operator scripts read and write sections with no lock (`scripts/backfill-blueprints.ts:150-195`,
     `scripts/backfill-ai-memory-to-blueprint.ts:66-151`). The second writes a `sections` field that the
     `BusinessBlueprint` model does not have (`packages/db/prisma/schema.prisma:9173-9326`), so it cannot run as written;
   - the legal acceptance is an ordinary key inside a client-writable section, so the general write paths can set it.
   The guard is a blueprint-writer census in the shape of the `Business.metaData` census
   (`core/prisma/business-meta-writers.spec.ts`, allow-list 0 since W3-D13b), plus a server-owned field list.
2. **(a) is already claimed.** V1-FU-BLUEPRINT-LEGAL-OWNERSHIP (server lane, behind IA-012-A) is item A of the server
   lane's triage. It is claimed in the ledger (#273 7318786787) and is in neither plan file (`V1-PLAN-RECUT.json`,
   `PROGRAMME-PLAN-001.json`); the same holds for V1-FU-BLUEPRINT-POOL-CONTENTION. No second packet; section 2.1 gives
   advisory RED and GREEN.
3. **(b) needs one new server packet**, `BLUEPRINT-SECTION-WRITERS`. It adds a locked read-modify-write form,
   `updateBlueprintWith`, and moves the callers above onto it. It goes after V1-FU-BLUEPRINT-POOL-CONTENTION, which
   rewrites the same function.
4. **FU-L-023 folds into V1-FU-BLUEPRINT-POOL-CONTENTION, if the server lane accepts it.** That packet changes the
   transaction options and the post-write path the two comments describe. It either makes the 15 s comment true
   (`SET LOCAL lock_timeout`, as `legacy-modules.service.ts:16-17` already does) or rewrites it. The fold adds scope to
   a packet another lane holds, so it needs that lane's acceptance on #273. If the lane declines, the two comment
   fixes go into packet 1, `BLUEPRINT-SECTION-WRITERS`, which follows POOL-CONTENTION and edits the same file. The
   test-helper half goes with (c).
5. **(c) is real but narrow, and the class is wide.** The MW-06 sampler records any backend seen once as
   "idle in transaction" and blocking a pooled waiter (`business-meta-writers.integration.test.ts:651-685`). It then
   asserts on everything it recorded (`:756-757`). One stale snapshot row can be recorded and never cleared.
   Seventeen test files write their own lock probes with `pg_blocking_pids`, and there is no shared helper. Packet
   `TEST-LOCK-PROBE-HELPER` (XS, tests only) adds the helper and moves the file's two probes onto it. A census confines
   mixed activity-and-lock statements to the helper, with a measured shrink-only allow-list, and a shrink-only ratchet
   holds the count of hand-written probes.
6. **G-NEW-1: the autopilot toggle answers with the whole blueprint row, and accepts any rule id.** The response skips
   the reader projection that D-233 requires (details in 2.2), and the rule id is stored as a key with no check against
   the seven rules. Both are fixed inside `BLUEPRINT-SECTION-WRITERS`, in `autopilot-rules.service.ts`, which that
   packet rewrites; `ai.controller.ts` is left alone because in-flight P441 and P443 edit it.
   **G-NEW-2: the autopilot toggles persist nothing that is read back or acted on.** That is a truthful-UI gap (the
   RND-B class). This record proposes a ledger row, decided and built together with RND-B packet 3, instead of fixing
   it here.

Verdicts: (a) confirmed by record, with the specifics private; (b) confirmed (7 unsafe sites); (c) confirmed by reading;
FU-L-023 confirmed; G-NEW-1 and G-NEW-2 confirmed by reading. None is refuted. Not run here: every race (the RED cases
below are to be run by the packet).

## 1. Inventory

| Gap | What is wrong (verified) | Verdict | Packet |
|---|---|---|---|
| FU-L-022 (a) | The recorded legal-disclaimer acceptance is an ordinary key in a client-writable blueprint section. Only the completion path stamps it server-side and records the actor | Confirmed; detail private (D-24) | V1-FU-BLUEPRINT-LEGAL-OWNERSHIP (claimed in the ledger; in neither plan file) |
| FU-L-022 (b) | 7 blueprint writers that bypass or misuse the locked merge, and 1 safe one to pin (section 2.2 table) | Confirmed | `BLUEPRINT-SECTION-WRITERS` (new) |
| FU-L-022 (c) | MW-06's sampler: activity state from the `pg_stat_activity` snapshot with live `pg_blocking_pids`, recorded on one sighting | Confirmed by reading | `TEST-LOCK-PROBE-HELPER` (new) |
| FU-L-023 | `blueprint.service.ts:72-77` implies the 15 s transaction limit bounds the lock wait; `:250-253` says the fact scores do not depend on the blueprint row; the test helper `openCallerTransaction` (`blueprint-lost-update.integration.test.ts:421-433`) releases only on the happy path | Confirmed | V1-FU-BLUEPRINT-POOL-CONTENTION (comments, if the server lane accepts; else packet 1); `TEST-LOCK-PROBE-HELPER` (helper) |
| G-NEW-1 | `PUT /ai/businesses/:id/autopilot-rules/:ruleId` returns the whole `BusinessBlueprint` row (`ai.controller.ts:1924-1934`, `autopilot-rules.service.ts:38-41`). The web expects `{ success }` (`apps/web/src/lib/client.ts:14353-14362`). The rule id is stored as a key with no check against the seven rule ids | Confirmed | `BLUEPRINT-SECTION-WRITERS` (fix in the service) |
| G-NEW-2 | `getRules` hard-codes six of seven rules to `enabled: true` and reads none of the keys `updateRule` writes (`autopilot-rules.service.ts:15-30`); no server code reads those keys | Confirmed | Proposed ledger row, cluster RND-B, decided and built with RND-B packet 3 (not built here) |

## 2. Evidence by gap

### 2.1 FU-L-022 (a): the legal acceptance is client-writable

- **Evidence.** The legal-disclaimer acceptance is stored as an ordinary key inside a blueprint section that general,
  member-level write paths can update; only the completion path stamps server time and records who accepted. The
  routes, the inputs and the exact effect are in the private brief that goes with V1-FU-BLUEPRINT-LEGAL-OWNERSHIP
  (M193 review, follow-up 2: "details go to the server lane privately"), and are not repeated here (D-24).
- **Root cause.** A legal record is stored as a free key in a section that is otherwise user-editable, and there is no
  list of server-owned fields that the write paths strip or refuse. D-11's owner-only gate was applied by field to the
  Business columns (`assertProfileAnswersOwner`) and does not cover this key.
- **Prior art inside.**
  - The field-level gate of D-11, above.
  - The write-only secret fields: `BUSINESS_SECRET_FIELDS` and `BUSINESS_META_PAYMENT_SECRET_KEYS`
    (`core/security/sanitize-business.ts:15, :60`), which client writes cannot read back or set freely.
  - The completion path's activity row `legal_disclaimer_accepted`.
- **Prior art outside.**
  - OWASP Mass Assignment Cheat Sheet (allow-list the fields a client may bind):
    <https://cheatsheetseries.owasp.org/cheatsheets/Mass_Assignment_Cheat_Sheet.html>.
  - OWASP API Security Top 10 2023, API3, Broken Object Property Level Authorization:
    <https://owasp.org/API-Security/editions/2023/en/0xa3-broken-object-property-level-authorization/>.
- **Options.**
  - (1) Strip the key from client patches and keep the value in the JSON.
  - (2) Strip it, and record each acceptance through one server path that stamps the time and the actor. Once set, the
    value is kept, and a re-acceptance adds an activity row instead of overwriting.
  - (3) Move it to its own column or table.
  (2) gives an audit trail with no schema change; (3) is cleaner, but a migration for one field.
- **Recommendation: (2), inside the claimed packet.** Advisory input for V1-FU-BLUEPRINT-LEGAL-OWNERSHIP:
  - **RED (Postgres, real HTTP).** For each general write path the private brief names, a client-supplied value for the
    acceptance field is not stored; on main it is. The cases are taken from the brief.
  - **GREEN.**
    - One `SERVER_OWNED_BLUEPRINT_FIELDS` list, applied in `updateBlueprint` to every patch that does not come from the
      server path.
    - The acceptance path stamps `new Date()` and writes the actor's activity row in the same transaction.
    - The value already stored is never changed.
    - Who may accept stays as today. The packet changes the ownership of the field, not who may accept.
  - **Rulings:** D-11, D-24, D-331.

### 2.2 FU-L-022 (b): blueprint writers outside the locked merge

- **Evidence.** Every write to `business_blueprints` on main, and every caller of `updateBlueprint` or
  `updateDnaSection`, classified:

  | # | Site | Shape | Effect |
  |---|---|---|---|
  | W1 | `ai/autopilot-rules.service.ts:32-42` | `findUnique` then `update({ aiPreferences: { ...stale, [ruleId]: enabled } })`, no lock, no transaction | Two toggles, or a toggle and any `updateBlueprint` that changes `aiPreferences`, lose one write |
  | W2 | `business-genesis/genesis-document-pack.service.ts:33` read, `:388-415` write | `documentProfile.generatedDocuments` rebuilt from the copy read before generating N documents, then written as a whole section | Two packs, or a pack and another `documentProfile` write, drop document entries |
  | W3 | `business-genesis/business-genesis.service.ts:450` read, `:483-500` write | `complianceProfile` and `projectionProfile` computed from `afterOnboarding`; `projection-engine.service.ts:26` spreads the old `projectionProfile` into the result | A projection input changed by another writer between the read and the write is overwritten with the old value |
  | W4 | `business-genesis.service.ts:525-534` | `executionRoadmap` built from a read, written whole | Overwrites roadmap keys another writer set since the read |
  | W5 | `key-cortex/key-cortex-compensation.service.ts:370-394` | Reverts `section.field` to `previousValue`, unconditionally | Undoes any newer write to that field made after the action being compensated |
  | W6 | `scripts/backfill-blueprints.ts:150-195` | Operator script: read, merge, `update` of five sections and `completeness`, no lock; scores with its own function. By default it merges inferred values under the existing keys (`{ ...inferred, ...existing }`, `:147-161`); only `--force` puts them on top | Lost update against live writers; derived columns left inconsistent |
  | W7 | `scripts/backfill-ai-memory-to-blueprint.ts:66-151` | Operator script: writes `sections`, which the model does not have | Cannot run as written; dead |
  | W8 | `genome-integrity-change.listener.ts:45-51`, `key-genome-backfill.service.ts:153-156` | One `update` of non-section columns, no read | Safe (one atomic statement); listed so the census can pin it |

  The other 12 call sites pass keys built from request input or fresh computation, which is the shape the contract
  at `:239-241` allows:
  - `blueprint.controller.ts:48, :158`;
  - `flow-orchestrator.service.ts:4998`;
  - `blueprint-onboarding.service.ts:455`;
  - `blueprint.service.ts:517, :1121, :1252`;
  - `genesis-market-strategy.service.ts:77, :88`;
  - `genesis-risk-register.service.ts:48`;
  - `genome-chat.service.ts:269`;
  - `onboarding-concierge.service.ts:1424` (fixed in M193).

  `updateDnaSection` also reaches `genome-evolution.service.ts:154` and `key-genome-adapter.service.ts:240`, with keys
  only. The derived scalars at `:88` and in the risk register can lag one write behind, which is the same lag as
  FU-L-023's second comment.
- **Root cause.**
  - M193 fixed the function, not its callers. Its RETURN listed W1 to W7 as follow-up rows.
  - The class is the one the `Business.metaData` census closed for another column (24 writers to 0). No census exists
    for `business_blueprints`, so a new direct writer or a stale-copy caller is invisible to review.
  - The operator scripts live outside `apps/server/src`, where no census looks.
- **Prior art inside.**
  - `lockBlueprintRecord` and `writeSectionsLocked` (`blueprint.service.ts:313-411, :1520-1527`).
  - `lockBusinessMeta` and its AST census `business-meta-writers.spec.ts`. That census also pins the "pass-through
    normaliser" and "locked private method" rules, which carry over directly.
  - The race harness of `test/blueprint-lost-update.integration.test.ts`: fixture-scoped row locks, and waiters found
    from the holder's backend.
- **Prior art outside.**
  - PostgreSQL row-level locks (`FOR NO KEY UPDATE`): <https://www.postgresql.org/docs/current/explicit-locking.html>.
  - Read Committed re-reads after a wait: <https://www.postgresql.org/docs/current/transaction-iso.html>.
  - Compensating transactions must handle intervening changes:
    <https://learn.microsoft.com/en-us/azure/architecture/patterns/compensating-transaction>.
- **Options.**
  - (1) Patch each caller to send only its own keys. This does not work for W2 to W4: their values are derived from the
    current section, so they need the locked copy.
  - (2) Add `updateBlueprintWith(businessId, (locked) => patch, tx?)`. Its callback runs inside `writeSectionsLocked`
    on the copy read under the lock. Move W1 to W4 onto it, make W5 a compare-and-set, retire W7, and route W6
    through it as well: a plain `updateBlueprint` patch is spread over the locked copy, so the inferred values would
    always win and the script's default mode would become `--force`. Add a census.
  - (3) Optimistic concurrency: a version column and retry on conflict. This needs a migration, and it changes every
    caller's error handling.
- **Recommendation: (2)**, packet `BLUEPRINT-SECTION-WRITERS` in section 3. The callback must be pure: no I/O and no
  awaits inside the lock. The document pack keeps generating documents outside the lock and merges only the list
  inside it, so no pooled connection is held across slow work (the FU-L-027 lesson).
- **G-NEW-1 (folded here).** `updateRule` returns the result of `businessBlueprint.update`, which is every column of the
  row, and the controller returns it as is (`ai.controller.ts:1924-1934`). The route needs `ai:write` only. The
  blueprint's own routes project through `blueprintForReader` (`blueprint.controller.ts:32-38`;
  `genome-composites-for-reader.ts:325`), which withholds the money sections and the finance DNA scores from a reader
  without revenue read (D-233). So a member with AI write and no revenue read receives them in this response. The web
  ignores the body (`client.ts:14358` types it `{ success: boolean }`). The fix is to return `{ success: true }`.
  The class guard, "no route returns a raw blueprint row", belongs to RND-A's reader-projection census; this record
  names the site for it.
  A second defect sits in the same method: the rule id is used as a key inside `aiPreferences` with no check against
  the seven rule ids, and that section holds keys other services read (the detail goes to the server lane privately, D-24). The fix is
  an allow-list of the seven ids in `updateRule`. Both fixes go in `autopilot-rules.service.ts`, not in
  `ai.controller.ts`, because in-flight P441 and P443 both edit the controller.
- **G-NEW-2 (routed, not built).** `getRules` returns `booking_reminders` from `notifyOnRecommendations` and six rules as
  constant `true` (`autopilot-rules.service.ts:21-29`). `updateRule` writes `aiPreferences[ruleId]`, which nothing
  reads: there is no match for any of the seven rule ids in `apps/server/src` outside this file. The settings screen
  flips its local state (`autopilot-rules-settings.tsx:75-81`), and on reload the toggle is back. This is a control
  that does nothing, the RND-B class. Proposed ledger row: "Autopilot rule toggles: wire each to the automation it
  names, or hide the panel (D-152)", cluster RND-B.
  RND-B already covers this component and its page: its F5 lists `autopilot-rules-settings.tsx:110` for the
  "Autopilot" rename (D-337), its F4 targets `settings/ai-control/page.tsx`, and RND-B packet 3
  (`CLAIM-COPY-TRUE-ONLY`) edits that page. The row is decided and built together with RND-B packet 3, so one packet
  does not rename a panel that the other hides.

### 2.3 FU-L-022 (c): a sampler that records one stale sighting

- **Evidence.**
  - `sampleIdleLockHolders` (`business-meta-writers.integration.test.ts:651-685`) runs one statement every ~10 ms. It
    reads `h.state` and `h.query` from `pg_stat_activity` and tests `pg_blocking_pids(w.pid)` in the same statement
    (`:661-667`).
  - Any row seen once is kept in `seen` (`:671`). MW-06 then asserts that at most one holder was seen (`:756-757`).
  - `pg_stat_activity` is a per-transaction snapshot of backend status. `pg_blocking_pids` reads the live lock table.
    So one sample can pair a backend's older state with a lock graph from a moment later. This is the mechanism M197
    proved for `blueprint-concurrent-seed` (#273 7322252233: "within one statement a backend can appear with stale
    activity text and a live lock wait").
  - Failure modes: a spurious extra holder fails MW-06 under load (flake). A real holder that is never seen makes the
    "at most one" assertion pass with nothing behind it.
- **Root cause.**
  - Each suite writes its own probe. 17 files in `apps/server/test` call `pg_blocking_pids` directly, and
    `test/helpers/` has no lock-probe helper.
  - M197 fixed the three probes that counted first and asserted text later, but the rule ("confirm a mixed sighting
    before you count it") lives in two comments (`blueprint-concurrent-seed.integration.test.ts:154`,
    `blueprint-lost-update.integration.test.ts:197`), not in a helper.
- **Prior art inside.**
  - M197's poll-until-both-hold waits (`blueprint-lost-update.integration.test.ts:182-217`).
  - `waitersBehind` (`business-meta-writers.integration.test.ts:252-262`), which counts pids only and asserts no state.
- **Prior art outside.**
  - Statistics snapshot semantics: <https://www.postgresql.org/docs/current/monitoring-stats.html>, "Viewing
    Statistics": activity data is captured once per transaction.
  - `pg_blocking_pids`: <https://www.postgresql.org/docs/current/functions-info.html>.
- **Options.**
  - (1) Fix the one sampler in place.
  - (2) Add `test/helpers/pg-lock-probe.js`, with `waitersBehind`, `waitForWaiter(statement)` and
    `sampleConfirmedHolders` (a holder counts only when two consecutive samples agree on `pid@xact_start` and state).
    Move both of `business-meta-writers`' probes onto it (MW-06's sampler at `:662` and `waitersBehind`, which calls
    `pg_blocking_pids` at `:255` and `:257`), and ratchet the number of hand-written probes.
  - Measured for the census allow-list (origin/main `f7341721e`, a parse of template-literal SQL): 7 files hold 10
    statements that read `pg_stat_activity`'s `state`, `query` or `wait_event*` columns together with
    `pg_blocking_pids`: `ai-memory-copies-rewrite` (:455), `blueprint-concurrent-seed` (:128, :185),
    `blueprint-lost-update` (:155, :210), `booking-settlement` (:1540, :1682), `business-meta-writers` (:662),
    `expense-edit-posted` (:296) and `onboarding-manual-complete` (:966), each `.integration.test.ts`. The two
    files M197 fixed are among them: a scanner cannot see that they confirm on a second sample, so they stay on the
    list.
  - (3) Move all 17 now. That is too many files for an XS packet, and they work today.
- **Recommendation: (2)**, packet `TEST-LOCK-PROBE-HELPER` in section 3.

### 2.4 FU-L-023: comments that overstate

- **Evidence.**
  - `blueprint.service.ts:72-77` gives `BLUEPRINT_WRITE_TX` 15 s "to wait, read, merge and write". The 15 s is
    Prisma's limit on the interactive transaction. Postgres is not told about it, and no `lock_timeout` or
    `statement_timeout` is set on this path. A statement blocked on the row keeps waiting for as long as the holder
    holds, and fails only after (M193 review, follow-up 4).
  - `:250-253` says the fact scoring "does not depend on the blueprint row". But the facts are re-synced from the
    sections after every write, fire-and-forget (`:277-283`). Scores read before the lock can therefore predate the
    previous writer's sync, so the fact-derived columns written at `:391-395` (integrity, DNA scores and confidence,
    stage, executive readiness) can lag one write behind.
  - The helper `openCallerTransaction` (`blueprint-lost-update.integration.test.ts:421-433`) ends its transaction only
    when the case calls `finish()` (`:448, :472`). If a case fails earlier, the transaction stays open, holding its row
    lock and a connection for up to `TX_OPTIONS.timeout` (60 s, `:83`).
- **Root cause.** The comments were written in the same commit as the fix and reviewed against intent, not against
  the database's timeout semantics.
- **Prior art.**
  - Inside: `legacy-modules.service.ts:14-18`, `SET LOCAL statement_timeout` and `lock_timeout`.
  - Outside: <https://www.postgresql.org/docs/current/runtime-config-client.html#GUC-LOCK-TIMEOUT> and Prisma's
    interactive transaction options
    (<https://www.prisma.io/docs/orm/prisma-client/queries/transactions#interactive-transactions>).
- **Recommendation.** Fold into V1-FU-BLUEPRINT-POOL-CONTENTION, which rewrites both the transaction options and the
  post-write path. That packet is the server lane's claim (ledger only, #273 7318786787), so the fold needs that
  lane's acceptance on #273; if it declines, the comment fixes go into packet 1, `BLUEPRINT-SECTION-WRITERS`, which
  follows POOL-CONTENTION and edits the same file. Either way:
  - either add `SET LOCAL lock_timeout` inside `writeSectionsLocked`, with a RED that a writer behind a held row fails
    within the bound (on main it waits as long as the holder holds), and keep the comment;
  - or reword it to say what happens.
  Reword `:250-253` to state the one-write lag, or remove the lag if that packet moves scoring after the commit. The
  `finally` for the helper goes to `TEST-LOCK-PROBE-HELPER`.

## 3. Recommendation: packets, in order

| # | Id | Lane | Size | Gaps | RED (fails on main) | GREEN | Rulings |
|---|---|---|---|---|---|---|---|
| — | V1-FU-BLUEPRINT-LEGAL-OWNERSHIP (claimed in the ledger, #273 7318786787; in neither plan file; no new packet) | server | S | FU-L-022 (a) | Section 2.1 | Section 2.1 | D-11, D-24, D-331 |
| — | V1-FU-BLUEPRINT-POOL-CONTENTION (claimed in the ledger, #273 7318786787; in neither plan file; no new packet) | server | M | FU-L-023 comments, if the server lane accepts the fold on #273 (and FU-L-027, per RND-C) | Optional: a writer behind a held row fails within the `lock_timeout` bound | The two comments are true at the packet's head | D-331 |
| 1 | `BLUEPRINT-SECTION-WRITERS` | server | S-M | FU-L-022 (b), G-NEW-1; FU-L-023 comments if the server lane declines the fold | Postgres integration, with the lost-update suite's fixture-scoped holder: (a) two `updateRule` calls on different rules, forced to interleave: main keeps one; (b) `updateRule` and a `PATCH /blueprint` that changes another `aiPreferences` key: main drops the PATCH's key; (c) two `persistPackState` calls with different documents: main keeps one list; (d) a projection input committed between `submitAnswers`' read and write: main writes the old input back; (e) a compensation revert after a newer write to that field: main reverts the newer write; (f) the autopilot `PUT` response for a member with AI write and no revenue read carries no blueprint section: main returns the row; (g) an unknown rule id is refused (400) and stores nothing: main stores it; (h) a default-mode backfill run does not overwrite a key a live writer committed after the script's read: main overwrites it. Plus the census below, RED on main for W1 to W7 | `updateBlueprintWith` (pure callback on the locked copy, no awaits under the lock). W1 to W4 use it. W5 is compare-and-set (revert only if the field still equals the action's output, else log and skip). W6 goes through `updateBlueprintWith` per business (the default mode keeps existing keys, so it needs the locked copy), run inside a Nest application context. W7 is deleted. `updateRule` accepts only the seven rule ids and returns `{ success: true }`; both changes are in `autopilot-rules.service.ts`, and `ai.controller.ts` is not edited (P441, P443). Census green with an empty allow-list | D-331, D-233, D-392 |
| 2 | `TEST-LOCK-PROBE-HELPER` | server tests; Claude lane, tests only (as V1-FU-BARRIER-ACTIVITY-SNAPSHOT was) | XS | FU-L-022 (c), FU-L-023 helper | (a) A probe census: a statement that reads `pg_stat_activity`'s `state`, `query` or `wait_event*` columns together with `pg_blocking_pids` may appear only in `test/helpers/pg-lock-probe.js`; the sites on main are listed in a shrink-only allow-list (measured in 2.3: 7 files, 10 statements). The census's scanner self-test flags a planted mixed statement outside the helper and the list; with the list lowered to this packet's target, it flags `business-meta-writers.integration.test.ts:662` on main. (b) A helper self-test on two recorded samples: a holder seen once is not counted | MW-06 uses `sampleConfirmedHolders`, and `waitersBehind` moves to the helper, so `business-meta-writers` no longer calls `pg_blocking_pids` itself. `openCallerTransaction` finishes in `finally`. Allow-list 6 files, 9 statements after this packet. Ratchet: 17 files with a hand-written `pg_blocking_pids` probe, shrink-only, 16 after this packet (the count drops only because both probes move) | D-331 (3) |

**Ordering and write sets.**
- The server lane's chain is IA-012-A, then LEGAL-OWNERSHIP, then POOL-CONTENTION, then V1-E4-POLICY-STATES (ledger
  `in_flight`, `blocked_by`). LEGAL-OWNERSHIP and POOL-CONTENTION exist only as ledger rows: neither id is in
  `V1-PLAN-RECUT.json` or `PROGRAMME-PLAN-001.json`.
- The FU-L-023 fold into POOL-CONTENTION waits for the server lane's acceptance on #273. Fallback: packet 1 takes the
  two comment fixes.
- Packet 1's G-NEW-1 changes stay in `autopilot-rules.service.ts`. In-flight P441 and P443 edit `ai.controller.ts`,
  and this packet does not.
- G-NEW-2's row is cut with RND-B packet 3 (`CLAIM-COPY-TRUE-ONLY`), which edits the same page.
- Packet 1 edits `blueprint.service.ts`, as both claimed packets do, so it follows POOL-CONTENTION. The lane map
  (D-391) puts it with the server lane. The Claude lane built M191 and M193 on the same files, and can take it if the
  server lane says so on #273.
- Packet 2 is independent and touches test files only.
- P106-GENOME-SERVER (`pkt/V1-FU-GENOME-SURFACES-REVENUE-SERVER`, 1177 commits behind) changes
  `blueprint.service.ts`'s read paths (`getRecommendations`), not its writers. It does not overlap these packets'
  logic, but whichever lands second re-cuts on main.

Proof level: integration on Postgres for packet 1 (real HTTP for (b) and (f)); unit and integration for packet 2.

## 4. Guards

| Class | Guard (packet) | Fails when | Measured on main `dd6fdb05a` |
|---|---|---|---|
| Blueprint writes | `core/prisma/blueprint-writers.spec.ts` (1), an AST census on the model of `business-meta-writers.spec.ts` that reads `apps/server/src` **and** `scripts/` | A `businessBlueprint.update/upsert/updateMany/createMany` or raw `UPDATE business_blueprints` writing a section column anywhere but `writeSectionsLocked` and the seed; a non-section write that reads first; an `updateBlueprint`/`updateDnaSection` call site missing from a pinned table that classifies each as `input-keys`, `with-locked-copy` or `compare-and-set`. Shrink-only, registered in `scripts/os/ledger-sizes.mjs` | 5 direct write calls in `src` (1 unsafe, W1; the others are the locked write, the seed and the two single-column updates of W8), 4 in 2 scripts (all outside the lock); 18 service call sites (14 `updateBlueprint`, 4 `updateDnaSection`), 3 stale-copy and 1 unconditional revert |
| Server-owned fields | `SERVER_OWNED_BLUEPRINT_FIELDS` and its spec (LEGAL-OWNERSHIP) | A client-reachable write path stores a listed field | 1 field, writable through the general paths (private brief) |
| Lock probes | Probe census and ratchet (2) | A statement mixing `pg_stat_activity` state, query or wait columns with `pg_blocking_pids` outside the helper and not on the allow-list; a new hand-written probe | 7 files, 10 mixed statements (on `f7341721e`), 1 of them the unconfirmed sampler; 17 files with own probes |

Each census follows RND-E section 9: a scanner self-test as the RED, a minimum-files-scanned assertion, pinned
patterns, and shrink-only ledgers.

**Process finding (for the ledger).** M191's own follow-up rows (#273 7315124583, 7316373719) did not reach
`WORK-LEDGER.json`, and neither did M193's follow-up 5:
- 13 `upsert` calls with an empty `update` in `apps/server/src` (the select-then-insert shape M191 replaced in the
  seed; the review counted twelve);
- the completion path catching a blueprint error inside its transaction (`onboarding-concierge.service.ts:1426-1428`);
- the race tests matching Prisma's SQL text;
- a test timeout shorter than its two barrier waits;
- side effects of a write made inside a caller's transaction firing before that transaction commits.
They share this cluster's mechanism. Recommended: add them as rows with `rnd.cluster: RND-G-DATA-INTEGRITY` and
`rnd.state: needed`, so the next pass takes them. The upsert row and the side-effects row are not blueprint-specific
(identity, finance seeders, feature flags, templates), so the next pass may move them to another cluster.

## 5. Owner questions

None. (a) changes who owns the field, not who may accept the disclaimer. (b) and (c) keep behaviour and make it safe.
G-NEW-2's choice (wire the toggles or hide the panel) goes to RND-B, decided together with its packet 3, where D-152
already gives the default: hide what v1 does not deliver.

## Second reader (D-398)

Verdict: **REVISE** (small), 2026-12-02. Applied in this revision:
- W6 goes through `updateBlueprintWith`, not `updateBlueprint`: the script's default mode keeps existing keys and
  needs the locked copy. Added RED (h) and the Nest application context.
- G-NEW-1: `updateRule` accepts only the seven rule ids (RED (g)), worded by class; the fix lives in
  `autopilot-rules.service.ts`, because P441 and P443 edit `ai.controller.ts`.
- G-NEW-2 is decided and built together with RND-B packet 3 (`CLAIM-COPY-TRUE-ONLY`, F4 and F5, same panel and page).
- `TEST-LOCK-PROBE-HELPER`: the census is a plain rule (mixed statements only in the helper) with a measured,
  shrink-only allow-list (7 files, 10 statements); the 17 to 16 ratchet drops only because `waitersBehind` moves too.
- LEGAL-OWNERSHIP and POOL-CONTENTION are claimed in the ledger's `in_flight` and are in neither plan file. The
  FU-L-023 fold needs the server lane's agreement on #273, with a fallback into packet 1.
- D-24: 2.1 names no route, input or payload for the legal field (applied in the previous revision); the summary,
  inventory, guards and packets were checked to name only the class and file.
- `projection-engine.service.ts` line corrected to :26.

### Delta check (2026-12-02)

The second reader's delta check accepted all six required changes and raised two wording items, both fixed: the 2.1 root cause no longer cites the manifest line or service lines that point at the field (D1, public safety), and the autopilot rule-id detail is said to go to the server lane privately rather than to a brief that does not exist (D2). Final verdict: ACCEPT.
