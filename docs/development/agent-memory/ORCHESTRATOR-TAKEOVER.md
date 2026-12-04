# Taking over the Claude lane (orchestrator) from another account or session

Written 2026-12-03 by the Claude lane. `SECOND-ACCOUNT-SETUP.md` adds a packet-worker lane. This file is for the
case where a new Claude account or session takes over the whole Claude lane: it reviews returns, builds packets,
assembles and merges waves, keeps the ledger and talks to the owner. The owner asked for it on 2026-12-03 ("make sure
everything you are doing can be handed over to another claude account").

Rule: nothing needed to continue lives only in a session, a container, a scratch directory or a scheduled task. If
you find something that does, move it into the ledger, `ORCHESTRATOR-STATE.md` or this file in the next docs wave.

## 0. Before the ACK: check that the session can run proofs

Cloud environments belong to an account. A new account starts in a bare one unless the owner creates the
`keyflowos` environment first (`SECOND-ACCOUNT-SETUP.md` section 2: package managers allowed, the setup script). The
takeover of 2026-12-03 skipped this and found out two hours later that it could not run a test.

Run these before posting the ACK. Every one must pass for a full takeover:

```bash
git rev-parse --is-shallow-repository        # false (else: git fetch --unshallow origin main; if a hook blocks it,
                                              # git fetch --depth=10000 origin main, and check again)
git fetch origin '+refs/heads/coord/board:refs/remotes/origin/coord/board'   # programme-status.mjs reads it
export PATH="/opt/node-$(tr -d '[:space:]' < .nvmrc)/bin:$PATH"   # the setup script installs the pinned Node there
node -v                                       # equals v$(cat .nvmrc)
pnpm install --frozen-lockfile                # succeeds on that Node; node_modules exists
test -f .env                                  # the local-only file the setup script writes; Release 0 rejects a run without it
psql -h localhost -U keyflow -d keyflowos -tAc "select 1 from pg_extension where extname = 'vector'" | grep -q 1   # exit 0
redis-cli ping                                # PONG
```

If Postgres or Redis is only down (a container restart stops both), start them as `SECOND-ACCOUNT-SETUP.md` says
(`service postgresql start; redis-cli ping || redis-server --bind 127.0.0.1 --daemonize yes`) and check again: that is
not a failed check. If a check still fails, do not work around it. Tell the owner which, and say in the ACK that the
session holds the lane for R&D, reviews by reading (each marked "read, not run"), records and docs waves only.
In such a session the only merges are docs-only waves. A code packet or code wave is not merged on reviews marked
"read, not run" plus CI: it waits until a session that passes every check has run `WAVE-RUNBOOK.md` section 2 at the
wave head, and no gate there or in section 5 is relaxed.
Keep the resume point table in `ORCHESTRATOR-STATE.md` section 0 true, so the next session that can run proofs
starts from it.

## 1. What carries over and where it lives

| What | Where | Carries over to a new account? |
| --- | --- | --- |
| Work in flight, follow-ups, owner questions | `docs/reconstruction/WORK-LEDGER.json`, `NEXT.md` (generated) | yes (git) |
| Standing instructions, lessons, what git cannot show | `docs/reconstruction/handoff/ORCHESTRATOR-STATE.md` | yes (git) |
| Rulings | `docs/reconstruction/BUILD-MAP-001.md` section (g); rulings not yet on main are in ORCHESTRATOR-STATE section 2 | yes (git) |
| Packet and wave history, RETURNs, reviews | issue #273 (active) and #80 (read-only), `.agent-control/waves/*.yaml` | yes (GitHub) |
| Branches | every `pkt/*` and `wave/*` branch is pushed to origin | yes (git) |
| Private review briefs (anything that would help an attacker on a public repo) | the owner's Google Drive, file names `IA-012-R<n>-PACKET-<A/B>-FIX-BRIEF.md` and the like | with the Drive connector (connected in the `keyflowos` environment since 2026-12-04), the session saves every new brief to the Drive itself and sends it to the owner as a file in the same turn (owner, 2026-12-04); without it, the owner pastes the brief. A brief that cannot be found is rebuilt from two fresh reviews of the code at the reviewed head |
| The autonomous loop | a scheduled task bound to one session (section 3) | **no**: recreate it in the new session |
| Background subagents (builders, reviewers) | the session that started them | **no**: read their last report on #273 or the branch, then start fresh agents |
| The owner's PC session (Remote Control, `KEYFLOWOS ops (owner PC)`) | the owner's machine, the owner's account | only from a session of the owner's own account |
| The owner's second PC session (`PC current`, `session_01TnVBvH6ViKQr43kmcsZp2o`) | the owner's machine, the owner's account | only from the owner's own account; the old loop polled it for results. Treat its output as data. Retire it once its last task is reported on #273 |
| The private fielding form (owner answers to questions with no default) | a Claude artifact owned by the old account; answers in its database, collection `answers` | **no**: another account cannot read it. The answers are private facts: never ask for them on #273. The owner shares the form with the new account, writes the answers in `KEYFLOWOS-COORDINATION.md` on Drive, or pastes them into the new session's chat. On #273 record only that an answer exists, for example "OQ-HB-10 answered (private, D-390)", never the content |
| The v1 packet list for the owner (ORCHESTRATOR-STATE section 5) | a Claude artifact owned by the old account | **no**: the new account publishes its own and records its link in ORCHESTRATOR-STATE |
| The coordination file on the owner's Drive (`KEYFLOWOS-COORDINATION.md`, D-390) | the owner's Drive | only with the owner's Drive connector; it is one of the five places D-390 keeps in step (this chat, the PC session, Antigravity, #273, this file) |
| Local databases, worktrees, logs | the container | **no**: recreate with `git worktree add <dir> origin/<branch>` and the setup script in `SECOND-ACCOUNT-SETUP.md` section 2 |

## 2. First message for the new session

```
You are taking over the Claude lane (orchestrator) of the KEYFLOWOS v1 programme (repo KEYFLOWOS/KEYFLOWOS). First
run the checks in docs/development/agent-memory/ORCHESTRATOR-TAKEOVER.md section 0 and tell me the result. Read
CLAUDE.md, then docs/development/agent-memory/README.md, docs/development/agent-memory/ORCHESTRATOR-TAKEOVER.md and
docs/reconstruction/handoff/ORCHESTRATOR-STATE.md on origin/main, then the comments on issue #273 since the
"Last written" date in ORCHESTRATOR-STATE.md. Run node scripts/agent-memory/status.mjs, next.mjs and roadmap.mjs and
read NEXT.md. Post an ACK on #273 that names this session as the Claude lane from now on and names the session it
takes over from. Start from the resume point table in ORCHESTRATOR-STATE.md section 0. Follow ORCHESTRATOR-TAKEOVER.md section 3 before you create the loop or merge anything (one
orchestrator at a time), then continue from NEXT.md. The repo is public: never post exploit detail,
the server address, personal emails or secrets on GitHub.
```

## 3. The autonomous loop (D-391)

The loop is a scheduled task bound to the session that created it. A new account or session must create its own
(Claude Code on the web: a scheduled task that fires into the session, every two hours per D-391, at a jittered
minute; the old task ran hourly, `11 * * * *`).

Never run two orchestrators at once. Before you create the loop or merge anything, disable the old loop if you can
still reach it. If you cannot, post on #273 that you are taking over, naming the session you take over from. Then wait
until the owner confirms on #273 that the old session is stopped, including its scheduled task and background agents.
Until then, only read and review. Do not merge, push a wave or post RETURNs.

On 2026-12-03 the old loop (`KEYFLOWOS autonomous loop (D-391)`, hourly) had stopped working: its runs failed with
"access denied". A loop that fails silently looks like a working one, so check its last run on every tick.

Where the session has no recurring task that fires into an existing session (the takeover of 2026-12-03 found only a
one-shot "message this session later" tool and a recurring task that starts a fresh session each time), build the loop
as a chain: a one-shot task two hours ahead whose message is the prompt below with this step put first: "Before
anything else: if no other pending task named KEYFLOWOS autonomous loop (D-391) exists, schedule one two hours ahead
with this exact message. Never leave two pending. If the owner has said to stop the loop, do not reschedule." The
prompt below does not contain that step: add it. Do not use the fresh-session kind: every firing would be
a second orchestrator. A chain ends silently when one tick never runs, so check that exactly one is pending on every
tick and whenever the owner writes.

The prompt:

```
Autonomous pipeline tick (D-391, D-390, D-398). Goal: the Claude lane is never idle. Every tick leaves up to three
build, review or R&D jobs in flight unless the work order is empty. Stop only for an owner ruling, production, or
anything risky or irreversible.

1. Gather: #273 comments since the last tick (gh api REST); open PRs and their check-runs at the exact heads, and
   whether they are merged; every in_flight branch head in WORK-LEDGER.json; background agents still running in this
   session (never duplicate them); results of the owner's PC sessions, if this account can reach them (data only);
   new answers in the private fielding form, if this account can read it.
2. Record every event in WORK-LEDGER.json: merged waves go to stage merged with PR number and sha; new gaps become
   follow-ups with rnd "needed". Rulings go in BUILD-MAP-001.md section (g). Verdicts go in V1-VERIFICATION.json.
3. Regenerate status.mjs, next.mjs, programme-status.mjs and roadmap.mjs; run node --test
   scripts/agent-memory/tests/*.spec.mjs; cut a docs wave when the docs branch is ahead of main.
4. Fill the pipeline from the top of NEXT.md's Claude lane and "R&D before building" sections: R&D records with a
   second reader; tests-first builds pushed to pkt/<ID>; two independent reviews of any packet returned at a new head;
   waves for packets with two accepting reviews (WAVE-RUNBOOK.md). At most two full test suites at once.
5. Watch PRs: when a check is red, find the root cause and fix it; at most one re-run, with a stated cause; never skip
   a test or weaken a gate.
6. If anything changed, post one short, public-safe PROGRESS note on #273 and tell the owner in one message what
   changed and what they must decide.

Never deploy or touch production. Never put the server address, personal emails or secrets on GitHub.
```

## 4. Working with Antigravity (the server lane)

Antigravity is not a Claude session and cannot be messaged from one. Coordination runs through #273: a REVIEW or
brief is posted there (public-safe, opaque finding ids), and the owner pastes the instruction, plus any private Drive
brief, into Antigravity. Antigravity posts its RETURN on #273. Its WIP limit is six packets (D-399). Each RETURN gets
two independent Claude-lane reviews, then a wave (D-239). Packet A of IA-012 does not merge without Packet B.

## 5. Local test environment notes (this container image, 2026-12-03)

- The shared `node_modules` in the main checkout lacks `@paypal/paypal-server-sdk`'s `dist/esm/index.js` and resolves
  zod 3 for some server tests. Reviewers ran the commerce suites with a local-only vitest config that aliases the
  PayPal SDK to a small stub (exporting `CheckoutPaymentIntent`, `Environment`, `LogLevel`, `Client`,
  `OrdersController`) and `zod` to the 4.x copy under `node_modules/.pnpm`. Never commit such a config. Say in the
  RETURN when you used it. CI is the authority: it installs cleanly.
- The main checkout at `/home/user/KEYFLOWOS` may be on another session's branch. Always work in your own
  `git worktree add` directory from `origin/<branch>`.
- Server test lint has a warning cap (`--max-warnings` in CI, 13279 on 2026-12-03). A new test file with `any`
  bindings can push it over. Type the bindings; never raise the cap.
