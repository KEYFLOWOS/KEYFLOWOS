#!/usr/bin/env bash
# Pull, rebuild derived files, check, push - retrying when Antigravity's lc-auto-sync bot races us. Derived files
# (constitution/*, state/*) are never merged by hand: on conflict take upstream's copy and regenerate.
set -e
cd "$(dirname "$0")/.."
for n in 1 2 3 4 5; do
  if ! git pull -q --rebase origin atlas-coordination; then
    while git status | grep -q "rebase in progress"; do
      for f in $(git diff --name-only --diff-filter=U); do
        case $f in constitution/*|state/*) git checkout "$(git rev-parse REBASE_HEAD 2>/dev/null >/dev/null; git rev-parse HEAD)" -- "$f"; git add "$f";;
          *) echo "SYNC_PUSH_REAL_CONFLICT $f"; exit 1;; esac
      done
      GIT_EDITOR=true git rebase --continue >/dev/null 2>&1 || git rebase --skip >/dev/null 2>&1 || true
    done
  fi
  tools/prepush.sh
  git add -A constitution state
  git diff --cached --quiet || git commit -q -m "Regenerate derived constitution files

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017o9EBhgSujo8htk3tDp9Gr"
  if git -c push.negotiate=true push -q origin atlas-coordination 2>/dev/null; then echo "SYNC_PUSH_OK $(git rev-parse --short HEAD)"; exit 0; fi
  sleep 3
done
echo SYNC_PUSH_GAVE_UP; exit 1
