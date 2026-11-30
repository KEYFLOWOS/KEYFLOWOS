import { afterEach, describe, expect, it } from 'vitest';
import * as tokenCrypto from './token-crypto';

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

  it('encrypts with enc:v2:<kid>:, decrypts across rotated keys + legacy enc:v1:, and recognizes both in isTokenEncrypted', () => {
    clearEnv();
    const k1 = ['core', 'ring', 'k1'].join('-');
    const k2 = ['core', 'ring', 'k2'].join('-');

    process.env.CONNECTOR_CREDENTIALS_KEY = k1;
    const legacyV1 = tokenCrypto.encryptToken('wa_token_v1')!;
    expect(legacyV1).toMatch(/^enc:v1:/);

    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({ k1, k2 });
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k1';
    const ct1 = tokenCrypto.encryptToken('wa_token_k1')!;
    expect(ct1).toMatch(/^enc:v2:k1:/);
    expect(tokenCrypto.isTokenEncrypted(ct1)).toBe(true);
    expect(tokenCrypto.encryptToken(ct1)).toBe(ct1);

    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k2';
    const ct2 = tokenCrypto.encryptToken('wa_token_k2')!;
    expect(ct2).toMatch(/^enc:v2:k2:/);

    expect(tokenCrypto.decryptToken(ct2)).toBe('wa_token_k2');
    expect(tokenCrypto.decryptToken(ct1)).toBe('wa_token_k1');
    expect(tokenCrypto.decryptToken(legacyV1)).toBe('wa_token_v1');

    const helpers = tokenCrypto as unknown as {
      inspectTokenKeyVersion: (v: string | null | undefined) => { format: string; keyId: string | null };
      reencryptToken: (v: string | null | undefined) => string | null;
    };
    expect(helpers.inspectTokenKeyVersion(ct2)).toEqual({ format: 'v2', keyId: 'k2' });
    const rotated = helpers.reencryptToken(ct1)!;
    expect(rotated).toMatch(/^enc:v2:k2:/);
    expect(tokenCrypto.decryptToken(rotated)).toBe('wa_token_k1');
  });
});
