#!/usr/bin/env bash
###############################################################################
# KEYFLOWOS nightly backup — verified pg_dump + SHA-256 + optional AES-256
# encryption + optional off-box S3/R2/B2 replication (D05 / MD-OPS-BACKUP).
#
# Human-only VPS installation (D-239/D-240):
#   0 3 * * * /opt/keyflowos/scripts/deploy/backup.sh >> /var/log/keyflow-backup.log 2>&1
###############################################################################
set -euo pipefail
umask 077

APP_DIR="${APP_DIR:-/opt/keyflowos}"
BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/backups}"
STAMP="$(date -u +%Y%m%d-%H%M%SZ)"
KEEP_DAYS="${KEEP_DAYS:-14}"
DISK_MIN_FREE_PCT="${DISK_MIN_FREE_PCT:-15}"
BACKUP_DATABASES="${BACKUP_DATABASES:-keyflow chatwoot}"
BACKUP_ENCRYPTION_KEY_FILE="${BACKUP_ENCRYPTION_KEY_FILE:-}"
BACKUP_DELETE_PLAINTEXT="${BACKUP_DELETE_PLAINTEXT:-0}"
BACKUP_OFFBOX_URI="${BACKUP_OFFBOX_URI:-}"
BACKUP_OFFBOX_TOOL="${BACKUP_OFFBOX_TOOL:-auto}"
BACKUP_REQUIRE_ENCRYPTION="${BACKUP_REQUIRE_ENCRYPTION:-0}"
BACKUP_REQUIRE_OFFBOX="${BACKUP_REQUIRE_OFFBOX:-0}"

# Audit Finding 8: Make unencrypted or on-box-only backups loud and allow strict fail-closed enforcement.
if [ -z "$BACKUP_ENCRYPTION_KEY_FILE" ]; then
  if [ "$BACKUP_REQUIRE_ENCRYPTION" = "1" ]; then
    echo "[$STAMP] ERROR: BACKUP_REQUIRE_ENCRYPTION=1 but BACKUP_ENCRYPTION_KEY_FILE is unset." >&2
    exit 1
  fi
  echo "[$STAMP] WARN: BACKUP_ENCRYPTION_KEY_FILE is unset — dumps will remain unencrypted on disk." >&2
fi
if [ -z "$BACKUP_OFFBOX_URI" ]; then
  if [ "$BACKUP_REQUIRE_OFFBOX" = "1" ]; then
    echo "[$STAMP] ERROR: BACKUP_REQUIRE_OFFBOX=1 but BACKUP_OFFBOX_URI is unset." >&2
    exit 1
  fi
  echo "[$STAMP] WARN: BACKUP_OFFBOX_URI is unset — dumps will stay on this VPS only." >&2
fi

cd "$APP_DIR"
mkdir -p "$BACKUP_DIR"

# Fail-closed disk-space guardrail before writing new dumps
FREE_PCT="$(df -P "$BACKUP_DIR" | awk 'NR==2 { gsub(/%/, "", $5); print 100 - $5 }')"
if [ -n "$FREE_PCT" ] && [ "$FREE_PCT" -lt "$DISK_MIN_FREE_PCT" ]; then
  echo "[$STAMP] ERROR: Free disk space on $BACKUP_DIR is ${FREE_PCT}% (< ${DISK_MIN_FREE_PCT}% minimum). Run scripts/deploy/vps-hygiene.sh before retrying." >&2
  exit 1
fi

echo "[$STAMP] Starting verified backup (free disk: ${FREE_PCT}%)..."

for DB in $BACKUP_DATABASES; do
  DUMP_FILE="$BACKUP_DIR/${DB}-${STAMP}.dump"
  docker compose --env-file .env.production -f docker-compose.production.yml exec -T db \
    pg_dump -U "${POSTGRES_USER:-keyflow}" -d "$DB" --format=custom --compress=6 \
    > "$DUMP_FILE"

  # Fail-closed archive integrity verification via pg_restore --list
  if [ ! -s "$DUMP_FILE" ]; then
    echo "[$STAMP] ERROR: Backup archive $DUMP_FILE is empty!" >&2
    rm -f "$DUMP_FILE"
    exit 1
  fi
  docker compose --env-file .env.production -f docker-compose.production.yml exec -T db \
    pg_restore --list < "$DUMP_FILE" >/dev/null

  sha256sum "$DUMP_FILE" > "${DUMP_FILE}.sha256"
  FINAL_ARTIFACT="$DUMP_FILE"

  # Optional AES-256-CBC + PBKDF2 off-box encryption
  if [ -n "$BACKUP_ENCRYPTION_KEY_FILE" ]; then
    if [ ! -r "$BACKUP_ENCRYPTION_KEY_FILE" ]; then
      echo "[$STAMP] ERROR: BACKUP_ENCRYPTION_KEY_FILE is not readable: $BACKUP_ENCRYPTION_KEY_FILE" >&2
      exit 1
    fi
    ENC_FILE="${DUMP_FILE}.enc"
    openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt \
      -in "$DUMP_FILE" -out "$ENC_FILE" -pass "file:${BACKUP_ENCRYPTION_KEY_FILE}"
    sha256sum "$ENC_FILE" > "${ENC_FILE}.sha256"
    FINAL_ARTIFACT="$ENC_FILE"
    if [ "$BACKUP_DELETE_PLAINTEXT" = "1" ]; then
      rm -f "$DUMP_FILE" "${DUMP_FILE}.sha256"
    fi
  fi

  # Optional off-box sync to S3 / Cloudflare R2 / Backblaze B2
  if [ -n "$BACKUP_OFFBOX_URI" ]; then
    TOOL="$BACKUP_OFFBOX_TOOL"
    if [ "$TOOL" = "auto" ]; then
      if command -v rclone >/dev/null 2>&1; then
        TOOL="rclone"
      elif command -v aws >/dev/null 2>&1; then
        TOOL="aws"
      else
        echo "[$STAMP] ERROR: BACKUP_OFFBOX_URI is set but neither rclone nor aws CLI is installed." >&2
        exit 1
      fi
    fi
    if [ "$TOOL" = "rclone" ]; then
      rclone copyto "$FINAL_ARTIFACT" "${BACKUP_OFFBOX_URI%/}/$(basename "$FINAL_ARTIFACT")"
      rclone copyto "${FINAL_ARTIFACT}.sha256" "${BACKUP_OFFBOX_URI%/}/$(basename "${FINAL_ARTIFACT}.sha256")"
    elif [ "$TOOL" = "aws" ]; then
      aws s3 cp "$FINAL_ARTIFACT" "${BACKUP_OFFBOX_URI%/}/$(basename "$FINAL_ARTIFACT")" --only-show-errors
      aws s3 cp "${FINAL_ARTIFACT}.sha256" "${BACKUP_OFFBOX_URI%/}/$(basename "${FINAL_ARTIFACT}.sha256")" --only-show-errors
    else
      echo "[$STAMP] ERROR: Unsupported BACKUP_OFFBOX_TOOL=$TOOL (expected auto|rclone|aws)" >&2
      exit 1
    fi
    echo "  ✓ $DB synced off-box -> ${BACKUP_OFFBOX_URI%/}/$(basename "$FINAL_ARTIFACT")"
  fi

  echo "  ✓ $DB -> $(basename "$FINAL_ARTIFACT") (pg_restore verified + sha256)"
done

# Retention
find "$BACKUP_DIR" \( -name "*.dump" -o -name "*.dump.enc" -o -name "*.sha256" \) -mtime +"$KEEP_DAYS" -delete
echo "[$STAMP] Done. (kept last $KEEP_DAYS days)"
