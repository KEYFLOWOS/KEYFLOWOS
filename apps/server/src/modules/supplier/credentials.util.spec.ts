import { describe, it, expect, afterEach } from 'vitest';
import { randomBytes } from 'node:crypto';
import { decryptCredentials, encryptCredentials } from './credentials.util';

const ORIG_ENV = {
  NODE_ENV: process.env.NODE_ENV,
  TOKEN_ENCRYPTION_KEY_RING: process.env.TOKEN_ENCRYPTION_KEY_RING,
  TOKEN_ENCRYPTION_ACTIVE_KEY_ID: process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID,
  CREDENTIALS_ENCRYPTION_KEY: process.env.CREDENTIALS_ENCRYPTION_KEY,
  JWT_SECRET: process.env.JWT_SECRET,
};

afterEach(() => {
  for (const [k, v] of Object.entries(ORIG_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe('supplier credentials.util (AES-256-GCM key ring)', () => {
  it('round-trips supplier credentials under enc:v2 key ring and rejects tampered ciphertext', () => {
    const key1 = randomBytes(24).toString('hex');
    const key2 = randomBytes(24).toString('hex');
    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({ k1: key1, k2: key2 });
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k2';

    const payload = { endpoint: 'https://supplier.example.test', accountId: 'acct_42' };
    const ciphertext = encryptCredentials(payload);
    expect(ciphertext.startsWith('enc:v2:k2:')).toBe(true);
    expect(decryptCredentials(ciphertext)).toEqual(payload);

    const tampered = `${ciphertext.slice(0, -4)}AAAA`;
    expect(() => decryptCredentials(tampered)).toThrow();
  });

  it('rejects prototype-polluting key IDs and fails closed in production without configured key', () => {
    const runtimeSecret = randomBytes(24).toString('hex');
    process.env.TOKEN_ENCRYPTION_KEY_RING = `{"__proto__":"${runtimeSecret}"}`;
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = '__proto__';
    expect(() => encryptCredentials({ a: 1 })).toThrow(/Invalid TOKEN_ENCRYPTION_KEY_RING/);

    delete process.env.TOKEN_ENCRYPTION_KEY_RING;
    delete process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID;
    delete process.env.CREDENTIALS_ENCRYPTION_KEY;
    delete process.env.JWT_SECRET;
    process.env.NODE_ENV = 'production';
    expect(() => encryptCredentials({ a: 1 })).toThrow(/must be set in production/);
  });
});
