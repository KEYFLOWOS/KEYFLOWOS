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
#     server (/var/log/keyflowos-deploy, 0700). The directory is created
#     0700 when absent; one that exists is used only if the deploy user owns
#     it and its mode is 0700, and its mode is never changed. The newest 30
#     runs are kept. A run that scripts/deploy.sh refused because main was
#     not the requested commit is filed as refused-*.log instead (newest 10
#     kept), so requests for wrong commits cannot push real deploy logs out.
#     If the connection drops, or the workflow job is cancelled or times out,
#     the deploy still runs to its own end: it is never killed half way
#     through a build, a migration or a restart.
#   * Follows that log and sends the client only the step headings (`==> ...`),
#     the FAILED line and the result line, as valid UTF-8 with escape
#     sequences and control characters (C0 but tab, DEL, C1) removed. The
#     client is a public Actions log, so the build output stays on the server
#     and nothing in it can redraw that log.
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
KEEP_REFUSED_LOGS=10

refuse() {
  printf 'refused\n'
  return 1
}

# Reads deploy.sh's output on stdin; prints only what may go to a public log:
# the lines that are a heading, a failure or a result. From those it removes
# escape sequences (OSC, CSI, any other ESC pair), every C0 control character
# but tab, and DEL; then anything that is not valid UTF-8 (a lone 0x9b, the
# 8-bit CSI, among it); then the C1 controls U+0080..U+009F, which in valid
# UTF-8 are exactly the byte pairs C2 80..C2 9F. Without iconv, every byte
# above 0x7f goes instead.
public_lines() {
  local LC_ALL=C
  local esc=$'\033' bel=$'\007'
  local osc="${esc}\\][^${bel}${esc}]*(${bel}|${esc}\\\\)?"
  local csi="${esc}\\[[0-?]*[ -/]*[@-~]"
  local pair="${esc}."
  local line re have_iconv=0
  command -v iconv >/dev/null 2>&1 && have_iconv=1
  while IFS= read -r line || [ -n "$line" ]; do
    for re in "$osc" "$csi" "$pair"; do
      while [[ "$line" =~ $re ]]; do
        line="${line/"${BASH_REMATCH[0]}"/}"
      done
    done
    line="${line//[$'\001'-$'\010'$'\013'-$'\037'$'\177']/}"
    case "$line" in
      '==> '* | 'FAILED'* | 'DEPLOYED'* | 'NO ANSWER'* | 'MISMATCH'* | 'NOT HEALTHY'*)
        line="${line:0:300}"
        if [ "$have_iconv" -eq 1 ]; then
          line="$(printf '%s' "$line" | iconv -c -f UTF-8 -t UTF-8 2>/dev/null)"
          line="${line//$'\302'[$'\200'-$'\237']/}"
        else
          line="${line//[$'\200'-$'\377']/}"
        fi
        printf '%s\n' "$line"
        ;;
    esac
  done
}

# What the detached run executes, with an empty environment (see the header).
# Arguments: checkout, log, refused log, pid file, logs to keep, refused logs
# to keep. It runs scripts/deploy.sh main, then files the log: a run that
# deploy.sh refused because main was not DEPLOY_EXPECT_SHA (its own FAILED
# line says so) is renamed to the refused name and counts toward the small
# refused set; every other run, passed or failed, is a deploy log. Only the
# set a run belongs to is pruned, after the run, oldest first (names start
# with a UTC timestamp, so name order is age order). The exit code is written
# last, next to the log's final name.
# shellcheck disable=SC2016  # expanded by the bash that runs it
RUNNER='
  printf "%s\n" "$$" > "$4"
  rc=97
  if cd "$1"; then
    bash scripts/deploy.sh main 9>&-
    rc=$?
  fi
  printf "\ndeploy-by-key: scripts/deploy.sh main exited %s\n" "$rc"
  final="$2"
  set_prefix="${2%/*}/deploy-"
  keep="$5"
  if [ "$rc" -ne 0 ] && LC_ALL=C grep -aEq "FAILED: .* is [0-9a-f]{12}, but DEPLOY_EXPECT_SHA asks for [0-9a-f]{12}\." "$2"; then
    final="$3"
    set_prefix="${3%/*}/refused-"
    keep="$6"
    mv -f -- "$2" "$3"
  fi
  rm -f -- "$4"
  set -- "$set_prefix"*.log
  while [ "$#" -gt "$keep" ]; do
    [ "$1" = "$final" ] || rm -f -- "$1" "$1.pid" "$1.exit"
    shift
  done
  printf "%s\n" "$rc" > "$final.exit"
  exit "$rc"
