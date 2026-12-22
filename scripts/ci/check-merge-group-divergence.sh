#!/usr/bin/env bash
#
# check-merge-group-divergence.sh
#
# Enforces Rule 5 (branch divergence thresholds) on GitHub Merge Queue
# (`merge_group`) runs.
#
# GitHub's merge queue builds a temporary head commit (`HEAD_SHA`) on top of
# the target branch (`BASE_SHA`), merging one or more queued PRs (up to
# `max_entries_to_merge`). Checking each queued PR's head parent against
# `BASE_SHA` enforces the exact Rule 5 thresholds per PR without falsely
# penalizing a valid multi-PR batch for the sum of unrelated PRs' files.
# For linear (non-merge) commits on the first-parent path, the contiguous
# span is checked cumulatively against its base.
#
# Environment variables:
#   BASE_SHA                    Required. merge_group.base_sha commit SHA.
#   HEAD_SHA                    Required. merge_group.head_sha commit SHA.
#   MAX_COMMITS                 Optional. Default: 25.
#   MAX_FILES                   Optional. Default: 50.
#   MAX_LINES                   Optional. Default: 0 (disabled).
#   CHECK_BRANCH_DIVERGENCE_BIN Optional. Path to scripts/check-branch-divergence.sh.
#   JSON_OUT                    Optional. Output JSON path (default: divergence.json).
#   REPORT_OUT                  Optional. Output text report path (default: divergence-report.txt).
#
# Exit codes:
#   0  Every queued entry is within thresholds.
#   1  One or more queued entries exceeded thresholds.
#   2  Invalid inputs, missing/unusable commits, or empty merge_group range.

set -euo pipefail

BASE_SHA="${BASE_SHA:-}"
HEAD_SHA="${HEAD_SHA:-}"
MAX_COMMITS="${MAX_COMMITS:-25}"
MAX_FILES="${MAX_FILES:-50}"
MAX_LINES="${MAX_LINES:-0}"
DIV_BIN="${CHECK_BRANCH_DIVERGENCE_BIN:-scripts/check-branch-divergence.sh}"
JSON_OUT="${JSON_OUT:-divergence.json}"
REPORT_OUT="${REPORT_OUT:-divergence-report.txt}"

ZERO_SHA="0000000000000000000000000000000000000000"

fail_input() {
  echo "::error title=Invalid merge_group divergence range::$1" >&2
  exit 2
}

if [[ -z "$BASE_SHA" ]] || [[ -z "$HEAD_SHA" ]]; then
  fail_input "BASE_SHA and HEAD_SHA are required for merge_group divergence checks."
fi
if [[ "$BASE_SHA" == "$ZERO_SHA" ]] || [[ "$HEAD_SHA" == "$ZERO_SHA" ]]; then
  fail_input "All-zero SHA is not permitted for merge_group divergence checks."
fi
if [[ ! "$MAX_COMMITS" =~ ^(0|[1-9][0-9]*)$ ]] || [[ ! "$MAX_FILES" =~ ^(0|[1-9][0-9]*)$ ]] || [[ ! "$MAX_LINES" =~ ^(0|[1-9][0-9]*)$ ]]; then
  fail_input "Thresholds must be non-negative decimal integers without leading zeros (got commits=$MAX_COMMITS files=$MAX_FILES lines=$MAX_LINES)."
fi
if [[ ! -f "$DIV_BIN" ]]; then
  fail_input "Divergence script not found: $DIV_BIN"
fi

if ! git rev-parse --verify --quiet "${BASE_SHA}^{commit}" >/dev/null; then
  fail_input "BASE_SHA '$BASE_SHA' is not a valid commit in this checkout."
fi
if ! git rev-parse --verify --quiet "${HEAD_SHA}^{commit}" >/dev/null; then
  fail_input "HEAD_SHA '$HEAD_SHA' is not a valid commit in this checkout."
fi

BASE_RESOLVED="$(git rev-parse "${BASE_SHA}^{commit}")"
HEAD_RESOLVED="$(git rev-parse "${HEAD_SHA}^{commit}")"

if [[ "$BASE_RESOLVED" == "$HEAD_RESOLVED" ]]; then
  fail_input "Empty merge_group range: BASE_SHA and HEAD_SHA resolve to the same commit ($BASE_RESOLVED)."
fi
if ! git merge-base --is-ancestor "$BASE_RESOLVED" "$HEAD_RESOLVED"; then
  fail_input "BASE_SHA ($BASE_RESOLVED) is not an ancestor of HEAD_SHA ($HEAD_RESOLVED)."
fi

mapfile -t FIRST_PARENTS < <(git rev-list --first-parent --reverse "${BASE_RESOLVED}..${HEAD_RESOLVED}")
if [[ "${#FIRST_PARENTS[@]}" -eq 0 ]]; then
  fail_input "No first-parent commits found in ${BASE_RESOLVED}..${HEAD_RESOLVED}."
fi

: > "$REPORT_OUT"
ENTRIES_JSON=()
OVERALL_STATUS=0

check_pair() {
  local label="$1"
  local ref_a="$2"
  local ref_b="$3"

  local json_out=""
  local text_out=""
  local rc=0

  set +e
  json_out="$(bash "$DIV_BIN" "$ref_a" "$ref_b" \
    --max-commits "$MAX_COMMITS" \
    --max-files "$MAX_FILES" \
    --max-lines "$MAX_LINES" \
    --json)"
  rc=$?
  text_out="$(bash "$DIV_BIN" "$ref_a" "$ref_b" \
    --max-commits "$MAX_COMMITS" \
    --max-files "$MAX_FILES" \
    --max-lines "$MAX_LINES" 2>&1)"
  set -e

  {
    echo "=== Entry: $label ==="
    echo "$text_out"
    echo
  } | tee -a "$REPORT_OUT"

  if [[ "$rc" -ne 0 && "$rc" -ne 1 ]] || [[ -z "$json_out" ]]; then
    fail_input "check-branch-divergence.sh failed with exit $rc on entry $label ($ref_a..$ref_b)."
  fi

  ENTRIES_JSON+=("$json_out")
  if [[ "$rc" -ne 0 ]]; then
    OVERALL_STATUS=1
  fi
}

