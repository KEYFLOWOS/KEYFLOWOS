import { afterEach, describe, expect, it } from 'vitest';
import * as tokenCrypto from './token-crypto';
import { tokenState } from '../../../scripts/encrypt-bank-connection-tokens';

const ENV_VARS = [
  'NODE_ENV',
  'CONNECTOR_CREDENTIALS_KEY',
  'CREDENTIALS_ENCRYPTION_KEY',
  'DRIVE_TOKEN_ENCRYPTION_SECRET',
  'JWT_SECRET',
  'TOKEN_ENCRYPTION_KEY_RING',
  'TOKEN_ENCRYPTION_ACTIVE_KEY_ID',
] as const;

describe('SEC-TOKEN-KEY-ROTATION (CF-012 / IA-015): core/crypto/token-crypto.ts versioned key ring', () => {
  const saved: Record<string, string | undefined> = {};
  for (const k of ENV_VARS) saved[k] = process.env[k];

  afterEach(() => {
    for (const k of ENV_VARS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  const clearEnv = () => {
    for (const k of ENV_VARS) delete process.env[k];
  };

  it('encrypts with enc:v2:<kid>:, decrypts across rotated keys + legacy enc:v1: (including DRIVE_TOKEN_ENCRYPTION_SECRET), and reports needsRotation accurately', () => {
    clearEnv();
    const k1 = ['core', 'ring', 'k1'].join('-');
    const k2 = ['core', 'ring', 'k2'].join('-');
    const driveLegacy = ['drive', 'legacy', 'secret'].join('-');

    process.env.DRIVE_TOKEN_ENCRYPTION_SECRET = driveLegacy;
    const legacyDriveV1 = tokenCrypto.encryptToken('drive_tok_v1')!;
    expect(legacyDriveV1).toMatch(/^enc:v1:/);
    expect(tokenCrypto.inspectTokenKeyVersion(legacyDriveV1)).toEqual({
      format: 'v1',
      keyId: null,
      needsRotation: false,
    });

    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({ k1, k2 });
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k1';
    const ct1 = tokenCrypto.encryptToken('wa_token_k1')!;
    expect(ct1).toMatch(/^enc:v2:k1:/);
    expect(tokenCrypto.isTokenEncrypted(ct1)).toBe(true);
    expect(tokenCrypto.encryptToken(ct1)).toBe(ct1);
    expect(tokenState(ct1)).toBe('encrypted');

    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k2';
    const ct2 = tokenCrypto.encryptToken('wa_token_k2')!;
    expect(ct2).toMatch(/^enc:v2:k2:/);

    expect(tokenCrypto.decryptToken(ct2)).toBe('wa_token_k2');
    expect(tokenCrypto.decryptToken(ct1)).toBe('wa_token_k1');
    expect(tokenCrypto.decryptToken(legacyDriveV1)).toBe('drive_tok_v1');

    expect(tokenCrypto.inspectTokenKeyVersion(ct2)).toEqual({
      format: 'v2',
      keyId: 'k2',
      needsRotation: false,
    });
    expect(tokenCrypto.inspectTokenKeyVersion(ct1)).toEqual({
      format: 'v2',
      keyId: 'k1',
      needsRotation: true,
    });
    expect(tokenCrypto.inspectTokenKeyVersion(legacyDriveV1)).toEqual({
      format: 'v1',
      keyId: null,
      needsRotation: true,
    });

    const rotatedFromK1 = tokenCrypto.reencryptToken(ct1)!;
    expect(rotatedFromK1).toMatch(/^enc:v2:k2:/);
    expect(tokenCrypto.decryptToken(rotatedFromK1)).toBe('wa_token_k1');

    const rotatedFromV1 = tokenCrypto.reencryptToken(legacyDriveV1)!;
    expect(rotatedFromV1).toMatch(/^enc:v2:k2:/);
    expect(tokenCrypto.decryptToken(rotatedFromV1)).toBe('drive_tok_v1');

    expect(tokenCrypto.reencryptToken(ct2)).toBe(ct2);
  });

  it('fails closed on unknown kid, tampered payload, AAD relabel/downgrade, prototype key IDs, partial config, and dev-fallback legacy secret in production', () => {
    clearEnv();
    const k1 = ['core', 'neg', 'k1'].join('-');
    const k2 = ['core', 'neg', 'k2'].join('-');
    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({ k1, k2 });
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k1';

    const ct1 = tokenCrypto.encryptToken('secret_core_val')!;
    const body = ct1.slice('enc:v2:k1:'.length);

    // Downgrade to enc:v1: or relabel to k2 must fail GCM AAD verification
    expect(() => tokenCrypto.decryptToken(`enc:v1:${body}`)).toThrow();
    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({ k1, k2: k1 });
    expect(() => tokenCrypto.decryptToken(`enc:v2:k2:${body}`)).toThrow();

    // Unknown kid
    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({ k2 });
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k2';
    expect(() => tokenCrypto.decryptToken(ct1)).toThrow(/k1/);

    // Prototype key IDs rejected
    expect(() => tokenCrypto.decryptToken(`enc:v2:toString:${body}`)).toThrow(/Malformed enc:v2/i);

    // Tampered payload rejected by both decryptToken and reencryptToken
    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({ k1, k2 });
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k1';
    const raw = Buffer.from(body, 'base64');
    raw[raw.length - 1] ^= 0xff;
    const tampered = `enc:v2:k1:${raw.toString('base64')}`;
    expect(() => tokenCrypto.decryptToken(tampered)).toThrow();
    expect(() => tokenCrypto.reencryptToken(tampered)).toThrow();

    // Active kid without ring -> fail closed
    delete process.env.TOKEN_ENCRYPTION_KEY_RING;
    expect(() => tokenCrypto.encryptToken('x')).toThrow(/without TOKEN_ENCRYPTION_KEY_RING/i);

    // Malformed ring JSON -> fail closed
    process.env.TOKEN_ENCRYPTION_KEY_RING = 'not-json';
    expect(() => tokenCrypto.encryptToken('x')).toThrow(/TOKEN_ENCRYPTION_KEY_RING/i);

    // Production rejects whitespace / dev-fallback legacy secret
    clearEnv();
    process.env.NODE_ENV = 'production';
    process.env.CONNECTOR_CREDENTIALS_KEY = '   ';
    expect(() => tokenCrypto.encryptToken('x')).toThrow(/production/i);
    process.env.CONNECTOR_CREDENTIALS_KEY = 'dev-only-local-key-not-for-production';
    expect(() => tokenCrypto.encryptToken('x')).toThrow(/production/i);
  });
});
