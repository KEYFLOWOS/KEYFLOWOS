#!/usr/bin/env bash
# Pull, rebuild derived files, check, push - retrying when Antigravity's lc-auto-sync bot or another worker races us.
# Derived files (constitution/*, state/*, config/WORKERS.json) are never merged by hand: on conflict take upstream's copy
# and regenerate. LC-D72d: a ledger conflict (two recorders) renumbers our unpushed ledger (tools/ledger_seq.py); a lease
# conflict stops (leases change only through tools/lease.py). Never force-push. Set KF_WORKER to your worker name.
set -e
cd "$(dirname "$0")/.."
for n in 1 2 3 4 5; do
  if ! git pull -q --rebase origin atlas-coordination; then
    while git status | grep -q "rebase in progress"; do
      ledger_race=""
      for f in $(git diff --name-only --diff-filter=U); do
        case $f in constitution/*|state/*|config/WORKERS.json) git checkout HEAD -- "$f"; git add "$f";;
          ledgers/*) ledger_race=1;;   # LC-D72d: another recorder pushed first; renumber ours below
          leases/*) echo "SYNC_PUSH_LEASE_CONFLICT $f: another worker changed this lease; re-read it with tools/lease.py show"; exit 1;;
          *) echo "SYNC_PUSH_REAL_CONFLICT $f"; exit 1;; esac
      done
      if [ -n "$ledger_race" ]; then
        if ! python3 tools/ledger_seq.py resolve-rebase; then
          git rebase --abort; echo "SYNC_PUSH_RECORD_RACE: lost a recording race; your commit is kept locally, re-record on the new head"; exit 1
        fi
      fi
      # Never skip a commit that still carries changes: --skip would drop code with the derived files.
      if ! GIT_EDITOR=true git rebase --continue >/dev/null 2>&1; then
        if git diff --cached --quiet && [ -z "$(git diff --name-only --diff-filter=U)" ]; then git rebase --skip >/dev/null 2>&1
        else echo "SYNC_PUSH_REBASE_STUCK: resolve by hand"; exit 1; fi
      fi
    done
  fi
  tools/prepush.sh
  git add -A constitution state config/WORKERS.json
  git diff --cached --quiet || git commit -q -m "Regenerate derived constitution files

Atlas-Worker: ${KF_WORKER:-unknown}
Co-Authored-By: Claude <noreply@anthropic.com>"
  if git -c push.negotiate=true push -q origin atlas-coordination 2>/dev/null; then echo "SYNC_PUSH_OK $(git rev-parse --short HEAD)"; exit 0; fi
  sleep 3
done
echo SYNC_PUSH_GAVE_UP; exit 1
