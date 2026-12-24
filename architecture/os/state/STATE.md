---
kind: state
writers: [truth-cycle]           # §Runtime rows: audit-cycle
derived: 2026-12-24
baseline: architecture/VERIFIED_STATE_2026-08-11.md
---

# Living state

Rows are machine-re-derived; never copy a value into this file — run its
command. If a value here disagrees with a snapshot, this file wins for "now"
and the snapshot wins for "why". A blank Value means "not yet re-derived on
this date", which is an honest state; a copied value would be a lie with a
timestamp.

## Shape

| Measure | Value | Prev (2026-09-12) | Command |
|---|---:|---:|---|
| Prisma models | 448 | 441 | `grep -c '^model ' packages/db/prisma/schema.prisma` |
| Server modules | 111 | 110 | `ls apps/server/src/modules \| wc -l` |
| `@Injectable` services | 774 | 724 | `grep -rl '@Injectable()' apps/server/src --include=*.ts \| grep -v spec \| wc -l` |
| KEY tools | 300 | 286 | `node scripts/os/count-flow-tools.mjs` |
| Web pages | 255 | 251 | `find apps/web/src/app -name page.tsx \| wc -l` |
| Migrations | 54 | 21 | `find packages/db/prisma/migrations -name migration.sql \| wc -l` |
| Spec/test files (server) | 1296 | 428 | `find apps/server/src apps/server/test -name '*.spec.ts' -o -name '*.test.ts' \| wc -l` |
| Server tests passing | — (re-derived per CI shard run) | **3,658 in 373 files, 0 skipped** | `cd apps/server && pnpm test:unit` |
| Web tests passing | — (re-derived per CI shard run) | **210 in 22 files** | `cd apps/web && npx vitest run` |
| Tests in `packages/*` | — (re-derived per CI run) | **12 in 2 files** | `pnpm --filter @keyflow/db --filter @keyflow/api test:unit` |
| Routes mapped at boot | — | — | `docker logs keyflowos-api-1 \| grep -c 'Mapped {'` (runtime only) |
| `@Cron` jobs | 36 | 28 | `grep -r '@Cron(' apps/server/src \| wc -l` |
| `setInterval` schedulers | 41 | 36 | `grep -r 'setInterval(' apps/server/src \| wc -l` |

## Tenant isolation partition

**Stale by design, one row only:** `never_scope` below stays frozen at its
2026-08-30 value (a `fixed`-direction ledger) pending human review in issue #71
— `node scripts/os/ledger-sizes.mjs` on `origin/main@bb22edf05` reports
`BUSINESS_ID_MODELS=346`, `ACKNOWLEDGED_UNSCOPED=0`, `NEVER_SCOPE=10`.

