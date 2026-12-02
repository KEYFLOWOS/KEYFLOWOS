# RND-F-PIPELINE: the delivery pipeline (gates, required checks, deploys, status tools, public safety)

Gap R&D record under D-398 (`rnd/README.md`). Cluster `RND-F-PIPELINE`. Read from `origin/main` at `dd6fdb05a` on
2026-12-02, plus `.github/workflows` and `scripts/ci` on main, the open wave branch `wave/v1-wave-m202` at `6d04a0751`
(PR #409) where a follow-up is about code that is only there, and the GitHub REST API (workflow runs, check runs,
pull requests, the `main` branch rules) read from this container. Read-only: no code was changed, nothing was
deployed, and the production server was not contacted. Line numbers are on `origin/main` unless a branch is named.

Public repository (D-24): this record names no server address, no person and no email address. FU-L-076 is described
by file and category only.

Gaps in this record (18):

- The 17 follow-ups tagged to the cluster: FU-L-001, 002, 003, 005, 006, 009, 011, 013, 016, 018, 021, 024, 044, 047,
  056, 076, 081.
- One fresh gap observed on 2026-12-02, called **PIPE-NEW-1** below until the ledger gives it an FU id: wave PR #408
  got no `pull_request` workflow run for its open event, push events and the next PR (#409) ran normally, and nothing
  detected or alerted on the missing required checks.

## 0. Summary

1. **Every watcher in the pipeline fires on an event, so a missing event is invisible.** `main-red-alert.yml` and
   `agent-control-autopilot.yml` listen to `workflow_run` completions; the agent loop (D-391 (3)) reads CI by
   judgement every two hours; `next.mjs` is offline by design. When GitHub dispatches no `pull_request` run (PIPE-NEW-1),
   no run completes, so nothing fires. The same shape explains three more silent states measured today:
   - the `main-red` issue #330 has been open since 2026-11-29 through every green main push, because
     `open-main-red-issue.mjs` opens or comments and never closes;
   - the blocking dependency audit fails on every head today, main included: `pnpm audit` on main's lockfile reports
     **13 high advisories against `tar` 7.5.21, all published 2026-12-02**. It was the same on 2026-12-01 with `ws`
     (M195 #405 was thrown out of the queue, run 46734038784). Each time the first signal was a wave PR going red.
     The `tar` fix is already in hand (V1-FU-TAR-ADVISORY, PR #408 comment of 19:22 UTC);
   - E2E Live has not had one green run in its 46 runs since 2026-11-29. RND-D's G2 (E2E-LIVE-VISIBLE) owns that
     alarm; this record does not duplicate it.

   One guard covers the class: a scheduled, read-only **pipeline watchdog** whose rules are a pure function that the
   agent loop can also run locally, so detection does not depend on GitHub Actions alone (packet 1).
2. **Settings that live outside the repository are checked by nothing.** The Production environment's protections
   (FU-L-002) and the ruleset's seven required checks are applied by hand and verified once (D-332). The deploy gate
   reads CI two different ways: the workflow reads the `ci-cd.yml` workflow run, and `deploy.sh` reads check runs by name
   (FU-L-001). Guard: one CI-verdict reader for both, and an expected-settings file checked offline in CI and live in the
   deploy preflight and the watchdog (packets 2 and 3).
3. **Upstream advisories, not code, now decide whether main is green.** 63 `pnpm.overrides` carry no recorded reason or
   exit condition. One of them pins `tar` to `^7.5.19` (`package.json:92`), which is the range today's advisories hit.
   Another forces `socket.io-adapter` 2.5.8 outside its own declared `ws` range (FU-L-021). Moderate and low advisories
   are uncounted, and drifting: 54 and 13 at M199 yesterday, 56 and 13 today (FU-L-009). Guard: an override register
   with exit conditions, plus a shrink-only severity ledger (packet 5).
4. **Moves and edits leave stale references, and no check follows them.** Of the 8 code and doc files renamed on main
   since 2026-10-15, 2 are still cited by their old path, and those are exactly FU-L-013's. Two web comments are
   stale because the wave's 50-file cap pushed comment-only edits out of the wave (FU-L-018). Guard: a rename follower
   and a `NEXT_PUBLIC_*` env census (packet 7). FU-L-047 is already fixed on the open wave M202; the census keeps it
   fixed.
5. **FU-L-076 is wider than its title.** The production address is in 4 tracked files, not 3: the named three, plus
   `docs/reconstruction/BUILD-MAP-001.md:1147` (the text of ruling D-148), which is also on the docs branch that wave
   M201 (#408) carries. Personal freemail addresses are in 3 non-test files: the named mockup,
   `docs/PRODUCTION_STATE.md:68` (two addresses, not named in the follow-up) and `SECURITY.md:8` (the security contact,
   which needs an owner decision). Guard: a structural public-safety census that holds no secret values (packet 8).
6. **Six of the 17 follow-ups are not pipeline gaps.** They came into the cluster because they came from the same
   review batches (M175, M181, M189, the W11 review), not because they share a mechanism. Four fold into packets that
   other records or the plan already own:
   - FU-L-011 into RND-D CHECKOUT-GETTING-PAID;
   - FU-L-016 into RND-D CHECKOUT-BY-ID-HARDENING;
   - FU-L-044 into the plan's NAV-B-HIDE-2;
   - FU-L-024 into PROGRAMME-PLAN H1-S1-SWJS-HARDENING.

   Two get their own server packets with a census each: FU-L-006, cursor paging (21 sites in 9 files), and FU-L-056,
   stock writes (17 write calls in 7 files, 2 bypass the D-139 floor). The process lesson, clustering by source batch
   instead of by mechanism, is recorded in section 4.

Verdicts: 15 confirmed on main, 2 confirmed on the open wave branch only (FU-L-044, FU-L-081), 1 already fixed on the
open wave and not applicable to main (FU-L-047), and PIPE-NEW-1 confirmed from run data. None is refuted. Four are
partly unverifiable here:
- FU-L-002: the environment API is refused by this container's proxy;
- FU-L-003: its four findings are held privately;
- FU-L-006: the Prisma behaviour was not run against Postgres;
- FU-L-018: the review names its three prose citations by count only.

## 1. Inventory

| Gap | What is wrong (verified) | Class | Verdict | Packet |
|---|---|---|---|---|
| PIPE-NEW-1 | #408 opened 19:00:13 UTC at `ea34f6b23`; the first `ci-cd.yml` `pull_request` run for that head was created 19:16:54. In between only `Branch divergence` push runs ran. Nothing watched for it | C1 detection | Confirmed (run data) | 1 |
| (new) | `main-red` issue #330 open since 2026-11-29; main's newest push run (`dd6fdb05a`) is green; the alert script never closes | C1 | Confirmed | 1 |
| (new) | 13 high `tar` advisories (published 2026-12-02) fail the blocking audit on main's lockfile; first seen on a wave PR | C1, C3 | Confirmed (`pnpm audit`); fix in flight | 1 (early warning), 5 |
| FU-L-001 | `deploy.sh:747` reads `commits/<sha>/check-runs` by name, any event and any branch; the workflow (`deploy-production.yml:144-146`) reads the `ci-cd.yml` run, push on main or merge_group only | C2 settings and gates | Confirmed | 2 |
| FU-L-002 | `deploy-production.yml:32-37` lists the Production environment's protections as "not visible here"; nothing reads them | C2 | Confirmed (code); live settings not readable from this container | 3 |
| FU-L-003 | Log filing in `deploy-by-key.sh:133-160`; four low findings are held privately (M181 RETURN, #273 7298967979) | C2 (deploy path) | Confirmed by record; specifics private (D-24) | 4 |
| FU-L-009 | `pnpm audit` on main: 56 moderate and 13 low findings (production dependencies only: 47 and 11); no register, no ledger | C3 dependencies | Confirmed, grown since M199 | 5 |
| FU-L-021 | `socket.io-adapter@2.5.8` declares `ws ~8.21.0` and is moved outside that range by the override `ws@>=8.0.0 <8.23.0` (`package.json:123`); 2.5.9 declares `^8.23.0` | C3 | Confirmed | 5 |
| FU-L-005 | `scheduler-kill-switch-bullmq.spec.ts:37` and `queue-cron-trigger.spec.ts:54` mock `bullmq` with no `vi.resetModules()`, against the remedy in `vitest.unit.config.ts:59-73` | C5 test isolation | Confirmed | 6 |
| FU-L-013 | Old paths of the two specs M189 moved: `send-to-accountant-r1b.test.tsx:4`, `V1-PLAN-RECUT.json:4402`. The moved booking spec loops two viewports (`sweep-public-booking-methods.spec.ts:129`) inside the phone and desktop projects (`playwright.config.ts:137, 151`), so it runs 4 times. Neither moved spec has been seen green; E2E Live has never been green | C4 references; C1 | Confirmed | 7 (paths); RND-D G1, G2 and JOURNEY-SPEC-RACES (the rest) |
| FU-L-018 | `pay/link/[token]/page.tsx:13` and `lib/client.ts:884` still describe the bare-id projection that D-379 removed (the edit was reverted to fit the 50-file cap, `12dea1b81`). The three prose citations are not named in the public record | C4 | 2 of 5 confirmed; 3 to re-locate | 7 |
| FU-L-047 | On M202 `turbo.json:76` and `.env.example:703` carry `NEXT_PUBLIC_FF_PROCUREMENT`, and `module-visibility.ts:15` derives the key from `V1HiddenModuleKey` | C4 | Fixed on the open wave; nothing to fix on main | 7 (guard only) |
| FU-L-076 | Production address: `DEPLOYMENT.md:5`, `deploy-prod.ps1:21`, `render.yaml:15`, and `BUILD-MAP-001.md:1147` (not in the title). Personal addresses: the mockup `contact-detail/Proposed.tsx:101`, `docs/PRODUCTION_STATE.md:68` (two, not in the title), `SECURITY.md:8` (security contact) | C6 public safety | Confirmed and wider | 8 |
| FU-L-081 | On M202, `tenant-hardcode-census.mjs:581-582` undoes doubled backslashes before `regexWords`, so `'med\\\\domain'` is no longer seen; `importBases` (`:296-302`) guesses `packages/<pkg>/src/...` and misses `@keyflow/api` (exports to `src/root.ts`) | C6 scanner blind spots | Confirmed on the branch (1 of 221 workspace imports unresolved) | 9 |
| FU-L-006 | `authority-inventory.service.ts:261-279` pages with Prisma `cursor: {id}, skip: 1`; the same shape is at 21 sites in 9 server files, 4 of them in `effective-authority.resolver.ts` | C7 single-path rules | Confirmed (code); Prisma behaviour not run here | 10 |
| FU-L-056 | `adjustInventory` (`marketplace.service.ts:2985-3016`) checks only `< 0`, takes no lock, reads then writes; the Sheets apply (`google-drive.service.ts:1444-1490`) sets the quantity with no floor and no lock; `importInventoryExcel(businessId, buffer)` (`:3226`) has no uploader for its movement | C7 | Confirmed | 11 |
| FU-L-011 | `checkout-flow.tsx:251-256`: with no choice made, the selected method is `offeredPaymentMethods[0]`, which is Cash until the gateway answer arrives and PayPal after it; there is no pending state | product (web) | Confirmed | Folded into RND-D CHECKOUT-GETTING-PAID |
| FU-L-016 | `pay-link-token-gate.integration.test.ts:714-722` attaches the operator through a test header middleware; no case drives operator success on the bare-id routes through the real `AuthMiddleware` | proof level | Confirmed | Folded into RND-D CHECKOUT-BY-ID-HARDENING |
| FU-L-044 | Not on main (there is no visibility switch yet). On M202, `nav-config.ts:242` lists Purchasing with no switch, and `/app/procurement/**` checks none | product (web) | Confirmed on the branch | Folded into NAV-B-HIDE-2 (its write set already has `procurement/layout.tsx`) |
| FU-L-024 | `sw.js:23-28` cache names `kf-shell-v3`, `kf-static-v3`, `kf-api-v4` are bumped by hand; the build already knows its commit (`Dockerfile:139`) | release coupling | Confirmed | Folded into H1-S1-SWJS-HARDENING |

## 2. Evidence by class

### C1. Detection: absent events and stale alarms (PIPE-NEW-1, #330, the advisory days)

**Evidence.**
- Ruleset `main: merge queue` (`GET /repos/.../rules/branches/main`) requires seven contexts:
  - `CI verdict (gating jobs)`;
  - `Windows worker proof`;
  - `Portable proof (ubuntu)`;
  - `agent-control`;
  - `Native dynamic security proof`;
  - `Native DAST evaluator spec`;
  - `Threshold resolver tests`.

  The merge queue has a 90-minute check timeout (`check_response_timeout_minutes`). That bounds `merge_group` runs
  only; a pull request whose checks never start waits forever.
- #408 timeline:
  - commits pushed at 18:48:59 and 18:59:54;
  - opened at 19:00:13, with auto-merge enabled at 19:00:16;
  - `Branch divergence` push runs at 19:06:21 and 19:09:27;
  - first `CI/CD Pipeline`, `Agent Control Gate` and `Agent Control Worker Proof` `pull_request` runs at 19:16:54.

  For about 17 minutes the PR sat blocked with no required context reported, and no tool said so. #409 (opened
  19:18:18) got its run at 19:19:24. Whether earlier wave PRs had the same gap is not measured here: the API gives run
  creation times, not push times, so a long PR-open-to-first-run lag (12 of the last 37 wave PRs show more than 3 hours)
  mostly reflects later pushes. The watchdog's first week of output is the base rate.
- `main-red-alert.yml:22-25` runs only when a push run on main concludes non-success. `open-main-red-issue.mjs:148-220`
  finds an open issue and comments; there is no close path. #330 (opened 2026-11-29 for `412aea091`, 8 comments, last
  2026-12-01 20:01) is still open with main green at `dd6fdb05a`. An always-open "main is red" issue teaches readers
  to ignore it.
- The blocking audit (`ci-cd.yml:317`, `pnpm audit --audit-level high`, P317b, D-331) reads the advisory database at
  run time. On 2026-12-01 a `ws` advisory made every head red; on 2026-12-02 13 `tar` advisories did. Nothing audits
  main on a schedule, so the first signal each time was a wave failing in the queue.
- Watchers that exist and why they missed PIPE-NEW-1:
  - `main-red-alert.yml` and `agent-control-autopilot.yml` fire on `workflow_run` completion: no run, no event;
  - `deploy-drift.yml` (daily) and `uptime-monitor.yml` (every 5 minutes) watch production, not PRs;
  - `next.mjs` reads only files (D-391: same inputs, same output);
  - the D-391 two-hour loop reads CI by judgement and records nothing machine-checkable about missing checks.

**Root cause.** Detection is built from event triggers. Absence ("no run for this head") produces no event and needs a
clock. Alerts open state (an issue) but never reconcile it, so the open issue stops meaning anything. Process: each
alarm was added by a packet that fixed one incident (P289 for red main, P317b for the audit), each scoped to its own
signal. No packet owned "is the pipeline itself healthy".

**Prior art inside.**
- `scripts/ci/open-main-red-issue.mjs` already finds and comments on the issue; closing is a small addition.
- `scripts/agent-control/lib/events.mjs:59` `REQUIRED_WORKFLOW_FILES` names the five required workflows.
- `deploy-drift.yml` plus `scripts/deploy-drift-check.sh` is a scheduled, read-only watcher with a pure decision script
  and an "inconclusive" exit (3). That is the right shape to copy.
- `uptime-monitor.yml` shows a 5-minute schedule is acceptable in this repository.
- RND-D's G2 owns the E2E Live alarm; packet 1 must not duplicate it.

**Prior art outside.**
- Google SRE, "Monitoring Distributed Systems": alert on symptoms, and keep every page actionable. A stuck required
  check is a symptom; an issue left open on a green main is not actionable:
  <https://sre.google/sre-book/monitoring-distributed-systems/>.
- Absence alerting (a "dead man's switch") is standard. Prometheus `absent()` exists for exactly this:
  <https://prometheus.io/docs/prometheus/latest/querying/functions/#absent>.
- GitHub documents that a required check that never reports leaves the PR at "Expected — Waiting for status to be
  reported": <https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/troubleshooting-required-status-checks>.
- Scheduled workflows can be delayed under load, which is why the same rules should also run from the agent loop:
  <https://docs.github.com/en/actions/writing-workflows/choosing-when-your-workflow-runs/events-that-trigger-workflows#schedule>.
- NIST SSDF RV.1.1 asks for ongoing monitoring of new vulnerability information about the components in use, not only
  checks at change time: <https://csrc.nist.gov/pubs/sp/800/218/final>.

**Options.**
1. **Agent checklist only.** After opening a wave PR, look at its checks after 15 minutes. Costs nothing, but it is the
   memory-based enforcement D-392 says to replace.
2. **A scheduled read-only watchdog, with its rules as a pure function that the loop also runs** (recommended). Cost S
   to M. Risk: schedule delay (covered by the loop) and noise (covered by thresholds and one issue edited in place).
3. **A watchdog that also re-triggers** (closes and reopens the PR, or pushes an empty commit). It is faster, but it
   writes to PRs automatically, can mask a real GitHub fault, and changes heads that reviews pinned. Rejected.

### C2. Gates and settings that live outside the repository (FU-L-001, FU-L-002, FU-L-003)

**Evidence.**
- **FU-L-001.** The two CI readers disagree on what counts as CI passing.
  - The workflow preflight (`deploy-production.yml:122-176`) lists `ci-cd.yml` runs for the commit. It keeps only a
    `push` run on `main` or a `merge_group` run from `gh-readonly-queue/main/`. The newest such run decides, and inside
    it the latest attempt of the job named `CI verdict (gating jobs)`. Its comment says why: "a check run can be
    created with any name by anything holding checks:write, a ci-cd.yml run cannot".
  - `deploy.sh` (`:385-840`, P294) reads `commits/<sha>/check-runs` (`:747` with curl, `:785` with the gh fallback). It
    takes the newest check run with that name, whatever created it.

  `ci-cd.yml` also runs on push to `master`, `develop` and an integration branch. The installed apps (D-278: Claude,
  GitGuardian, Vercel) can write check runs. Today the two readers agree at `dd6fdb05a` (two check runs, push and
  merge_group, both success). The gap is that they can disagree. The server-side gate is the one a
  `deploy-by-key.sh` deploy runs.
- **FU-L-002.** The preconditions the approval rests on are only prose: required reviewer on, administrator bypass off,
  deployment branches limited to `main`, and no automation holding the reviewer's token (`deploy-production.yml:32-37`).
  They were applied and checked once through the PC session (ORCHESTRATOR-STATE section 0 item 5). Nothing rechecks
  them. `GET /repos/{owner}/{repo}/environments/Production` returns `protection_rules`, `can_admins_bypass` and
  `deployment_branch_policy`. It needs only Actions read, which the workflow already has (`deploy-production.yml:86`).
  This container's proxy refuses that path, so the live values were not read here.
- **The required contexts.** `merge-queue.spec.mjs` pins that the five required workflows declare `merge_group`. No
  spec pins the ruleset's seven required context names against job names. All seven resolve today (one job each, in
  the five workflow files; `agent-control` is the job id in `agent-control-gate.yml:15`). A rename of any of those jobs
  would leave every PR waiting forever for a context nothing produces: PIPE-NEW-1's symptom from a different cause.
- **FU-L-003.** In `deploy-by-key.sh`:
  - the detached runner (`:133-160`) decides refused against deploy by matching deploy.sh's own output
    (`grep -aEq "FAILED: .* is [0-9a-f]{12}, but DEPLOY_EXPECT_SHA asks for ..."`, `:144`);
  - it prunes by glob (`:151`) and writes the `.exit` file last.

  The M181 security review raised four low findings on this filing. They are held privately (D-24), so the packet is
  cut from the private review record. This record does not guess them.

**Root cause.** Two implementations of one rule (the CI verdict), written months apart, with only one of them updated
when the rule was tightened (P294, then M181). Settings that decide safety (ruleset, environment) live in GitHub's
database, so CI cannot see them change, and D-332 verification is a manual step done once.

**Prior art inside.**
- The workflow's jq selection (`deploy-production.yml:144-146`) is the reviewed rule. `deploy-production-workflow.spec.mjs`
  already runs the gate scripts against stand-ins, and `scripts/tests/deploy-sh.spec.mjs` (48 cases) runs `deploy.sh`.
- `merge-queue.spec.mjs` and `events.mjs` `REQUIRED_WORKFLOW_FILES` are the offline half of a settings pin.

**Prior art outside.**
- Settings as code: the community Settings app keeps repository settings in a checked-in file
  (<https://github.com/repository-settings/app>). OpenSSF Scorecard's Branch-Protection check reads the same settings
  from the API (<https://github.com/ossf/scorecard/blob/main/docs/checks.md#branch-protection>).
- Environments API: <https://docs.github.com/en/rest/deployments/environments#get-an-environment>.
- Workflow runs API: <https://docs.github.com/en/rest/actions/workflow-runs#list-workflow-runs-for-a-workflow>.
- Check runs API: any GitHub App with `checks:write` can create a check run with any name, which is why a check run's
  name is not proof of origin: <https://docs.github.com/en/rest/checks/runs#create-a-check-run>.

**Options.**
1. Copy the jq rule into `deploy.sh`. Small, but the two copies can drift again.
2. **One reader script** (`scripts/ci/ci-verdict-for-commit.sh`), used by the workflow preflight and by `deploy.sh`,
   unauthenticated with `curl` on the server (the repository is public) and with `gh` in Actions (recommended).
3. Drop `deploy.sh`'s own gate and trust the workflow. Rejected: a manual `deploy.sh` (the bootstrap path, the PC
   session) would then deploy ungated, which is the failure `deploy.sh:387-397` records.

### C3. Dependencies decided upstream (FU-L-009, FU-L-021, and the advisory days)

**Evidence.**
- `package.json` `pnpm.overrides` has 63 entries (`:60-123`) and no record of why each exists or when it can go.
  - `"tar": "^7.5.19"` (`:92`) holds `tar` on 7.x. Today's 13 advisories cover `<8.0.0`. An override added for one
    advisory now keeps the package inside the next one's range.
  - `"ws@>=8.0.0 <8.23.0": "^8.23.0"` (`:123`, M199) moves `socket.io-adapter@2.5.8` (declares `ws ~8.21.0`) to
    `ws@8.23.1`. Upstream 2.5.9 declares `^8.23.0` (M199 review, #273 7325263334). `socket.io@4.8.3` takes
    `socket.io-adapter ~2.5.2`, so 2.5.9 is a lockfile update.
- `pnpm audit` on main's lockfile (run here at 19:23 UTC), by severity:

  | Scope | Critical | High | Moderate | Low |
  |---|---|---|---|---|
  | All dependencies | 0 | 13 | 56 | 13 |
  | Production dependencies only | 0 | 13 | 47 | 11 |

  - The moderates cover 21 packages, among them `hono`, `fast-xml-parser`, `dompurify`, `qs`, `uuid`, `vitest` and
    `turbo`.
  - At M199, the day before, the numbers were 54 moderate and 13 low (#273 7324700286). Moderates rise with no code
    change, and nothing counts them.
- Per-advisory pin specs exist (`scripts/security/tests/dep-ws.spec.mjs`, `dep-cross-spawn.spec.mjs`,
  `dep-high-p305d.spec.mjs`), one per incident. They are not a register.
- `dependabot.yml` updates npm weekly, grouped. Dependabot PR #356 (uuid 14.0.2) passed CI on 2026-12-01 and is
  still open.

**Root cause.**
- The blocking audit tests the world, not the change, so main's colour depends on the advisory database.
- Overrides are added under incident pressure with no exit condition, so they outlive their reason and can pin a
  package inside the next advisory's range.
- Moderate and low findings have no owner, because D-331 made only high and critical blocking (P317b) and nothing
  records the rest.

**Prior art inside.**
- `scripts/os/ledger-sizes.mjs` (shrink-only ledgers that the nightly truth cycle reads), as RND-E used it.
- The pin-spec pattern above.
- `dependabot.yml` groups.

**Prior art outside.**
- pnpm `overrides` and `auditConfig.ignoreGhsas` (an ignore list keyed by advisory id, which is reviewable text):
  <https://pnpm.io/package_json#pnpmoverrides>, <https://pnpm.io/settings#auditconfig>.
- OWASP Top 10 A06 (vulnerable and outdated components):
  <https://owasp.org/Top10/A06_2021-Vulnerable_and_Outdated_Components/>.
- NIST SSDF RV.1 and RV.2: record each vulnerability, then decide and track remediation:
  <https://csrc.nist.gov/pubs/sp/800/218/final>.

**Options.**
1. Lower the blocking level to moderate. It is the strictest, but main would be red today on 56 findings, many of
   them in dev tools. That needs an owner ruling (D-331).
2. **Keep high as the blocking level. Add an override register with exit conditions, and a shrink-only
   moderate-and-low ledger with a decision per advisory** (recommended; owner question 1 confirms).
3. Ignore the moderates (ignore list only). Rejected: an exemption without a reason is a D-331 (3) defect.

### C4. Stale references after moves and edits (FU-L-013 paths, FU-L-018, FU-L-047)

**Evidence.**
- **Renames.** Since 2026-10-15, main renamed 8 code or doc files. For 2 of them the old path is still cited on main:
  `apps/web/e2e/accountant-box-keys.spec.ts` (cited by `send-to-accountant-r1b.test.tsx:4`) and
  `apps/web/e2e/sweep-public-booking-methods.spec.ts` (cited by `V1-PLAN-RECUT.json:4402`, the proof command). Those
  are FU-L-013's stale paths. No other rename left a reference. Measured with `git log --diff-filter=R` and
  `git grep -F` on the old path and its `apps/web/`-relative form.
- **Path references in non-test code.** 1,624 path references in comments and strings in non-test files under
  `apps/web/src`, `apps/server/src`, `scripts` and `.github`. 10 do not resolve, all build outputs or generated files
  (`next-env.d.ts`, `server.js`, `.artifacts/`). Static path rot is low; the risk is concentrated at renames.
- **FU-L-018.** `12dea1b81` reverted the D-379 comment edits in two web files to keep wave M175 within the
  branch-divergence cap of 50 files. The comments on main still say the public pay page keeps the bare route
  (`lib/client.ts:884`) and that the token read serves "the same redacted projection the bare-id read serves"
  (`pay/link/[token]/page.tsx:13`). Both are false since D-379. The three prose line citations are counted but not
  named in #273 7309134224. The packet re-locates them; CI's own citation check (`flow-tool-effect-metadata.spec.ts`
  Rule 3, which caught a moved guard line in `096d3ada4`) covers only the reviewed money-guard registry.
- **FU-L-047.** Fixed on wave M202. Measured on main and on M202: every `process.env.NEXT_PUBLIC_*` read in
  `apps/web/src` (21 on main, 22 on M202) is listed in `turbo.json` `web#build.env` and in `.env.example`. The one
  apparent miss is the example name in the `feature-flags.ts:15` comment. No test pairs the three lists: on main the
  only test reading `turbo.json` is `pay-link-no-google-pay.test.tsx`, for one variable.

**Root cause.**
- A rename has no follow-through check.
- The 50-file cap, a gate D-331 keeps, makes the cheapest cut the comment-only edits, and those go to follow-ups.
- The turbo env list is hand-kept beside the flag module, and only reviewers compare them.

**Prior art inside.**
- `flow-tool-effect-metadata.spec.ts` Rule 3 (a cited line must hold the cited code).
- `scripts/ci/playwright-spec-census.mjs` (walks e2e specs).
- `feature-flags.ts:14-17`, which states the literal-access rule the env census relies on.

**Prior art outside.**
- Link checking of documentation as code (for example lychee, <https://github.com/lycheeverse/lychee>).
- Turborepo strict environment mode: a variable missing from `env` is not part of the task hash, so a cached build
  can carry the wrong flag: <https://turborepo.com/docs/crafting-your-repository/using-environment-variables>.

**Options.**
1. A full path-reference linter over the tree. This needs a fixture allowlist, because specs hold many fake paths
   (240 unresolved in test files).
2. **A rename follower, plus the env census** (recommended). It is precise (2 hits on main, both real) and cheap.

### C5. Test isolation in the shared-registry unit runner (FU-L-005)

**Evidence.**
- `vitest.unit.config.ts` runs with `isolate: false` and `sequence.shuffle: true`. Its note (`:59-73`, FU-UNIT-MOCK-
  ISOLATION) gives the remedy: a spec whose `vi.mock` must reach a dependency other files import resets the registry
  before its imports and after its last test.
- Measured on main: 18 unit specs `vi.mock` a bare package specifier. 16 call `vi.resetModules()`. The 2 that do not
  are exactly FU-L-005's: `core/config/scheduler-kill-switch-bullmq.spec.ts` and `modules/ai/queue-cron-trigger.spec.ts`.
  The last miss of this kind (`memory-consolidation-no-age-decay.spec.ts`) blocked wave M165 in the queue (#273
  7297681342, seed 1796088221949).

**Root cause.** The remedy is prose in a config file, and nothing enforces it. **Prior art:** the config note itself;
the `*-census.spec.ts` idiom. **Outside:** Vitest `isolate` and `vi.resetModules`
(<https://vitest.dev/config/#isolate>, <https://vitest.dev/api/vi.html#vi-resetmodules>).

**Options.** Turn on `isolate: true` (2.5 times slower, `vitest.unit.config.ts:16-18`), or **a census of bare-package
mocks without a reset** (recommended).

### C6. Public safety and scanner completeness (FU-L-076, FU-L-081)

**Evidence (FU-L-076, by category).**
- **Global IPv4 literals in tracked files.** Doc ranges, private and loopback ranges are not global, and lockfiles are
  skipped. There are 5 distinct values:
  - the production address, in 4 files: `DEPLOYMENT.md:5`, `deploy-prod.ps1:21`, `render.yaml:15` (a boxed comment),
    and `docs/reconstruction/BUILD-MAP-001.md:1147` (the D-148 ruling text);
  - one value in a security module (`core/security/outbound-address.ts`);
  - the rest only in test fixtures.

  The docs branch (`docs-local`, carried by wave M201 #408) has the address in the same 4 files.
- **Email addresses.** Placeholders and example, test, product and noreply domains are excluded. That leaves 13
  occurrences in 12 non-test files. Personal freemail addresses with a specific local part are in 3 files:
  - the mockup `artifacts/mockup-sandbox/src/components/mockups/contact-detail/Proposed.tsx:101`, named in the
    follow-up;
  - `docs/PRODUCTION_STATE.md:68`, two addresses (one is the mockup's), not named;
  - `SECURITY.md:8`, the published security contact.

  `DEPLOYMENT.md`'s only address is a placeholder.
- No census or scanner looks for these: TruffleHog and `no-committed-credential.spec.mjs` look for credentials. Git
  history keeps every value; the owner was told.

**Evidence (FU-L-081, on M202).**
- `stringWords` (`tenant-hardcode-census.mjs:581-582`) turns `\\` into ` \` before `regexWords`. So a name written in a
  string as `'med\\\\domain'` (a regex source that means `med\\domain`) reads as `med \ domain`, and `regexWords` then
  blanks the escape and leaves `med` and `domain` apart. The raw pass `matchText(text)` does not see it either. The
  fix is to union `regexWords(text)` without the escape undo, as the follow-up says.
- `importBases` (`:296-302`) maps `@keyflow/<pkg>` to `packages/<pkg>/src/index` and `@keyflow/<pkg>/<path>` to
  `packages/<pkg>/src/<path>`. The real resolution is each package's `exports` map:
  - `@keyflow/api` resolves to `src/root.ts`;
  - `@keyflow/db` resolves to `src/client.ts`; the guess reaches `src/index.ts`, which re-exports it, so it is
    followed by luck;
  - `@keyflow/ui/button` resolves to `src/components/button.tsx` (no import uses it today).

  Measured: 221 workspace imports in `apps/`. The one import of `@keyflow/api` is not followed.

**Root cause.** Public safety (D-24) is enforced by writers remembering. Scanners grow by fixture, and the fixture set
missed these two shapes. **Prior art:** `tenant-hardcode-census.spec.mjs` fixtures; `balance-arithmetic.spec.ts`
BA-06 (scanner self-test); `credential-storage-census.spec.ts`.
**Outside:**
- GitHub, removing sensitive data (history rewrite is disruptive, and cached copies persist):
  <https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository>.
- GitHub private vulnerability reporting, which needs no published personal address:
  <https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability>.
- RFC 9116 (`security.txt`) for a role contact: <https://www.rfc-editor.org/rfc/rfc9116>.
- Node package `exports` resolution: <https://nodejs.org/api/packages.html#package-entry-points>.

**Options for the guard.**
1. A deny list of the real values held as a CI secret. Exact, but a secret is needed, and forks and the docs branch
   cannot run it.
2. **A structural census that holds no values** (recommended). It flags any global IPv4 literal in a non-test file,
   and any freemail address with a non-generic local part in a non-test file, unless the file and line are in a
   reasoned allowlist. A business-domain personal address is not caught; that limit is written in the spec.
3. Both. Option 2 in CI, and option 1 run privately from the owner's PC session before each docs wave. Optional.

### C7. Single-path rules with no census (FU-L-006, FU-L-056)

**FU-L-006.**
- `pageAll` (`authority-inventory.service.ts:261-279`) pages on Prisma `cursor: { id }, skip: 1` and stops on an empty
  page.
- Prisma builds a cursor page from the cursor row's position. If that row is deleted between pages, the next page comes
  back empty, and the loop ends as if the scan were complete. This is the M183 review's finding (#273 7299203323); it
  was not reproduced here.
- The same shape is at 21 sites in 9 server files. 4 are in `effective-authority.resolver.ts` (`:190, 443, 471, 533`),
  which reads grants and grantors at decision time. Truncation there under-counts authority (fail closed), except for
  the grantor lookup, whose own comment says truncation reclassifies a live grant as unresolvable.
- The other sites: `business-graph`, `crm-data-quality`, `crm-duplicate-detection`, `crm-timeline`, `contact-audit`,
  `founding-membership` (3), `client-momentum`, `storefront-intelligence.scheduler` and `structure.service`.

**FU-L-056.**
- D-139 put the reserved-quantity floor and the row lock into `setInventoryStock` (`marketplace.service.ts:599-660`,
  check at `:624`), which the set route and the Excel import use.
- `adjustInventory` and the Sheets apply were not moved onto it.
- 17 `inventoryStock` write calls in 7 files. The others lock through `core/inventory/stock-lock-order.ts`
  `lockStockRowsInOrder`.
- D-394 ruled OQ-STATE-04: build FU-STOCK-ADJUST-AND-SHEETS-FLOOR (P1), and the Excel movement names its uploader.

**Root cause.** A correct shared path exists in both cases, applied to the call sites in one packet's write set and not
to the class. The same pattern as RND-E root cause 1.

**Outside.**
- Keyset pagination (`WHERE id > :last`) does not depend on the last row still existing:
  <https://use-the-index-luke.com/no-offset>.
- Prisma cursor pagination: <https://www.prisma.io/docs/orm/prisma-client/queries/pagination#cursor-based-pagination>.
- Inventory: reserved stock must never exceed on-hand (the D-139 rule); writes go under a row lock or a conditional
  update.

### Folded gaps (one paragraph each; their packets belong to other owners)

- **FU-L-011** (`checkout-flow.tsx:248-256`). The default is "first offered", recomputed when the gateway answer
  arrives, so the screen changes the selected payment method without the customer acting. This conflicts with WCAG
  2.2 3.2.2 On Input, and there is no status message while the methods are pending (4.1.3 Status Messages,
  <https://www.w3.org/TR/WCAG22/>).
  - RND-D's CHECKOUT-GETTING-PAID rewrites `paymentMethodsFor` and the method list in the same file.
  - Add to its RED: until the gateway answer arrives, no method is preselected; "Checking payment options" is
    announced; Place order is disabled; a later answer never changes a selection the customer has seen.
  - One packet, one write set.
- **FU-L-016.** Operator success on `GET /commerce/invoices/:id`, `GET /payments/invoice/:id/status` and `/gateways`,
  and `POST /payments/create-checkout` is proven only with the test header identity
  (`pay-link-token-gate.integration.test.ts:85, 714-722`).
  - D-379 depends on `AuthMiddleware` attaching `req.user` on these unguarded routes. If it did not, operators would
    get 404: fail closed, but broken.
  - Add to RND-D CHECKOUT-BY-ID-HARDENING's RED one real-HTTP case per route in which the operator signs in through the
    real `AuthMiddleware` with a test-signed token, as `risc-signin-cutoff.integration.test.ts` does.
- **FU-L-044.** NAV-B-HIDE-2's write set already holds `apps/web/src/app/app/procurement/layout.tsx` and a part-2
  route census. Add to its definition of done that the Purchasing menu entry (`nav-config.ts:242`) and the layout use
  the same switch as the W11 refusals, `useModuleVisible("procurement")`. One switch, not two.
- **FU-L-024.** H1-S1-SWJS-HARDENING (PROGRAMME-PLAN, web, S, P1, provisional) owns `sw.js`. Its "an update replaces
  the old worker cleanly" is this gap. Derive the cache names from the build commit (`GIT_COMMIT`, already a build arg
  at `Dockerfile:139`) through a build-time stamp of `sw.js`, and add a census case that refuses a literal `-v<N>`
  cache name.
  - Service worker lifecycle: <https://web.dev/articles/service-worker-lifecycle>.
  - Workbox precache revisions: <https://developer.chrome.com/docs/workbox/modules/workbox-precaching>.
- **FU-L-013, the green half.** The two moved specs run in E2E Live, which has never been green. Per-step visibility is
  RND-D G1 (JOURNEY-STEP-CENSUS) and G2. The four-times booking spec is in RND-D JOURNEY-SPEC-RACES ("no viewport
  loop").

## 3. Recommendation: packets, in order

Option 2 in each class. Order:
- the detection guard first;
- then public safety (P1);
- then the deploy path (needed before the next owner deploy by approval);
- then the censuses;
- the two server packets go to the server lane.

| # | Id | Lane | Size | Gaps | RED (fails on main) | GREEN | Rulings |
|---|---|---|---|---|---|---|---|
| 1 | `PIPELINE-WATCHDOG` | gate | S-M | PIPE-NEW-1, #330, the advisory days | `scripts/ci/pipeline-watch.spec.mjs` on fixtures, through a pure `findings({now, prs, checkRuns, rules, mainRuns, issues, audit})`: (W1) #408's fixture (opened 19:00:13, no run of a required context at 19:16) gives `no-required-checks` after 15 minutes; (W2) issue #330 open with main's newest push run green gives `stale-main-red`; (W3) a required context that no job in `REQUIRED_WORKFLOW_FILES` produces gives `orphan-required-context`; (W4) an audit of main's lockfile with high or critical findings gives `advisory-on-main`. The module does not exist on main, so every case fails; a scanner self-test runs each rule against a clean fixture | A workflow on `schedule` (every 15 minutes) and `workflow_dispatch` runs the rules read-only. Permissions: `contents`, `pull-requests`, `checks` and `actions` read, `issues` write. It reads open non-draft PRs into `main`, each head's check runs, the rules of `main`, main's newest `ci-cd.yml` push run, and a `pnpm audit` of main. It keeps one `pipeline-watch` issue edited in place (public-safe, opaque ids), and closes the `main-red` issue when main's newest push run is green. W1 fires only for heads older than 15 minutes; W4 at most once per advisory id. The same module runs locally (`node scripts/ci/pipeline-watch.mjs --repo <r>`) for the D-391 loop, which records its findings in the ledger. It never pushes, re-runs or reopens anything. The E2E Live alarm stays with RND-D G2 | D-331 (3) and (4), D-332, D-378, D-391 (3), D-392, D-24 |
| 2 | `DEPLOY-GATE-ONE-READER` | gate | S | FU-L-001 | `deploy-sh.spec.mjs` new cases on a stand-in API: (a) a check run named `CI verdict (gating jobs)` with success but no `ci-cd.yml` push or merge_group run for the commit: main's `deploy.sh` accepts, expected refuse; (b) a success from a `develop` push run of the same commit: main accepts, expected refuse | `scripts/ci/ci-verdict-for-commit.sh` holds the workflow's rule (push on main or merge_group from `gh-readonly-queue/main/`, newest run, latest attempt, job by name, fail closed). It uses `curl` unauthenticated with `gh` as fallback, and the same strict JSON handling `deploy.sh` has. The workflow preflight and `deploy.sh` both call it, and the workflow spec's 106 mutations still fail. `deploy-by-key.sh` is unchanged | D-266, D-341, D-370, D-331 |
| 3 | `SETTINGS-EXPECTED` | gate | S | FU-L-002; required-context pin | (a) `scripts/ci/settings-expected.spec.mjs`: `.github/settings-expected.json` lists the 7 required contexts, and a fixture that renames the `ci-verdict` job's `name:` must fail. The file does not exist on main. (b) `deploy-production-workflow.spec.mjs` new case: a preflight run against a stand-in environment with `can_admins_bypass: true`, or with no required reviewer, or with a branch policy other than `main`, must refuse. On main it deploys | The expected file holds the ruleset's required contexts, the merge-queue parameters, and the Production environment's protections (reviewer count at least 1, bypass off, branch policy exactly `main`). The offline spec pins contexts against job names. The deploy preflight reads `environments/Production` and its branch policies and fails closed on a mismatch or a read error. The watchdog's W3 compares the live ruleset with the file. A settings change is then a reviewed PR to the file first | D-332, D-266, D-370, D-24 (no reviewer identity in the file, only counts) |
| 4 | `DEPLOY-WRAPPER-LOG-FILING` | gate | XS | FU-L-003 | One `deploy-by-key.spec.mjs` case per private finding (cut from the M181 private review record), each failing on main | The four findings fixed in `deploy-by-key.sh`'s runner. The first real run stays owner-watched (runbook bootstrap) | D-24, D-266 |
| 5 | `DEP-ADVISORY-REGISTER` | gate | S | FU-L-009, FU-L-021; the `tar` pin | `scripts/security/tests/override-register.spec.mjs`: (a) every `pnpm.overrides` key is listed in `scripts/security/override-register.json` with a reason (an advisory id or a compatibility note) and an exit condition. On main 63 are unlisted. (b) No override targets a range that a current high advisory covers. The `tar ^7.5.19` pin fails today, unless V1-FU-TAR-ADVISORY lands first. (c) A resolved package that the lockfile puts outside its own declared range for a dependency is listed with its upstream exit. `socket.io-adapter@2.5.8` is outside its `ws ~8.21.0` | The register holds all 63, each with an exit. `socket.io-adapter` moves to 2.5.9 in the lockfile, so its declared range holds the resolved `ws`. A per-advisory moderate and low register (fix, accept with a reason, or no reachable path), with its counts in `ledger-sizes.mjs` as shrink-only. The blocking level stays high unless owner question 1 says otherwise | D-331, D-332 (2), D-392 |
| 6 | `MOCK-RESET-CENSUS` | server (test) | XS | FU-L-005 | `apps/server/src/core/config/mock-reset-census.spec.ts`: every unit spec that `vi.mock`s a bare package specifier calls `vi.resetModules()` before its imports and in `afterAll`. On main 2 of 18 fail (the two named) | The two specs reset as the config note says. The census is green with no allowlist, and it asserts a minimum number of scanned files. A replay by seed (`--sequence.seed`) of the two specs beside `cron-scheduler` consumers passes | D-331 (3) |
| 7 | `RENAME-AND-ENV-FOLLOWERS` | gate | S | FU-L-013 (paths), FU-L-018, FU-L-047 (guard) | (a) `scripts/ci/rename-follower.spec.mjs`: for each `R` entry in `git diff --name-status -M base...head`, the old path, and its `apps/web/` and `apps/server/`-relative forms, must not appear in the head tree. Run over main's renames since 2026-10-15 it reports 2, the FU-L-013 pair. (b) `apps/web/src/lib/__tests__/next-public-env-census.test.ts`: every `process.env.NEXT_PUBLIC_*` read is in `turbo.json` `web#build.env` and in `.env.example`; its self-test fixture fails. (c) The two FU-L-018 comments are pinned by a text check in the D-379 web test | The two stale paths and the two comments are fixed, and the three prose citations are re-located and fixed or replaced by symbol references. The rename follower runs in `ci-cd.yml`'s script-spec step against the PR or merge_group base. The env census is green on main (21 of 21) | D-331, D-379, D-392 |
| 8 | `PUBLIC-SAFETY-SCRUB` | docs + gate | S | FU-L-076 | `scripts/security/tests/public-safety-census.spec.mjs`: no global IPv4 literal and no freemail address with a specific local part in a non-test tracked file outside a reasoned allowlist. On main it flags the address in 4 files and personal addresses in 3 files. Self-test fixtures for both rules | Address removed from `DEPLOYMENT.md`, `render.yaml` and `BUILD-MAP-001.md:1147` (D-148's text keeps its meaning without it); `deploy-prod.ps1` reads it from an environment variable or is retired; the mockup and `PRODUCTION_STATE.md` carry placeholders. `SECURITY.md` per owner question 2. The census allowlist holds only the security module's literal with its reason. The same scrub is applied on the docs branch before wave M201 merges. History is not rewritten (owner told) | D-24, D-388 |
| 9 | `TENANT-CENSUS-R5` | gate | XS | FU-L-081. After wave M202 merges | Two new fixtures in `tenant-hardcode-census.spec.mjs`: a string `'med\\\\domain'` is found, and an import of `@keyflow/api` is followed into `packages/api/src/root.ts` | `stringWords` unions the raw `regexWords` pass. `importBases` resolves through each package's `package.json` `exports` (types entry, `dist` mapped back to `src`), then the guesses | D-388 |
| 10 | `CURSOR-PAGING-KEYSET` | server | S | FU-L-006 | Integration on Postgres: insert 3 pages of memberships, run `classifyGrantors` with a page fetch that deletes the cursor row between pages. On main the result stops after page 1; expected: every remaining row | One `pageAllById(fetch)` helper in `core` using `where: { id: { gt: last } }`. The internal full scans at the 21 sites (9 files) use it, and the API-facing cursor reads keep their contract. A census of `cursor: { id` in `apps/server/src` freezes the remaining API cursor sites with reasons, shrink-only | D-331, the authority rulings the resolver cites (unchanged) |
| 11 | `STOCK-WRITE-ONE-PATH` (= FU-STOCK-ADJUST-AND-SHEETS-FLOOR) | server | S | FU-L-056 | Integration on Postgres: (a) a row with quantity 10 and reserved 8, adjust by -5: main accepts and writes 5; expected 400 below reserved, nothing written. (b) A Sheets apply of 3 to that row: main writes 3; expected refused for the row. (c) An Excel import's movement has `createdBy` equal to the uploader; on main it is null. (d) Two concurrent adjusts of -1 on quantity 2: both apply exactly once | `adjustInventory` and the Sheets apply go through `setInventoryStock` or its lock-and-floor core. `importInventoryExcel` takes the uploader. A stock-write census (17 calls, 7 files) lists every `inventoryStock` write with the lock it holds, shrink-only | D-139, D-394 (OQ-STATE-04), D-388 |

**Folded, no new packet:**
- FU-L-011 goes to RND-D #5 CHECKOUT-GETTING-PAID (extra RED as in section 2).
- FU-L-016 goes to RND-D #10 CHECKOUT-BY-ID-HARDENING (extra RED).
- FU-L-044 goes to NAV-B-HIDE-2 (DoD line).
- FU-L-024 goes to H1-S1-SWJS-HARDENING (scope line).
- FU-L-013's green half goes to RND-D G1, G2 and JOURNEY-SPEC-RACES.
- FU-L-047 closes when wave M202 merges, with packet 7(b) as its guard.

**Ordering and write sets.**
- Packet 1 first: it detects the next PIPE-NEW-1 and the next advisory day.
- Packet 8 next. It is P1, and its BUILD-MAP line is on the docs branch in flight, so the docs half goes into wave
  M201 before it merges if the owner agrees (otherwise the next docs wave).
- Packets 2, 3 and 4 touch the deploy path (`deploy.sh`, `deploy-production.yml`, `deploy-by-key.sh`, and the two
  specs). Run them one after another, 2 then 3 then 4, before the next deploy by approval.
- Packet 5 follows V1-FU-TAR-ADVISORY (it edits the same `package.json` overrides).
- Packets 6 and 7 are independent.
- Packet 9 waits for M202.
- Packets 10 and 11 are server lane (Antigravity, D-391 lane map).

Proof level: unit for 1 to 3 and 5 to 9 (pure functions, stand-in APIs and fixture specs; packet 3's live read is
proven on the first deploy-by-approval run, with the owner watching); integration on Postgres for 10 and 11.

No packet changes `ci-cd.yml`'s gating set, lowers an audit level, relaxes a journey, or adds an exemption without a
reason (D-331, D-378, D-392). Packet 1 adds a scheduled workflow that only reads and edits issues. It sends no
provider traffic and never touches production.

## 4. Guards, one per class, as measured on main

| Class | Guard (packet) | Fails when | Measured on main `dd6fdb05a` today |
|---|---|---|---|
| C1 detection | `pipeline-watch` W1 to W4 (1) | an open PR head with no required context after 15 minutes; a `main-red` issue open on green main; a required context nothing produces; high or critical advisories on main's lockfile | W1: #408 for about 17 minutes this evening (would have fired at 19:15). W2: #330. W3: none (7 of 7 resolve). W4: 13 high (`tar`) |
| C2 settings and gates | `ci-verdict-for-commit.sh` used twice (2); `settings-expected.json` and its spec (3) | the two readers differ; a required context has no job; the environment's protections differ from the file | 2 readers today, 1 after. 7 contexts, 7 jobs. Environment: not readable from this container |
| C3 dependencies | override register and severity ledger (5) | an unlisted override; an override inside a high advisory's range; a moderate or low count above the ledger | 63 overrides, 0 listed; 1 pin inside today's high range (`tar`); 1 package outside its declared range (`socket.io-adapter`); 56 moderate and 13 low |
| C4 references | rename follower, `NEXT_PUBLIC_*` census (7) | an old path still cited after a rename; a public env read missing from `turbo.json` or `.env.example` | 8 renames, 2 stale (FU-L-013). 21 reads, 0 missing |
| C5 test isolation | mock-reset census (6) | a bare-package `vi.mock` without the reset | 18 specs, 2 missing (FU-L-005) |
| C6 public safety and scanners | public-safety census (8); tenant census fixtures (9) | a global IPv4 or personal freemail address outside the allowlist; a regex-escaped name or exports-mapped import the census misses | Address in 4 files, personal addresses in 3 files. 1 of 221 workspace imports not followed (`@keyflow/api`) |
| C7 single-path rules | cursor census (10); stock-write census (11) | an internal scan on `cursor: { id }`; an `inventoryStock` write outside a locked, floored path | 21 sites in 9 files; 17 write calls in 7 files, 2 without the D-139 floor |

Every census follows the repository's own rules from RND-E section 9:
- per-file records that only shrink, registered in `scripts/os/ledger-sizes.mjs`;
- a scanner self-test as the RED;
- a minimum-files-scanned assertion, so a broken walker never reads as zero;
- pinned regexes.

**Process finding (for the ledger, not a packet).** Clusters were assigned by the review batch a follow-up came from.
Six of the 17 rows here are product code (web checkout, nav visibility, operator proof, service worker, stock writes,
paging) that share nothing with the pipeline. Two of them (FU-L-011 and FU-L-016) were already inside packets another
cluster had proposed. Assigning `rnd.cluster` by mechanism (which file family and which shared helper) would have put
them there directly. Recommended: when a follow-up row is added, `next.mjs --check` warns when its title names a file
family another cluster's record already covers. This is a suggestion for the D-391 tooling owner.

## 5. Owner questions

1. **Moderate and low advisories (FU-L-009).** Should the blocking audit stay at high, with moderate and low tracked
   in a shrink-only register (a decision per advisory: fix, accept with a reason, or no reachable path)? Or should it
   block at moderate? The second makes main red today on 56 findings across 21 packages, many in dev tooling.
   *Recommended default:* keep high as the blocking level. Add the register and the shrink-only counts (packet 5), and
   fix production-path moderates in the normal flow. The register keeps D-331 (3) satisfied, because every accepted
   finding carries its reason.
2. **The security contact in `SECURITY.md` (FU-L-076).** The file publishes a personal address as the way to report
   vulnerabilities. Keep it, or switch to GitHub's private vulnerability reporting with no personal address in the
   repository? *Recommended default:* switch to private vulnerability reporting, the owner enables it in the
   repository's security settings, and `SECURITY.md` points there.

No owner question is needed for:
- the watchdog (detection only, under D-331 (4) and D-391 (3));
- the deploy-gate reader and the settings file (they implement D-332 and D-266 as ruled);
- the stock floor (D-394 ruled it);
- the history of the scrubbed values (the owner was told; no rewrite is proposed).

## Second reader (D-398)

Pending. The reader should re-run on the head they review:
- the four measurements (`pnpm audit` counts, the rename follower, the bare-mock census and the public-safety
  categories);
- the #408 timeline from the workflow-runs API.
