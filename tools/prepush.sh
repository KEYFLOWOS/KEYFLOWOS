#!/usr/bin/env bash
# Pre-push: rebuild the derived constitution files (as lc-auto-sync.yml does) and run every atlas-check.yml gate locally.
# A decision change alters chapter C02, which RULES-LEDGER, ONTOLOGY and MECHANISM-MAP hash: skip a build and CI fails.
set -e
cd "$(dirname "$0")/.."
# The derived files hash each other, so rebuild until nothing changes (at most 4 passes).
for pass in 1 2 3 4; do
  before=$(cat constitution/*.json constitution/*.jsonl state/*.json config/DOSSIER-BOTTLENECK-LEDGER.json config/WORKERS.json 2>/dev/null | sha256sum)
  python3 tools/lc_sync.py sync >/dev/null
  python3 tools/clause_extractor.py build >/dev/null
  python3 tools/ontology.py build >/dev/null
  python3 tools/mechanism_map.py build >/dev/null
  python3 tools/atlas_state.py >/dev/null
  python3 tools/worker.py build >/dev/null                          # LC-D72a: config/WORKERS.json from config/workers/
  python3 tools/work_queue.py build >/dev/null                      # LC-D72b: state/WORK-QUEUE.json
  python3 tools/bottleneck_engine.py --update-measured >/dev/null   # LC-D71b: ledger latestMeasured from branch evidence
  python3 tools/atlas_progress.py >/dev/null                        # LC-D71a: state/PROGRESS.json/.md
  python3 tools/bottleneck_engine.py >/dev/null                     # LC-D71b: state/BOTTLENECKS.json/.md
  [ "$before" = "$(cat constitution/*.json constitution/*.jsonl state/*.json config/DOSSIER-BOTTLENECK-LEDGER.json config/WORKERS.json 2>/dev/null | sha256sum)" ] && break
done
# LC-D72 r2: own registry entry only - every unpushed commit touching config/workers/<N>.json is signed by N.
if git rev-parse -q --verify origin/atlas-coordination >/dev/null; then
  if ! out=$(python3 tools/worker.py --check --check-diff origin/atlas-coordination 2>&1); then echo "PREPUSH_FAIL tools/worker.py --check-diff origin/atlas-coordination"; echo "$out" | tail -5; exit 1; fi
fi
for c in "tools/atlas_state.py --check" "tools/check_review.py" "evals/run_evals.py --split dev" "tools/check_orchestration.py" "tests/test_orchestration.py" \
         "tools/absorption.py" "tools/lc_sync.py --check --deltas-only" "tests/test_lc_sync.py" "tools/ontology.py --check" \
         "tests/test_ontology.py" "tools/mechanism_map.py --check" "tools/lc_sync.py --check" "tools/clause_extractor.py --check" \
         "tools/enforcement_audit.py --check" "tools/lane_check.py --check" "tests/test_lc_d58.py" "tools/lean_queue.py --check" "tests/test_lc_d60.py" "tests/test_lc_d61.py" "tests/test_lc_d62.py" "tools/onet_notask.py --check" "tools/allother_alias_check.py --recorded" "tests/test_lc_d66.py" "tests/test_lc_d66b.py" "tests/test_lc_d68.py" "tests/test_lc_d68_depth.py" "tests/test_lc_d69.py" "tests/test_lc_d69_depth.py" "tools/atlas_progress.py --check" "tools/bottleneck_engine.py --check" "tools/bottleneck_engine.py --verify-ledger" "tests/test_lc_d71.py" "tools/worker.py --check" "tools/lease.py --check" "tools/ingest.py --check" "tools/work_queue.py --check" "tools/ledger_seq.py --check" "tests/test_lc_d72.py" "tools/orphan_check.py --check" "tests/test_atlas_controls.py" "tools/mutation_check.py --check" "tools/switchboard.py --check-config" "tests/test_switchboard.py"; do
  # PYTHONPATH=.: tests/test_atlas_controls.py imports `from tools import ...` (CI sets the same; harmless for the rest)
  if ! out=$(PYTHONPATH=. python3 $c 2>&1); then echo "PREPUSH_FAIL $c"; echo "$out" | tail -5; exit 1; fi
done
echo PREPUSH_OK
