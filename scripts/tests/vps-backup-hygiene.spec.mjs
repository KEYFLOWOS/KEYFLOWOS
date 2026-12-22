/**
 * D05 — Production VPS Hygiene, Off-Box Encrypted Backup & Restore-Drill Contract Spec.
 * Zero suite-level I/O (compliant with spec-suite-level-work.spec.mjs).
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { before, describe, it } from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '../..');
const BACKUP_SH = path.join(ROOT, 'scripts/deploy/backup.sh');
const RESTORE_SH = path.join(ROOT, 'scripts/deploy/verify-backup-restore.sh');
const HYGIENE_SH = path.join(ROOT, 'scripts/deploy/vps-hygiene.sh');
const RUNBOOK_MD = path.join(ROOT, 'docs/VPS_HYGIENE_AND_BACKUP_RUNBOOK.md');

describe('D05: Production VPS Hygiene, Off-Box Encrypted Backup & Restore-Drill Contract', () => {
  let backupSrc;
  let restoreSrc;
  let hygieneSrc;
  let runbookSrc;

  before(() => {
    backupSrc = fs.readFileSync(BACKUP_SH, 'utf8');
    restoreSrc = fs.readFileSync(RESTORE_SH, 'utf8');
    hygieneSrc = fs.readFileSync(HYGIENE_SH, 'utf8');
    runbookSrc = fs.readFileSync(RUNBOOK_MD, 'utf8');
  });

  it('D05-01: all three deploy/ops shell scripts pass strict bash -n syntax validation', () => {
    for (const script of [BACKUP_SH, RESTORE_SH, HYGIENE_SH]) {
      execFileSync('bash', ['-n', script], { stdio: 'pipe' });
    }
  });

  it('D05-02: backup.sh enforces umask 077, disk-space guardrail, pg_restore integrity check, SHA-256, AES-256 PBKDF2 encryption & off-box sync', () => {
    assert.match(backupSrc, /set -euo pipefail/);
    assert.match(backupSrc, /umask 077/);
    assert.match(backupSrc, /DISK_MIN_FREE_PCT/);
    assert.match(backupSrc, /pg_restore --list/);
    assert.match(backupSrc, /sha256sum/);
    assert.match(backupSrc, /openssl enc -aes-256-cbc -pbkdf2/);
    assert.match(backupSrc, /BACKUP_OFFBOX_URI/);
  });

  it('D05-03: verify-backup-restore.sh restores ONLY into an ephemeral scratch DB and drops it via trap EXIT', () => {
    assert.match(restoreSrc, /set -euo pipefail/);
    assert.match(restoreSrc, /umask 077/);
    assert.match(restoreSrc, /trap cleanup EXIT/);
    assert.match(restoreSrc, /DROP DATABASE IF EXISTS/);
    assert.match(restoreSrc, /_prisma_migrations/);
    assert.match(restoreSrc, /MD-OPS-BACKUP-RESTORE-DRILL/);
  });

  it('D05-04: vps-hygiene.sh defaults to --dry-run, preserves rollback tags/volumes, and executes cleanly without deleting files in dry-run mode', () => {
    assert.match(hygieneSrc, /MODE="dry-run"/);
    assert.doesNotMatch(hygieneSrc, /docker system prune -a --volumes/);
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-d05-hygiene-'));
    try {
      for (let i = 1; i <= 7; i++) {
        fs.writeFileSync(path.join(tmpRoot, `keyflow-backup-2026-12-0${i}.sql`), '-- dump\n');
      }
      const out = execFileSync('bash', [HYGIENE_SH, '--dry-run'], {
        env: { ...process.env, ROOT_BACKUP_DIR: tmpRoot, KEEP_PREDEPLOY_DUMPS: '5' },
        encoding: 'utf8',
      });
      assert.match(out, /mode=dry-run/);
      assert.match(out, /eligible for rotation \(keeping newest 5\): 2/);
      // Dry-run must NOT delete any file
      assert.equal(fs.readdirSync(tmpRoot).length, 7);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('D05-05: VPS_HYGIENE_AND_BACKUP_RUNBOOK.md documents human-only D-239/D-240 execution and off-box + restore drill steps', () => {
    assert.match(runbookSrc, /D-239/);
    assert.match(runbookSrc, /verify-backup-restore\.sh/);
    assert.match(runbookSrc, /vps-hygiene\.sh/);
    assert.match(runbookSrc, /BACKUP_ENCRYPTION_KEY_FILE/);
  });

  it('D05-06 (Audit Finding 8): docker-compose.production.yml pins all images (zero :latest) and backup.sh enforces encryption/off-box guardrails', () => {
    const composeSrc = fs.readFileSync(path.join(ROOT, 'docker-compose.production.yml'), 'utf8');
    const latestImages = [...composeSrc.matchAll(/^\s*image:\s*(\S+:latest)\b/gm)].map((m) => m[1]);
    assert.deepEqual(
      latestImages,
      [],
      `Floating :latest images are forbidden in docker-compose.production.yml: ${latestImages.join(', ')}`,
    );
    assert.match(backupSrc, /BACKUP_REQUIRE_ENCRYPTION/);
    assert.match(backupSrc, /BACKUP_REQUIRE_OFFBOX/);
  });
});
