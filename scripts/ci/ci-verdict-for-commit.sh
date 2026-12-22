#!/usr/bin/env bash
# FU-L-001 (DEPLOY-GATE-ONE-READER, RND-F packet 2; D-266, D-341, D-370):
# Authoritative CI verdict reader shared by .github/workflows/deploy-production.yml
# and scripts/deploy.sh.
#
# The verdict is read from the ci-cd.yml WORKFLOW RUN for this exact commit,
# never from check runs or commit statuses by name (a check run can be created
# with any name by anything holding checks:write; a ci-cd.yml workflow run
# cannot). Only two kinds of run count:
#   1. a `push` run on branch `main`, or
#   2. a `merge_group` run on `gh-readonly-queue/main/*`.
# The newest eligible run by numeric id decides (arbitrary-precision unsigned
# integer comparison), and inside it, in its latest attempt (`filter=latest`),
# the job with name `CI_GATE_NAME`. Fails closed on any missing run/job,
# incomplete status, non-success conclusion, malformed JSON, pagination
# overflow (>10 pages), or total_count > delivered items.
#
# Transport:
#   - When GH_TOKEN is set (GitHub Actions preflight), queries via `gh api --paginate`.
#   - When GH_TOKEN is unset (VPS deploy.sh), queries unauthenticated via `curl`
#     with strict pagination (up to 10 pages of 100), falling back to `gh api --paginate`
#     if curl is unavailable or fails.

set -euo pipefail

REPO="${REPO:-}"
SHA="${SHA:-}"
CI_WORKFLOW_FILE="${CI_WORKFLOW_FILE:-ci-cd.yml}"
CI_GATE_NAME="${CI_GATE_NAME:-CI verdict (gating jobs)}"
MAX_PAGES=10

fail() {
  local msg="$1"
  if [ -n "${GITHUB_ACTIONS:-}" ] || [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
    echo "::error title=deploy-production::${msg}"
  else
    printf 'ERROR: %s\n' "$msg" >&2
  fi
  exit 1
}

if [ "${#SHA}" -ne 40 ] || [ -n "${SHA//[0123456789abcdef]/}" ]; then
  fail "no commit to check."
fi

case "$REPO" in
  ''|*/*/*)
    fail "invalid repository '${REPO}'."
    ;;
  */*)
    if printf '%s' "$REPO" | grep -Eqv '^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$'; then
      fail "invalid repository '${REPO}'."
    fi
    ;;
  *)
    fail "invalid repository '${REPO}'."
    ;;
esac

if [ -z "$CI_WORKFLOW_FILE" ] || printf '%s' "$CI_WORKFLOW_FILE" | grep -Eqv '^[A-Za-z0-9._-]+$'; then
  fail "invalid workflow file '${CI_WORKFLOW_FILE}'."
fi

if [ -z "$CI_GATE_NAME" ]; then
  fail "no CI gate job name configured."
fi

# Arbitrary-precision unsigned integer comparison (safe on 32-bit and >64-bit ids).
uint_gt() {
  local LC_ALL=C
  local a="$1" b="$2"
  a="${a#"${a%%[!0]*}"}"; [ -n "$a" ] || a="0"
  b="${b#"${b%%[!0]*}"}"; [ -n "$b" ] || b="0"
  if [ "${#a}" -ne "${#b}" ]; then
    [ "${#a}" -gt "${#b}" ]
    return
  fi
  [[ "$a" > "$b" ]]
}

