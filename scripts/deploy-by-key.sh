#!/usr/bin/env bash
# deploy-by-key.sh: what the production deploy key is allowed to do.
#
# This file is meant to be the FORCED COMMAND of one key in the deploy user's
# authorized_keys on the production server:
#
#   command="<deploy checkout>/scripts/deploy-by-key.sh",restrict <key type> <public key>
#
# It takes no arguments, or exactly `--log-dir <absolute directory>`. Only that
# authorized_keys line (or a test) can pass arguments: whatever an ssh client
# sends lands in SSH_ORIGINAL_COMMAND, never on this command line.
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
#     server (/var/log/keyflowos-deploy, 0700; the newest 30 runs are kept).
#     If the connection drops, or the workflow job is cancelled or times out,
#     the deploy still runs to its own end: it is never killed half way
#     through a build, a migration or a restart.
#   * Follows that log and sends the client only the step headings (`==> ...`),
#     the FAILED line and the result line, with escape sequences and control
#     characters removed. The client is a public Actions log, so the build
#     output stays on the server and nothing in it can redraw that log.
#   * Exits with deploy.sh's exit code.
#
# Nothing from the caller's environment is trusted. This script sets its own
# PATH, and scripts/deploy.sh is started with an empty environment plus a
# fixed list: PATH, HOME, USER and LOGNAME (from the account database, not
# from the environment), LANG and DEPLOY_EXPECT_SHA. So DEPLOY_SKIP_CI_CHECK,
# DEPLOY_BACKUP_DIR, DEPLOY_REEXEC, GIT_* and DOCKER_* never reach it: a
# deploy started with this key always goes through the CI gate and uses the
# server's defaults. The log directory is not read from the environment
# either. (A variable such as BASH_ENV acts before any script can look; that
# is for sshd to refuse, and it does unless AcceptEnv or
# PermitUserEnvironment say otherwise.)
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

SAFE_PATH='/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'
DEFAULT_LOG_DIR='/var/log/keyflowos-deploy'
KEEP_LOGS=30

refuse() {
  printf 'refused\n'
  return 1
}

# Reads deploy.sh's output on stdin; prints only what may go to a public log:
# the lines that are a heading, a failure or a result, after removing escape
# sequences (OSC, CSI, any other ESC pair) and every control character but tab.
public_lines() {
  local LC_ALL=C
  local esc=$'\033' bel=$'\007'
  local osc="${esc}\\][^${bel}${esc}]*(${bel}|${esc}\\\\)?"
  local csi="${esc}\\[[0-?]*[ -/]*[@-~]"
  local pair="${esc}."
  local line re
  while IFS= read -r line || [ -n "$line" ]; do
    for re in "$osc" "$csi" "$pair"; do
      while [[ "$line" =~ $re ]]; do
        line="${line/"${BASH_REMATCH[0]}"/}"
      done
    done
    line="${line//[$'\001'-$'\010'$'\013'-$'\037'$'\177']/}"
    case "$line" in
      '==> '* | 'FAILED'* | 'DEPLOYED'* | 'NO ANSWER'* | 'MISMATCH'* | 'NOT HEALTHY'*)
        printf '%s\n' "${line:0:300}"
        ;;
    esac
  done
}

# Keeps the newest KEEP_LOGS - 1 run logs (the run about to start makes
# KEEP_LOGS) and removes older ones with their .pid and .exit files. Names
# start with a UTC timestamp, so name order is age order.
prune_logs() {
  local log_dir="$1" excess i
  local -a logs=()
  for i in "$log_dir"/deploy-*.log; do
    [ -f "$i" ] && logs+=("$i")
  done
  excess=$((${#logs[@]} - (KEEP_LOGS - 1)))
  i=0
  while [ "$i" -lt "$excess" ]; do
    rm -f -- "${logs[i]}" "${logs[i]}.pid" "${logs[i]}.exit"
    i=$((i + 1))
  done
}

deploy() {
  local sha="$1" log_dir="$2"
  local root deploy_sh stamp log rc_file pid_file runner tries rc home user

  root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)" || {
    printf 'deploy-by-key: cannot find the deploy checkout. Nothing was started.\n'
    return 1
  }
  deploy_sh="$root/scripts/deploy.sh"
  if [ ! -f "$deploy_sh" ]; then
    printf 'deploy-by-key: scripts/deploy.sh is missing from the deploy checkout. Nothing was started.\n'
    return 1
  fi

  user="$(id -un)" && home="$(getent passwd "$user" | cut -d: -f6)" && [ -n "$home" ] || {
    printf 'deploy-by-key: cannot read the deploy account. Nothing was started.\n'
    return 1
  }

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

  prune_logs "$log_dir"

  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  log="$log_dir/deploy-${stamp}-${sha:0:12}-$$.log"
  rc_file="$log.exit"
  pid_file="$log.pid"
  rm -f "$rc_file" "$pid_file"
  : >>"$log"
  chmod 600 "$log"

  printf 'deploy-by-key: deploying %s. Full output stays on the server: %s\n' "${sha:0:12}" "$log"

  # An empty environment plus this list; see the header.
  # shellcheck disable=SC2016  # the inner script is expanded by the inner bash
  env -i PATH="$SAFE_PATH" HOME="$home" USER="$user" LOGNAME="$user" LANG=C.UTF-8 DEPLOY_EXPECT_SHA="$sha" \
    setsid nohup bash -c '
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
  local log_dir="$DEFAULT_LOG_DIR"
  PATH="$SAFE_PATH"
  export PATH

  # A forced command is started with the arguments its authorized_keys line
  # gives it: none, or --log-dir and an absolute directory.
  if [ "$#" -eq 2 ] && [ "$1" = '--log-dir' ] && [ "${2:0:1}" = '/' ]; then
    log_dir="$2"
  elif [ "$#" -ne 0 ]; then
    refuse
    return
  fi
  if [ "$request" = 'ping' ]; then
    printf 'deploy-key-ok\n'
    return 0
  fi
  if [ "${#request}" -eq 47 ] && [[ "$request" =~ ^deploy\ ([0-9a-f]{40})$ ]]; then
    deploy "${BASH_REMATCH[1]}" "$log_dir"
    return
  fi
  refuse
}

main "$@"; exit $?
