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

---

# Pass 2 (2026-12-04): FU-L-096 to FU-L-100

Second gap R&D pass on this cluster (D-398), for the five rows that section 4's process finding raised. Read from
`origin/main` at `2d7cfa95`. Line numbers are on that commit. Two in-flight branches were also read and partly run:
`pkt/V1-FU-BLUEPRINT-LEGAL-OWNERSHIP` (`1efeab05`) and `pkt/V1-FU-BLUEPRINT-POOL-CONTENTION` (`7e2234fc`). Sources on
#273: M191's RETURN and REVIEW (comments 7315124583 and 7316373719), and M193's REVIEW (7318441028, follow-ups 4 and 5).

Each RED below was written in a scratch worktree, run against main on a local Postgres with the migrations applied,
and then deleted (not committed). The failures are quoted. Production was not contacted.

## P2.0 Summary

| Gap | Verdict on main | Packet |
|---|---|---|
| FU-L-096 | Confirmed, and narrower than the title. None of the 13 calls loses an update: an empty `update` never overwrites. The defect is that Prisma 6.19 does not send such an `upsert` as one atomic insert-if-absent. It sends a SELECT, then a plain INSERT, so a concurrent first insert makes the second caller fail with a unique-key error (P2002). That error aborts the transaction when the call runs inside one. 2 calls are safe as written, 11 have this race, and 1 of the 11 drops a write | `UPSERT-INSERT-IF-ABSENT` (new, server, S) |
| FU-L-097 | Confirmed: two outcomes, both wrong. (a) An error raised before any SQL on the transaction, such as fact scoring failing on a pooled connection, is swallowed, and onboarding completes with no recorded disclaimer acceptance. (b) An SQL error inside the blueprint write aborts the transaction, and completion fails with `25P02` instead of the real cause. The in-flight LEGAL-OWNERSHIP branch removes this catch (case (a) is green at `7e2234fc`). Four more sites of the same class remain | `TX-CAUGHT-ERRORS` (new, server, XS), after LEGAL-OWNERSHIP |
| FU-L-098 | Confirmed: 3 test regexes match Prisma-generated SQL text, one of them in a Release 0 suite. A waiter can be identified by the lock it holds instead (measured) | Folded into RND-G packet 2, `TEST-LOCK-PROBE-HELPER` (XS → S) |
| FU-L-099 | Confirmed, in the Release 0 suite `onboarding-manual-complete`. Two race cases have 30 s while their waits can take 60 s. Reproduced: vitest's timeout replaces the barrier's diagnostic, and the holder's transaction and row lock outlive the case. A second instance, in a suite not bound by Release 0, is a loop of five trials | Folded into `TEST-LOCK-PROBE-HELPER`. The Release 0 part needs owner question `OQ-R0-RACE-BARRIER-MECHANICS` |
| FU-L-100 | Confirmed and active. `updateBlueprint(…, tx)` fires four side effects, and `CrmTimelineService.logEvent(…, tx)` (20 call sites with a transaction) fires two, while the caller's transaction is still open. They fire even when it then rolls back. The in-flight branches defer them for the disclaimer path only | `TX-AFTER-COMMIT-EFFECTS` (5a, new, server, M) and `TX-AFTER-COMMIT-BLUEPRINT` (5b, new, server, S) |

## P2.1 FU-L-096: thirteen `upsert` calls with an empty `update`

- **Evidence.**
  - **Measured on main.** A connector-status `upsert` was raced against a row inserted by another transaction that was
    still open. Each shape was then let through:

    | Shape | Statement Prisma 6.19.2 sends (as the waiter shows it) | Outcome |
    |---|---|---|
    | `upsert` with `update: {}` | `INSERT INTO "public"."connector_statuses" (...) VALUES (...) RETURNING ...`, after a separate SELECT | `Unique constraint failed on the fields: (business_id, connector_type)` |
    | `upsert` with a non-empty `update` | `INSERT ... ON CONFLICT ("business_id","connector_type") DO UPDATE SET ...` | resolved |
    | `createMany({ data, skipDuplicates: true })` | `INSERT ... ON CONFLICT DO NOTHING` | resolved |

  - The 13 calls, classified by reading (callers traced):

    | # | Site | Runs | Intent of the empty `update` | What the race does on main |
    |---|---|---|---|---|
    | U1 | `feature-flags/feature-flags.service.ts:105` | pooled, per-flag try/catch | keep a flag an admin edited (insert if absent) | the loser logs a warning; the row exists. Harmless |
    | U2 | `identity/founding-membership.service.ts:347` | pooled, operator repair, per-row try | do not overwrite a role (comment `:345-346`) | the loser reports a repair as failed while the membership exists. A re-run fixes it |
    | U3 | `identity/identity.service.ts:2267` | inside the Serializable bootstrap transaction, for a business created in the same transaction | founding OWNER row | **safe**: no other transaction can know the new business id. Pin it |
    | U4 | `ai/default-triggers.service.ts:151` | pooled, `.catch(() => {})` | seed autopilot settings | the loser's error is swallowed. So is **every other error** from that write |
    | U5 | `business-genome/key-genome/genome-recommendation-outcome.service.ts:269` | pooled; a GET route (`key-genome.controller.ts:508`) that creates on read | default learning window | two first reads: one answers 500 |
    | U6, U7 | `finance/financial-account-seeder.service.ts:75, :122` | pooled; from the finance overview and accounts reads | default cash, bank and processor accounts | the comment at `:57-58` says "race-safe"; it is not. Two first loads: one fails |
    | U8 | `finance/chart-of-accounts-seeder.service.ts:365` | inside a locked transaction, wrapped in `SAVEPOINT sp_coa_seed` with a re-read on P2002 (`:351-373`) | system account | **safe**: the in-repo prior art |
    | U9 | `intelligence/rules.service.ts:188` | pooled; from a controller and the scheduled scans | system rules; keep a user's `enabled` choice | the loser throws, and the rules after it in the loop are not seeded |
    | U10 | `connect/connector-form-mapping.service.ts:477` | **inside its own `$transaction`**, before `FOR UPDATE` | make the row exist | the loser's transaction is aborted, and the mapping update fails |
    | U11 | `templates/templates.service.ts:196` | **inside the template-apply transaction** | keep an existing expense category | a concurrent category insert aborts the whole template application |
    | U12 | `growth-intelligence/customer-journey.service.ts:100` | pooled; from `journey-listener.service.ts:70`, which catches and logs | get or create the aggregate (recomputed right after) | **a lost write**: two first touchpoints of one contact, and one touchpoint is never recorded |
    | U13 | `core/connectors/connector-metadata.ts:29` | pooled at all three callers; its `db` parameter also accepts a transaction | make the row exist | the loser fails (proven below, pooled and inside a transaction) |

  - Verdict: no call hides a lost update. The question the row asks, whether an empty `update` is right, is answered
    yes for all 13: each one means insert-if-absent and must leave an existing row alone. Wrong in 11 of them is the
    mechanism, which is not atomic. U1, U5, U9 and U12 also seed from code-defined lists, and an existing row keeps
    its old definition. That is deliberate (admin and user edits win) and is not a race.
