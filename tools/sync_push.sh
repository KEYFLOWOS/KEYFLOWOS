#!/usr/bin/env bash
# Pull, rebuild derived files, check, push - retrying when Antigravity's lc-auto-sync bot or another worker races us.
# LC-D74 (push contention): the loop lives in tools/sync_push.py. Each round it restores derived files (constitution/*,
# state/*, config/WORKERS.json, config/DOSSIER-BOTTLENECK-LEDGER.json latestMeasured), drops your own unpushed
# regenerate-only commits and takes derived changes out of your other commits (instead of rebasing them), rebases,
# runs tools/prepush.sh with the cached fast path (only after a full PREPUSH_OK on the same tree of non-fast files),
# commits the regenerated files and pushes; a lost race backs off with jitter and goes again (KF_SYNC_ROUNDS, default
# 12). LC-D72d: a ledger conflict (two recorders) renumbers our unpushed ledger (tools/ledger_seq.py); a lease conflict
# or any other real conflict aborts the rebase and stops (nothing is left unmerged). Never force-push.
# Set KF_WORKER to your worker name.
set -e
cd "$(dirname "$0")/.."
exec python3 tools/sync_push.py sync