# Verify a merge commit's own tree diff against its first parent (prev_first_parent..commit)
# so synthetic/evil merges or large conflict-resolution edits not present in p2 cannot bypass
# MAX_FILES / MAX_LINES without incurring a false +1 commit-count penalty.
check_merge_tree_diff() {
  local label="$1"
  local prev_sha="$2"
  local merge_sha="$3"

  local files ins del lines shortstat
  files="$(git diff --name-only "$prev_sha" "$merge_sha" | wc -l | tr -d ' ')"
  shortstat="$(git diff --shortstat "$prev_sha" "$merge_sha" 2>/dev/null || echo "")"
  ins="$(echo "$shortstat" | grep -oE '[0-9]+ insertions?' | head -1 | grep -oE '[0-9]+' || true)"
  del="$(echo "$shortstat" | grep -oE '[0-9]+ deletions?' | head -1 | grep -oE '[0-9]+' || true)"
  ins="${ins:-0}"
  del="${del:-0}"
  lines="$((ins + del))"

  local exceeded=()
  if (( files > MAX_FILES )); then
    exceeded+=("files:${files}>${MAX_FILES}")
  fi
  if (( MAX_LINES > 0 )) && (( lines > MAX_LINES )); then
    exceeded+=("lines:${lines}>${MAX_LINES}")
  fi

  local entry_json
  entry_json="$(printf '{"ref_a":"%s","sha_a":"%s","ref_b":"%s","sha_b":"%s","kind":"merge_tree","files_changed":%s,"insertions":%s,"deletions":%s,"thresholds":{"max_files":%s,"max_lines":%s},"exceeded":[' \
    "$prev_sha" "$prev_sha" "$merge_sha" "$merge_sha" "$files" "$ins" "$del" "$MAX_FILES" "$MAX_LINES")"
  local first=1
  for x in "${exceeded[@]:-}"; do
    [[ -z "$x" ]] && continue
    if [[ "$first" -eq 1 ]]; then first=0; else entry_json+=","; fi
    entry_json+="\"$x\""
  done
  entry_json+="]}"
  ENTRIES_JSON+=("$entry_json")

  {
    echo "=== Entry: $label (merge tree diff) ==="
    echo "  files changed: $files (max $MAX_FILES)"
    echo "  diff lines:    +$ins / -$del (= $lines lines, max $MAX_LINES)"
    if [[ "${#exceeded[@]}" -gt 0 ]]; then
      echo "  EXCEEDED: ${exceeded[*]}"
    else
      echo "  status: OK"
    fi
    echo
  } | tee -a "$REPORT_OUT"

  if [[ "${#exceeded[@]}" -gt 0 ]]; then
    OVERALL_STATUS=1
  fi
}

linear_base=""
linear_head=""

flush_linear() {
  if [[ -n "$linear_base" ]] && [[ -n "$linear_head" ]]; then
    check_pair "linear:${linear_base:0:12}..${linear_head:0:12}" "$linear_base" "$linear_head"
    linear_base=""
    linear_head=""
  fi
}

prev_first_parent="$BASE_RESOLVED"
for commit in "${FIRST_PARENTS[@]}"; do
  read -r -a parents < <(git rev-list --parents -n 1 "$commit")
  if [[ "${#parents[@]}" -ge 3 ]]; then
    flush_linear
    for ((idx = 2; idx < ${#parents[@]}; idx += 1)); do
      pr_head="${parents[$idx]}"
      # Measure the queued PR's own divergence from its merge-base with BASE_RESOLVED
      # so a healthy PR that waited in a large merge queue while >MAX_COMMITS unrelated
      # PRs landed on main is not falsely penalized for commits unique to main.
      # Evil/conflict-resolution drift against the latest main tree is still gated
      # immediately below by check_merge_tree_diff.
      pr_base="$(git merge-base "$BASE_RESOLVED" "$pr_head" 2>/dev/null || echo "$BASE_RESOLVED")"
      check_pair "merge:${commit:0:12}:parent${idx}:${pr_head:0:12}" "$pr_base" "$pr_head"
    done
    check_merge_tree_diff "merge:${commit:0:12}:tree" "$prev_first_parent" "$commit"
  else
    if [[ -z "$linear_base" ]]; then
      linear_base="$prev_first_parent"
    fi
    linear_head="$commit"
  fi
  prev_first_parent="$commit"
done
flush_linear

if [[ "${#ENTRIES_JSON[@]}" -eq 0 ]]; then
  fail_input "Internal error: zero divergence entries evaluated for ${BASE_RESOLVED}..${HEAD_RESOLVED}."
fi

status_label="ok"
if [[ "$OVERALL_STATUS" -ne 0 ]]; then
  status_label="exceeded"
fi

{
  printf '{"mode":"merge_group","base_sha":"%s","head_sha":"%s","status":"%s","entries":[' \
    "$BASE_RESOLVED" "$HEAD_RESOLVED" "$status_label"
  for ((i = 0; i < ${#ENTRIES_JSON[@]}; i += 1)); do
    if [[ "$i" -gt 0 ]]; then
      printf ','
    fi
    printf '%s' "${ENTRIES_JSON[$i]}"
  done
  printf ']}\n'
} > "$JSON_OUT"

exit "$OVERALL_STATUS"