- **RED, proven on main** (scratch suite). An open transaction holds the uncommitted row. `mergeConnectorMetadata` is
  then called, first pooled and then inside `db.$transaction`. The test waits until that call is blocked behind the
  holder, counting waiters only, and the holder commits:
  ```
  × mergeConnectorMetadata (pooled) succeeds when the row is inserted by another transaction between its read and its insert
    → expected 'rejected: → 26 await db.connectorStatus.upsert( / Unique constraint failed on the fields: (`business_id`,`connector_type`)' to be 'resolved'
  × mergeConnectorMetadata (inside a caller transaction) succeeds when ...
    → expected 'rejected: ... Unique constraint failed on the fields: (`business_id`,`connector_type`)' to be 'resolved'
  ```
- **Root cause.** Prisma uses a database upsert only under conditions it documents; with an empty `update` it does not,
  as measured above. The shape reads as atomic. M191 fixed the one call that broke a Release 0 journey (the blueprint
  seed) and listed the other twelve. No census stops a new one: M191 counted twelve besides the seed it fixed, and main has thirteen. Prisma documents
  other conditions that also fall back to SELECT then INSERT (for example a nested write, or a `where` value that
  differs from `create`); the empty-`update` census below does not see those, and says so in its doc.
- **Prior art inside.**
  - M191's seed: `createMany({ skipDuplicates: true })`, then a read on the same client (`blueprint.service.ts:1530-1560` doc, `:1651-1652` the call).
  - The chart-of-accounts savepoint (`chart-of-accounts-seeder.service.ts:351-373`).
  - The fixture-scoped barrier of `blueprint-concurrent-seed.integration.test.ts`.
- **Prior art outside.**
  - Prisma's conditions for a database upsert:
    <https://www.prisma.io/docs/orm/reference/prisma-client-reference#database-upserts>.
  - `createMany` with `skipDuplicates`: <https://www.prisma.io/docs/orm/reference/prisma-client-reference#createmany>.
  - PostgreSQL `INSERT ... ON CONFLICT DO NOTHING`, which gives an atomic insert-or-nothing under concurrency:
    <https://www.postgresql.org/docs/current/sql-insert.html#SQL-ON-CONFLICT>.
- **Options.**
  - (1) A shared `insertIfAbsent(delegate, data, uniqueWhere, client)`: `createMany({ data: [data], skipDuplicates:
    true })` followed by `findUniqueOrThrow(uniqueWhere)` on the same client, which is M191's shape. One statement,
    safe in and out of a transaction.
    - Risk: `ON CONFLICT DO NOTHING` with no target skips a conflict on any unique key, not only the one meant. Each of
      the 11 sites has one natural key plus a generated id, so this is acceptable, and the helper's doc says so.
    - Risk: U2 needs `skipTenantIsolation` on both the insert and the read that follows it.
    - Risk: the read after the insert sees the winner's row only at READ COMMITTED (a new snapshot per statement), not
      under REPEATABLE READ or SERIALIZABLE. All 11 sites run at READ COMMITTED; the helper's doc states the limit.
  - (2) Savepoint plus a catch of P2002 at every site (the U8 shape). It works, but it is three statements and a catch
    per site, and outside a transaction it buys nothing.
  - (3) A non-empty `update` (for example, touch `updatedAt`) to get Prisma's native `ON CONFLICT DO UPDATE`. That
    writes to rows the code means to leave alone, takes a row lock on every call, and makes the intent unreadable.
- **Recommendation: (1)**, packet `UPSERT-INSERT-IF-ABSENT`.
  - Lane: server. Size: S.
  - RED: the barrier case above, pooled and inside a transaction (proven). A U12 case: two first touchpoints for one
    contact, both recorded. The census below.
  - GREEN: U1, U2, U4 to U7 and U9 to U13 use the helper. U4 loses its blanket `.catch`. The "race-safe" comment at
    `financial-account-seeder.service.ts:57-58` becomes true. U3 and U8 are left as they are and pinned.
  - Proof level: Postgres integration.
  - Rulings: D-331, D-388 (one general helper, not eleven fixes).
  - Release 0 impact: none of the touched files is a bound suite. Bootstrap (U3) is not changed, and the bound
    identity suites must stay green.