# Strict streaming JSON parser for GitHub Actions REST pagination responses.
# Parses one or more concatenated top-level JSON objects (as `gh api --paginate`
# emits), validates balanced structure/strings/escapes, requires top-level array
# `collection` ("workflow_runs" or "jobs") in every top-level object, and reads
# ONLY depth-1 scalar fields of elements in that array (ignoring nested objects
# and arrays so decoy nested keys like app.name or output.summary cannot spoof).
parse_json_collection() {
  local collection="$1"
  local target_name="${2:-}"
  COLLECTION="$collection" TARGET="$target_name" LC_ALL=C awk '
    function sanitize_field(s) {
      gsub(/[\r\n\t]/, " ", s);
      return s;
    }
    function norm_uint(s) {
      sub(/^0+/, "", s);
      return (s == "" ? "0" : s);
    }
    function uint_gt_awk(a, b) {
      a = norm_uint(a); b = norm_uint(b);
      if (length(a) != length(b)) return length(a) > length(b);
      return a > b;
    }
    function record_top_bare(k, v) {
      if (k == "total_count") {
        if (v ~ /^[0-9]+$/) {
          if (!saw_total_count || uint_gt_awk(v, page_total_count)) {
            page_total_count = norm_uint(v);
            saw_total_count = 1;
          }
        } else {
          parse_err = 1;
        }
      }
    }
    function record_item_val(k, v, is_str) {
      if (collection == "workflow_runs") {
        if (k == "id") {
          if (!is_str && v ~ /^[0-9]+$/) obj_id = v;
        } else if (k == "event") {
          obj_event = (is_str ? v : (v == "null" ? "" : v));
        } else if (k == "status") {
          obj_status = (is_str ? v : (v == "null" ? "" : v));
        } else if (k == "head_sha") {
          obj_head_sha = (is_str ? v : (v == "null" ? "" : v));
        } else if (k == "head_branch") {
          obj_head_branch = (is_str ? v : (v == "null" ? "" : v));
        } else if (k == "path") {
          obj_path = (is_str ? v : (v == "null" ? "" : v));
        }
      } else if (collection == "jobs") {
        if (k == "id") {
          if (!is_str && v ~ /^[0-9]+$/) obj_id = v;
        } else if (k == "name" && is_str) {
          obj_name = v;
        } else if (k == "status") {
          obj_status = (is_str ? v : (v == "null" ? "" : v));
        } else if (k == "conclusion") {
          obj_conclusion = (is_str ? v : (v == "null" ? "null" : v));
        }
      }
    }
    function finish_bare() {
      if (!in_bare) return;
      if (!in_arr) {
        if (top_depth == 1 && top_arr_depth == 0 && top_expect_val) {
          record_top_bare(top_key, bare_val);
          top_expect_val = 0;
          top_key = "";
        }
      } else if (depth == 1 && arr_depth == 0 && expecting_val) {
        record_item_val(cur_key, bare_val, 0);
        expecting_val = 0;
        cur_key = "";
      }
      in_bare = 0;
      bare_val = "";
    }
    BEGIN {
      collection = ENVIRON["COLLECTION"];
      target = ENVIRON["TARGET"];
      in_str = 0; esc = 0; in_bare = 0; bare_val = "";
      in_arr = 0; depth = 0; arr_depth = 0;
      top_depth = 0; top_arr_depth = 0; top_key = ""; top_expect_val = 0;
      top_objs = 0; arr_closed = 0; obj_arr_closed = 0; parse_err = 0;
      cur_key = ""; expecting_val = 0;
      total = 0; saw_total_count = 0; page_total_count = "";
      obj_id = ""; obj_event = ""; obj_status = ""; obj_head_sha = ""; obj_head_branch = ""; obj_path = "";
      obj_name = ""; obj_conclusion = "";
    }
    {
      line = $0 "\n";
      n = length(line);
      for (i = 1; i <= n; i++) {
        ch = substr(line, i, 1);
        if (in_str) {
          if (esc) {
            if (ch == "\"" || ch == "\\" || ch == "/") str_val = str_val ch;
            else if (ch == "b") str_val = str_val "\b";
            else if (ch == "f") str_val = str_val "\f";
            else if (ch == "n") str_val = str_val "\n";
            else if (ch == "r") str_val = str_val "\r";
            else if (ch == "t") str_val = str_val "\t";
            else str_val = str_val "\\" ch;
            esc = 0;
          } else if (ch == "\\") {
            esc = 1;
          } else if (ch == "\"") {
            in_str = 0;
            if (!in_arr) {
              if (top_depth == 1 && top_arr_depth == 0) {
                if (!top_expect_val) {
                  top_key = str_val;
                } else {
                  if (top_key == "total_count") parse_err = 1;
                  top_expect_val = 0;
                  top_key = "";
                }
              }
            } else if (depth == 1 && arr_depth == 0) {
              if (!expecting_val) {
                cur_key = str_val;
              } else {
                record_item_val(cur_key, str_val, 1);
                expecting_val = 0;
                cur_key = "";
              }
            }
          } else {
            str_val = str_val ch;
          }
          continue;
        }

        if (in_bare) {
          if (ch ~ /[A-Za-z0-9._+-]/) {
            bare_val = bare_val ch;
            continue;
          }
          finish_bare();
        }

        if (!in_arr && top_depth == 0 && top_arr_depth == 0) {
          if (ch == "{") {
            top_objs++;
            obj_arr_closed = 0;
            top_depth = 1;
            top_key = "";
            top_expect_val = 0;
          } else if (ch !~ /[ \t\r\n]/) {
            parse_err = 1;
          }
          continue;
        }

        if (ch == "\"") {
          in_str = 1;
          str_val = "";
          continue;
        }

        if (!in_arr) {
          if (ch == "{") {
            if (top_depth == 1 && top_arr_depth == 0 && top_expect_val) {
              top_expect_val = 0;
              top_key = "";
            }
            top_depth++;
          } else if (ch == "}") {
            if (top_depth == 1 && top_arr_depth == 0) {
              if (obj_arr_closed != 1) parse_err = 1;
              top_expect_val = 0;
              top_key = "";
            }
            top_depth--;
            if (top_depth < 0) parse_err = 1;
          } else if (ch == "[") {
            if (top_depth == 1 && top_arr_depth == 0 && top_expect_val && top_key == collection) {
              in_arr = 1;
              top_expect_val = 0;
              top_key = "";
              depth = 0;
              arr_depth = 0;
            } else {
              if (top_depth == 1 && top_arr_depth == 0 && top_expect_val) {
                top_expect_val = 0;
                top_key = "";
              }
              top_arr_depth++;
            }
          } else if (ch == "]") {
            top_arr_depth--;
            if (top_arr_depth < 0) parse_err = 1;
          } else if (top_depth == 1 && top_arr_depth == 0 && ch == ":") {
            if (top_key != "") top_expect_val = 1;
          } else if (top_depth == 1 && top_arr_depth == 0 && ch == ",") {
            top_expect_val = 0;
            top_key = "";
          } else if (top_depth == 1 && top_arr_depth == 0 && top_expect_val && ch ~ /[A-Za-z0-9._+-]/) {
            in_bare = 1;
            bare_val = ch;
          }
          continue;
        }

        if (ch == "{") {
          if (depth == 1 && arr_depth == 0 && expecting_val) {
            expecting_val = 0;
            cur_key = "";
          }
          depth++;
          if (depth == 1 && arr_depth == 0) {
            obj_id = ""; obj_event = ""; obj_status = ""; obj_head_sha = ""; obj_head_branch = ""; obj_path = "";
            obj_name = ""; obj_conclusion = "";
            cur_key = ""; expecting_val = 0;
          }
        } else if (ch == "}") {
          if (depth == 1 && arr_depth == 0) {
            total++;
            if (collection == "workflow_runs") {
              if (obj_id ~ /^[0-9]+$/) {
                printf "RUN\t%s\t%s\t%s\t%s\t%s\t%s\n",
                  obj_id,
                  sanitize_field(obj_event),
                  sanitize_field(obj_status),
                  sanitize_field(obj_head_sha),
                  sanitize_field(obj_head_branch),
                  sanitize_field(obj_path);
              }
            } else if (collection == "jobs") {
              if (obj_name == target) {
                out_status = (obj_status == "" ? "unknown" : (obj_status ~ /^[a-z_]+$/ ? obj_status : "invalid"));
                out_conc = (obj_conclusion == "" ? "null" : (obj_conclusion ~ /^[a-z_]+$/ ? obj_conclusion : "invalid"));
                printf "JOB\t%s\t%s\t%s\n", (obj_id ~ /^[0-9]+$/ ? obj_id : "0"), out_status, out_conc;
              }
            }
          }
          depth--;
          if (depth < 0) parse_err = 1;
        } else if (ch == "[") {
          if (depth == 1 && arr_depth == 0 && expecting_val) {
            expecting_val = 0;
            cur_key = "";
          }
          arr_depth++;
        } else if (ch == "]") {
          if (depth == 0 && arr_depth == 0) {
            in_arr = 0;
            arr_closed++;
            obj_arr_closed++;
          } else {
            arr_depth--;
            if (arr_depth < 0) parse_err = 1;
          }
        } else if (depth == 1 && arr_depth == 0 && ch == ":") {
          if (cur_key != "") expecting_val = 1;
        } else if (depth == 1 && arr_depth == 0 && ch == ",") {
          expecting_val = 0;
          cur_key = "";
        } else if (depth == 1 && arr_depth == 0 && expecting_val && ch ~ /[A-Za-z0-9._+-]/) {
          in_bare = 1;
          bare_val = ch;
        }
      }
    }
    END {
      finish_bare();
      if (!parse_err && top_objs >= 1 && arr_closed == top_objs && !in_arr && !in_str && !esc && depth == 0 && arr_depth == 0 && top_depth == 0 && top_arr_depth == 0) {
        printf "COUNT\t%d\n", total;
        if (saw_total_count) printf "TOTAL\t%s\n", page_total_count;
        printf "OK\n";
      } else {
        printf "ERR\n";
        exit 1;
      }
    }
  '
}

