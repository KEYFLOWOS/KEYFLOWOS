#!/usr/bin/env bash
# deploy-by-key.sh: what the production deploy key is allowed to do.
#
# This file is meant to be the FORCED COMMAND of one key in the deploy user's
# authorized_keys on the production server:
#
#   command="<deploy checkout>/scripts/deploy-by-key.sh",restrict <key type> <public key>
#
# With that line sshd runs this script whatever the client asked for, and puts
# what the client asked for in SSH_ORIGINAL_COMMAND. The key is held by
# .github/workflows/deploy-production.yml and released only after the owner
# approves the Production environment. Runbook: docs/DEPLOY_RUNBOOK.md,
# "Deploy by approval".
#
# The whole request language:
#
#   ping                    prints deploy-key-ok, changes nothing.
#   deploy <40 hex chars>   deploys main, and only if main is exactly that
#                           commit (scripts/deploy.sh main with
#                           DEPLOY_EXPECT_SHA=<sha>).
#   anything else           prints refused, exits 1.
#
# The request is compared as one string. It is never split into words, never
# evaluated and never handed to a shell, so there is nothing to inject: a
# request is one of the two shapes above, byte for byte, or it is refused.
#
# What `deploy` does:
#   * Takes a lock without waiting. A second deploy while one is running is
#     refused with a message; it does not queue.
#   * Starts scripts/deploy.sh main in its own session, detached from the ssh
#     connection, with ALL of its output going to a 0600 log file on the
#     server (DEPLOY_LOG_DIR, default /var/log/keyflowos-deploy, 0700). If the
#     connection drops, or the workflow job is cancelled or times out, the
#     deploy still runs to its own end: it is never killed half way through a
#     build, a migration or a restart.
#   * Follows that log and sends the client only the step headings (`==> ...`),
#     the FAILED line and the result line. The client is a public Actions log,
#     so the build output stays on the server.
#   * Exits with deploy.sh's exit code.
#
# DEPLOY_SKIP_CI_CHECK and DEPLOY_REEXEC are removed from the environment
# first: a deploy started with this key always goes through the CI gate.
#
# Bash reads a script as it runs it, and the deploy this script starts checks
# out a new copy of this very file. So everything lives in main(), and the
# last line calls it and exits on the same line: by then bash has read the
# whole file and never looks at the replaced one.
#
# Bootstrap: the first deploy that brings this file to the server is a manual
# one (scripts/deploy.sh main, by hand). Only after that does the owner point
# the key's authorized_keys line at this file.
#
# scripts/tests/deploy-by-key.spec.mjs runs this script against stand-ins.

set -uo pipefail

refuse() {
  printf 'refused\n'
  return 1
}

# Reads deploy.sh's output on stdin; prints only what may go to a public log.
public_lines() {
  local line
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line//$'\r'/}"
    while [[ "$line" =~ $'\033'\[[0-9\;]*m ]]; do
      line="${line/"${BASH_REMATCH[0]}"/}"
    done
    case "$line" in
      '==> '* | 'FAILED'* | 'DEPLOYED'* | 'NO ANSWER'* | 'MISMATCH'* | 'NOT HEALTHY'*)
        printf '%s\n' "${line:0:300}"
        ;;
    esac
  done
}