'

# The log directory: created 0700 when absent; when it exists it must be a
# real directory owned by this user with mode 0700. Its mode is never changed:
# a directory someone else prepared is refused, not taken over.
log_dir_ok() {
  local dir="$1"
  if [ ! -e "$dir" ] && [ ! -L "$dir" ]; then
    (umask 077 && mkdir -p -- "$dir") || return 1
  fi
  [ -d "$dir" ] && [ ! -L "$dir" ] && [ -O "$dir" ] && [ "$(stat -c %a -- "$dir" 2>/dev/null)" = '700' ]
}

deploy() {
  local sha="$1" log_dir="$2"
  local root deploy_sh stamp name log refused_log pid_file runner tries rc home user final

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
  if ! log_dir_ok "$log_dir" || ! log_dir="$(cd "$log_dir" && pwd -P)"; then
    printf 'deploy-by-key: the log directory must be a directory owned by the deploy user with mode 0700 (it is created when absent). Nothing was started.\n'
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
  name="${stamp}-${sha:0:12}-$$.log"
  log="$log_dir/deploy-$name"
  refused_log="$log_dir/refused-$name"
  pid_file="$log.pid"
  rm -f -- "$log.exit" "$refused_log.exit" "$pid_file"
  : >>"$log"
  chmod 600 "$log"

  printf 'deploy-by-key: deploying %s. Full output stays on the server: %s\n' "${sha:0:12}" "$log"

  env -i PATH="$SAFE_PATH" HOME="$home" USER="$user" LOGNAME="$user" LANG=C.UTF-8 DEPLOY_EXPECT_SHA="$sha" \
    setsid nohup bash -c "$RUNNER" deploy-by-key-run "$root" "$log" "$refused_log" "$pid_file" "$KEEP_LOGS" "$KEEP_REFUSED_LOGS" \
    </dev/null >>"$log" 2>&1 &
  exec 9>&-

  # The detached run names itself; wait briefly for that.
  runner=''
  tries=0
  while [ "$tries" -lt 100 ]; do
    if [ -s "$pid_file" ] && IFS= read -r runner <"$pid_file" && [[ "$runner" =~ ^[0-9]+$ ]]; then
      break
    fi
    runner=''
    [ -e "$log.exit" ] || [ -e "$refused_log.exit" ] && break
    tries=$((tries + 1))
    sleep 0.1
  done
  if [ -n "$runner" ]; then
    # tail follows the open file, so a log renamed at the end is still read.
    tail -n +1 -s 0.5 --pid="$runner" -f "$log" 2>/dev/null | public_lines
    while kill -0 "$runner" 2>/dev/null; do
      sleep 1
    done
  fi

  final="$log"
  [ -e "$refused_log.exit" ] && final="$refused_log"
  if [ -z "$runner" ]; then
    # The run was over before it could be followed: show what it wrote.
    [ -e "$final.exit" ] || {
      printf 'deploy-by-key: the deploy did not start. See %s on the server.\n' "$log"
      return 1
    }
    public_lines <"$final"
  fi
  rc=''
  if [ -r "$final.exit" ]; then
    IFS= read -r rc <"$final.exit" || true
  fi
  if ! [[ "$rc" =~ ^[0-9]{1,3}$ ]]; then
    printf 'deploy-by-key: RESULT UNKNOWN for %s: the deploy ended without recording an exit code. See %s on the server.\n' "${sha:0:12}" "$final"
    return 1
  fi
  if [ "$rc" -eq 0 ]; then
    printf 'deploy-by-key: OK. scripts/deploy.sh main exited 0 for %s.\n' "${sha:0:12}"
  else
    printf 'deploy-by-key: FAILED. scripts/deploy.sh main exited %s for %s. See %s on the server.\n' "$rc" "${sha:0:12}" "$final"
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
