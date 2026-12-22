# KEYFLOWOS Production VPS Hygiene & Off-Box Backup Runbook (D05)

> **Human-Only Execution (`D-239` / `D-240`):** AI agents never SSH into production or mutate live infrastructure. Every command below is run directly by the human operator over SSH.

## 1. Disk Hygiene (Production VPS)

Always inspect with `--dry-run` first, then run `--apply`:

```bash
ssh "root@${KEYFLOW_PROD_HOST:?set KEYFLOW_PROD_HOST to the production VPS address}"
cd /opt/keyflowos
chmod +x scripts/deploy/vps-hygiene.sh scripts/deploy/backup.sh scripts/deploy/verify-backup-restore.sh

# 1. Inspect (non-destructive)
./scripts/deploy/vps-hygiene.sh --dry-run

# 2. Apply safe cleanup (preserves running containers, named volumes, and :rollback tags)
./scripts/deploy/vps-hygiene.sh --apply
```

If `/var/run/reboot-required` is reported after kernel security updates, schedule a brief low-traffic window (`reboot` + verify `https://keyflowos.com/healthz`).

## 2. Provision Encryption Key & Off-Box Storage (Cloudflare R2 / Backblaze B2 / S3)

Generate a 32-byte owner-only backup encryption key once and store a copy in your password manager (NEVER in git):

```bash
install -d -m 700 /etc/keyflowos
openssl rand -base64 48 > /etc/keyflowos/backup.key
chmod 600 /etc/keyflowos/backup.key
```

Configure `rclone config` (recommended for Cloudflare R2 or Backblaze B2) with a remote named `keyflow_offbox`, then test a live verified encrypted backup:

```bash
BACKUP_ENCRYPTION_KEY_FILE=/etc/keyflowos/backup.key \
BACKUP_DELETE_PLAINTEXT=1 \
BACKUP_OFFBOX_URI=keyflow_offbox:keyflowos-prod-backups \
/opt/keyflowos/scripts/deploy/backup.sh
```

## 3. Install Nightly Cron + Monthly Restore Drill

```bash
crontab -e
```

Add:

```cron
# Nightly 03:00 UTC verified + encrypted + off-box Postgres backup
0 3 * * * BACKUP_ENCRYPTION_KEY_FILE=/etc/keyflowos/backup.key BACKUP_DELETE_PLAINTEXT=1 BACKUP_OFFBOX_URI=keyflow_offbox:keyflowos-prod-backups /opt/keyflowos/scripts/deploy/backup.sh >> /var/log/keyflow-backup.log 2>&1

# Weekly Sunday 04:00 UTC safe disk hygiene
0 4 * * 0 /opt/keyflowos/scripts/deploy/vps-hygiene.sh --apply >> /var/log/keyflow-hygiene.log 2>&1

# Monthly 1st 05:00 UTC non-destructive restore drill (MD-OPS-BACKUP-RESTORE-DRILL)
0 5 1 * * BACKUP_ENCRYPTION_KEY_FILE=/etc/keyflowos/backup.key /opt/keyflowos/scripts/deploy/verify-backup-restore.sh keyflow >> /var/log/keyflow-restore-drill.log 2>&1
```

## 4. Run an Immediate Restore-Verification Drill

```bash
BACKUP_ENCRYPTION_KEY_FILE=/etc/keyflowos/backup.key \
/opt/keyflowos/scripts/deploy/verify-backup-restore.sh keyflow
```

This verifies the SHA-256 digest, decrypts into a `0600` scratch file, restores into an ephemeral `keyflow_restore_drill_*` database, checks `_prisma_migrations` + public table counts, drops the scratch database via `trap EXIT`, and writes a JSON receipt in `/opt/keyflowos/backups/restore-drill-keyflow-*.json`.
