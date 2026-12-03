# RND-F-PIPELINE: the delivery pipeline (gates, required checks, deploys, status tools, public safety)

Gap R&D record under D-398 (`rnd/README.md`). Cluster `RND-F-PIPELINE`. Read from `origin/main` at `dd6fdb05a` on
2026-12-02, plus `.github/workflows` and `scripts/ci` on main, the open wave branch `wave/v1-wave-m202` at `6d04a0751`
(PR #409) where a follow-up is about code that is only there, and the GitHub REST API (workflow runs, check runs,
pull requests, the `main` branch rules) read from this container. Read-only: no code was changed, nothing was
deployed, and the production server was not contacted. Line numbers are on `origin/main` unless a branch is named.

Public repository: this repository is public, so this record names no server address, no person and no email
address (the precedent is D-24, which routes withheld findings privately). FU-L-076 is described by file and category
only.

Gaps in this record (18):

- The 17 follow-ups tagged to the cluster: FU-L-001, 002, 003, 005, 006, 009, 011, 013, 016, 018, 021, 024, 044, 047,
  056, 076, 081.
- One fresh gap observed on 2026-12-02, called **PIPE-NEW-1** below until the ledger gives it an FU id: wave PR #408's
  `pull_request` runs for its open event arrived about 17 minutes late (almost certainly the `opened` event delivered
  16 min 41 s late, not runs that never came). The branch's push runs were late too (at least 6 and 9 minutes), while
  the dynamic CodeQL run was on time. For those 17 minutes a delayed event looked exactly like a dropped one, and
  nothing detected or alerted on the missing required checks. The gap is detection, not missing runs.

## 0. Summary