deploy() {
  local sha="$1"
  local root deploy_sh log_dir stamp log rc_file pid_file runner tries rc

  root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)" || {
    printf 'deploy-by-key: cannot find the deploy checkout. Nothing was started.\n'
    return 1
  }
  deploy_sh="$root/scripts/deploy.sh"
  if [ ! -f "$deploy_sh" ]; then
    printf 'deploy-by-key: scripts/deploy.sh is missing from the deploy checkout. Nothing was started.\n'
    return 1
  fi

  log_dir="${DEPLOY_LOG_DIR:-/var/log/keyflowos-deploy}"
  umask 077
  if ! mkdir -p "$log_dir" || ! chmod 700 "$log_dir" || ! log_dir="$(cd "$log_dir" && pwd -P)"; then
    printf 'deploy-by-key: cannot prepare the log directory. Nothing was started.\n'
    return 1
  fi

  # One deploy at a time. The lock belongs to the open file, and the detached
  # run inherits it, so it is held until that run ends, not until this
  # connection does.
  if ! exec 9>>"$log_dir/deploy.lock"; then
    printf 'deploy-by-key: cannot open the lock file. Nothing was started.\n'
    return 1
  fi
  if ! flock -n 9; then
    printf 'refused: a deploy is already running on the server. This one was not started.\n'
    return 1
  fi

  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  log="$log_dir/deploy-${stamp}-${sha:0:12}-$$.log"
  rc_file="$log.exit"
  pid_file="$log.pid"
  rm -f "$rc_file" "$pid_file"
  : >>"$log"
  chmod 600 "$log"

  printf 'deploy-by-key: deploying %s. Full output stays on the server: %s\n' "${sha:0:12}" "$log"

  unset DEPLOY_SKIP_CI_CHECK DEPLOY_REEXEC
  # shellcheck disable=SC2016  # the inner script is expanded by the inner bash
  DEPLOY_EXPECT_SHA="$sha" setsid nohup bash -c '
    printf "%s\n" "$$" > "$3"
    rc=97
    if cd "$1"; then
      bash scripts/deploy.sh main 9>&-
      rc=$?
    fi
    printf "\ndeploy-by-key: scripts/deploy.sh main exited %s\n" "$rc"
    printf "%s\n" "$rc" > "$2"
    exit "$rc"
  ' deploy-by-key-run "$root" "$rc_file" "$pid_file" </dev/null >>"$log" 2>&1 &
  exec 9>&-

  # The detached run names itself; wait briefly for that.
  runner=''
  tries=0
  while [ "$tries" -lt 100 ]; do
    if [ -s "$pid_file" ] && IFS= read -r runner <"$pid_file" && [[ "$runner" =~ ^[0-9]+$ ]]; then
      break
    fi
    runner=''
    tries=$((tries + 1))
    sleep 0.1
  done
  if [ -z "$runner" ]; then
    printf 'deploy-by-key: the deploy did not start. See %s on the server.\n' "$log"
    return 1
  fi

  tail -n +1 -s 0.5 --pid="$runner" -f "$log" 2>/dev/null | public_lines
  while kill -0 "$runner" 2>/dev/null; do
    sleep 1
  done

  rc=''
  if [ -r "$rc_file" ]; then
    IFS= read -r rc <"$rc_file" || true
  fi
  if ! [[ "$rc" =~ ^[0-9]{1,3}$ ]]; then
    printf 'deploy-by-key: RESULT UNKNOWN for %s: the deploy ended without recording an exit code. See %s on the server.\n' "${sha:0:12}" "$log"
    return 1
  fi
  if [ "$rc" -eq 0 ]; then
    printf 'deploy-by-key: OK. scripts/deploy.sh main exited 0 for %s.\n' "${sha:0:12}"
  else
    printf 'deploy-by-key: FAILED. scripts/deploy.sh main exited %s for %s. See %s on the server.\n' "$rc" "${sha:0:12}" "$log"
  fi
  return "$rc"
}

main() {
  local LC_ALL=C
  local request="${SSH_ORIGINAL_COMMAND-}"

  # A forced command is started with no arguments.
  if [ "$#" -ne 0 ]; then
    refuse
    return
  fi
  if [ "$request" = 'ping' ]; then
    printf 'deploy-key-ok\n'
    return 0
  fi
  if [ "${#request}" -eq 47 ] && [[ "$request" =~ ^deploy\ ([0-9a-f]{40})$ ]]; then
    deploy "${BASH_REMATCH[1]}"
    return
  fi
  refuse
}

main "$@"; exit $?
