#!/usr/bin/env bash
# Pre-push: rebuild the derived constitution files (as lc-auto-sync.yml does) and run every atlas-check.yml gate locally.
# A decision change alters chapter C02, which RULES-LEDGER, ONTOLOGY and MECHANISM-MAP hash: skip a build and CI fails.
# LC-D74: the test files run in parallel (at most nproc; KF_PREPUSH_JOBS to lower it). With KF_PREPUSH_CACHE=1
# (tools/sync_push.sh sets it) and a full run that already passed on the same tree of non-fast files (tools/sync_push.py
# cache_key: everything except derived files, leases/, wip/ and other workers' registry entries), only the fast checks
# run: the regeneration, every tools/ check (which replays every ledger and record) and the tests that read live branch
# state. Any change to tools/, tests/, ledgers/, scope/, decisions/, reviews/ or other non-fast files is a new key and
# a full run. Run by hand (no KF_PREPUSH_CACHE) it is always the full run.
set -e
cd "$(dirname "$0")/.."
# The derived files hash each other, so rebuild until nothing changes (at most 4 passes).
for pass in 1 2 3 4; do
  before=$(cat constitution/*.json constitution/*.jsonl constitution/chapters/*.md state/*.json config/DOSSIER-BOTTLENECK-LEDGER.json config/WORKERS.json 2>/dev/null | sha256sum)
  python3 tools/lc_sync.py sync >/dev/null
  python3 tools/clause_extractor.py build >/dev/null
  python3 tools/ontology.py build >/dev/null
  python3 tools/mechanism_map.py build >/dev/null
  python3 tools/atlas_state.py >/dev/null
  python3 tools/worker.py build >/dev/null                          # LC-D72a: config/WORKERS.json from config/workers/
  python3 tools/work_queue.py build >/dev/null                      # LC-D72b: state/WORK-QUEUE.json
  python3 tools/independence_audit.py build >/dev/null              # LC-D74: state/D74-INDEPENDENCE-AUDIT.json
  python3 tools/bottleneck_engine.py --update-measured >/dev/null   # LC-D71b: ledger latestMeasured from branch evidence
  python3 tools/atlas_progress.py >/dev/null                        # LC-D71a: state/PROGRESS.json/.md
  python3 tools/bottleneck_engine.py >/dev/null                     # LC-D71b: state/BOTTLENECKS.json/.md
  [ "$before" = "$(cat constitution/*.json constitution/*.jsonl constitution/chapters/*.md state/*.json config/DOSSIER-BOTTLENECK-LEDGER.json config/WORKERS.json 2>/dev/null | sha256sum)" ] && break
done
# LC-D72 r2: own registry entry only - every unpushed commit touching config/workers/<N>.json is signed by N.
if git rev-parse -q --verify origin/atlas-coordination >/dev/null; then
  if ! out=$(python3 tools/worker.py --check --check-diff origin/atlas-coordination 2>&1); then echo "PREPUSH_FAIL tools/worker.py --check-diff origin/atlas-coordination"; echo "$out" | tail -5; exit 1; fi
  # LC-D74 r3: a review file already on origin is never rewritten or removed (pinned or not)
  if ! out=$(python3 tools/review_history.py --check --check-diff origin/atlas-coordination 2>&1); then echo "PREPUSH_FAIL tools/review_history.py --check-diff origin/atlas-coordination"; echo "$out" | tail -5; exit 1; fi
fi
key=$(python3 tools/sync_push.py cache-key)
fast=""
if [ "${KF_PREPUSH_CACHE:-0}" = "1" ] && python3 tools/sync_push.py cache-match; then fast=1; fi
# Every tools/ check, in order, stopping at the first failure (seconds each).
for c in "tools/atlas_state.py --check" "tools/check_review.py" "evals/run_evals.py --split dev" "tools/check_orchestration.py" \
         "tools/absorption.py" "tools/lc_sync.py --check --deltas-only" "tools/ontology.py --check" \
         "tools/mechanism_map.py --check" "tools/lc_sync.py --check" "tools/clause_extractor.py --check" \
         "tools/enforcement_audit.py --check" "tools/lane_check.py --check" "tools/lean_queue.py --check" "tools/onet_notask.py --check" "tools/allother_alias_check.py --recorded" "tools/atlas_progress.py --check" "tools/bottleneck_engine.py --check" "tools/bottleneck_engine.py --verify-ledger" "tools/worker.py --check" "tools/lease.py --check" "tools/ingest.py --check" "tools/review_history.py --check" "tools/work_queue.py --check" "tools/independence_audit.py --check" "tools/ledger_seq.py --check" "tools/orphan_check.py --check" "tools/mutation_check.py --check" "tools/switchboard.py --check-config"; do
  # PYTHONPATH=.: tests/test_atlas_controls.py imports `from tools import ...` (CI sets the same; harmless for the rest)
  if ! out=$(PYTHONPATH=. python3 $c 2>&1); then echo "PREPUSH_FAIL $c"; echo "$out" | tail -5; exit 1; fi
done
jobs=${KF_PREPUSH_JOBS:-$(nproc 2>/dev/null || echo 1)}
if [ -n "$fast" ]; then
  # The tests that read live branch state (leases, wip, the registry) run in the fast path too.
  python3 tools/sync_push.py run-parallel -j "$jobs" -- "tests/test_lc_d71.py" "tests/test_lc_d72.py" "tests/test_lc_d74.py"
  echo "PREPUSH_OK (fast path: a full prepush already passed on this tree of non-fast files; key ${key:0:12})"
  exit 0
fi
# Every test file (each works in its own tempfile sandbox, so they are independent), slowest first, at most $jobs at once.
python3 tools/sync_push.py run-parallel -j "$jobs" -- "tests/test_orchestration.py" "tests/test_lc_d68_depth.py" "tests/test_lc_d66.py" \
  "tests/test_lc_d69.py" "tests/test_lc_d69_depth.py" "tests/test_lc_d71.py" "tests/test_lc_d74.py" "tests/test_lc_d72.py" \
  "tests/test_lc_sync.py" "tests/test_ontology.py" "tests/test_lc_d58.py" "tests/test_lc_d60.py" "tests/test_lc_d61.py" "tests/test_lc_d62.py" \
  "tests/test_lc_d66b.py" "tests/test_lc_d68.py" "tests/test_atlas_controls.py" "tests/test_switchboard.py" "tests/test_lc_d75.py"
# The tree did not change while the checks ran: remember it for tools/sync_push.sh (tools/sync_push.py cache-save).
if [ "$key" = "$(python3 tools/sync_push.py cache-key)" ]; then python3 tools/sync_push.py cache-save "$key"; fi
echo PREPUSH_OK