1. **Every watcher in the pipeline fires on an event, so a missing event is invisible.** `main-red-alert.yml` and
   `agent-control-autopilot.yml` listen to `workflow_run` completions; the agent loop (D-391 (3)) reads CI by
   judgement every two hours; `next.mjs` is offline by design. When GitHub delays or drops a `pull_request` run
   (PIPE-NEW-1 was a delay of about 17 minutes), no run completes, so nothing fires, and a delay cannot be told from a
   drop. The same shape explains three more silent states measured today:
   - the `main-red` issue #330 has been open since 2026-11-29 through every green main push, because
     `open-main-red-issue.mjs` opens or comments and never closes;
   - the blocking dependency audit fails on every head today, main included: `pnpm audit` on main's lockfile reports
     **13 high advisories against `tar` 7.5.21, all published 2026-12-02**. It was the same on 2026-12-01 with `ws`
     (M195 #405 was thrown out of the queue, run 46734038784). Each time the first signal was a wave PR going red.
     The `tar` fix is already in hand (V1-FU-TAR-ADVISORY, PR #408 comment of 19:22 UTC);
   - E2E Live has not had one green run in its 46 runs since 2026-11-29. RND-D's G2 (E2E-LIVE-VISIBLE) owns that
     alarm; this record does not duplicate it.

   One guard covers the class: a scheduled, read-only **pipeline watchdog** whose rules are a pure function that the
   agent loop can also run locally, so detection does not depend on GitHub Actions alone (packet 1). It runs from
   both: GitHub Actions on a schedule is the primary and the only writer of its one issue, and the agent loop runs the
   same module read-only. The `main-red` close moves into `main-red-alert.yml` itself.
2. **Settings that live outside the repository are checked by nothing.** The Production environment's protections
   (FU-L-002) and the ruleset's seven required checks are applied by hand and verified once (D-332). The deploy gate
   reads CI two different ways: the workflow reads the `ci-cd.yml` workflow run, and `scripts/deploy.sh` reads check
   runs by name (FU-L-001). A third reading is the ruleset's own: it pins every required context to the GitHub Actions
   app (`integration_id: 15368`) and adds a CodeQL `code_scanning` rule. Guard: one CI-verdict reader for both scripts,
   and an expected-settings file (holding the app id, the CodeQL rule and the `pull_request` rule) checked offline in
   CI and live in the deploy preflight and the watchdog (packets 2 and 3).
3. **Upstream advisories, not code, now decide whether main is green.** Of 63 `pnpm.overrides`, about 29 have a
   recorded reason somewhere (26 in an archived audit table, 3 in pin specs), about 34 have none, and none has an exit
   condition. Dependabot alerts (77 open, 5 high) are on but read by nobody, and they disagree with `pnpm audit`: 4 of
   the highs are in a second lockfile `pnpm audit` never reads. One override pins `tar` to `^7.5.19` (`package.json:92`), which is the range today's advisories hit.
   Another forces `socket.io-adapter` 2.5.8 outside its own declared `ws` range (FU-L-021). Moderate and low advisories
   are uncounted, and drifting: 54 and 13 at M199 yesterday, 56 and 13 today (FU-L-009). Guard: an override register
   with exit conditions, plus a shrink-only severity ledger (packet 5).
4. **Moves and edits leave stale references, and no check follows them.** Of the 9 code and doc files renamed on main
   since 2026-10-15, 3 old paths are still cited: FU-L-013's two, and the old patch name in the generated snapshot
   `architecture/inventory.json:69169`. Two web comments are
   stale because the wave's 50-file cap pushed comment-only edits out of the wave (FU-L-018). Guard: a rename follower
   and a `NEXT_PUBLIC_*` env census (packet 7). FU-L-047 is already fixed on the open wave M202; the census keeps it
   fixed.
5. **FU-L-076 is wider than its title.** The production address is in 4 tracked files, not 3: the named three, plus
   `docs/reconstruction/BUILD-MAP-001.md:1147` (the text of ruling D-148). Personal freemail addresses are in 3 non-test
   files: the named mockup, `docs/PRODUCTION_STATE.md:68` (two addresses, not named in the follow-up) and
   `SECURITY.md:8` (the security contact, which needs an owner decision). Wave M201 (#408, at `ea34f6b23`) already
   scrubs `BUILD-MAP-001.md:1147` and `PRODUCTION_STATE.md:68` in its compaction commits. Main and the public docs
   branch (`docs-local` = `wave/v1-docs-p19`) still hold both values, so the source branch needs the scrub too. Guard: a
   structural public-safety census that holds no secret values (packet 8).
6. **Six of the 17 follow-ups are not pipeline gaps.** They came into the cluster because they came from the same
   review batches (M175, M181, M189, the W11 review), not because they share a mechanism. Four fold into packets that
   other records or the plan already own:
   - FU-L-011 into RND-D CHECKOUT-GETTING-PAID;
   - FU-L-016 into RND-D CHECKOUT-BY-ID-HARDENING;
   - FU-L-044 into `V1-PLAN-RECUT.json`'s NAV-B-HIDE-2 (its owner must add `apps/web/src/lib/nav-config.ts` to the
     write set);
   - FU-L-024 into PROGRAMME-PLAN H1-S1-SWJS-HARDENING (its owner must widen the "sw.js and its tests only" write set
     to the `Dockerfile` or a build script).

   Two get their own server packets with a census each: FU-L-006, cursor paging (21 sites in 11 files), and FU-L-056,
   stock writes (17 write calls in 7 files, 2 bypass the D-139 floor). The process lesson, clustering by source batch
   instead of by mechanism, is recorded in section 4.

Verdicts: 14 confirmed on main, 2 confirmed on the open wave branch only (FU-L-044, FU-L-081), 1 already fixed on the
open wave and not applicable to main (FU-L-047), and PIPE-NEW-1 confirmed from run data. None is refuted. Four are
partly unverifiable here:
- FU-L-002: the environment API is refused by this container's proxy;
- FU-L-003: its four findings are held privately;
- FU-L-006: the Prisma behaviour was not run against Postgres;
- FU-L-018: the review names its three prose citations by count only.

## 1. Inventory

| Gap | What is wrong (verified) | Class | Verdict | Packet |
|---|---|---|---|---|
| PIPE-NEW-1 | #408 opened 19:00:13 UTC at `ea34f6b23`; its `pull_request` runs were delayed to 19:16:54 (the `opened` event delivered about 17 minutes late). The branch's push runs were also delayed; the dynamic CodeQL run was on time. Nothing watched for it | C1 detection | Confirmed (run data): delayed, not missing | 1 |
| (new) | `main-red` issue #330 open since 2026-11-29; main's newest push run (`dd6fdb05a`) is green; the alert script never closes | C1 | Confirmed | 1 |
| (new) | 13 high `tar` advisories (published 2026-12-02) fail the blocking audit on main's lockfile; first seen on a wave PR | C1, C3 | Confirmed (`pnpm audit`); fix in flight | 1 (early warning), 5 |
| FU-L-001 | `scripts/deploy.sh:747` reads `commits/<sha>/check-runs` by name, any app, any event and any branch; the workflow (`deploy-production.yml:144-146`) reads the `ci-cd.yml` run, push on main or merge_group only; the ruleset (third reading) pins each required context to app `15368` and adds a CodeQL rule | C2 settings and gates | Confirmed | 2, 3 |
| FU-L-002 | `deploy-production.yml:32-37` lists the Production environment's protections as "not visible here"; nothing reads them | C2 | Confirmed (code); live settings not readable from this container | 3 |
| FU-L-003 | Log filing in `deploy-by-key.sh:133-160`; four low findings are held privately (M181 RETURN, #273 7298967979) | C2 (deploy path) | Confirmed by record; specifics private (D-24) | 4 |
| FU-L-009 | `pnpm audit` on main: 56 moderate and 13 low findings (production dependencies only: 47 and 11); Dependabot: 77 open alerts (5 high, 56 medium, 16 low), 4 highs in `artifacts/mockup-sandbox/package-lock.json`; no register, no ledger | C3 dependencies | Confirmed, grown since M199 | 5 |
| FU-L-021 | `socket.io-adapter@2.5.8` declares `ws ~8.21.0` and is moved outside that range by the override `ws@>=8.0.0 <8.23.0` (`package.json:123`); 2.5.9 declares `^8.23.0` | C3 | Confirmed | 5 |
| FU-L-005 | `scheduler-kill-switch-bullmq.spec.ts:37` and `queue-cron-trigger.spec.ts:54` mock `bullmq` with no `vi.resetModules()`, against the remedy in `vitest.unit.config.ts:59-73` | C5 test isolation | Confirmed | 6 |
| FU-L-013 | Old paths of the two specs M189 moved: `send-to-accountant-r1b.test.tsx:4`, `V1-PLAN-RECUT.json:4402` (a third stale rename reference, outside FU-L-013, is the old patch name in the generated `architecture/inventory.json:69169`). The moved booking spec loops two viewports (`sweep-public-booking-methods.spec.ts:129`) inside the phone and desktop projects (`playwright.config.ts:137, 151`), so it runs 4 times. Neither moved spec has been seen green; E2E Live has never been green | C4 references; C1 | Confirmed | 7 (paths); RND-D G1, G2 and JOURNEY-SPEC-RACES (the rest) |
| FU-L-018 | `pay/link/[token]/page.tsx:13` and `lib/client.ts:884` still describe the bare-id projection that D-379 removed (the edit was reverted to fit the 50-file cap, `12dea1b81`). The three prose citations are not named in the public record | C4 | 2 of 5 confirmed; 3 to re-locate | 7 |
| FU-L-047 | On M202 `turbo.json:76` and `.env.example:703` carry `NEXT_PUBLIC_FF_PROCUREMENT`, and `module-visibility.ts:15` derives the key from `V1HiddenModuleKey` | C4 | Fixed on the open wave; nothing to fix on main | 7 (guard only) |
| FU-L-076 | Production address: `DEPLOYMENT.md:5`, `deploy-prod.ps1:21`, `render.yaml:15`, and `BUILD-MAP-001.md:1147` (not in the title). Personal addresses: the mockup `contact-detail/Proposed.tsx:101`, `docs/PRODUCTION_STATE.md:68` (two, not in the title), `SECURITY.md:8` (security contact). Wave M201 at `ea34f6b23` already scrubs `BUILD-MAP-001.md:1147` and `PRODUCTION_STATE.md:68`; main and the public docs branch still hold them | C6 public safety | Confirmed and wider | 8 |
| FU-L-081 | On M202, `tenant-hardcode-census.mjs:581-582` undoes doubled backslashes before `regexWords`, so `'med\\\\domain'` is no longer seen; `importBases` (`:296-302`) guesses `packages/<pkg>/src/...` and misses `@keyflow/api` (exports to `src/root.ts`) | C6 scanner blind spots | Confirmed on the branch (1 of 221 workspace imports unresolved) | 9 |
| FU-L-006 | `authority-inventory.service.ts:261-279` pages with Prisma `cursor: {id}, skip: 1`; the same shape is at 21 sites in 11 server files, 4 of them in `effective-authority.resolver.ts` | C7 single-path rules | Confirmed (code); Prisma behaviour not run here | 10 |
| FU-L-056 | `adjustInventory` (`marketplace.service.ts:2985-3016`) checks only `< 0`, takes no lock, reads then writes; the Sheets apply (`google-drive.service.ts:1444-1490`) sets the quantity with no floor and no lock; `importInventoryExcel(businessId, buffer)` (`:3226`) has no uploader for its movement | C7 | Confirmed | 11 |
| FU-L-011 | `checkout-flow.tsx:251-256`: with no choice made, the selected method is `offeredPaymentMethods[0]`, which is Cash until the gateway answer arrives and PayPal after it; there is no pending state | product (web) | Confirmed | Folded into RND-D CHECKOUT-GETTING-PAID |
| FU-L-016 | `pay-link-token-gate.integration.test.ts:714-722` attaches the operator through a test header middleware; no case drives operator success on the bare-id routes through the real `AuthMiddleware` | proof level | Confirmed | Folded into RND-D CHECKOUT-BY-ID-HARDENING |
| FU-L-044 | Not on main (there is no visibility switch yet). On M202, `nav-config.ts:242` lists Purchasing with no switch, and `/app/procurement/**` checks none | product (web) | Confirmed on the branch | Folded into `V1-PLAN-RECUT.json` NAV-B-HIDE-2 (its write set has `procurement/layout.tsx` but not `nav-config.ts`; its owner adds it) |
| FU-L-024 | `sw.js:23-28` cache names `kf-shell-v3`, `kf-static-v3`, `kf-api-v4` are bumped by hand; the build already knows its commit (`Dockerfile:139`) | release coupling | Confirmed | Folded into H1-S1-SWJS-HARDENING (its owner widens the write set to the `Dockerfile` or a build script) |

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

  Each required context is pinned to `integration_id: 15368` (GitHub Actions), so merge gating ignores a same-named
  check from another app. The same ruleset also carries a `code_scanning` rule (CodeQL, `high_or_higher` security
  alerts, `errors`) and a `pull_request` rule (thread resolution required, merge method `merge` only). The merge queue
  has a 90-minute check timeout (`check_response_timeout_minutes: 90`). That bounds `merge_group` runs only; a pull
  request whose checks never start waits forever. `Threshold resolver tests` appears twice per wave head (the
  pull_request run and the push run), so any by-name reader must allow for that.
- #408 timeline (measured with `actions/runs?head_sha=`, `actions/runs?created=` and the issue timeline and events):
  - commit dates of `5e1404f2e` and `ea34f6b23` at 18:48:59 and 18:59:54. These are commit times, not push times;
  - opened at 19:00:13, with `ea34f6b23` already the head: the CodeQL default-setup `dynamic` run for
    `refs/pull/408/head` was created at 19:00:16 on `ea34f6b23`, on time. Auto-merge enabled at 19:00:16;
  - `Branch divergence` push runs at 19:06:21 (for `5e1404f2e`) and 19:09:27 (for `ea34f6b23`). That commit was on
    origin before 19:00:13, so this push run was at least 9 minutes late;
  - five `pull_request` runs (CI/CD, Agent Control Gate, Worker Proof, Branch divergence, DAST) created in the same
    second, 19:16:54.

  The PR timeline has no `synchronize`, `reopened` or `head_ref_force_pushed` event after the open, and no
  pull_request run exists for any other head of the branch. So the 19:16:54 runs are almost certainly the `opened`
  event delivered 16 min 41 s late, not runs that never came. GitHub was delaying this branch's push runs too, while
  dispatching the dynamic CodeQL run on time. The gap stands as a detection gap: for 17 minutes a delayed event looked
  exactly like a dropped one, the PR sat blocked with no required context reported, and no tool said so; a true drop
  would have gone unflagged the same way. #409 (opened 19:18:18) got its runs at 19:19:24, about 1 minute later.
  Whether earlier wave PRs had the same gap is not measured here: the API gives run creation times, not push times, so
  a long PR-open-to-first-run lag (12 of the last 37 wave PRs show more than 3 hours, a figure the second reader did
  not verify) mostly reflects later pushes. The watchdog's first week of output is the base rate.
- `main-red-alert.yml:22-25` runs only when a push run on main concludes non-success. `open-main-red-issue.mjs:148-220`
  finds an open issue and comments; there is no close path. #330 (opened 2026-11-29 for `412aea091`, 8 comments, last
  2026-12-01 20:01) is still open with main green at `dd6fdb05a`. Its last comment is legitimate (main push
  `f554fb4c0` failed on 2026-12-01 at 19:42, E2E mocked), so the issue was re-used rather than stale the whole time;
  the point holds that it stays open on green. An always-open "main is red" issue teaches readers to ignore it.
- The blocking audit (`ci-cd.yml:317`, `pnpm audit --audit-level high`, P317b, D-331) reads the advisory database at
  run time. On 2026-12-01 a `ws` advisory made every head red (run 46734038784, the `merge_group` for pr-405, failed
  on `Security Scan`); on 2026-12-02 13 `tar` advisories did. Dependabot alerts (on since D-332 (2)) do watch main all
  the time, but nobody reads them, and `pnpm audit` is the only source CI counts, so the first signal each time was a
  wave failing in the queue.
- Watchers that exist and why they missed PIPE-NEW-1:
  - `main-red-alert.yml` and `agent-control-autopilot.yml` fire on `workflow_run` completion: no run, no event
    (`agent-control-autopilot.yml` also fires on path-filtered `pull_request` and on `issue_comment`, which does not
    change this);
  - `deploy-drift.yml` (daily) and `uptime-monitor.yml` (every 5 minutes) watch production, not PRs;
  - `next.mjs` reads only files (D-391: same inputs, same output);
  - the D-391 two-hour loop reads CI by judgement and records nothing machine-checkable about missing checks.

**Root cause.** Detection is built from event triggers. Absence ("no run for this head") produces no event and needs a
clock. Alerts open state (an issue) but never reconcile it, so the open issue stops meaning anything. Process: each
alarm was added by a packet that fixed one incident (P289 for red main, P317b for the audit), each scoped to its own
signal. No packet owned "is the pipeline itself healthy".

**Prior art inside.**
- `scripts/ci/open-main-red-issue.mjs` already finds and comments on the issue; closing is a small addition there,
  next to the opener (event-driven reconcile), not in the watchdog.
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
   to M. Risk: schedule delay (covered by the loop) and noise (covered by thresholds, false-alarm classes and one issue
   edited in place). It runs from both: GitHub Actions on a schedule is the primary and the only writer of the issue;
   the D-391 loop runs the same module read-only, and also once a few minutes after opening a wave PR, because the
   two-hour loop is too slow for a 17-minute stall. The evidence for both is that GitHub's backlog on 2026-12-02
   delayed push runs too, and scheduled runs share that dispatcher.
3. **A watchdog that also re-triggers** (closes and reopens the PR, or pushes an empty commit). It is faster, but it
   writes to PRs automatically, can mask a real GitHub fault, and changes heads that reviews pinned. Rejected.

### C2. Gates and settings that live outside the repository (FU-L-001, FU-L-002, FU-L-003)

**Evidence.**
- **FU-L-001.** The two CI readers disagree on what counts as CI passing.
  - The workflow preflight (`deploy-production.yml:122-176`) lists `ci-cd.yml` runs for the commit. It keeps only a
    `push` run on `main` or a `merge_group` run from `gh-readonly-queue/main/`. The newest such run decides, and inside
    it the latest attempt of the job named `CI verdict (gating jobs)`. Its comment says why: "a check run can be
    created with any name by anything holding checks:write, a ci-cd.yml run cannot".
  - `scripts/deploy.sh` (`:385-840`, P294) reads `commits/<sha>/check-runs` (`:747` with curl, `:785` with the gh
    fallback). Its parser keeps the highest-id check run with the gate name. Nothing filters by app, event or branch.
  - The third reading is the ruleset's: it pins every required context to `integration_id: 15368` (GitHub Actions),
    so merge gating already ignores a same-named check from another app, and `scripts/deploy.sh` does not. The
    ruleset also requires the CodeQL `code_scanning` rule.

  `ci-cd.yml` also runs on push to `master`, `develop` and an integration branch. The installed apps (D-278: Claude,
  GitGuardian, Vercel) can write check runs. Today the two script readers agree at `dd6fdb05a` (two `github-actions`
  check runs, push/main and merge_group, both success). The gap is that the three readings can disagree. The
  server-side gate is the one a `deploy-by-key.sh` deploy runs.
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
  None of the five workflows has `paths`/`paths-ignore` or a draft filter on `pull_request` today; gaining one is the
  other realistic way a context becomes orphaned.
- **FU-L-003.** In `deploy-by-key.sh`:
  - the detached runner (`:133-160`) decides refused against deploy by matching deploy.sh's own output
    (`grep -aEq "FAILED: .* is [0-9a-f]{12}, but DEPLOY_EXPECT_SHA asks for ..."`, `:144`);
  - it prunes by glob (`:151`) and writes the `.exit` file last.

  The M181 security review raised four low findings on this filing. They are held privately (D-24), so the packet is
  cut from the private review record. This record does not guess them.

**Root cause.** Three readings of one rule (the CI verdict): two script implementations written months apart, with only
one of them updated when the rule was tightened (P294, then M181), and the ruleset's app pin, which neither script
copies. Settings that decide safety (ruleset, environment) live in GitHub's
database, so CI cannot see them change, and D-332 verification is a manual step done once.

**Prior art inside.**
- The workflow's jq selection (`deploy-production.yml:144-146`) is the reviewed rule. `deploy-production-workflow.spec.mjs`
  already runs the gate scripts against stand-ins, and `scripts/tests/deploy-sh.spec.mjs` (48 cases) runs
  `scripts/deploy.sh`.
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
1. Copy the jq rule into `scripts/deploy.sh`. Small, but the two copies can drift again.
2. **One reader script** (`scripts/ci/ci-verdict-for-commit.sh`), used by the workflow preflight and by
   `scripts/deploy.sh`, unauthenticated with `curl` on the server (the repository is public) and with `gh` in Actions
   (recommended).
3. Drop `scripts/deploy.sh`'s own gate and trust the workflow. Rejected: a manual `scripts/deploy.sh` (the bootstrap
   path, the PC session) would then deploy ungated, which is the failure `scripts/deploy.sh:387-397` records.

### C3. Dependencies decided upstream (FU-L-009, FU-L-021, and the advisory days)

**Evidence.**
- `package.json` `pnpm.overrides` has 63 entries (`:60-123`) and no `auditConfig`. A reason is recorded somewhere for
  about half of the keys, by package name, but no register exists and no entry has an exit condition:
  - `docs/archive/AUDIT_REPORT.md:477-500` has a table "Overrides added" with a per-package reason (advisory class and
    the path it comes through). It covers 26 of the 63 keys; several ranges have moved since (for example
    `brace-expansion` and `uuid`);
  - the pin specs `dep-ws`, `dep-cross-spawn` and `dep-high-p305d` cover 3 more (`ws`, `cross-spawn` and
    `@prisma/config>deepmerge-ts`);
  - about 34 keys have no reason anywhere (among them `tar`, `jose`, `body-parser`, `sharp` and
    `@modelcontextprotocol/sdk`).
  - `"tar": "^7.5.19"` (`:92`) holds `tar` on 7.x. Today's 13 advisories split by range: 11 are fixed at `>=8.0.0`, 1
    at `>=8.0.2` (range `<8.0.2`) and 1 at `>=7.5.24` (range `>=7.0.0 <7.5.24`). The `^7.5.19` pin sits inside them.
    An override added for one advisory now keeps the package inside the next one's range.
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
- **Dependabot alerts** (turned on by D-332 (2)) audit main continuously, and nobody reads them. There are 77 open
  alerts: 5 high, 56 medium and 16 low, and no `tar` alerts yet.
  - 4 of the 5 highs (vite, source-map-js, browserslist and postcss) are in
    `artifacts/mockup-sandbox/package-lock.json`, a second tracked lockfile that `pnpm audit` never reads.
  - The fifth high is `path-to-regexp` (`>=4.0.0 <6.3.0`) in `pnpm-lock.yaml`, which resolves `6.1.0`, yet
    `pnpm audit` does not report it as high.

  So the two advisory sources disagree, and what CI blocks on depends on which one is counted.

**Root cause.**
- The blocking audit tests the world, not the change, so main's colour depends on the advisory database.
- Overrides are added under incident pressure with no exit condition, and their reasons, where recorded, are scattered
  (an archived audit table, per-incident pin specs), so they outlive their reason and can pin a package inside the
  next advisory's range.
- Moderate and low findings have no owner, because D-331 made only high and critical blocking (P317b) and nothing
  records the rest.
- Two advisory sources (`pnpm audit` and Dependabot) cover different lockfiles and disagree, and no rule names which
  one counts.

**Prior art inside.**
- `scripts/os/ledger-sizes.mjs` (shrink-only ledgers that the nightly truth cycle reads), as RND-E used it.
- The pin-spec pattern above, and the `docs/archive/AUDIT_REPORT.md:477-500` overrides table, which seed the register.
- `dependabot.yml` groups, and the Dependabot alerts API.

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
2. **Keep high as the blocking level. Add an override register with exit conditions (seeded from the archive table
   and the pin specs), and a shrink-only moderate-and-low ledger with a decision per advisory, naming its advisory
   source and covering every tracked lockfile** (recommended; owner question 1 confirms).
3. Ignore the moderates (ignore list only). Rejected: an exemption without a reason is a D-331 (3) defect.

### C4. Stale references after moves and edits (FU-L-013 paths, FU-L-018, FU-L-047)

**Evidence.**
- **Renames.** Since 2026-10-15, main renamed 9 code or doc files (the ninth is
  `patches/next@16.2.4.patch` to `16.4.6.patch`). 3 old paths are still cited on main:
  `apps/web/e2e/accountant-box-keys.spec.ts` (cited by `send-to-accountant-r1b.test.tsx:4`),
  `apps/web/e2e/sweep-public-booking-methods.spec.ts` (cited by `V1-PLAN-RECUT.json:4402`, the proof command), and
  the old patch name in the generated snapshot `architecture/inventory.json:69169`. The first two are FU-L-013's stale
  paths. No other rename left a reference. Measured with `git log --diff-filter=R -M` and `git grep -F` on the old
  path and its `apps/web/`-relative form.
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
  `apps/web/src` (21 on main, 22 on M202, each counting the comment example; 20 and 21 distinct real reads) is listed
  in `turbo.json` `web#build.env` and in `.env.example`. The one apparent miss is the example name in the
  `feature-flags.ts:15` comment. No test pairs the three lists: on main the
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
2. **A rename follower, plus the env census** (recommended). It is precise (3 hits on main, all real; one is in a
   generated snapshot) and cheap. It excludes generated snapshots (`architecture/*.json`) with a reason, and lets a
   line that also names the new path pass, because records describing a move legitimately cite the old path.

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
  skipped. The values fall into these groups (the count of distinct values is re-measured by packet 8):
  - the production address, in 4 files: `DEPLOYMENT.md:5`, `deploy-prod.ps1:21`, `render.yaml:15` (a boxed comment),
    and `docs/reconstruction/BUILD-MAP-001.md:1147` (the D-148 ruling text);
  - one value in a security module (`core/security/outbound-address.ts`) under this record's classification; classified
    against the special-purpose address registry, every entry there is a special-purpose range, so it holds no global
    literal;
  - the rest in test fixtures and in the non-test categories listed in the next bullet (public DNS resolvers and a
    documentation-example address).

  Wave M201 (#408) at `ea34f6b23` already scrubs `BUILD-MAP-001.md:1147` (D-148 now refers to the owner's records)
  and `docs/PRODUCTION_STATE.md:68` (now refers to the owner's accounts), in its compaction commits (`d74337f24`,
  `5e1404f2e`). After M201 merges, main holds the address in 3 files and personal addresses in 2. The public docs
  branch (`docs-local` = `wave/v1-docs-p19`) held both raw values when this was written. Since its reconcile with
  main and merge (#425, 2026-12-03) its tip holds neither in the scrubbed locations (the deploy and config files
  listed above still hold the address), but its history still does. Without a source-branch scrub,
  every compaction has to remember this, which is the memory-based enforcement this record rejects.
- **Other non-test hits a census will meet, none sensitive** (by category only):
  - two well-known public DNS resolver literals in `docker-compose.production.yml` (`dns:` at :48-49, :88-89,
    :131-132);
  - a documentation-example literal in comments at `identity.controller.ts:155` and `schema.prisma:9139`;
  - a false positive in an SVG path (`apps/web/public/window.svg`);
  - one product-branded freemail mailbox (not personal) in 9 non-test files: `feature-flags.service.ts` (5
    `defaultBypassEmails`), `marketing-strategy.service.ts:354`, `marketing-brief-panel.tsx:274`, an archived
    migration, `BUILD-QUEUE-001.json:885`, `eslint-report.json` and an `audit-output` report. The
    `defaultBypassEmails` use is a D-388-shaped hardcode, worth a ledger row.
- **Email addresses.** Placeholders and example, test, product and noreply domains are excluded. That leaves 13
  occurrences in 12 non-test files (a definition-dependent count: a freemail-only filter gives 16 in 11). Personal
  freemail addresses with a specific local part are in 3 files:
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
2. **A structural census that holds no values** (recommended). It flags any global IPv4 literal in a non-test file
   ("global" defined by the special-purpose address registry), and any freemail address with a non-generic local part
   in a non-test file, unless the file and line are in a reasoned allowlist. The allowlist must carry the public DNS
   resolvers, the documentation-example literals and the SVG path, each with a reason, and a decision on the product
   mailbox (allowlist with a reason, or move it to settings). A business-domain personal address is not caught; that
   limit is written in the spec.
3. Both. Option 2 in CI, and option 1 run privately from the owner's PC session before each docs wave. Optional.

### C7. Single-path rules with no census (FU-L-006, FU-L-056)

**FU-L-006.**
- `pageAll` (`authority-inventory.service.ts:261-279`) pages on Prisma `cursor: { id }, skip: 1` and stops on an empty
  page.
- Prisma builds a cursor page from the cursor row's position. If that row is deleted between pages, the next page comes
  back empty, and the loop ends as if the scan were complete. This is the M183 review's finding (#273 7299203323); it
  was not reproduced here.
- The same shape is at 21 sites in 11 server files. 4 are in `effective-authority.resolver.ts` (`:190, 443, 471, 533`),
  which reads grants and grantors at decision time. Truncation there under-counts authority (fail closed), except for
  the grantor lookup, whose own comment says truncation reclassifies a live grant as unresolvable.
- The other sites: `authority-inventory.service.ts` (4), `business-graph.service.ts` (3, `:780, 787, 794`),
  `founding-membership` (3), and one each in `crm-data-quality`, `crm-duplicate-detection`, `crm-timeline`,
  `contact-audit`, `client-momentum`, `storefront-intelligence.scheduler` and `structure.service`.
- `classifyGrantors` pages memberships in chunks of at most `PAGE` (500) ids (`chunk([...ids], PAGE)`), so a
  membership `pageAll` never gets past one full page; the multi-page path is reached through the grants scan.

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
- **FU-L-044.** NAV-B-HIDE-2 is a `V1-PLAN-RECUT.json` packet (packets[150], step 7, web, L, P1), not a
  PROGRAMME-PLAN one. Its files hold `apps/web/src/app/app/procurement/layout.tsx` and a part-2 route census, but
  **not `apps/web/src/lib/nav-config.ts`**, where the Purchasing entry sits (M202 `:242`, `module: "operations"`, no
  switch). Add to its definition of done that the Purchasing menu entry and the layout use the same switch as the W11
  refusals, `useModuleVisible("procurement")`. One switch, not two. **Write-set change:** the owner of NAV-B-HIDE-2
  must add `apps/web/src/lib/nav-config.ts` to its files together with the DoD line; the fold does not hold without it.
- **FU-L-024.** H1-S1-SWJS-HARDENING (`PROGRAMME-PLAN-001.json` on the docs branch, not on main; phase 6, web, S, P1,
  provisional, depends on H1-S1-SWEEP-RECONCILE) owns `sw.js`. Its "an update replaces the old worker cleanly" is
  this gap. Derive the cache names from the build commit (`GIT_COMMIT`, already a build arg at `Dockerfile:139`)
  through a build-time stamp of `sw.js`, and add a census case that refuses a literal `-v<N>` cache name.
  **Write-set change:** its scope says "Write set: `apps/web/public/sw.js` and its tests only", and the stamp needs
  the `Dockerfile` or a build script. The owner of H1-S1-SWJS-HARDENING must widen the write set explicitly; if phase
  6 is later than wanted, FU-L-024 stays as its own XS gate/web packet instead.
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
- the two server packets go to the server lane;
- the nine Claude-lane packets are sequenced under the WIP limit of three (D-391 (3)).

| # | Id | Lane | Size | Gaps | RED (fails on main) | GREEN | Rulings |
|---|---|---|---|---|---|---|---|
| 1 | `PIPELINE-WATCHDOG` | gate | S-M | PIPE-NEW-1, #330, the advisory days | `scripts/ci/pipeline-watch.spec.mjs` on fixtures, through a pure `findings({now, prs, checkRuns, rules, mainRuns, issues, audit, seen})`: (W1) #408's fixture (head first seen 19:00:13, no Actions-app run of a required context at 19:16) gives `late` at 15 minutes and `missing` at 45; the same fixture with runs arriving at 19:16:54 self-clears to resolved; separate fixtures give `merge-conflict` (`mergeable_state: dirty`), `skip-ci` (`[skip ci]`/`[ci skip]` in the head commit message), `awaiting-approval` (fork runs in `action_required`) and `late` (required runs present but `queued`), not `no-required-checks`; a same-named check run from another app does not count; a draft PR is watched like any other; a head whose commit date is days old but first seen now does not fire; (W2) issue #330 open with main's newest push run green gives `stale-main-red` (reported only); (W3) a required context that no job in `REQUIRED_WORKFLOW_FILES` produces gives `orphan-required-context`, and a required workflow that gains `paths`, `paths-ignore` or a `branches` filter excluding `main` gives `filtered-required-workflow`; the CodeQL `code_scanning` rule is a required gate; (W4) a named advisory source with high or critical findings on any tracked lockfile gives `advisory-on-main`. The module does not exist on main, so every case fails; a scanner self-test runs each rule against a clean fixture. `main-red-alert.yml`'s close: a fixture of a green main push run with the issue open must close it; on main it only comments | A workflow on `schedule` (every 15 minutes) and `workflow_dispatch` runs the rules read-only. GitHub Actions is the primary and the **only writer**: its one write is its own `pipeline-watch` issue, edited in place (public-safe, opaque ids). Permissions: `issues: write`; `pull-requests`, `checks` and `actions` read. It reads open PRs into `main` (drafts included: every required workflow runs on drafts), each head's check runs counting only app `15368` (as the ruleset does), the rules of `main` including the CodeQL rule, main's newest `ci-cd.yml` push run, and the advisory source. Head age is never taken from commit dates: the watchdog keeps first-seen state per head (an opaque line in the issue body) and fires on the first run where that head has been seen for 15 minutes or more (PR open time and `head_ref_force_pushed` are the fallback; a plain push has no push time in REST). Threshold policy: two tiers, `late` at 15 minutes and `missing` at 45 minutes, and every finding self-clears (the issue is edited to "resolved: runs arrived after N min"). W4 runs hourly, at most once per advisory id, and names its source (`pnpm audit`, Dependabot, or both) and the lockfiles it covers. Merge-queue entries (`gh-readonly-queue/main/*`) are not PRs and REST has no queue listing, so the watchdog does not watch them; they rely on the 90-minute queue timeout. The `main-red` close moves into `main-red-alert.yml` / `open-main-red-issue.mjs`: it runs on every completed main push run and closes the issue with a comment when that run is green; W2 stays as a backstop finding only. The same module runs locally and read-only (`node scripts/ci/pipeline-watch.mjs --repo <r>`) for the D-391 loop, which records its findings in the ledger, and once a few minutes after opening each wave PR. It never pushes, re-runs or reopens anything. The E2E Live alarm stays with RND-D G2 | D-331 (3) and (4), D-332, D-378, D-391 (3), D-392, D-24 |
| 2 | `DEPLOY-GATE-ONE-READER` | gate | S | FU-L-001 | `deploy-sh.spec.mjs` new cases on a stand-in API: (a) a check run named `CI verdict (gating jobs)` with success but no `ci-cd.yml` push or merge_group run for the commit: main's `scripts/deploy.sh` accepts, expected refuse; (b) a success from a `develop` push run of the same commit: main accepts, expected refuse | `scripts/ci/ci-verdict-for-commit.sh` holds the workflow's rule (push on main or merge_group from `gh-readonly-queue/main/`, newest run, latest attempt, job by name, fail closed). It uses `curl` unauthenticated with `gh` as fallback, and the same strict JSON handling `scripts/deploy.sh` has; the unauthenticated runs and jobs reads sit under the 60-per-hour limit. The workflow preflight and `scripts/deploy.sh` both call it. `deploy-production-workflow.spec.mjs`'s mutation table anchors on workflow text, so its mutations are ported to the shared script with none dropped (D-331, D-378), and all 106 still fail. `deploy-by-key.sh` is unchanged | D-266, D-341, D-370, D-331, D-378 |
| 3 | `SETTINGS-EXPECTED` | gate | S | FU-L-002; required-context pin | (a) `scripts/ci/settings-expected.spec.mjs`: `.github/settings-expected.json` lists the 7 required contexts, and a fixture that renames the `ci-verdict` job's `name:` must fail. The file does not exist on main. (b) `deploy-production-workflow.spec.mjs` new case: a preflight run against a stand-in environment with `can_admins_bypass: true`, or with no required reviewer, or with a branch policy other than `main`, must refuse. On main it deploys | The expected file holds the ruleset's required contexts with their `integration_id: 15368` pin, the `code_scanning` rule (CodeQL, `high_or_higher`, `errors`), the `pull_request` rule (thread resolution required, merge method `merge` only), the merge-queue parameters, and the Production environment's protections (reviewer count at least 1, bypass off, branch policy exactly `main`). The offline spec pins contexts against job names. Packet 3 extends packet 1's W3 and shares its write set, so it follows packet 1. The deploy preflight reads `environments/Production` and its branch policies and fails closed on a mismatch or a read error. The watchdog's W3 compares the live ruleset with the file. A settings change is then a reviewed PR to the file first | D-332, D-266, D-370, D-24 (no reviewer identity in the file, only counts) |
| 4 | `DEPLOY-WRAPPER-LOG-FILING` | gate | XS | FU-L-003 | One `deploy-by-key.spec.mjs` case per private finding (cut from the M181 private review record), each failing on main | The four findings fixed in `deploy-by-key.sh`'s runner. The first real run stays owner-watched (runbook bootstrap) | D-24, D-266 |
| 5 | `DEP-ADVISORY-REGISTER` | gate | S | FU-L-009, FU-L-021; the `tar` pin. After V1-FU-TAR-ADVISORY (wave M203, PR #410) and M202 | `scripts/security/tests/override-register.spec.mjs`, deterministic, with no live advisory or registry read: (a) every `pnpm.overrides` key is listed in `scripts/security/override-register.json` with a reason (an advisory id or a compatibility note) and an exit condition. On main 63 are unlisted. (b) Against a committed advisory snapshot fixture, no override targets a range that a snapshot high advisory covers; a fixture pin inside a snapshot range must fail. On main the `tar ^7.5.19` pin fails; once V1-FU-TAR-ADVISORY lands, (b) passes on main and is no longer a RED, so its RED is the fixture case. (c) Against committed fixtures of declared ranges, a resolved package that the lockfile puts outside its own declared range for a dependency is listed with its upstream exit. `socket.io-adapter@2.5.8` is outside its `ws ~8.21.0`. The live advisory check stays with the watchdog's W4 | The register holds all 63, each with an exit, seeded from `docs/archive/AUDIT_REPORT.md:477-500` (26 keys, stale ranges refreshed) and the `dep-ws`, `dep-cross-spawn` and `dep-high-p305d` pin specs (3 keys), with the remaining ~34 researched. Its `tar` entry agrees with `dep-tar.spec.mjs` (`^8.x`, floor 8.0.2, the 13 advisories). `socket.io-adapter` moves to 2.5.9 in the lockfile, so its declared range holds the resolved `ws`. A per-advisory moderate and low register (fix, accept with a reason, or no reachable path), with its counts in `ledger-sizes.mjs` as shrink-only. The register names its advisory source (`pnpm audit` and/or Dependabot) and covers every tracked lockfile, including `artifacts/mockup-sandbox/package-lock.json`, or excludes one with a reason. The blocking level stays high unless owner question 1 says otherwise | D-331, D-332 (2), D-392 |
| 6 | `MOCK-RESET-CENSUS` | server (test): Claude lane, since it touches only spec files (D-391 lane map) | XS | FU-L-005 | `apps/server/src/core/config/mock-reset-census.spec.ts`: every unit spec that `vi.mock`s a bare package specifier calls `vi.resetModules()` before its imports and in `afterAll`. On main 2 of 18 fail (the two named) | The two specs reset as the config note says. The census is green with no allowlist, and it asserts a minimum number of scanned files. A replay by seed (`--sequence.seed`) of the two specs beside `cron-scheduler` consumers passes | D-331 (3) |
| 7 | `RENAME-AND-ENV-FOLLOWERS` | gate | S | FU-L-013 (paths), FU-L-018, FU-L-047 (guard). After M202 | (a) `scripts/ci/rename-follower.spec.mjs`: for each `R` entry in `git diff --name-status -M base...head`, the old path, and its `apps/web/` and `apps/server/`-relative forms, must not appear in the head tree. Generated snapshots (`architecture/*.json`) are excluded with a reason, and a line that also names the new path passes (records describing a move). Run over main's 9 renames since 2026-10-15 it reports 2, the FU-L-013 pair (3 without the snapshot exclusion; the third is `architecture/inventory.json:69169`). (b) `apps/web/src/lib/__tests__/next-public-env-census.test.ts`: every `process.env.NEXT_PUBLIC_*` read is in `turbo.json` `web#build.env` and in `.env.example`; its self-test fixture fails. (c) The two FU-L-018 comments are pinned by a text check in the D-379 web test | The two stale paths and the two comments are fixed, and the three prose citations are re-located and fixed or replaced by symbol references. The rename follower runs in `ci-cd.yml`'s script-spec step against the PR or merge_group base. The env census is green on main (21 of 21) | D-331, D-379, D-392 |
| 8 | `PUBLIC-SAFETY-SCRUB` | docs + gate | S | FU-L-076 | `scripts/security/tests/public-safety-census.spec.mjs`: no global IPv4 literal ("global" defined by the special-purpose address registry) and no freemail address with a specific local part in a non-test tracked file outside a reasoned allowlist. On main, with an empty allowlist, it flags the production address in 4 files and personal addresses in 3 files, plus, by category: the two public DNS resolver literals in `docker-compose.production.yml`, the documentation-example literal in 2 files, the SVG-path false positive, and the product-branded mailbox in 9 non-test files. Self-test fixtures for both rules | Address removed from `DEPLOYMENT.md` and `render.yaml`; `deploy-prod.ps1` reads it from an environment variable or is retired (tell the owner before the next deploy); the mockup carries a placeholder. `SECURITY.md` per owner question 2. `BUILD-MAP-001.md:1147` and `PRODUCTION_STATE.md:68` are already scrubbed by wave M201, so this packet does not redo them on the wave; instead it applies the same scrub on the source docs branch (`docs-local` = `wave/v1-docs-p19`) so no compaction has to remember it. The census allowlist holds, each with a reason: the public DNS resolvers, the documentation-example literals and the SVG path. The product mailbox is decided (allowlisted with a reason, or moved to settings as a D-388-shaped follow-up). The security module needs no entry if the registry classifies all its literals as special-purpose. History is not rewritten (owner told) | D-24, D-388 |
| 9 | `TENANT-CENSUS-R5` | gate | XS | FU-L-081. After wave M202 merges | Two new fixtures in `tenant-hardcode-census.spec.mjs`: a string `'med\\\\domain'` is found, and an import of `@keyflow/api` is followed into `packages/api/src/root.ts` | `stringWords` unions the raw `regexWords` pass. `importBases` resolves through each package's `package.json` `exports` (types entry, `dist` mapped back to `src`), then the guesses | D-388 |
| 10 | `CURSOR-PAGING-KEYSET` | server | M (21 sites in 11 files, including the authority resolver). After M202 | Integration on Postgres. Memberships are chunked to at most one `PAGE` (500) per call (`chunk([...ids], PAGE)`), so the RED does not page memberships: (a) insert more than 2×`PAGE` grants and drive the grants scan with a page fetch that deletes the cursor row between pages. On main the result stops after the first page; expected: every remaining row. (b) Alternatively, test `pageAll` and `pageAllById` directly on Postgres with a small `take` through a seam, deleting the cursor row between pages; on main `pageAll` returns a truncated scan | One `pageAllById(fetch)` helper in `core` using `where: { id: { gt: last } }`. The internal full scans at the 21 sites (11 files) use it, and the API-facing cursor reads keep their contract. A census of `cursor: { id` in `apps/server/src` freezes the remaining API cursor sites with reasons, shrink-only | D-331, the authority rulings the resolver cites (unchanged) |
| 11 | `STOCK-WRITE-ONE-PATH` (= FU-STOCK-ADJUST-AND-SHEETS-FLOOR) | server | S | FU-L-056. After M202 | Integration on Postgres: (a) a row with quantity 10 and reserved 8, adjust by -5: main accepts and writes 5; expected 400 below reserved, nothing written. (b) A Sheets apply of 3 to that row: main writes 3; expected refused for the row. (c) An Excel import's movement has `createdBy` equal to the uploader; on main it is null. (d) Two adjusts of -1 on quantity 2 with a deterministic interleave (a barrier after both reads, or the row held from a second transaction while the first adjust reads): on main both read 2 and the result is 1, a lost update; expected both apply exactly once and the result is 0 | `adjustInventory` and the Sheets apply go through `setInventoryStock` or its lock-and-floor core. `importInventoryExcel` takes the uploader. A stock-write census (17 calls, 7 files) lists every `inventoryStock` write with the lock it holds, shrink-only | D-139, D-394 (OQ-STATE-04), D-388 |

**Folded, no new packet:**
- FU-L-011 goes to RND-D #5 CHECKOUT-GETTING-PAID (extra RED as in section 2).
- FU-L-016 goes to RND-D #10 CHECKOUT-BY-ID-HARDENING (extra RED).
- FU-L-044 goes to `V1-PLAN-RECUT.json` NAV-B-HIDE-2 (DoD line). Write-set change for that packet's owner: add
  `apps/web/src/lib/nav-config.ts` to its files.
- FU-L-024 goes to H1-S1-SWJS-HARDENING (scope line). Write-set change for that packet's owner: widen "sw.js and its
  tests only" to the `Dockerfile` or a build script for the stamp; otherwise FU-L-024 stays a separate XS packet.
- FU-L-013's green half goes to RND-D G1, G2 and JOURNEY-SPEC-RACES.
- FU-L-047 closes when wave M202 merges, with packet 7(b) as its guard.

**Ordering and write sets.**
- Packet 1 first: it detects the next PIPE-NEW-1 and the next advisory day. Its `main-red-alert.yml` change ships
  with it.
- Packet 8 next. It is P1. Wave M201 (#408) already carries the scrub of `BUILD-MAP-001.md` and
  `PRODUCTION_STATE.md`, so packet 8 does not redo it there; its docs half is the scrub of the source docs branch
  (`docs-local` = `wave/v1-docs-p19`) in the next docs wave.
- Packets 2, 3 and 4 touch the deploy path (`scripts/deploy.sh`, `deploy-production.yml`, `deploy-by-key.sh`, and
  the two specs). Run them one after another, 2 then 3 then 4, before the next deploy by approval. Packet 3 also
  extends packet 1's W3, so it follows packet 1. Packets 2 and 8 change scripts the owner runs (`scripts/deploy.sh`,
  and `deploy-prod.ps1`): tell the owner before the next deploy.
- Packet 5 follows V1-FU-TAR-ADVISORY, carried by wave M203 (PR #410; it edits the same `package.json`
  overrides), and its register's `tar` entry matches `dep-tar.spec.mjs` (`^8.x`, floor 8.0.2, the 13 advisories).
- Wave M202 (#409) edits `.github/workflows/ci-cd.yml`, `scripts/os/ledger-sizes.mjs`, `turbo.json`, `.env.example`
  and the tenant census. So packet 7 (the `ci-cd.yml` script-spec step and the env census over `turbo.json` and
  `.env.example`), packet 9, and every packet that registers a ledger in `ledger-sizes.mjs` (5, 10 and 11, and any
  census following RND-E section 9) are cut from main after M202 merges.
- Packet 6 is independent.
- Packets 10 and 11 are server lane (Antigravity, D-391 lane map).
- The other nine packets (1 to 9; packet 6 is a census, a gate like packets 7 and 9) are in the Claude lane. Packet 6 edits spec
  files under `apps/server/src`, so Antigravity is told on #273 before it is cut. Against its WIP limit of three
  (D-391 (3)) they run in sequence, at most three in flight.

Proof level: unit for 1 to 3 and 5 to 9 (pure functions, stand-in APIs and fixture specs; packet 3's live read is
proven on the first deploy-by-approval run, with the owner watching); unit for 4 (stand-in `deploy-by-key.spec.mjs`
cases, its first real run owner-watched); integration on Postgres for 10 and 11.

No packet changes `ci-cd.yml`'s gating set, lowers an audit level, relaxes a journey, or adds an exemption without a
reason (D-331, D-378, D-392). Packet 1 adds a scheduled workflow that only reads and edits its own issue, and moves
the `main-red` close next to its opener. It sends no provider traffic and never touches production.

## 4. Guards, one per class, as measured on main

| Class | Guard (packet) | Fails when | Measured on main `dd6fdb05a` today |
|---|---|---|---|
| C1 detection | `pipeline-watch` W1 to W4 (1); the `main-red` close in `main-red-alert.yml` (1) | an open PR head (drafts included) with no Actions-app required context 15 minutes after it was first seen (`late`; `missing` at 45), separated from merge conflicts, `[skip ci]`, fork approval and queued runs; a `main-red` issue open on green main; a required context nothing produces, or a required workflow gaining a path or branch filter; high or critical advisories from the named source on any tracked lockfile | W1: #408, delayed about 17 minutes this evening (`late` could have fired at about 19:15 and self-cleared at 19:16:54). W2: #330. W3: none (7 of 7 resolve, no filters). W4: 13 high (`tar`) from `pnpm audit`; 5 high from Dependabot (4 in the sandbox lockfile) |
| C2 settings and gates | `ci-verdict-for-commit.sh` used twice (2); `settings-expected.json` and its spec (3) | the two script readers differ; a required context has no job or loses its app pin; the CodeQL or `pull_request` rule changes; the environment's protections differ from the file | 2 script readers today, 1 after, plus the ruleset's app-15368 pin and CodeQL rule held in the file. 7 contexts, 7 jobs. Environment: not readable from this container |
| C3 dependencies | override register and severity ledger (5) | an unlisted override; an override inside a high advisory's range (on a committed snapshot); a moderate or low count above the ledger; a tracked lockfile neither audited nor excluded with a reason | 63 overrides, 0 in a register (26 with an archived reason, 3 in pin specs, none with an exit); 1 pin inside today's high range (`tar`); 1 package outside its declared range (`socket.io-adapter`); 56 moderate and 13 low (`pnpm audit`); 77 Dependabot alerts, 5 high |
| C4 references | rename follower, `NEXT_PUBLIC_*` census (7) | an old path still cited after a rename; a public env read missing from `turbo.json` or `.env.example` | 9 renames, 3 stale (FU-L-013's two, plus the generated `architecture/inventory.json`, excluded with a reason). 21 reads, 0 missing |
| C5 test isolation | mock-reset census (6) | a bare-package `vi.mock` without the reset | 18 specs, 2 missing (FU-L-005) |
| C6 public safety and scanners | public-safety census (8); tenant census fixtures (9) | a global IPv4 or personal freemail address outside the allowlist; a regex-escaped name or exports-mapped import the census misses | Address in 4 files, personal addresses in 3 files (3 and 2 after M201 merges); also, to allowlist or decide by category: public DNS resolvers, documentation-example literals, an SVG path, and the product mailbox in 9 files. 1 of 221 workspace imports not followed (`@keyflow/api`) |
| C7 single-path rules | cursor census (10); stock-write census (11) | an internal scan on `cursor: { id }`; an `inventoryStock` write outside a locked, floored path | 21 sites in 11 files; 17 write calls in 7 files, 2 without the D-139 floor |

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
   block at moderate? The second makes main red today on 56 findings across 21 packages, many in dev tooling. And which
   advisory source counts: `pnpm audit` (today's gate, reads only `pnpm-lock.yaml`), Dependabot alerts (77 open, 5
   high; it also reads `artifacts/mockup-sandbox/package-lock.json` and reports a `path-to-regexp` high that
   `pnpm audit` misses), or both? The sandbox lockfile holds 4 high Dependabot alerts that would block under the high
   bar if audited.
   *Recommended default:* keep high as the blocking level. Add the register and the shrink-only counts (packet 5), and
   fix production-path moderates in the normal flow. Audit every tracked lockfile, or delete the sandbox lockfile if
   it is not a deliverable. The register keeps D-331 (3) satisfied, because every accepted finding carries its reason.
2. **The security contact in `SECURITY.md` (FU-L-076).** The file publishes a personal address as the way to report
   vulnerabilities. Keep it, or switch to GitHub's private vulnerability reporting with no personal address in the
   repository? *Recommended default:* switch to private vulnerability reporting, the owner enables it in the
   repository's security settings, and `SECURITY.md` points there.

No owner question is needed for:
- the watchdog (detection only, under D-331 (4) and D-391 (3));
- the deploy-gate reader and the settings file (they implement D-332 and D-266 as ruled);
- the stock floor (D-394 ruled it);
- the history of the scrubbed values (the owner was told; no rewrite is proposed);
- retiring or changing `deploy-prod.ps1` (the owner's tooling: tell the owner, no question required).

## Second reader (D-398)

Verdict: **REVISE**, 2026-12-02. Independent second reader; record read at `e62ad56c1` on `docs-local`, code from
`origin/main` at `dd6fdb05a`, M202 at `6d04a0751`, M201 at `ea34f6b23` and `pkt/V1-FU-TAR-ADVISORY` at `76a01e093`.
The structure, the recommendation (option 2 in each class) and most evidence hold. Corrections applied in place:

1. PIPE-NEW-1: a delay of about 17 minutes (the `opened` event delivered late), not missing runs; push runs were late
   too, the dynamic CodeQL run was on time; 18:48:59 and 18:59:54 are commit times. Stays a detection gap.
2. Watchdog: edits only its own issue; the `main-red` close moves into `main-red-alert.yml`/`open-main-red-issue.mjs`;
   head age from first-seen state, not commit dates; separate `merge-conflict`, `skip-ci`, `awaiting-approval` and
   `late`; counts only app 15368; drafts included; CodeQL rule included; W3 flags path or branch filters; two-tier
   threshold with self-clear; merge-queue entries not watched (90-minute timeout); runs from both, Actions the only
   writer and the agent loop read-only.
3. FU-L-001 / packet 3: the ruleset's `integration_id: 15368` pin is the third reading; `settings-expected.json` holds
   it, the `code_scanning` rule and the `pull_request` rule.
4. Overrides: 26 keys have a reason in `docs/archive/AUDIT_REPORT.md:477-500`, 3 in pin specs, about 34 none, none an
   exit condition; packet 5 seeds from these.
5. C3: Dependabot alerts added (77 open, 5 high, 4 in `artifacts/mockup-sandbox/package-lock.json`, one
   `path-to-regexp` high `pnpm audit` misses); "nothing audits main on a schedule" corrected; packet 5 and W4 name
   their source and cover every tracked lockfile.
6. Packet 5: RED (b) and (c) are fixture-based; (b) passes on main once the `tar` fix lands.
7. `tar` ranges: 11 fixed at `>=8.0.0`, 1 at `<8.0.2`, 1 at `>=7.0.0 <7.5.24`.
8. Cursor paging: 21 sites in 11 files; packet 10's RED pages grants or the helper with a small `take`, since
   memberships are chunked to one page; size M.
9. FU-L-076: M201 already scrubs `BUILD-MAP-001.md:1147` and `PRODUCTION_STATE.md:68`; main and the public docs branch
   still hold them; packet 8 adds the source-branch scrub instead of redoing the wave.
10. Packet 8: RED counts and allowlist restated for what the rule flags (public DNS resolvers, documentation-example
    literals, an SVG path, the product mailbox in 9 files), by category only; "global" by the special-purpose registry.
11. Renames: 9 renames, 3 stale references (the third in a generated snapshot); packet 7 excludes snapshots with a
    reason and lets move-describing lines pass.
12. FU-L-044 fold: a `V1-PLAN-RECUT.json` packet; its owner adds `apps/web/src/lib/nav-config.ts` to the write set.
13. FU-L-024 fold: its owner widens H1-S1-SWJS-HARDENING's write set to the `Dockerfile` or a build script, or it
    stays a separate XS packet; phase 6 timing noted.
14. In-flight: packet 7 and every `ledger-sizes.mjs`-registering packet wait for M202 (#409); packet 5 follows the
    `tar` packet (PR #410) and its `tar` entry matches `dep-tar.spec.mjs`.
15. Small items: 14 confirmed on main, not 15; proof level for packet 4; packet 11 RED (d) deterministic; packet 2's
    workflow-spec mutations ported with none dropped; `scripts/deploy.sh` in full; WIP sequencing; packet 6's party
    named; D-24 cited as the precedent.

Not checked by the second reader: the live Production environment protections, the four private FU-L-003 findings,
the "12 of 37 wave PRs" lag figure, Prisma's behaviour on a deleted cursor row, and whether the workflow token can
read Dependabot alerts from inside a workflow.

### Delta check (2026-12-02)

The second reader's delta check accepted all 15 required changes and raised two one-sentence errors, both fixed: the `tar` packet is named as carried by wave M203 (PR #410), and the FU-L-076 value count no longer claims the rest are only in test fixtures. The packet 6 lane reason now says it is a gate (census), with Antigravity told before it is cut, and the watchdog guard says "could have fired". Final verdict: ACCEPT.
