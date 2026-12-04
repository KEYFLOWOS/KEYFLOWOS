# RND-O-CORTEX-AUDIT-ADMIN-SCOPE: four KEY audit reads are open to every member of the business

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Follow-up FU-AUDIT-DECISIONS-ADMIN-SCOPE
(`WORK-LEDGER.json`, source: P24 security confirmation review). Read on 2026-12-03 against `origin/main` at
`d4e188fa5`. Line numbers are on that commit. Nothing was run (no `node_modules`): every behavioural claim below is
**traced, not run**.

## 0. Summary

- **What is wrong.** `KeyCortexAuditController` serves four audit reads behind `AuthGuard` and `BusinessGuard` only.
  Any member of the business, a default STAFF member included, can read KEY's autonomy verdicts, the learned value
  constraints, the compliance self-assessment and the acceptance evaluation. The census has asked for
  `settings:admin` on all four since it was written (`REST-READ-SCOPE-CENSUS.md:861-864`).
- **Tenancy is sound** (R0-34): the business is the guarded one. The gap is who inside the tenant may read.
- **The fix is small.** Two decorator lines per handler, as lines 124-125 of the same file already do.
- **Release 0 is the hard part.** `cortex-audit-tenant.json` binds an integration suite that calls all four routes
  as a default STAFF member and expects 200 in four required cases. Any scope a default STAFF member lacks turns
  those cases red. **No design that enforces the scope avoids touching that suite.** The smallest touch is one
  fixture line. D-402 allows no amendment by default, so section 8 puts one owner question.
- **Recommendation.** One packet, FU-AUDIT-DECISIONS-ADMIN-SCOPE (server, S, P1), blocked on that one ruling. Build
  it after FU-GENOME-EVOLUTION-SURFACES (RND-M section 6.2), which changes the same controller.

## 1. Evidence

### 1.1 The routes (`apps/server/src/modules/key-cortex/key-cortex-audit.controller.ts`)

- Class level, lines 36-37: `@Controller('/api/v1/cortex')`, `@UseGuards(AuthGuard, BusinessGuard)`. No
  `ModuleScopeGuard` at class level. The four audit handlers carry no method guard and no `@RequireModuleScope`.

| Handler (line) | Path | Returns | Reads |
| --- | --- | --- | --- |
| `auditDecisions` (141-156) | `audit/decisions` | `total`, `blocked`, the 50 latest rows whole | `autonomy_verdicts`: action key, allowed, tier, confidence, reason, rule trace, outcome, proposal id (`schema.prisma:7886-7907`) |
| `auditValues` (158-165) | `audit/values` | `constraints`, `drift` | `value_constraints`: value key, weight, evidence count, source, examples (`value-learning.service.ts:69-87`) |
| `auditAssessment` (167-174) | `audit/assessment` | `report`, `compliance` | counts over verdicts, AI memory and knowledge sources (`self-assessment.service.ts:25-33`); the static compliance map (`compliance-map.service.ts:81`) |
| `auditAcceptance` (176-183) | `audit/acceptance` | `scenario`, `result` | the last week's verdicts (`digital-employee-acceptance.service.ts:45-48`) |

- **Why this is owner and admin governance data.** Verdicts show what KEY was allowed or refused to do, with the
  reason text and rule trace; reasons can state money (RND-M section 1.2, D-234). Value constraints are the
  business's learned priorities and the examples behind them. The assessment and acceptance are the business's own
  compliance posture. None is needed for a staff member's daily work.
- **A fifth GET**, `eval/suites` (97-100), is static and stays `exempt-system` (`REST-READ-SCOPE-CENSUS.md:865`).
  `POST eval/run` (123-125) already carries `@UseGuards(ModuleScopeGuard)` and `@RequireModuleScope('ai', 'write')`.

### 1.2 Who can call them today

- `BusinessGuard` (`core/auth/business.guard.ts:114-156`) resolves the business with `resolveRequestBusinessId`
  (params, then body, then query; first non-empty string; `core/auth/request-business-id.ts:33-39`) and admits any
  user with a membership row (`userCanAccessBusiness`, lines 30-34). Role and scope are not read.
