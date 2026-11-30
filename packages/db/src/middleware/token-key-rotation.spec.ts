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
    expect(tokenEncryption.isTokenEncrypted(ctK2)).toBe(true);
    expect(tokenEncryption.isTokenEncrypted(legacyV1)).toBe(true);
    expect(tokenEncryption.isTokenEncrypted('plain')).toBe(false);

    expect(tokenEncryption.inspectTokenKeyVersion(ctK2)).toEqual({
      format: 'v2',
      keyId: 'k2',
      needsRotation: false,
    });
    expect(tokenEncryption.inspectTokenKeyVersion(ctK1)).toEqual({
      format: 'v2',
      keyId: 'k1',
      needsRotation: true,
    });
    expect(tokenEncryption.inspectTokenKeyVersion(legacyV1)).toEqual({
      format: 'v1',
      keyId: null,
      needsRotation: true,
    });
    expect(tokenEncryption.inspectTokenKeyVersion('plain')).toEqual({
      format: 'plaintext',
      keyId: null,
      needsRotation: true,
    });
    expect(tokenEncryption.inspectTokenKeyVersion(null)).toEqual({
      format: 'plaintext',
      keyId: null,
      needsRotation: false,
    });

    const rotatedFromK1 = tokenEncryption.reencryptToken(ctK1)!;
    expect(rotatedFromK1).toMatch(/^enc:v2:k2:/);
    expect(tokenEncryption.decryptToken(rotatedFromK1)).toBe('tok_under_k1');

    const rotatedFromV1 = tokenEncryption.reencryptToken(legacyV1)!;
    expect(rotatedFromV1).toMatch(/^enc:v2:k2:/);
    expect(tokenEncryption.decryptToken(rotatedFromV1)).toBe('tok_before_rotation');

    // Already on active kid -> idempotent no-op
    expect(tokenEncryption.reencryptToken(ctK2)).toBe(ctK2);

    // classifyStoredToken + tokenEncryptionKeySource recognize valid key ring
    expect(tokenEncryption.tokenEncryptionKeySource()).toBe('TOKEN_ENCRYPTION_KEY_RING');
    expect(tokenEncryption.classifyStoredToken(ctK2)).toBe('current');
    expect(tokenEncryption.classifyStoredToken(ctK1)).toBe('current');
    expect(tokenEncryption.classifyStoredToken(legacyV1)).toBe('current');
  });

  it('fails closed on unknown kid, tampered enc:v2: ciphertext, GCM AAD downgrade/relabel, prototype key IDs, partial/malformed ring, and tampered reencryptToken', () => {
    clearEnv();
    const k1Secret = ['ring', 'secret', 'k1', 'neg'].join('-');
    const k2Secret = ['ring', 'secret', 'k2', 'neg'].join('-');
    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({ k1: k1Secret, k2: k2Secret });
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k1';

    const ctK1 = tokenEncryption.encryptToken('secret_payload')!;
    const v2Body = ctK1.slice('enc:v2:k1:'.length);

    // GCM AAD domain separation: downgrading enc:v2:k1:<body> -> enc:v1:<body> must FAIL
    expect(() => tokenEncryption.decryptToken(`enc:v1:${v2Body}`)).toThrow();
    // Relabeling enc:v2:k1:<body> -> enc:v2:k2:<body> (even with same secret!) must FAIL
    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({ k1: k1Secret, k2: k1Secret });
    expect(() => tokenEncryption.decryptToken(`enc:v2:k2:${v2Body}`)).toThrow();
    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({ k1: k1Secret, k2: k2Secret });

    // Truncated payload (< 32 bytes) must FAIL closed (no truncated GCM tag acceptance)
    expect(() =>
      tokenEncryption.decryptToken(`enc:v2:k1:${Buffer.alloc(20).toString('base64')}`),
    ).toThrow();

    // Tampered ciphertext on active kid must FAIL in reencryptToken too
    const parts = ctK1.split(':');
    const buf = Buffer.from(parts[3], 'base64');
    buf[buf.length - 1] ^= 0xff;
    const tampered = `enc:v2:${parts[2]}:${buf.toString('base64')}`;
    expect(() => tokenEncryption.decryptToken(tampered)).toThrow();
    expect(() => tokenEncryption.reencryptToken(tampered)).toThrow();

    // Prototype property key IDs must be rejected (never resolved off Object.prototype)
    expect(() => tokenEncryption.decryptToken(`enc:v2:toString:${v2Body}`)).toThrow(/Malformed enc:v2/i);
    expect(() => tokenEncryption.decryptToken(`enc:v2:constructor:${v2Body}`)).toThrow(/Malformed enc:v2/i);
    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({ constructor: k1Secret });
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'constructor';
    expect(() => tokenEncryption.encryptToken('x')).toThrow(/Invalid TOKEN_ENCRYPTION_KEY_RING key id/i);

    // Remove k1 from ring -> decrypting enc:v2:k1: must throw naming k1
    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({ k2: k2Secret });
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k2';
    expect(() => tokenEncryption.decryptToken(ctK1)).toThrow(/k1/);
    expect(tokenEncryption.classifyStoredToken(ctK1)).toBe('undecryptable');

    // Missing active kid when ring is set -> fail closed
    delete process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID;
    expect(() => tokenEncryption.encryptToken('x')).toThrow(/TOKEN_ENCRYPTION_ACTIVE_KEY_ID/i);
    expect(tokenEncryption.tokenEncryptionKeySource()).toBeNull();

    // Active kid set WITHOUT ring -> fail closed (no silent fallback to enc:v1:)
    delete process.env.TOKEN_ENCRYPTION_KEY_RING;
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k2';
    expect(() => tokenEncryption.encryptToken('x')).toThrow(/without TOKEN_ENCRYPTION_KEY_RING/i);
    expect(tokenEncryption.tokenEncryptionKeySource()).toBeNull();

    // Malformed ring JSON -> fail closed even if legacy env var is set
    process.env.CONNECTOR_CREDENTIALS_KEY = k1Secret;
    process.env.TOKEN_ENCRYPTION_KEY_RING = '{not-json';
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k1';
    expect(() => tokenEncryption.encryptToken('x')).toThrow(/TOKEN_ENCRYPTION_KEY_RING/i);
    expect(tokenEncryption.tokenEncryptionKeySource()).toBeNull();
  });

  it('works seamlessly with IntegrationConnection.authData JSON hooks under enc:v2:<kid>: and fails closed on malformed enc:v2: JSONB strings', async () => {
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

    // Malformed enc:v2: string stored in JSONB must fail closed (not return plaintext string)
    await expect(
      hooks.findUnique({
        args: { where: { id: 'ic_corrupt' } },
        query: async () => ({ id: 'ic_corrupt', authData: 'enc:v2:corrupt' }),
      }),
    ).rejects.toThrow(/Malformed enc:v2/i);
  });
});