## P2.2 FU-L-097: a caught error inside the completion transaction

- **Evidence.**
  - `markOnboardingComplete` (`onboarding-concierge.service.ts:1249-1292`) runs the claim, `awardSetupMilestone`,
    `ensureLegalDisclaimerAccepted` and `recordCompletionActivity` in one transaction (`:1272-1288`).
  - `ensureLegalDisclaimerAccepted` (`:1413-1430`) wraps the blueprint read and write in `try { … } catch { warn;
    return null }`.
  - Postgres aborts a transaction on any statement error. Every later statement fails with `25P02` until rollback,
    unless the failed statement ran under a savepoint.
  - So the catch has two outcomes, depending on where the error arises. **Proven on main** with a scratch suite: the
    real service, Postgres, and the tenant context of the owner.
    - (a) The real `BlueprintService` is used, and its fact scoring fails before any statement on the transaction.
      Fact scoring runs on pooled connections (`blueprint.service.ts:262`); the simulated error is a pool timeout,
      which is the FU-L-027 situation. Completion **commits without the disclaimer**:
      ```
      [FU-L-097 a] result {"ok":true,"v":{"complete":true,...}} state {"complete":true,"completedAt":true,"disclaimer":null,"actions":["onboarding_completed"]}
      × (a) … completion must not commit without its disclaimer acceptance
        → completed without a recorded disclaimer acceptance: expected true to be false
      ```
    - (b) An SQL error inside the blueprint write on the transaction (a stub issues `SELECT 1/0` on `tx`). The catch
      logs the real cause, the next statement (`recordCompletionActivity`) fails, and the caller sees only:
      ```
      [FU-L-097 b] result {"ok":false,"e":"… PostgresError { code: \"25P02\", message: \"current transaction is aborted, commands ignored until end of transaction block\" …"}
      × (b) … → expected '…25P02…' not to match /current transaction is aborted/
      ```
      Nothing is committed in (b), so the data is safe. The error is not: the response and the log disagree about
      the cause.
  - **The same class elsewhere** (AST census, measured on main; `try` over a statement on a transaction client,
    with no rethrow and no savepoint in the function):
    - `onboarding-concierge.service.ts:1414` (this row);
    - `:1442` (`awardSetupMilestone`, in the completion and auto-configure transactions);
    - `:593` (auto-configure's `inferFromOnboarding(…, tx)`);
    - `catalog/catalog.service.ts:956` (`batchServices`, latent: no caller passes a transaction today).
    By reading, the census missed one: `crm/crm-timeline.service.ts:393-402`, which catches the `lastContactedAt`
    update on `tx?.contact`. The census also had one false positive, `recurring-invoice.service.ts:588` (a per-row
    `try` around its own transaction).
  - **In flight.** LEGAL-OWNERSHIP, and POOL-CONTENTION on top of it, replace `ensureLegalDisclaimerAccepted` with
    `BlueprintService.recordLegalDisclaimerAccepted`, which has no catch. Case (a) run at `7e2234fc`:
    `{"ok":false,"e":"Timed out fetching a new connection ... (simulated)"}`, with nothing written, which is GREEN.
    Case (b) was not measured there: its stub targets main's API. `:593` and `:1442` are unchanged on both branches.
- **Root cause.** The catch was written for "the disclaimer must never block completion" and reviewed as JavaScript.
  Inside a Postgres transaction, a caught statement error does not let the work go on. The fact-scoring error, which
  is not an SQL error, does let it go on, and then a legal record goes missing. No census flags a catch that does not
  rethrow inside a transaction.
- **Prior art inside.**
  - The chart-of-accounts savepoint (U8), which already explains `25P02` in its doc comment (`:339-344`).
  - M191's seed, which removed the conflict rather than catching it.
- **Prior art outside.**
  - PostgreSQL transactions and savepoints: <https://www.postgresql.org/docs/current/tutorial-transactions.html>,
    <https://www.postgresql.org/docs/current/sql-savepoint.html>.
  - SQLSTATE 25P02 `in_failed_sql_transaction`: <https://www.postgresql.org/docs/current/errcodes-appendix.html>.
  - Prisma interactive transactions roll back on a thrown error:
    <https://www.prisma.io/docs/orm/prisma-client/queries/transactions#interactive-transactions>.
- **Options.**
  - (1) No catch: the step fails the transaction. Right where the step is part of the record, as the disclaimer is
    for completion.
  - (2) A savepoint around a best-effort step (`ROLLBACK TO SAVEPOINT` on failure, then continue). Right where the
    step is optional: the setup milestone, and auto-configure's blueprint mirror.
  - (3) Move the step after the commit. Right where the step is a side effect, which is FU-L-100's mechanism.
- **Recommendation**, packet `TX-CAUGHT-ERRORS`.
  - Lane: server. Size: XS. It follows LEGAL-OWNERSHIP, which already applies (1) to the disclaimer.
  - The packet:
    - applies (2) through one helper, `withSavepoint(tx, name, fn)`, to `awardSetupMilestone` and to auto-configure's
      `inferFromOnboarding` call (main `:1442` and `:593`; `:1438` and `:604` on the in-flight branches);
    - applies (1) to `catalog.service.ts:956` when a transaction is passed;
    - leaves `crm-timeline.service.ts:393` to `TX-AFTER-COMMIT-EFFECTS`, which rewrites that method.
  - RED, written against the post-LEGAL-OWNERSHIP base. At that base (a) is already green, so (a) and (b) stay only
    as regression pins, with (b) rewritten for `recordLegalDisclaimerAccepted`. The RED cases:
    - a forced SQL failure in the milestone write inside completion: completion still completes, records the
      disclaimer, and raises no `25P02` (at the base it fails with `25P02`, as (b) does on main);
    - a forced SQL failure in auto-configure's blueprint mirror: auto-configure still commits its products and hours
      (at the base it fails with `25P02`);
    - the census.
  - GREEN: the census allow-list is empty in `src` except `crm-timeline.service.ts:393`, which is listed with its
    owner packet.
  - Proof level: Postgres integration.
  - Rulings: D-331, D-388 (one helper), and D-11 and ST-R032-1 for the disclaimer record that completion must keep.
  - Interaction with packet 5: the savepoint around auto-configure's mirror wraps `updateBlueprint(…, tx)`, whose
    effects packet 5 defers. Packet 5's registry must drop hooks registered inside a savepoint that is rolled back.
  - Release 0 impact: code only. `onboarding-manual-complete.json` (33 required cases, including the disclaimer actor
    row) must stay green, and no bound suite is edited.

## P2.3 FU-L-098: race tests that match Prisma's SQL text

- **Evidence.** Three regexes in `apps/server/test` match SQL that Prisma generates. A Prisma upgrade that changes
  quoting or column order makes them fail loudly, and the test then proves nothing about the race:
  - `blueprint-concurrent-seed.integration.test.ts:120`, `BLUEPRINT_INSERT = /^INSERT INTO "public"\."business_blueprints"/`.
    It is used as a barrier filter (`:236`, `:300`) and in assertions (`:242`, `:306`).
  - `blueprint-lost-update.integration.test.ts:147`, `FACT_SCORE_UPDATE = /^UPDATE "public"\."genome_facts" SET/`
    (asserted at `:518`).
  - `onboarding-manual-complete.integration.test.ts:955`, `SEED_INSERT`, the same pattern, used to find both waiters
    (`:1025`, `:1029`). **This suite is Release 0 evidence**: manifest `onboarding-manual-complete.json`, package
    `R0-32-ONBOARD-COMPLETE-SERVER`, 33 required cases, `allowAdditionalCases: false`. Both race cases are required.
  - The other pattern, `BLUEPRINT_WRITE_WAIT` (`blueprint-lost-update:145`, `onboarding-manual-complete:956`), matches
    the application's own raw SQL. It changes only when the code does, and is not brittle in this sense.
- **Measured on main.** A waiter's held relation locks name its statement class without any text. A scratch case
  stopped a real `seedFromBusiness` in its INSERT, and a second writer at the blueprint row lock. It read `pg_locks`
  for each:
  ```
  INSERT waiter   (INSERT INTO "public"."business_blueprints" …):
    relation business_blueprints RowExclusiveLock granted; transactionid ShareLock waiting
  row-lock waiter (SELECT id FROM business_blueprints … FOR NO KEY UPDATE):
    relation business_blueprints RowShareLock granted; tuple ExclusiveLock granted; transactionid ShareLock waiting
  ✓ … holds RowExclusiveLock on business_blueprints; a writer waiting at the row lock holds only RowShareLock
  ```
  An INSERT, UPDATE or DELETE takes `RowExclusiveLock` on its table. `SELECT … FOR UPDATE` and its variants take
  `RowShareLock`. A plain SELECT takes `AccessShareLock`. These modes are documented and do not depend on the ORM.
  **Caveat (second reader).** Relation locks belong to the transaction, not to the statement. `RowExclusiveLock`
  means "this transaction has written the table", not "is waiting in an INSERT now". A second waiter queued behind a
  first waits on a `tuple ExclusiveLock` (not granted), not on `transactionid`; that is /complete queued behind the
  mirror in `onboarding-manual-complete:1055`. So the probe must match three things: the relation, the mode held, and
  the lock waited on (`transactionid` or `tuple`).
- **Root cause.** The barrier helpers identify the waiter by `pg_stat_activity.query` because that was at hand. The
  helper-less probes (RND-G 2.3) copied the pattern.
- **Prior art.**
  - Inside: `waitersBehind` (`business-meta-writers.integration.test.ts:252-262`) counts pids only.
  - Outside: table-level lock modes, <https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-TABLES>,
    and `pg_locks`, <https://www.postgresql.org/docs/current/view-pg-locks.html>.
- **Options.**
  - (1) Identify the waiter by relation and lock mode, in the planned helper:
    `waitForWaiter(holderPid, { relation: 'business_blueprints', holds: 'RowExclusiveLock', waitsOn: ['transactionid', 'tuple'] })`.
    Two helper self-tests go with it. A waiter whose transaction wrote the table earlier, and now waits on a row
    lock, is not taken for an INSERT waiter. A second waiter queued on a tuple lock is found.
  - (2) Loosen the regexes (for example `/INSERT INTO\s+\S*business_blueprints/`). Less brittle, but still text, and
    it still reads a snapshot that can be stale (RND-G 2.3).
  - (3) Keep them and pin the Prisma version. That hides the problem until the upgrade.
- **Recommendation: (1)**, folded into RND-G packet 2, `TEST-LOCK-PROBE-HELPER`, which already adds
  `test/helpers/pg-lock-probe.js`.
  - RED: a census in the same spec flags a test regex that matches a Prisma-quoted identifier (`"public"\.`). On main
    it finds 3, at the lines above.
  - GREEN: the two unbound suites use the lock-mode probe, and the census allow-list holds only
    `onboarding-manual-complete.integration.test.ts:955`, pending the owner question in P2.6, or nothing once the
    owner rules yes.

## P2.4 FU-L-099: a case budget shorter than its barrier waits

- **Evidence.**
  - `onboarding-manual-complete.integration.test.ts` sets `testTimeout: 30_000` for the whole file (`:129`). Each of
    its two race cases (`:995`, `:1055`) opens a holder transaction (`TX`, `maxWait: 20_000`, `:957`). Inside it, the
    case runs two `waitForWaiter` calls, each with a 20 s deadline (`:979`). Worst case: 20 + 20 + 20 = 60 s against
    30 s.
  - A second instance: `blueprint-concurrent-seed.integration.test.ts` BCS-01 runs five trials in one case
    (`TRIALS = 5`, `:73`). Each trial has a 15 s barrier and a 15 s `maxWait` (`:74-75`), under `testTimeout: 60_000`
    (`:69`).
  - The other race suites set per-case or file-level timeouts that cover their waits by this reading. That is
    measured by grep, not by AST; the census in the packet is the real measurement.
- **Reproduced on main** with the same constants (scratch suite). The holder took one waiter after 12 s and then
  waited for a second that never came:
  ```
  × two 20 s waits under a 30 s test timeout: the first waiter is slow (12 s), the second never comes
    → Test timed out in 30000ms.
  [FU-L-099] holder backend after the case timed out: [{"state":"idle in transaction","xact":true,"locks":1}]
  × the next case starts while the timed-out case still holds its transaction and its row lock
  ```
  Two harms follow:
  - The failure message is vitest's, not the barrier's "the barrier did not form (…)" with the waiting backends listed.
  - The holder's transaction and row lock live on into the next case, until Prisma's 60 s transaction timeout, so one
    slow CI run fails the case after it as well.
- **Root cause.** The deadlines were set per wait and the test timeout per file. Nothing relates the two.
- **Prior art.**
  - Inside: `blueprint-lost-update` (90 s for at most 60 s of waits) and `business-meta-writers` (per-case timeouts
    of 90 to 180 s) are sized correctly.
  - Outside: Vitest's `testTimeout` and per-test timeouts, <https://vitest.dev/config/#testtimeout>.
- **Options.**
  - (1) Derive each race case's timeout from its waits: `raceBudget({ waits, barrierMs, maxWaitMs })`, exported by the
    probe helper and passed as the case's timeout. A census checks that every case calling a barrier wait has a
    timeout at least that budget.
  - (2) Raise the two file timeouts by hand. This fixes today and guards nothing.
- **Recommendation: (1)**, folded into `TEST-LOCK-PROBE-HELPER`.
  - RED:
    - the reproduction above, as a helper self-test: a budget computed for two waits never falls below them;
    - a census case that reads each race case's waits and timeout and flags, on main, the two cases at
      `onboarding-manual-complete:995` and `:1055`, and BCS-01.
  - GREEN:
    - BCS-01 runs each trial as its own case, or takes a budget of trials × (barrier + maxWait);
    - each holder transaction is ended in `finally` (as RND-G 2.4 already asks for `openCallerTransaction`);
    - the Release 0 file is changed only on the owner's yes (P2.6).
  - With FU-L-098 folded in, packet 2 grows from XS to S. It stays in the Claude lane and touches tests only.

## P2.5 FU-L-100: side effects that fire before the caller's commit

- **Evidence.** A writer that takes a caller's transaction and then emits from the same call runs its emitters while
  that transaction is still open. Listeners on pooled connections see the pre-write state. If the caller rolls back,
  the effects of a write that never happened remain. **Proven on main** (scratch suite, real services, Postgres, and
  recording collaborators that read the committed state when called):
  ```
  [FU-L-100] rolledBack true side effects fired: [genomeBackfill.backfill, temporal.emit genome.updated,
             moduleReadiness.computeReadiness, events.emit genome.integrity_changed] (each saw committedTagline: null)
  × updateBlueprint(…, tx): no side effect runs for a caller transaction that rolls back
  [FU-L-100 commit] side effects: [... the same four ...] each saw committedTagline: null
  × updateBlueprint(…, tx) on a caller transaction that commits: each side effect sees the committed write
    → expected [ null, null, null, null ] to deeply equal [ 'rndg committed', … ]
  [FU-L-100 crm] rolledBack true side effects: [events.emit crm.contact_event.logged (eventRowVisible: false),
                 timeline.recordEvent (Activity row, pooled) (eventRowVisible: false)]
  × CrmTimelineService.logEvent(…, tx): no Activity row and no crm.contact_event.logged for a caller transaction that rolls back
  ```
  The commit case is the quiet one. `genomeBackfill.backfill` reads the blueprint on a pooled connection
  (`key-genome-backfill.service.ts:108`) before the caller commits. The real backfill runs its read
  asynchronously, so it **can** sync the facts from the old sections. Whether it does depends on timing: the scratch
  case used recording stubs. It then stamps `lastGenomeSyncAt` (`:153`) once the row lock is released, the fact kernel
  misses the write, and nothing retries it. There is a second failure mode: if the blueprint row was seeded in the
  same uncommitted transaction, the read returns null, and the `NotFoundException` (`:113`) is swallowed as a warning
  (`blueprint.service.ts:277-281`).
- **Census** (AST of `apps/server/src`, 1445 files: functions taking a transaction client that call an emitter, joined
  to their call sites that pass a transaction):

  | Writer | Effects fired before commit | Called with a caller's transaction | State |
  |---|---|---|---|
  | `blueprint.service.ts:257` `updateBlueprint` | fact backfill (`:277`), `temporal.emit` (`:284`), readiness (`:290`), `genome.integrity_changed` (`:296`), whose listener writes the blueprint (`genome-integrity-change.listener.ts:45-51`) | completion (`onboarding-concierge.service.ts:1424`); `inferFromOnboarding` (`blueprint.service.ts:1121`) from auto-configure (`:593`) and the concierge answers (`:902`) | **active** |
  | `crm/crm-timeline.service.ts:318` `logEvent` | `timeline.recordEvent` (`:371`, an Activity row on a pooled connection) and `crm.contact_event.logged` (`:404`, four async listeners) | 20 sites: `crm.service.ts` (10), `crm-timeline.service.ts` (8), `crm-network.service.ts` (2) | **active** |
  | `catalog/catalog.service.ts:385` `createProduct` (buffer optional) | `catalog.product.created`, `product.created` (`:432-433`) | auto-configure `onboarding-concierge.service.ts:516`, **without** a buffer. The gamification listener then sets `firstProductCreated` in its own transaction (`gamification.listener.ts:91-105`), even if auto-configure rolls back | **active** |
  | `catalog.service.ts` `updateProduct`, `restoreProduct`, `deleteProduct`, `deactivateProduct`, `updateService`, `restoreService`, `deleteService`, `batchServices`, `linkServiceToProduct` | catalog events | no caller passes a transaction today | latent |
  | `commerce/invoice-workflow.service.ts:806` `transition`, `:573` `reconcileFromPayments` | invoice events | every caller with a transaction passes `eventBuffer` (`recurring-invoice.service.ts:763-766`, `store-order.service.ts:2012-2013`, `commerce.service.ts:4093, :4795`) | guarded by convention |

  Not found: e-mail, queue or webhook sends called directly inside a writer that takes a transaction. Such effects
  are reached only through listeners of the events above, which are still before commit.
- **In flight.** LEGAL-OWNERSHIP and POOL-CONTENTION add `deferAfterCommit` and `runAfterCommit` to
  `recordLegalDisclaimerAccepted`, so the completion path's blueprint effects run after its commit. At `7e2234fc`,
  `updateBlueprint(…, tx)` still calls `afterBlueprintWrite(…, tx)` inside the caller's transaction (the backfill
  moves to `setImmediate`, which is still before commit). The three scratch REDs fail there exactly as on main. That
  is a second hand-made deferral beside `eventBuffer`, not a general mechanism.
