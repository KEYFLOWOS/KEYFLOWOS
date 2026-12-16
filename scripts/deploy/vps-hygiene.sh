#!/usr/bin/env bash
###############################################################################
# KEYFLOWOS Production VPS Hygiene Script (D05 — Human-Executed per D-239/D-240).
#
# Defaults to SAFE `--dry-run` inspection mode. Pass `--apply` explicitly to:
#  1. Prune unused Docker build cache & dangling images older than 7 days
#     (NEVER removes running containers, named volumes, or :rollback images).
#  2. Vacuum systemd journal logs to <= 500M / 14 days.
#  3. Rotate pre-deploy /root/keyflow-backup-*.sql files keeping the latest 5.
###############################################################################
set -euo pipefail

MODE="dry-run"
KEEP_PREDEPLOY_DUMPS="${KEEP_PREDEPLOY_DUMPS:-5}"
ROOT_BACKUP_DIR="${ROOT_BACKUP_DIR:-/root}"

for arg in "$@"; do
  case "$arg" in
    --apply) MODE="apply" ;;
    --dry-run) MODE="dry-run" ;;
    *)
      echo "Usage: $0 [--dry-run | --apply]" >&2
      exit 2
      ;;
  esac
done

echo "=== KEYFLOWOS VPS Hygiene (mode=$MODE) ==="
echo "--- Disk usage ---"
df -h /

if [ -f /var/run/reboot-required ]; then
  echo "--- Notice: /var/run/reboot-required is present (schedule a planned maintenance reboot) ---"
fi

if command -v docker >/dev/null 2>&1; then
  echo "--- Docker disk usage ---"
  docker system df || true
fi

if command -v journalctl >/dev/null 2>&1; then
  echo "--- Journald disk usage ---"
  journalctl --disk-usage || true
fi

mapfile -t OLD_SQL_BACKUPS < <(ls -1t "${ROOT_BACKUP_DIR}"/keyflow-backup-*.sql 2>/dev/null | tail -n +"$((KEEP_PREDEPLOY_DUMPS + 1))" || true)
echo "--- Pre-deploy SQL backups eligible for rotation (keeping newest ${KEEP_PREDEPLOY_DUMPS}): ${#OLD_SQL_BACKUPS[@]} ---"

if [ "$MODE" = "dry-run" ]; then
  echo "[dry-run] No files, images, or logs were modified. Re-run with --apply to execute cleanup."
  exit 0
fi

if command -v docker >/dev/null 2>&1; then
  echo "[apply] Pruning unused Docker build cache (>168h)..."
  docker builder prune -af --filter "until=168h"
  echo "[apply] Pruning dangling Docker images (>168h; :rollback and running containers preserved)..."
  docker image prune -f --filter "until=168h"
fi

if command -v journalctl >/dev/null 2>&1; then
  echo "[apply] Vacuuming systemd journal (14d / 500M)..."
  journalctl --vacuum-time=14d --vacuum-size=500M
fi

if [ "${#OLD_SQL_BACKUPS[@]}" -gt 0 ]; then
  echo "[apply] Removing ${#OLD_SQL_BACKUPS[@]} rotated pre-deploy SQL backups..."
  rm -f -- "${OLD_SQL_BACKUPS[@]}"
fi

echo "--- Post-hygiene disk usage ---"
df -h /
echo "=== VPS Hygiene complete ==="
