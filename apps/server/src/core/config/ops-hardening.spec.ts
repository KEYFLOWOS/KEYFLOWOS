import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const REPO_ROOT = path.resolve(__dirname, '../../../../..');

describe('Wave 4A ops scripts and CI least-privilege hardening', () => {
  it('setup-vps.sh points to KEYFLOWOS org, sets mode 0600 on .env.production, generates COMPUTE_ENGINE_SECRET, and does not mutate tracked livekit YAML', () => {
    const scriptPath = path.join(REPO_ROOT, 'scripts/deploy/setup-vps.sh');
    const src = fs.readFileSync(scriptPath, 'utf8');
    expect(src).not.toContain('SaCH-PRO/KEYFLOWOS');
    expect(src).toContain('https://github.com/KEYFLOWOS/KEYFLOWOS.git');
    expect(src).toContain('umask 077');
    expect(src).toContain('chmod 600 .env.production');
    expect(src).toContain('COMPUTE_ENGINE_SECRET=');
    expect(src).not.toContain('livekit.production.rendered.yaml');
    expect(() => execFileSync('bash', ['-n', scriptPath], { stdio: 'pipe' })).not.toThrow();
  });

  it('verify-backup-restore.sh fails closed when the .sha256 sidecar is absent unless explicitly overridden', () => {
    const scriptPath = path.join(REPO_ROOT, 'scripts/deploy/verify-backup-restore.sh');
    const src = fs.readFileSync(scriptPath, 'utf8');
    expect(src).toContain('sha256sum -c "${ARCHIVE_PATH}.sha256"');
    expect(src).toContain('Refusing unverified restore');
    expect(src).toContain('ALLOW_MISSING_SHA256');
    expect(() => execFileSync('bash', ['-n', scriptPath], { stdio: 'pipe' })).not.toThrow();
  });

  it('uptime-monitor.yml declares explicit least-privilege permissions: contents: read', () => {
    const wf = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/uptime-monitor.yml'), 'utf8');
    expect(wf).toMatch(/^permissions:\s*\n\s+contents:\s*read/m);
  });

  it('infrastructure/production.env.template documents COMPUTE_ENGINE_SECRET', () => {
    const tpl = fs.readFileSync(path.join(REPO_ROOT, 'infrastructure/production.env.template'), 'utf8');
    expect(tpl).toMatch(/^COMPUTE_ENGINE_SECRET=/m);
  });
});