- The handlers take `@GuardedBusinessId()`, the same resolver (`request-business-id.ts:48-50`), and run under
  `inGuardedTenant` (controller 87-95). So the business is the guarded one. SUPER_ADMIN passes the guard and is
  refused in the handler when no business is named (55-58).
- **Result:** every member of the business gets 200 on all four routes. The Release 0 suite proves this for a
  default STAFF member (`test/cortex-audit-tenant.integration.test.ts:344`, `450`, `579`, `599`, `630`).

### 1.3 The web app

- One caller: `apps/web/src/app/app/intelligence/compliance/page.tsx:63` calls `audit/decisions` with
  `?businessId=`. The other three routes have no caller in `apps/web`.
- The page is a tab of Business insights (`page.tsx:9-14`; nav entry `lib/nav-config.ts:378`). That nav entry
  names no `module`, so the UI does not hide it from a non-admin member.
- **On a 403 the page does not break.** `apiGet` returns `{ data: null, error }` (`lib/api.ts:337-338`). The page
  then shows the amber line "Could not load the decision audit trail." (`page.tsx:73`), the stat shows a dash
  (`119`), the decision panel is not rendered (`140`), and the evidence half still renders. The member loses one
  panel. The wording is a generic failure, not a refusal: a small truthful-UI follow-up (section 6).

## 2. Root cause

- **Code.** The controller came from an early skeleton (`deb2083bd`) with member-level guards only. R0-34
  (`dddaeef46`, `1c09321a6`) fixed the tenant binding and nothing else. P109 (`18427dd34`) gated the KEY write
  routes, including `eval/run` in this file, and left reads to the read census.
- **Process.** The read census (`f3ab9755b`, SWP-READ-SCOPE-CENSUS) was "census only, no controller edited"
  (`V1-PLAN-RECUT.json:5070`). It recorded the four routes as `open` with the scope to require and listed them
  under High-Priority Non-Secret Findings (`REST-READ-SCOPE-CENSUS.md:21`). No packet id was attached, so the rows
  stayed open among 429 `open` rows until the P24 review named them.
- **Why it could not be a drive-by fix.** The R0-34 suite uses a STAFF member as its second "member of A" actor.
  That was right for a tenancy proof, and it froze "STAFF reads the audit" into four required Release 0 cases.

## 3. Prior art inside the repo

- **BUG-065** (browser sweep; packet SWP-SEC-AUDIT-TRUTH, `V1-PLAN-RECUT.json:1205-1227`): a STAFF member with
  settings `none` could run the security audit GET. Fixed in `af18371d6` with exactly this pattern:
  `security-audit.controller.ts:9` `@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)` plus
  `@RequireModuleScope('settings', 'read')`. Its test is the model for ours:
  `test/security-audit-truth.integration.test.ts:491-530` (default STAFF 403 before anything is read, explicit map
  without the key 403, granted member 200, ADMIN 200, non-member 403).
- **The machinery** (`core/auth/module-scope.guard.ts`):
  - `RequireModuleScope(module, minLevel)` sets handler metadata (17-18).
  - `ModuleScopeGuard.canActivate` (86-146): no metadata, pass; SUPER_ADMIN, pass (100); business from the same
    resolver (103); membership looked up (106-113); level from `memberModuleLevel`; refuse with
    "Insufficient permissions: settings requires admin access (you have none)" (136-138).
  - `memberModuleLevel` (`core/authority/module-vocabulary.ts:163-173`): the explicit `permissionScopes` map if one
    is stored (a missing key is `none`), else the role defaults.
  - `settings:admin` means module key `settings` (`CANONICAL_MODULES`, line 55) at rank 3 (`LEVEL_RANK`, 75-80).
    By default OWNER and ADMIN hold it; STAFF holds `none` (`STAFF_DENIED`, 114; defaults 127-134). An OWNER or
    ADMIN with an explicit map is bound by the map (D-114, D-140).