# Fetch and parse a paginated GitHub REST collection into FETCHED_LINES.
# Uses `gh api --paginate` directly when GH_TOKEN is set; otherwise tries
# unauthenticated `curl` (up to MAX_PAGES pages of 100) and falls back to `gh`.
FETCHED_OK=0
FETCHED_LINES=""

fetch_collection() {
  local api_path="$1"
  local collection="$2"
  local target_name="${3:-}"
  FETCHED_OK=0
  FETCHED_LINES=""

  local page=1
  local total_parsed=0
  local expected_total=0
  local body parsed line tag f1
  local page_count page_total parsed_ok
  local acc=""

  if [ -z "${GH_TOKEN:-}" ] && command -v curl >/dev/null 2>&1; then
    FETCHED_OK=1
    while [ "$page" -le "$MAX_PAGES" ]; do
      local url="https://api.github.com/${api_path}&page=${page}"
      if ! body="$(curl -fsS -m 20 -H 'Accept: application/vnd.github+json' "$url" 2>/dev/null)" || [ -z "$body" ]; then
        FETCHED_OK=0
        acc=""
        break
      fi
      if ! parsed="$(printf '%s' "$body" | parse_json_collection "$collection" "$target_name")"; then
        FETCHED_OK=0
        acc=""
        break
      fi
      page_count=0
      page_total=""
      parsed_ok=0
      while IFS= read -r line; do
        case "$line" in
          COUNT$'\t'*) page_count="${line#COUNT$'\t'}" ;;
          TOTAL$'\t'*) page_total="${line#TOTAL$'\t'}" ;;
          OK) parsed_ok=1 ;;
          RUN$'\t'*|JOB$'\t'*) acc="${acc}${line}"$'\n' ;;
        esac
      done <<< "$parsed"
      if [ "$parsed_ok" -ne 1 ]; then
        FETCHED_OK=0
        acc=""
        break
      fi
      total_parsed=$((total_parsed + page_count))
      if [ -n "$page_total" ] && uint_gt "$page_total" "$expected_total"; then
        expected_total="$page_total"
      fi
      if [ "$page_count" -eq 0 ]; then
        if uint_gt "$expected_total" "$total_parsed"; then
          FETCHED_OK=0
          acc=""
        fi
        break
      fi
      if [ "$page_count" -lt 100 ] && ! uint_gt "$expected_total" "$total_parsed"; then
        break
      fi
      if [ "$page" -eq "$MAX_PAGES" ]; then
        FETCHED_OK=0
        acc=""
        break
      fi
      page=$((page + 1))
    done
    if [ "$FETCHED_OK" -eq 1 ]; then
      FETCHED_LINES="$acc"
      return 0
    fi
  fi

  if command -v gh >/dev/null 2>&1; then
    if body="$(gh api --paginate "$api_path")" && [ -n "$body" ]; then
      if parsed="$(printf '%s' "$body" | parse_json_collection "$collection" "$target_name")"; then
        page_count=0
        page_total=""
        parsed_ok=0
        acc=""
        while IFS= read -r line; do
          case "$line" in
            COUNT$'\t'*) page_count="${line#COUNT$'\t'}" ;;
            TOTAL$'\t'*) page_total="${line#TOTAL$'\t'}" ;;
            OK) parsed_ok=1 ;;
            RUN$'\t'*|JOB$'\t'*) acc="${acc}${line}"$'\n' ;;
          esac
        done <<< "$parsed"
        if [ "$parsed_ok" -eq 1 ] && { [ -z "$page_total" ] || ! uint_gt "$page_total" "$page_count"; }; then
          FETCHED_OK=1
          FETCHED_LINES="$acc"
          return 0
        fi
      fi
    fi
  fi

  FETCHED_OK=0
  FETCHED_LINES=""
  return 1
}

