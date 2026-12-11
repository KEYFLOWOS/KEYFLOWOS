import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TOTP_FILE = path.join(ROOT, 'apps/server/src/core/auth/totp-mfa.util.ts');
const LOCKOUT_FILE = path.join(ROOT, 'apps/server/src/core/auth/account-lockout.service.ts');
const AUTH_MODULE = path.join(ROOT, 'apps/server/src/core/auth/auth.module.ts');

describe('LC-D41 Wave 4 (EG-017): zero-dependency RFC 6238 TOTP MFA & progressive per-account lockout', () => {
  it('totp-mfa.util.ts uses only node:crypto with timingSafeEqual and replay protection', () => {
    const src = fs.readFileSync(TOTP_FILE, 'utf8');
    const imports = [...src.matchAll(/^\s*import\s+.*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
    assert.deepEqual(imports, ['node:crypto'], 'totp-mfa.util.ts must depend solely on node:crypto');
    assert.match(src, /timingSafeEqual/);
    assert.match(src, /lastAcceptedStep/);
    assert.match(src, /REPLAYED_STEP/);
    assert.match(src, /consumeRecoveryCode/);
  });

  it('account-lockout.service.ts enforces progressive tiers, LRU cap, and is exported by AuthModule', () => {
    const src = fs.readFileSync(LOCKOUT_FILE, 'utf8');
    assert.match(src, /tier1Threshold:\s*5/);
    assert.match(src, /tier2Threshold:\s*8/);
    assert.match(src, /tier3Threshold:\s*10/);
    assert.match(src, /evictIfNeeded/);

    const modSrc = fs.readFileSync(AUTH_MODULE, 'utf8');
    assert.match(modSrc, /AccountLockoutService/);
  });
});
