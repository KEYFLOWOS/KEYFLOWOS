#!/usr/bin/env bash
###############################################################################
# KEYFLOWOS Non-Destructive Backup Restore Verification Drill (D05 / MD-OPS-BACKUP-RESTORE-DRILL).
#
# Verifies SHA-256 integrity, optionally decrypts an .enc archive into a 0600
# scratch file, restores into an ephemeral scratch Postgres database, verifies
# `_prisma_migrations` + core business tables, drops the scratch DB in trap EXIT,
# and writes a machine-readable JSON drill receipt.
#
# Human-only VPS execution (D-239/D-240). Never touches live production tables.
###############################################################################
set -euo pipefail
umask 077

APP_DIR="${APP_DIR:-/opt/keyflowos}"
BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/backups}"
DB_NAME="${1:-keyflow}"
ARCHIVE_PATH="${2:-}"
BACKUP_ENCRYPTION_KEY_FILE="${BACKUP_ENCRYPTION_KEY_FILE:-}"
STAMP="$(date -u +%Y%m%d-%H%M%SZ)"
SCRATCH_DB="${DB_NAME}_restore_drill_$(date -u +%Y%m%d%H%M%S)"
TMP_DECRYPT=""

cleanup() {
  if [ -n "$TMP_DECRYPT" ] && [ -f "$TMP_DECRYPT" ]; then
    rm -f "$TMP_DECRYPT"
  fi
  docker compose --env-file "$APP_DIR/.env.production" -f "$APP_DIR/docker-compose.production.yml" exec -T db \
    psql -U "${POSTGRES_USER:-keyflow}" -d postgres -v ON_ERROR_STOP=1 \
    -c "DROP DATABASE IF EXISTS \"${SCRATCH_DB}\";" >/dev/null 2>&1 || true
}
trap cleanup EXIT

cd "$APP_DIR"

if [ -z "$ARCHIVE_PATH" ]; then
  ARCHIVE_PATH="$(ls -1t "$BACKUP_DIR/${DB_NAME}-"*.dump.enc "$BACKUP_DIR/${DB_NAME}-"*.dump 2>/dev/null | head -n 1 || true)"
fi

if [ -z "$ARCHIVE_PATH" ] || [ ! -f "$ARCHIVE_PATH" ]; then
  echo "[$STAMP] ERROR: No backup archive found for database '$DB_NAME' in $BACKUP_DIR" >&2
  exit 1
fi

echo "[$STAMP] Restore drill starting for archive: $ARCHIVE_PATH"

ALLOW_MISSING_SHA256="${ALLOW_MISSING_SHA256:-0}"
if [ -f "${ARCHIVE_PATH}.sha256" ]; then
  sha256sum -c "${ARCHIVE_PATH}.sha256"
elif [ "$ALLOW_MISSING_SHA256" = "1" ]; then
  echo "[$STAMP] WARN: Missing ${ARCHIVE_PATH}.sha256 (explicitly bypassed via ALLOW_MISSING_SHA256=1)" >&2
else
  echo "[$STAMP] ERROR: Refusing unverified restore — missing required checksum file ${ARCHIVE_PATH}.sha256 (set ALLOW_MISSING_SHA256=1 to override)." >&2
  exit 1
fi

RESTORE_INPUT="$ARCHIVE_PATH"
if [[ "$ARCHIVE_PATH" == *.enc ]]; then
  if [ -z "$BACKUP_ENCRYPTION_KEY_FILE" ] || [ ! -r "$BACKUP_ENCRYPTION_KEY_FILE" ]; then
    echo "[$STAMP] ERROR: Encrypted archive requires readable BACKUP_ENCRYPTION_KEY_FILE" >&2
    exit 1
  fi
  TMP_DECRYPT="$(mktemp /tmp/keyflow-restore-drill.XXXXXX.dump)"
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
    -in "$ARCHIVE_PATH" -out "$TMP_DECRYPT" -pass "file:${BACKUP_ENCRYPTION_KEY_FILE}"
  RESTORE_INPUT="$TMP_DECRYPT"
fi

# Create ephemeral scratch database
docker compose --env-file .env.production -f docker-compose.production.yml exec -T db \
  psql -U "${POSTGRES_USER:-keyflow}" -d postgres -v ON_ERROR_STOP=1 \
  -c "CREATE DATABASE \"${SCRATCH_DB}\";"

# Restore custom-format dump into scratch database
docker compose --env-file .env.production -f docker-compose.production.yml exec -T db \
  pg_restore -U "${POSTGRES_USER:-keyflow}" -d "${SCRATCH_DB}" --no-owner --no-privileges \
  < "$RESTORE_INPUT"

# Verify schema & core tables are queryable
MIGRATIONS_COUNT="$(docker compose --env-file .env.production -f docker-compose.production.yml exec -T db \
  psql -U "${POSTGRES_USER:-keyflow}" -d "${SCRATCH_DB}" -tAc \
  "SELECT COUNT(*) FROM \"_prisma_migrations\" WHERE finished_at IS NOT NULL;" | tr -d '[:space:]')"

TABLE_COUNT="$(docker compose --env-file .env.production -f docker-compose.production.yml exec -T db \
  psql -U "${POSTGRES_USER:-keyflow}" -d "${SCRATCH_DB}" -tAc \
  "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public';" | tr -d '[:space:]')"

if [ "${TABLE_COUNT:-0}" -lt 1 ]; then
  echo "[$STAMP] ERROR: Restored scratch database has 0 public tables!" >&2
  exit 1
fi

RECEIPT="$BACKUP_DIR/restore-drill-${DB_NAME}-${STAMP}.json"
cat > "$RECEIPT" <<EOF
{
  "drill": "MD-OPS-BACKUP-RESTORE-DRILL",
  "verifiedAtUtc": "$STAMP",
  "database": "$DB_NAME",
  "archive": "$(basename "$ARCHIVE_PATH")",
  "scratchDatabase": "$SCRATCH_DB",
  "publicTablesVerified": ${TABLE_COUNT:-0},
  "prismaMigrationsFinished": ${MIGRATIONS_COUNT:-0},
  "status": "PASS"
}
EOF

echo "[$STAMP] RESTORE DRILL PASS — tables=${TABLE_COUNT}, migrations=${MIGRATIONS_COUNT}, receipt=${RECEIPT}"