EXPECTED_PATH=".github/workflows/${CI_WORKFLOW_FILE}"

if ! fetch_collection "repos/${REPO}/actions/workflows/${CI_WORKFLOW_FILE}/runs?head_sha=${SHA}&per_page=100" "workflow_runs"; then
  fail "could not read '${CI_WORKFLOW_FILE}' runs for ${SHA} from ${REPO}."
fi

run_id=""
run_status=""
run_event=""

while IFS=$'\t' read -r tag rid rev rstatus rsha rbranch rpath; do
  [ "$tag" = "RUN" ] || continue
  [ "$rsha" = "$SHA" ] || continue
  [ "$rpath" = "$EXPECTED_PATH" ] || continue
  if ! { { [ "$rev" = "push" ] && [ "$rbranch" = "main" ]; } || { [ "$rev" = "merge_group" ] && [[ "$rbranch" == gh-readonly-queue/main/* ]]; }; }; then
    continue
  fi
  if [ -z "$run_id" ] || uint_gt "$rid" "$run_id"; then
    run_id="$rid"
    run_status="$rstatus"
    run_event="$rev"
  fi
done <<< "$FETCHED_LINES"

if [ -z "$run_id" ]; then
  fail "no ${CI_WORKFLOW_FILE} push or merge_group run for ${SHA}. Wait for CI on main, then run this again."
fi

echo "${CI_WORKFLOW_FILE} run ${run_id} (${run_event}): ${run_status}"

if [ "$run_status" != "completed" ]; then
  fail "${CI_WORKFLOW_FILE} run ${run_id} for ${SHA} is ${run_status}, not completed. Wait for it, then run this again. Nothing was deployed."
fi

if ! fetch_collection "repos/${REPO}/actions/runs/${run_id}/jobs?filter=latest&per_page=100" "jobs" "$CI_GATE_NAME"; then
  fail "could not read jobs for ${CI_WORKFLOW_FILE} run ${run_id} (${SHA}) from ${REPO}."
fi

job_count=0
job_status=""
job_conclusion=""

while IFS=$'\t' read -r tag jid jstatus jconc; do
  [ "$tag" = "JOB" ] || continue
  job_count=$((job_count + 1))
  job_status="$jstatus"
  job_conclusion="$jconc"
done <<< "$FETCHED_LINES"

if [ "$job_count" -eq 0 ]; then
  fail "run ${run_id} has no '${CI_GATE_NAME}' job. Nothing was deployed."
fi

if [ "$job_count" -ne 1 ] || [ "$job_status" != "completed" ] || [ "$job_conclusion" != "success" ]; then
  fail "'${CI_GATE_NAME}' in run ${run_id} for ${SHA} did not complete with success (status='${job_status:-unknown}', conclusion='${job_conclusion:-null}'). Nothing was deployed."
fi

echo "${CI_GATE_NAME}: success (run ${run_id})"

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "### Ready to deploy"
    echo ""
    echo "Commit \`${SHA}\` (head of main). ${CI_GATE_NAME}: success in ${CI_WORKFLOW_FILE} run ${run_id}."
    echo "Approving the Production deployment deploys exactly this commit; the server refuses any other."
  } >> "$GITHUB_STEP_SUMMARY"
fi