| Set | Value | Prev | Command |
|---|---:|---:|---|
| Scoped (`BUSINESS_ID_MODELS`) | 346 | 326 | `node scripts/os/ledger-sizes.mjs` → `tenant.business_id_models` |
| Acknowledged unscoped (debt) | 0 | 13 | → `tenant.acknowledged_unscoped` |
| Never scope (deliberate) | **3** (frozen — actual 10, still open in #71) | 3 | → `tenant.never_scope` |

## Ledger cardinalities (monotonicity — see OS.md §Defense in depth)

All rows derive from one command: `node scripts/os/ledger-sizes.mjs` (114 total
tracked ledgers; key structural & security ratchets surfaced below, enforced
automatically by `scripts/os/os-heartbeat.mjs` and `.github/workflows/os-heartbeat.yml`).
`shrink` may only fall, `grow` may only rise, `fixed` may not move without a
human decision.

| Ledger | Gate/source file | Direction | Value | Prev |
|---|---|---|---:|---:|
| tenant.acknowledged_unscoped | apps/server/src/core/prisma/tenant-model-list.spec.ts | shrink | 0 | 13 |
| tenant.never_scope | apps/server/src/core/prisma/tenant-model-list.spec.ts | fixed | **3 (frozen — actual 10, #71 open)** | 3 |
| tenant.business_id_models | packages/db/src/client.ts | grow | 346 | 326 |
| events.known_dead | apps/server/src/core/event-bus/event-wiring.spec.ts | shrink | 0 | 10 |
| providers.unreachable | apps/server/src/core/config/unreachable-provider.spec.ts | shrink | 5 | 8 |
| billing.unpriced | apps/server/src/modules/subscriptions/plans.ts | shrink | 41 | 43 |
| billing.unenforced_limits | apps/server/src/modules/subscriptions/plan-limit-enforcement.spec.ts | shrink | 0 | 19 |
| auth.public_handlers | apps/server/src/core/auth/public-surface.spec.ts | shrink | 117 | 219 |
| auth.public_controllers | apps/server/src/core/auth/public-surface.spec.ts | shrink | 41 | 53 |
| web.known_fabricated | apps/web/src/lib/__tests__/no-fabricated-screens.spec.ts | shrink | 0 | 0 |
| trpc.unchecked | apps/server/src/trpc.module.spec.ts | shrink | 0 | 0 |
| ai.handler_coverage_floor_pct | apps/server/src/modules/ai/handler-coverage-ratchet.spec.ts | grow | 86 | 39 |
| docs.debt | architecture/os/state/DOC_DEBT.md | shrink | 2 | 2 |
| routes.parity_absent | architecture/os/state/ROUTE_PARITY.md | shrink | 6 | 6 |
| constitution.enforced_in_code | packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json | grow | 348 | 344 |
| arch.scc_max_size | scripts/ci/module-dag-baseline.json | shrink | 48 | 58 |
| arch.bidirectional_pairs | scripts/ci/module-dag-baseline.json | shrink | 37 | 48 |
| hygiene.server_bare_catches | scripts/ci/bare-catch-ratchet.spec.mjs | shrink | 405 | 405 |
| hygiene.web_bare_catches | scripts/ci/bare-catch-ratchet.spec.mjs | shrink | 660 | 660 |
| hygiene.legacy_god_files | scripts/ci/god-file-ratchet.spec.mjs | shrink | 15 | 15 |

2026-12-24 Living OS Heartbeat resurrection (`origin/main@bb22edf05`):
- `auth.public_handlers` dropped from `219 → 117` (-102 handlers), fully resolving issue #72.
- `tenant.acknowledged_unscoped` (`13 → 0`), `events.known_dead` (`10 → 0`), and `billing.unenforced_limits` (`19 → 0`) all reached `0`.
- `tenant.never_scope` remains explicitly frozen at `3` (`actual 10`) pending owner decision on issue #71.
- Freshness & monotonic regression checks are now enforced in CI by `scripts/os/os-heartbeat.mjs` (`.github/workflows/os-heartbeat.yml`).

## Generated artifacts freshness

| Artifact | Generator | Last generated |
|---|---|---|
| architecture/{module,route,event,capability,data-ownership}-registry.yaml | `node scripts/architecture/generate-registries.js` | 2026-09-12 (no real drift — only `generated:` date changed on all five files; `git diff` confirms zero non-date-line changes) |
| docs/architecture/capability-map/* + apps/server/src/modules/ai/capability-map/capability-map.seed.ts | `node docs/architecture/capability-map/generate.js` | 2026-09-12 (byte-identical output to 2026-09-11 — no drift; 286 flowTools, 207 cortexCapabilities, 12 domains, 32 targets (15 active/17 planned) unchanged) |
| architecture/inventory.json | `python3 .agents/skills/codebase-architect/scripts/inventory.py > architecture/inventory.json` | 2026-09-12 (small, fully-attributable delta: total_files 4323→4328 (+5), total_lines 1,043,270→1,043,769 (+499) — the real accumulated diff since the last truth commit `d91b935b` is exactly 5 new journal files: `2026-09-11-audit-13.md` (125), `2026-09-11-audit-19.md` (77), `2026-09-11-truth.md` (119, the prior cycle's own journal, written after that cycle's registry regeneration), `2026-09-12-audit-01.md` (94), `2026-09-12-audit-07.md` (84) = 499 lines / 5 files, verified line-by-line against `d91b935b`'s committed inventory.json; the `.claude/coordination/sessions/<uuid>.json` rename is a net-zero swap (one session file for another, same shape); STATE.md's own recorded size moved 9289→9800 bytes reflecting audit-cycle §Runtime writes since `d91b935b`, expected under the write matrix; no unexplained movement) |
| architecture/dependencies.json | `python3 .agents/skills/codebase-architect/scripts/dependency_scan.py > architecture/dependencies.json` | 2026-09-12 (byte-identical to the committed 2026-09-11 file — no drift from this run) |

## Runtime (written by audit cycle only)

| Check | Last result | At | Command |
|---|---|---|---|
| /healthz.commit == origin/main HEAD | `warn` `commit-drift`, **still open on issue [#73](https://github.com/SaCH-PRO/KEYFLOWOS/issues/73)** — most recent completed `deploy-drift.yml` run is still 34578300288 (2026-09-11T08:15:36Z, `failure`; ~22h46m old, within the 26h staleness window so still authoritative; no newer run has fired, it's a daily workflow) — prod=`2c3da5d4569e` is still 44 commits / ~8 days behind main (oldest missing commit 2026-09-03T06:32:39Z), over the 7-day `DRIFT_DAYS` threshold. 4th consecutive audit run reading this unresolved condition (1st 13:02Z, 2nd 19:02Z on 2026-09-11 — escalated to #73 at the 2nd, 3rd 01:02Z on 2026-09-12); this run just confirms #73 is still open and accurate, no new issue. Open issue #69 remains a distinct, already-resolved earlier episode. Direct egress still blocked (403/connect_rejected on CONNECT keyflowos.com:443; 78th consecutive audit) | 2026-09-12T07:02Z | `gh run list --repo SaCH-PRO/KEYFLOWOS --workflow deploy-drift.yml --limit 3 --json conclusion,status,createdAt` |
| /readyz | `info` `prod.health.via-ci` — most recent completed uptime-monitor run (34679597303) succeeded at 2026-09-12T07:00:35Z, ~1-2 min old — well within the 30-min freshness window, cadence back to normal (5-13 min gaps in the runs immediately before it). Prod healthy, confirmed indirectly. Previous cycle's `uptime-monitor.stale` warn (issue #70) does NOT recur this cycle | 2026-09-12T07:02Z | `gh run list --repo SaCH-PRO/KEYFLOWOS --workflow uptime-monitor.yml --limit 5 --json conclusion,status,createdAt,databaseId` |
| /healthz/events queue depth | unavailable — CI fallback exposes no queue metrics; direct egress still blocked | 2026-09-12T07:02Z | `curl -s $PROD/api/healthz/events` |
| route-parity oracle (6 ledgered paths) | skipped — CI-fallback path has no route-parity substitute (oracle needs direct egress); not filed as blind this run, per playbook | 2026-09-12T07:02Z | `node scripts/os/probe-routes.mjs --base $PROD/api --routes <ledger-paths>` |
