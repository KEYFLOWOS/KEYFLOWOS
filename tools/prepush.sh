#!/usr/bin/env bash
# Pre-push: rebuild the derived constitution files (as lc-auto-sync.yml does) and run every atlas-check.yml gate locally.
# A decision change alters chapter C02, which RULES-LEDGER, ONTOLOGY and MECHANISM-MAP hash: skip a build and CI fails.
# LC-D76 (throughput): the tools/ checks and the test files run in parallel (at most nproc; KF_PREPUSH_JOBS to lower
# it). The regeneration and every tools/ check (which replays every ledger and record) always run.
# LC-D76 r4 whole-run fast path (tools/sync_push.py run-tests, cache_key): with KF_PREPUSH_CACHE=1 (tools/sync_push.sh
# sets it) the test files are skipped only when a FULL run of all of them already passed, within KF_PREPUSH_FAST_TTL
# seconds (1800), on exactly the same key = sha256 of every file in the working tree (tracked, untracked, ignored;
# derived files included, taken after the regeneration), HEAD and every ref (atlas-coordination,
# origin/atlas-coordination, atlas-leases, origin/*), the index, the git config, and the environment. Any difference is
# a full run of every test file; there is no partial skipping (the per-test cache of r1-r3 is removed). Content = sha256
# of the bytes, never a timestamp or git's stat cache. Failures are never recorded. Run by hand (no KF_PREPUSH_CACHE)
# every test file runs.
set -e
cd "$(dirname "$0")/.."
# The derived files hash each other, so rebuild until nothing changes (at most 4 passes).
for pass in 1 2 3 4; do
  before=$(cat constitution/*.json constitution/*.jsonl constitution/chapters/*.md state/*.json config/DOSSIER-BOTTLENECK-LEDGER.json config/WORKERS.json 2>/dev/null | sha256sum)
  # LC-D76: a failing build step prints its own output (it used to exit 1 silently: workers' SYSTEM_ISSUES)
  for b in "tools/lc_sync.py sync" "tools/clause_extractor.py build" "tools/ontology.py build" "tools/mechanism_map.py build" \
           "tools/atlas_state.py" \
           "tools/worker.py build" `# LC-D72a: config/WORKERS.json from config/workers/` \
           "tools/work_queue.py build" `# LC-D72b: state/WORK-QUEUE.json` \
           "tools/independence_audit.py build" `# LC-D74: state/D74-INDEPENDENCE-AUDIT.json` \
           "tools/bottleneck_engine.py --update-measured" `# LC-D71b: ledger latestMeasured from branch evidence` \
           "tools/atlas_progress.py" `# LC-D71a: state/PROGRESS.json/.md` \
           "tools/bottleneck_engine.py"; do  # LC-D71b: state/BOTTLENECKS.json/.md
    if ! out=$(python3 $b 2>&1); then echo "PREPUSH_FAIL $b (regenerate)"; echo "$out" | tail -8; exit 1; fi
  done
  [ "$before" = "$(cat constitution/*.json constitution/*.jsonl constitution/chapters/*.md state/*.json config/DOSSIER-BOTTLENECK-LEDGER.json config/WORKERS.json 2>/dev/null | sha256sum)" ] && break
done
# LC-D72 r2: own registry entry only - every unpushed commit touching config/workers/<N>.json is signed by N.
if git rev-parse -q --verify origin/atlas-coordination >/dev/null; then
  if ! out=$(python3 tools/worker.py --check --check-diff origin/atlas-coordination 2>&1); then echo "PREPUSH_FAIL tools/worker.py --check-diff origin/atlas-coordination"; echo "$out" | tail -5; exit 1; fi
  # LC-D74 r3: a review file already on origin is never rewritten or removed (pinned or not)
  if ! out=$(python3 tools/review_history.py --check --check-diff origin/atlas-coordination 2>&1); then echo "PREPUSH_FAIL tools/review_history.py --check-diff origin/atlas-coordination"; echo "$out" | tail -5; exit 1; fi
  # LC-D76a: leases live on refs/heads/atlas-leases (tools/lease.py); no unpushed commit adds or changes leases/ here
  if ! out=$(python3 tools/lease.py --check-diff origin/atlas-coordination 2>&1); then echo "PREPUSH_FAIL tools/lease.py --check-diff origin/atlas-coordination"; echo "$out" | tail -5; exit 1; fi
fi
jobs=${KF_PREPUSH_JOBS:-$(nproc 2>/dev/null || echo 1)}
# Every tools/ check (each independent and read-only), at most $jobs at once; any failure stops prepush.
python3 tools/sync_push.py run-parallel -j "$jobs" -- "tools/atlas_state.py --check" "tools/check_review.py" "evals/run_evals.py --split dev" \
  "tools/check_orchestration.py" "tools/absorption.py" "tools/lc_sync.py --check --deltas-only" "tools/ontology.py --check" \
  "tools/mechanism_map.py --check" "tools/lc_sync.py --check" "tools/clause_extractor.py --check" "tools/enforcement_audit.py --check" \
  "tools/lane_check.py --check" "tools/lean_queue.py --check" "tools/onet_notask.py --check" "tools/allother_alias_check.py --recorded" \
  "tools/atlas_progress.py --check" "tools/bottleneck_engine.py --check" "tools/bottleneck_engine.py --verify-ledger" "tools/worker.py --check" \
  "tools/lease.py --check" "tools/ingest.py --check" "tools/review_history.py --check" "tools/work_queue.py --check" \
  "tools/independence_audit.py --check" "tools/ledger_seq.py --check" "tools/orphan_check.py --check" "tools/mutation_check.py --check" \
  "tools/switchboard.py --check-config"
# Every test file (each works in its own tempfile sandbox, so they are independent), slowest first.
out=$(python3 tools/sync_push.py run-tests -j "$jobs" -- "tests/test_lc_d75.py" "tests/test_orchestration.py" "tests/test_lc_d74.py" \
  "tests/test_lc_d66.py" "tests/test_lc_d68_depth.py" "tests/test_lc_d69.py" "tests/test_lc_d71.py" "tests/test_lc_d69_depth.py" \
  "tests/test_perf_d76.py" "tests/test_lc_d76.py" "tests/test_lc_d72.py" "tests/test_lc_sync.py" "tests/test_lc_d68.py" "tests/test_switchboard.py" \
  "tests/test_lc_d66b.py" "tests/test_ontology.py" "tests/test_atlas_controls.py" "tests/test_lc_d61.py" "tests/test_lc_d62.py" \
  "tests/test_lc_d58.py" "tests/test_lc_d60.py") || { echo "$out" | grep -v '^TEST_\(OK\|CACHED\) ' ; exit 1; }
echo "$out" | grep '^\(TESTS_OK\|FAST_PATH_NOT_SAVED\)'
if echo "$out" | grep -q '^TEST_CACHED '; then
  echo "PREPUSH_OK (fast path: all $(echo "$out" | grep -c '^TEST_CACHED ') test files skipped; a full run passed on the same checkout, refs and environment)"
else
  echo PREPUSH_OK
fi
