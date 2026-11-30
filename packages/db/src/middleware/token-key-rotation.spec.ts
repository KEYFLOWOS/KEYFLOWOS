import { afterEach, describe, expect, it } from 'vitest';
import * as tokenEncryption from './token-encryption';

const ENV_VARS = [
  'NODE_ENV',
  'CONNECTOR_CREDENTIALS_KEY',
  'CREDENTIALS_ENCRYPTION_KEY',
  'JWT_SECRET',
  'TOKEN_ENCRYPTION_KEY_RING',
  'TOKEN_ENCRYPTION_ACTIVE_KEY_ID',
] as const;

describe('SEC-TOKEN-KEY-ROTATION (CF-012 / IA-015): packages/db versioned key ring (enc:v2:<kid>:)', () => {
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

  it('emits enc:v2:<activeKid>: when TOKEN_ENCRYPTION_KEY_RING is configured, decrypts across rotated keys, and supports zero-downtime enc:v1: decryption + reencryptToken', () => {
    clearEnv();
    const k1Secret = ['ring', 'secret', 'k1', 'alpha'].join('-');
    const k2Secret = ['ring', 'secret', 'k2', 'beta'].join('-');

    // Step 1: legacy enc:v1: ciphertext created before key ring rotation
    process.env.CONNECTOR_CREDENTIALS_KEY = k1Secret;
    const legacyV1 = tokenEncryption.encryptToken('tok_before_rotation')!;
    expect(legacyV1).toMatch(/^enc:v1:/);

    // Step 2: activate key ring with k1 + k2 (active = k1)
    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({ k1: k1Secret, k2: k2Secret });
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k1';
    const ctK1 = tokenEncryption.encryptToken('tok_under_k1')!;
    expect(ctK1).toMatch(/^enc:v2:k1:/);
    expect(ctK1).not.toContain('tok_under_k1');
    expect(tokenEncryption.decryptToken(ctK1)).toBe('tok_under_k1');
    // Idempotent: encryptToken leaves enc:v2: ciphertext unchanged
    expect(tokenEncryption.encryptToken(ctK1)).toBe(ctK1);

    // Step 3: rotate active key to k2 while keeping k1 in ring
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k2';
    const ctK2 = tokenEncryption.encryptToken('tok_under_k2')!;
    expect(ctK2).toMatch(/^enc:v2:k2:/);

    // All three formats decrypt cleanly under active=k2!
    expect(tokenEncryption.decryptToken(ctK2)).toBe('tok_under_k2');
    expect(tokenEncryption.decryptToken(ctK1)).toBe('tok_under_k1');
    expect(tokenEncryption.decryptToken(legacyV1)).toBe('tok_before_rotation');

    // Inspect + reencryptToken helpers
    const helpers = tokenEncryption as unknown as {
      isTokenEncrypted: (v: string | null | undefined) => boolean;
      inspectTokenKeyVersion: (v: string | null | undefined) => { format: string; keyId: string | null };
      reencryptToken: (v: string | null | undefined) => string | null;
    };
    expect(helpers.isTokenEncrypted(ctK2)).toBe(true);
    expect(helpers.isTokenEncrypted(legacyV1)).toBe(true);
    expect(helpers.isTokenEncrypted('plain')).toBe(false);

    expect(helpers.inspectTokenKeyVersion(ctK2)).toEqual({ format: 'v2', keyId: 'k2' });
    expect(helpers.inspectTokenKeyVersion(ctK1)).toEqual({ format: 'v2', keyId: 'k1' });
    expect(helpers.inspectTokenKeyVersion(legacyV1)).toEqual({ format: 'v1', keyId: null });
    expect(helpers.inspectTokenKeyVersion('plain')).toEqual({ format: 'plaintext', keyId: null });

    const rotatedFromK1 = helpers.reencryptToken(ctK1)!;
    expect(rotatedFromK1).toMatch(/^enc:v2:k2:/);
    expect(tokenEncryption.decryptToken(rotatedFromK1)).toBe('tok_under_k1');

    const rotatedFromV1 = helpers.reencryptToken(legacyV1)!;
    expect(rotatedFromV1).toMatch(/^enc:v2:k2:/);
    expect(tokenEncryption.decryptToken(rotatedFromV1)).toBe('tok_before_rotation');

    // Already on active kid -> idempotent no-op
    expect(helpers.reencryptToken(ctK2)).toBe(ctK2);
  });

  it('fails closed on unknown kid, tampered enc:v2: ciphertext, malformed key ring JSON, or missing active kid', () => {
    clearEnv();
    const k1Secret = ['ring', 'secret', 'k1', 'neg'].join('-');
    const k2Secret = ['ring', 'secret', 'k2', 'neg'].join('-');
    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({ k1: k1Secret, k2: k2Secret });
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k1';

    const ctK1 = tokenEncryption.encryptToken('secret_payload')!;

    // Remove k1 from ring -> decrypting enc:v2:k1: must throw naming k1
    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({ k2: k2Secret });
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k2';
    expect(() => tokenEncryption.decryptToken(ctK1)).toThrow(/k1/);

    // Restore k1 and flip a byte -> GCM auth tag must throw
    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({ k1: k1Secret, k2: k2Secret });
    const parts = ctK1.split(':');
    const buf = Buffer.from(parts[3], 'base64');
    buf[buf.length - 1] ^= 0xff;
    const tampered = `enc:v2:${parts[2]}:${buf.toString('base64')}`;
    expect(() => tokenEncryption.decryptToken(tampered)).toThrow();

    // Missing active kid when ring is set -> fail closed
    delete process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID;
    expect(() => tokenEncryption.encryptToken('x')).toThrow(/TOKEN_ENCRYPTION_ACTIVE_KEY_ID/i);

    // Malformed ring JSON -> fail closed
    process.env.TOKEN_ENCRYPTION_KEY_RING = '{not-json';
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k1';
    expect(() => tokenEncryption.encryptToken('x')).toThrow(/TOKEN_ENCRYPTION_KEY_RING/i);
  });

  it('works seamlessly with IntegrationConnection.authData JSON hooks under enc:v2:<kid>:', async () => {
    clearEnv();
    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({
      k2: ['ring', 'json', 'k2'].join('-'),
    });
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k2';

    let captured: { query?: { integrationConnection?: Record<string, (ctx: any) => Promise<any>> } } | undefined;
    (tokenEncryption.tokenEncryptionExtension as unknown as (c: { $extends: (o: unknown) => unknown }) => unknown)({
      $extends: (o) => {
        captured = o as typeof captured;
        return o;
      },
    });
    const hooks = captured!.query!.integrationConnection!;
    let stored: unknown;
    const created = await hooks.create({
      args: { data: { authData: { apiKey: 'sk_rotated_99' } } },
      query: async (a: any) => {
        stored = a.data.authData;
        return { id: 'ic_rot', authData: stored };
      },
    });
    expect(String(stored)).toMatch(/^enc:v2:k2:/);
    expect(created.authData).toEqual({ apiKey: 'sk_rotated_99' });
  });
});