- **Controllers that already enforce `settings:admin`** (the pattern to copy):
  `modules/keystore/keystore-admin.controller.ts:33,51-77` (its three GET rows are `applied` in the census,
  `REST-READ-SCOPE-CENSUS.md:911-913`, commit `471931e4e`); `modules/governance/authority-matrix.controller.ts:48`
  and `healthcare-privacy.controller.ts:55,104,121` (governance settings, the closest in meaning);
  `modules/finance/finance.controller.ts:1757-1791`.
- **Sibling spec outside the manifest:** `key-cortex-audit.eval-run.spec.ts` shows a second spec file can sit
  beside the bound one without joining `cortex-audit-tenant.json`.

## 4. Prior art outside the repo

- OWASP Top 10 A01:2021 Broken Access Control (https://owasp.org/Top10/A01_2021-Broken_Access_Control/) and
  CWE-862 Missing Authorization (https://cwe.mitre.org/data/definitions/862.html): deny by default, check rights on
  the server for every request, never rely on the UI hiding a screen.
- NIST SP 800-53 Rev. 5, AU-9 Protection of Audit Information: audit records are readable by a privileged subset
  of users only (https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final).

## 5. Release 0, and the options

### 5.1 What binds the controller

- `scripts/proof-admission/manifests/cortex-audit-tenant.json` (package R0-34-KEY-AUDIT-TENANT; listed in
  `release0-index.json:19`, suites at `224-227` and `379-382`). It binds two suites by required case title, with
  **`allowAdditionalCases: false`**. It holds no find-strings on the controller source.
  `release0-edited-suites.json` binds neither suite.
- `src/modules/key-cortex/key-cortex-audit.controller.spec.ts`: calls the handlers directly and reads route
  argument metadata (229-331). It never runs a guard. **A new method decorator changes none of its cases.**
- `test/cortex-audit-tenant.integration.test.ts`: real guards, real database. `staffA` is a STAFF membership with
  no scope map (line 344). Traced against `ModuleScopeGuard` with `settings:admin` on the four routes:

| Required case (line) | Actor | Today | With the guard |
| --- | --- | --- | --- |
| no identity (399), no membership (407), A naming B (415), no tenant (426), non-string query (612) | various | 401/403 | unchanged: class guards run first |
| SUPER_ADMIN cases (434, 557, 604) | super admin | as asserted | unchanged: guard line 100 passes, handler still refuses no tenant |
| owner cases (472, 492, 522, 539, 588) | OWNER, default scopes | 200 | unchanged: OWNER default is admin |
| `audit/decisions` returns exactly A's rows (449-450) | owner **and staffA** | 200 | **staffA 403: case fails** |
| JSON body `{businessId:{not}}` (578-579) | owner **and staffA** | 200 | **fails** |
| urlencoded `businessId[not]=x` (596-599) | **staffA** | 200 | **fails** |
| without TenantInterceptor (629-630) | owner **and staffA** | 200 | **fails** |

- The suite compiles the guard without listing it as a provider today (`eval/run` already names it), so wiring is
  not a risk.

### 5.2 Options

| Option | What | Release 0 | Cost and risk |
| --- | --- | --- | --- |
| **A. Enforce `settings:admin`, one fixture line** | Decorators on the four handlers. In the bound suite, line 344 only: `staffA` gains the explicit map `{ settings: 'admin' }`. No title, assertion or manifest string changes. | One edit to a bound suite: needs an owner ruling and an `r0_register` AMEND row. | S. The four cases keep their meaning (a non-owner member of A sees only A). The refusal of a default STAFF member is proven in the new test. |
| B. Enforce without touching the suite | Not possible. Four required cases assert 200 for a default STAFF member; `settings:read`, `ai:read` or any scope STAFF lacks fails them the same way. A scope STAFF holds by default would enforce nothing. A test-only bypass would weaken the guard. | none | Rejected: impossible as stated. |
| C. `settings:read` (as BUG-065's own fix) | Same edit, lower floor. | Same amendment as A. | Rejected: no saving, and the census and the follow-up ask for admin. Read access to settings is granted to members who must not see autonomy governance. |
| D. Leave open, hide the tab | UI only. | none | Rejected: the server still answers (OWASP A01). |

`ai:admin` was considered (D-63 maps KEY rows to `ai`). It refuses the same default roles and needs the same
amendment. The census names `settings:admin`, and governance settings already use it (section 3). Keep the census.

## 6. Recommendation (packet)

- **Id:** FU-AUDIT-DECISIONS-ADMIN-SCOPE. Lane server. Size S. Priority P1. **Blocked on OQ-AUDIT-ADMIN-R0-FIXTURE
  (section 8).** Option A.
- **RED first, fails on main:** new `apps/server/test/cortex-audit-admin-scope.integration.test.ts`, real database,
  production pipeline (TenantInterceptor installed), a new prefix registered in
  `test/helpers/fixture-prefixes.json`. Service spies as in the R0-34 suite. Fixtures in business A: OWNER
  (defaults), ADMIN (defaults), STAFF (defaults), STAFF with an explicit map that leaves settings out, STAFF with
  `settings: 'read'`, STAFF with `settings: 'admin'`, ADMIN with explicit `settings: 'none'` (D-114). In business B:
  an ADMIN. Plus a SUPER_ADMIN. Assertions, on each of the four routes:
  - default STAFF, the map without settings, settings read, and ADMIN with explicit none: **403**, the body names
    "settings requires admin access", carries no audit field, and no service or verdict read ran (RED: 200);
  - OWNER, default ADMIN and the STAFF granted settings admin: **200** with A's rows only;
  - B's ADMIN naming A: **403** and nothing of A; B's ADMIN naming B: 200 with B's rows only;
  - SUPER_ADMIN naming A: 200 (control, unchanged).
- **Also RED:** new `src/modules/key-cortex/key-cortex-audit.admin-scope.spec.ts` (section 7, guard 2).
- **GREEN:**
  - `@UseGuards(ModuleScopeGuard)` and `@RequireModuleScope('settings', 'admin')` on the four audit handlers, as
    lines 124-125 do for `eval/run`. No handler body changes. `eval/suites` stays as it is.
  - The one fixture line of option A, in the same commit as the AMEND row, citing the ruling.
  - The census moves (section 6.1). RCEN-03 fails until it does.
- **Proof level:** the new test RED then green; the specs of `modules/key-cortex` and `core/config`
  (`rest-read-scope-census`, `rest-scope-census`, `key-cortex-tenant-binding`, `fixture-prefix-registry`,
  `release0-proof-coverage`); server type check and lint. **The packet runs `proof:release0` itself** (D-265: it
  edits a bound suite). If any bound case other than the four in section 5.1 changes, stop and post CONTRADICTION.
- **Web, same wave, separate small packet** (web lane, XS): the compliance page shows the refusal wording used by
  Settings > Security ("No access, ask the owner") for a 403 on the decisions call, with a web unit test. Not a
  blocker: the page degrades safely today (section 1.3).
- **Rulings respected:**
  - D-398: this record first. D-265: a packet that edits a bound suite runs Release 0 itself.
  - D-402 (1): no Release 0 amendment without the owner's word; its one amended case is the model (one named
    edit, reviewed like code, titles and manifest strings untouched).
  - D-388: reuse the one general guard and decorator; no route-local check.
  - D-63: rows map to canonical module scopes; what has no mapped scope is OWNER/ADMIN only.
  - D-100 and D-234: money signals and sales-derived data need `revenue:read`. The admin scope does not replace
    that: an admin with explicit revenue `none` still needs the projection of RND-M section 6.2.
  - D-114, D-140: an explicit scope map binds ADMIN and OWNER too; the test has that fixture.

### 6.1 The census file (`docs/reconstruction/REST-READ-SCOPE-CENSUS.md`)

- Checked by `apps/server/src/core/config/rest-read-scope-census.spec.ts`. Once the routes are enforced, RCEN-03
  fails on each `open` row: "now carries an enforced scope: move it to applied or drop it" (spec 527-531). An
  `applied` row must name the scope the route really carries (534-549).
- **Rows 861-864:** disposition `open` becomes `applied`, reason `settings:admin` plus the packet id, in the
  wording of rows 911-913. Row 865 is unchanged. The section heading keeps `(5)`.
- **Line 27** (High-Priority finding): mark RESOLVED with the packet id.
- **Summary arithmetic (lines 29-47):** enforced member GET 329 to **333**; membership-only GET 587 to **583**;
  total rows stay **606** (583 + 5 SSE + 18 pinned enforced, was 587 + 5 + 14); table `applied` 9 to **13**, `open`
  429 to **425**. The spec checks the summary table's grammar only, not its numbers, so the builder must do this
  sum by hand and the reviewer must check it.

### 6.2 Order with FU-GENOME-EVOLUTION-SURFACES (RND-M section 6.2)

- That packet (P0) rewrites the body of `auditDecisions` (141-155) and adds its packet id to census row 863. This
  packet adds decorators directly above the same handler and rewrites the same row. Expect one small textual
  conflict in each file.
- **Order: RND-M 6.2 first, then this packet, rebased.** 6.2 closes a money leak and must not edit the bound suites.
  This packet is a few lines and is cheap to rebase.
- **Advice to the 6.2 builder:** make the non-revenue reader of GES-07 a member who holds `settings: 'admin'` with
  explicit `revenue: 'none'`. Then that case survives this packet unchanged. If GES-07 uses a default STAFF
  reader, this packet must re-seed it (not a bound suite, so no ruling needed).
- The projection stays needed after the admin scope lands: admins with an explicit revenue `none` exist (D-114).

## 7. Guard

1. **Census, already in place.** A new membership-only GET with no row fails RCEN-02. An enforced route with a
   stale `open` row, or an `applied` row naming the wrong scope, fails RCEN-03. Limit: a new audit route may still
   be registered as `open` with a scope named, which is how these four waited.
2. **Controller pin, new** (`key-cortex-audit.admin-scope.spec.ts`, outside the manifest): every handler of
   `KeyCortexAuditController` whose route path starts with `audit/` carries `ModuleScopeGuard` and the metadata
   `{ module: 'settings', minLevel: 'admin' }`, read from Nest metadata. It also asserts it found at least four.
   A fifth audit route added without the scope fails here, whatever its census row says.
3. **Follow-up, not this packet:** RCEN could require a packet or ruling id on each `open` row that a
   High-Priority finding names, so a known gap cannot sit without a home.

## 8. Owner question

**OQ-AUDIT-ADMIN-R0-FIXTURE.** May one fixture line of the Release 0 bound
`test/cortex-audit-tenant.integration.test.ts` (line 344) change, so that its STAFF member of business A holds an
explicit `settings: 'admin'` scope? No case title, assertion, required-case string or manifest changes. Without
it, the four audit routes cannot be closed to ordinary staff, because four Release 0 cases require a default STAFF
member to read them.

Recommended answer: **yes, that one line only**, with an `r0_register` AMEND row citing the ruling, reviewed
like code, and `proof:release0` run by the packet. Until ruled, the packet does not start; the rows stay `open`.

The same ruling should cover a second point, or the fix is proven only by unbound tests. After the fixture change
the bound suite still proves tenancy (a member of A is refused on B; the business guard runs first and the scope
guard uses the same resolver), but nothing bound proves that ordinary staff are refused. So the question also
asks: **may the new suite `cortex-audit-admin-scope.integration.test.ts` be bound by a new Release 0 manifest**,
with these required cases: a default STAFF member of A gets 403 on each of the four routes; an admin of A gets
200; a default STAFF member of A naming business B gets 403. Recommended answer: yes. A new manifest adds proof and
edits no existing evidence.

## 9. Not verified

- Nothing was run. The 403s of section 5.1, the suite wiring and the RED state are traced from source.
- Whether a business in use today has STAFF members who rely on the Compliance tab's decision panel, and whether
  `/app/intelligence` is shown in the v1 navigation for every business type or only reachable by URL.
- The exact GES-07 fixture: RND-M section 6.2 is not built, so the advice in 6.2 is to a future builder.
- Whether clients outside `apps/web`, `apps/server` and `scripts` (the only places searched) call these paths.
- The `r0_register` row format was not re-read; the packet follows the IA-012 TG-18c row once that lands.
- External links are cited from memory of the standards, not fetched in this session.