- **Root cause.**
  - Prisma has no after-commit hook.
  - The repo has three ad hoc substitutes, each opt-in per call:
    - the `eventBuffer` parameter (`invoice-workflow.service.ts:813-818` states the rule "Callers using a Prisma
      $transaction MUST pass a buffer");
    - the `afterCommit` closure list of fulfillment routing (`fulfillment-routing.service.ts:484-509`);
    - the `onCommitted` callback of quick sale (`store-order.service.ts:104, :2324`).
  - A writer that accepts `tx?` and emits unconditionally is accepted by review. Nothing checks it.
- **Prior art inside.**
  - The three mechanisms above.
  - The templates and commerce flush loops (`templates.service.ts:102, :220`; `commerce.service.ts:3980, :4137`).
- **Prior art outside.**
  - Transactional outbox: <https://microservices.io/patterns/data/transactional-outbox.html>.
  - After-commit hooks:
    - Django `transaction.on_commit`:
      <https://docs.djangoproject.com/en/stable/topics/db/transactions/#performing-actions-after-commit>;
    - Rails `after_commit`:
      <https://guides.rubyonrails.org/active_record_callbacks.html#transaction-callbacks>.
- **Options.**
  - (1) Thread `eventBuffer` through every writer that takes a transaction. This is the existing convention. It is
    opt-in per call, and the census shows that it was missed in three active paths.
  - (2) A transaction-scoped after-commit registry in `core/prisma`:
    - `runInTransaction(fn, options)` opens the transaction and records a hook list against the transaction client
      (a `WeakMap`). It runs the hooks after the commit, in order, and logs their errors. On rollback it drops them;
    - `afterCommit(clientOrTx, effect)` defers on a registered transaction and runs at once on the root client;
    - on a transaction that `runInTransaction` did not open, `afterCommit` throws. That fails closed and forces callers
      onto the wrapper;
    - `eventBuffer` callers keep working, and the buffer becomes one consumer of the registry.
    - Cost: one module plus migrating the active writers and their transaction openers.
    - Risk: an effect lost on a crash between commit and hook, which is acceptable for these in-process,
      recomputable effects.
  - (3) Transactional outbox: a table written in the same transaction, and a dispatcher. This is durable and
    at-least-once. It needs a migration, a worker and idempotent listeners. It is the right tool for an e-mail or
    webhook that must not be lost, and there are none on these paths today.
- **Recommendation: (2)**, in two packets. The second reader judged one M packet too small for all of it.
  - **5a `TX-AFTER-COMMIT-EFFECTS`** (server, M): the registry, the CRM half and the catalog half.
    - The registry:
      - `runInTransaction` awaits its hooks, in order, before it resolves, so a route answers after its effects have
        run. The bound `contacts-*` suites may read Activity right after the response;
      - a hook's error is logged and does not fail the request, whose transaction has already committed;
      - hooks registered inside a savepoint that is rolled back are dropped (packet 4's `withSavepoint` opens a
        savepoint scope).
    - RED:
      - the CRM scratch case (proven);
      - an auto-configure case: a rollback after `createProduct` leaves `firstProductCreated` unset;
      - a savepoint case: an effect registered inside a rolled-back savepoint does not run;
      - the effects census;
      - an **opener census**: every `$transaction` whose callback reaches a migrated writer (`logEvent`,
        `createProduct`, and later, in 5b, `updateBlueprint`) is opened by `runInTransaction`. This census keeps the fail-closed
        `afterCommit` from turning a missed opener into a production error.
    - GREEN:
      - `logEvent` (including its `lastContactedAt` catch, from P2.2) and `createProduct` defer through `afterCommit`;
      - the CRM and auto-configure openers use `runInTransaction`;
      - both censuses are green, with the latent catalog and invoice sites on a shrink-only allow-list;
      - the effects census also allow-lists the two active blueprint writers, `updateBlueprint` and (at the
        post-LEGAL-OWNERSHIP base) `recordLegalDisclaimerAccepted`, with 5b as their owner.
  - **5b `TX-AFTER-COMMIT-BLUEPRINT`** (server, S).
    - `updateBlueprint` and `recordLegalDisclaimerAccepted` defer through the registry, and LEGAL-OWNERSHIP's
      `deferAfterCommit` folds into it.
    - RED: the two blueprint scratch cases (proven on main and at `7e2234fc`).
    - GREEN also removes both blueprint writers from 5a's effects-census allow-list, so the census guards 5b.
    - Order: after 5a, after V1-FU-BLUEPRINT-POOL-CONTENTION (the same post-write path), and after
      `BLUEPRINT-SECTION-WRITERS` (packet 1).
  - Proof level: Postgres integration for both.
  - Rulings: D-331, D-388.
  - Release 0 impact: code only. The bound CRM suites (`contacts-*` manifests) and `onboarding-manual-complete` must
    stay green, and no bound suite is edited. A listener that today relies on seeing an event before the commit
    would surface there.

## P2.6 Combined recommendation

| # | Id | Lane | Size | Gaps | RED (fails on main) | GREEN | Proof | Release 0 |
|---|---|---|---|---|---|---|---|---|
| 2 (widened) | `TEST-LOCK-PROBE-HELPER` | server tests; Claude lane, tests only | XS → S | FU-L-022 (c), FU-L-023 helper, **FU-L-098, FU-L-099** | As in section 3, plus: a census of Prisma-quoted SQL in test regexes (3 on main); the race-budget census (flags `onboarding-manual-complete:995, :1055` and BCS-01 on main); the budget helper's self-test | Lock-mode waiter probe in `pg-lock-probe.js`; `raceBudget`; BCS-01 per trial; holders end in `finally`; Release 0 file only on the owner's yes | unit + integration | `onboarding-manual-complete` is bound: `OQ-R0-RACE-BARRIER-MECHANICS` |
| 3 | `UPSERT-INSERT-IF-ABSENT` | server | S | FU-L-096 | Barrier case on `mergeConnectorMetadata`, pooled and in a transaction (proven); U12's two first touchpoints both recorded; census: empty-`update` upserts in `src` (13 on main), allow-list U3 and U8 | `insertIfAbsent` helper (createMany skipDuplicates plus read) at 11 sites; U4's blanket catch removed | Postgres integration | none edited |
| 4 | `TX-CAUGHT-ERRORS` | server | XS | FU-L-097 | At the post-LEGAL-OWNERSHIP base: the milestone-failure and auto-configure-mirror cases, with (a) and (b) as regression pins (proven on main); census of non-rethrowing catches over a transaction statement (on main: 4 sites by AST, 1 more by reading) | Completion fixed by LEGAL-OWNERSHIP (verified at `7e2234fc` for (a)); `withSavepoint` in `awardSetupMilestone` and around auto-configure's mirror; `batchServices` rethrows inside a transaction; allow-list holds only `crm-timeline:393` (owner: packet 5) | Postgres integration | none edited; `onboarding-manual-complete.json` stays green |
| 5a | `TX-AFTER-COMMIT-EFFECTS` | server | M | FU-L-100 (CRM, catalog) | CRM scratch case (proven), auto-configure case, savepoint case; effects census (3 active writers on main); opener census | `runInTransaction` (hooks awaited before it resolves, dropped on rollback and on savepoint rollback) and `afterCommit`; `logEvent` and `createProduct` migrated with their openers; `eventBuffer` folded in; latent sites, and the two blueprint writers (owner 5b), on a shrink-only allow-list | Postgres integration | none edited; bound CRM suites stay green |
| 5b | `TX-AFTER-COMMIT-BLUEPRINT` | server | S | FU-L-100 (blueprint) | Two blueprint scratch cases (proven on main and at `7e2234fc`) | `updateBlueprint` and `recordLegalDisclaimerAccepted` defer through the registry; `deferAfterCommit` folded in; both leave 5a's effects-census allow-list | Postgres integration | none edited; `onboarding-manual-complete` stays green |

RED cases not run here, written by reading: packet 3's U12 case; packet 4's milestone-failure and auto-configure-mirror
cases; 5a's auto-configure and savepoint cases. Each packet runs its RED on main before its GREEN.

**Order.**
- Packet 2 is independent.
- Packet 3 is independent. Besides the seeders and connectors it touches feature-flags, founding-membership, the
  autopilot defaults, the genome outcome service, intelligence rules, templates and growth-intelligence; no packet
  tracked in the ledger touches those files. Four unmerged `pkt/*` branches outside the ledger do (probably stale or
  squash-merged); the packet's author checks them before starting.
- Packet 4 follows LEGAL-OWNERSHIP, which edits the same method.
- Packet 5a is independent of the blueprint packets. It lands before packet 4 or with it, because of the savepoint
  scope.
- Packet 5b follows 5a, POOL-CONTENTION and packet 1.
- The server lane holds packets 3, 4, 5a and 5b (D-391). Packet 2 stays with the Claude lane, as section 3 placed it.

**Guards** (each in the RND-E section 9 form: a scanner self-test as the RED, a minimum-files-scanned assertion,
pinned patterns, shrink-only allow-lists registered in `scripts/os/ledger-sizes.mjs`):

| Class | Guard (packet) | Fails when | Measured on main `2d7cfa95` |
|---|---|---|---|
| Non-atomic insert-if-absent | `core/prisma/upsert-empty-update.spec.ts` (3) | An `upsert` with an empty `update` outside the allow-list | 13 in `src`; allow-list U3 and U8 |
| Swallowed error in a transaction | `core/prisma/tx-catch-census.spec.ts` (4) | A `try` or `.catch` over a statement on a transaction client, with no rethrow and no `withSavepoint` | 4 by AST (its 1 false positive, `recurring-invoice:588`, excluded by a pinned pattern), plus `crm-timeline:393` found by reading |
| Effect before commit | `core/prisma/tx-effects-census.spec.ts` and the opener census (5a) | A function taking a transaction client calls an emitter (`*.emit`, `temporal.emit`, `*.recordEvent`, queue `add`, mail or webhook send) other than through `afterCommit` | 3 active writers; 11 latent |
| Brittle or under-budget race tests | `pg-lock-probe` censuses (2) | A test regex matching Prisma-quoted SQL; a race case whose timeout is below its computed budget | 3 regexes; 3 cases |

**Owner question** (Release 0). A bound suite changes only on an owner ruling. D-402 (`OQ-R0-BOUND-SUITE-EDITS`,
`BUILD-MAP-001.md:1407`) ruled no amendment for LEGAL-OWNERSHIP and POOL-CONTENTION, with one exception, TG-18c,
because that case was impossible as written.

- **`OQ-R0-RACE-BARRIER-MECHANICS`.** May `test/onboarding-manual-complete.integration.test.ts` change only the
  mechanics of its two `V1-FU-BLUEPRINT-CONCURRENT-SEED` race cases?
  - The changes: the waiter found by lock mode instead of Prisma SQL text (`:955`), and each case's timeout raised to
    its computed budget (`:129` or per case).
  - Unchanged: case titles, assertions and `onboarding-manual-complete.json`.
  - Recorded as one `r0_register` AMEND row.
  - **Default until ruled: restrictive.** The file stays untouched, and the whole file (`:955`, `:995`, `:1055` and its
    timeouts) stays on both censuses' allow-lists.
  - **Recommended answer: yes**: amend only what the change needs, and keep the titles and the manifest untouched.
    The TG-18c precedent is weaker here: that amendment was forced by impossibility, and this one is about mechanics
    and robustness. `OQ-TG18C-TITLE-MANIFEST` (whether a title or a required-case string may change) is still open,
    and this question asks for neither.
  - If the answer is no, both cases keep their text matcher and their 30 s, and the two censuses list the file on a
    frozen allow-list citing the ruling. The cost is a loud failure on a Prisma upgrade, and a slow CI run can fail
    the case after a race case.

## P2.7 Second reader (D-398)

Verdict: **REVISE**, 2026-12-04. The reader re-ran both scratch suites on the origin/main worktree, and every quoted
RED reproduced. It found every cited line right, the 13 upsert classifications right, no missing site (multi-line
search included), and nothing unsafe for a public repo. Applied in this revision:
1. The `logEvent` count is 20, not 21 (P2.0, the P2.5 census, the ledger row).
2. Lock-mode probe: the caveat that relation locks belong to the transaction, and that a queued second waiter waits on
   a tuple lock. The probe matches the relation, the mode held and the lock waited on, with two self-tests (P2.3).
3. Packet 4: its RED is written against the post-LEGAL-OWNERSHIP base, with (a) and (b) kept as pins. Sites are named
   by function. A Rulings line is added.
4. Packets 4 and 5: hooks inside a rolled-back savepoint are dropped, with a RED case.
5. Packet 5 is split into 5a (registry, CRM, catalog; M) and 5b (blueprint; S). It adds an opener census and states
   that hooks are awaited before `runInTransaction` resolves.
6. The P2.5 commit case says "can sync from the old sections", and names the seeded-in-the-same-transaction failure
   mode.
7. The owner question states D-402 as ruled, and why the TG-18c precedent is weaker here.
8. Packet 3's scope is worded correctly, with the `skipTenantIsolation` and READ COMMITTED risks of option (1).
9. The scope of the empty-`update` census is stated.

Second delta (reader ACCEPT): the owner question separates the default until ruled (restrictive) from the recommended
answer; 5a's effects census allow-lists the two blueprint writers with 5b as owner; the `blueprint-concurrent-seed`
citation roles are corrected; RED cases written by reading are listed; the Order claim is limited to ledger-tracked
packets.
