/**
 * First tests this package has ever had.
 *
 * Why that matters: architecture/VERIFIED_STATE_2026-08-11.md records that the
 * tRPC social.listConnections token disclosure survived precisely because
 * "packages/* has no test script at all, so nothing said so." This file covers
 * the encryption layer that guards every stored OAuth token.
 *
 * P311 (FG-DB-CRYPTO-FALLBACK): packages/db now enforces the production key
 * guard alongside every other enc:v1: implementation — when NODE_ENV === 'production'
 * and none of CONNECTOR_CREDENTIALS_KEY, CREDENTIALS_ENCRYPTION_KEY, or JWT_SECRET
 * holds a real key (non-blank and not the in-repo dev literal), encryptToken and
 * decryptToken throw instead of silently deriving from the dev fallback. Non-production
 * dev/test mode retains the dev fallback, and classifyStoredToken remains read-only.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as tokenEncryption from './token-encryption';
import { encryptToken, decryptToken } from './token-encryption';

const KEY_VARS = ['CONNECTOR_CREDENTIALS_KEY', 'CREDENTIALS_ENCRYPTION_KEY', 'JWT_SECRET'] as const;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const v of [...KEY_VARS, 'NODE_ENV']) saved[v] = process.env[v];
  for (const v of KEY_VARS) delete process.env[v];
});

afterEach(() => {
  for (const v of [...KEY_VARS, 'NODE_ENV']) {
    if (saved[v] === undefined) delete process.env[v];
    else process.env[v] = saved[v];
  }
});

describe('encryptToken / decryptToken', () => {
  it('roundtrips under an explicit key and stamps the enc:v1: prefix', () => {
    process.env.CONNECTOR_CREDENTIALS_KEY = 'test-key-a';
    const ct = encryptToken('ya29.a0-super-secret');
    expect(ct).toMatch(/^enc:v1:/);
    expect(ct).not.toContain('super-secret');
    expect(decryptToken(ct)).toBe('ya29.a0-super-secret');
  });

  it('never double-encrypts: an enc:v1: value passes through unchanged', () => {
    process.env.CONNECTOR_CREDENTIALS_KEY = 'test-key-a';
    const once = encryptToken('secret')!;
    expect(encryptToken(once)).toBe(once);
  });

  it('handles null/undefined/empty without inventing values', () => {
    expect(encryptToken(null)).toBeNull();
    expect(encryptToken(undefined)).toBeNull();
    expect(decryptToken(null)).toBeNull();
    // A non-prefixed value is passed through, not treated as ciphertext —
    // this is what makes the extension safe on legacy plaintext rows.
    expect(decryptToken('plain-legacy-token')).toBe('plain-legacy-token');
  });

  it('GCM catches tampering: a flipped ciphertext byte throws, never returns garbage', () => {
    process.env.CONNECTOR_CREDENTIALS_KEY = 'test-key-a';
    const ct = encryptToken('secret')!;
    const raw = Buffer.from(ct.slice('enc:v1:'.length), 'base64');
    raw[raw.length - 1] ^= 0xff;
    const tampered = 'enc:v1:' + raw.toString('base64');
    expect(() => decryptToken(tampered)).toThrow();
  });

  it('a value encrypted under one key does not decrypt under another (attribution smoke)', () => {
    // The snapshot's warning made executable: one enc:v1: marker over multiple
    // key schedules means a ciphertext cannot name its key. The failure mode
    // is this exact throw — "Unsupported state or unable to authenticate
    // data" — which names neither the salt nor the file. If key rotation ever
    // half-lands, this is what production reads look like.
    process.env.CONNECTOR_CREDENTIALS_KEY = 'test-key-a';
    const ct = encryptToken('secret')!;
    process.env.CONNECTOR_CREDENTIALS_KEY = 'test-key-b';
    expect(() => decryptToken(ct)).toThrow();
  });

  it('the key chain is honored in order: CONNECTOR_CREDENTIALS_KEY wins over JWT_SECRET', () => {
    process.env.JWT_SECRET = 'jwt-secret';
    const underJwt = encryptToken('secret')!;
    process.env.CONNECTOR_CREDENTIALS_KEY = 'connector-key';
    // Now the primary is set; the JWT-derived ciphertext must no longer decrypt.
    expect(() => decryptToken(underJwt)).toThrow();
    delete process.env.CONNECTOR_CREDENTIALS_KEY;
    expect(decryptToken(underJwt)).toBe('secret');
  });

  it('P311: refuses to encrypt or decrypt in production when no key env var is set (no silent dev-literal fallback)', () => {
    // Prepare ciphertexts under an explicit key and under the dev fallback (in dev mode)
    // so we can verify decryptToken, encryptToken('enc:v1:...'), decryptNestedRecord, and classifyStoredToken.
    process.env.NODE_ENV = 'development';
    const fallbackCt = encryptToken('legacy-fallback-secret')!;

    process.env.CONNECTOR_CREDENTIALS_KEY = 'prod-prep-key';
    const ct = encryptToken('secret')!;
    delete process.env.CONNECTOR_CREDENTIALS_KEY;

    const devLiteral = ['dev', 'only', 'local', 'key', 'not', 'for', 'production'].join('-');
    const guardPattern = /CONNECTOR_CREDENTIALS_KEY|CREDENTIALS_ENCRYPTION_KEY|JWT_SECRET/;

    for (const prodEnv of ['production', 'PRODUCTION', ' Production ', ' production\n']) {
      process.env.NODE_ENV = prodEnv;
      expect(tokenEncryption.isProductionTokenEncryptionEnv()).toBe(true);
      expect(() => encryptToken('secret')).toThrow(guardPattern);
      // SEC-P311-1: already-prefixed ciphertext must also fail closed before storage write.
      expect(() => encryptToken(ct)).toThrow(guardPattern);
      expect(() => decryptToken(ct)).toThrow(guardPattern);
      expect(() =>
        tokenEncryption.decryptNestedRecord('ChannelConnection', {
          id: 'cc_prod_guard',
          token: ct,
          refreshToken: null,
        }),
      ).toThrow(guardPattern);
    }

    process.env.NODE_ENV = 'production';

    // Whitespace-only env vars also fail closed in production.
    process.env.JWT_SECRET = '   ';
    expect(tokenEncryption.tokenEncryptionKeySource()).toBeNull();
    expect(() => encryptToken('secret')).toThrow(guardPattern);
    expect(() => encryptToken(ct)).toThrow(guardPattern);
    expect(() => decryptToken(ct)).toThrow(guardPattern);

    // Explicitly setting the in-repo dev fallback literal (exact or whitespace-padded) fails closed.
    for (const candidate of [devLiteral, `  ${devLiteral}  `]) {
      process.env.JWT_SECRET = candidate;
      expect(tokenEncryption.tokenEncryptionKeySource()).toBeNull();
      expect(() => encryptToken('secret')).toThrow(guardPattern);
      expect(() => decryptToken(ct)).toThrow(guardPattern);
    }

    // Whitespace-only or padded-dev-literal higher-precedence var falls through to a real lower-precedence key.
    for (const invalidPrimary of ['   ', `  ${devLiteral}  `]) {
      process.env.CONNECTOR_CREDENTIALS_KEY = invalidPrimary;
      process.env.JWT_SECRET = 'real-prod-jwt-key';
      expect(tokenEncryption.tokenEncryptionKeySource()).toBe('JWT_SECRET');
      const prodCt = encryptToken('prod-secret')!;
      expect(prodCt).toMatch(/^enc:v1:/);
      expect(encryptToken(prodCt)).toBe(prodCt);
      expect(decryptToken(prodCt)).toBe('prod-secret');
    }

    // classifyStoredToken remains safe & read-only for diagnostics/rotation even in production without an env var.
    delete process.env.CONNECTOR_CREDENTIALS_KEY;
    delete process.env.JWT_SECRET;
    expect(tokenEncryption.classifyStoredToken(ct)).toBe('undecryptable');
    expect(tokenEncryption.classifyStoredToken(fallbackCt)).toBe('fallback');
  });

  it('P311: non-production dev/test mode still falls back to DEV_FALLBACK_SECRET when no key env var is set', () => {
    process.env.NODE_ENV = 'development';
    expect(tokenEncryption.isProductionTokenEncryptionEnv()).toBe(false);
    const ct = encryptToken('dev-secret')!;
    expect(ct).toMatch(/^enc:v1:/);
    expect(decryptToken(ct)).toBe('dev-secret');
    expect(tokenEncryption.classifyStoredToken(ct)).toBe('fallback');
  });
});

/**
 * FU-DELIVERY-TOKEN-DECRYPT (V1-71). The extension decrypts only the top-level rows of a query on an encrypted model;
 * a row read as a nested include/select of another query keeps the stored ciphertext. decryptNestedRecord is the
 * decrypt step for such a row: the extension's own field map and key, so a nested row reads as a top-level one does.
 */
describe('decryptNestedRecord: the decrypt step for a nested row', () => {
  const { decryptNestedRecord, ENCRYPTED_FIELDS } = tokenEncryption as unknown as {
    decryptNestedRecord: <T>(model: string, row: T) => T;
    ENCRYPTED_FIELDS: Record<string, readonly string[]>;
  };
  const key = () => ['nested', 'row', 'key'].join('-');

  it('the field map names the six encrypted models and their columns', () => {
    expect(ENCRYPTED_FIELDS).toBeDefined();
    // RR-BANK-TOKEN-ENCRYPT (V1-72) added BankConnection.accessToken.
    // SEC-CONNECTOR-TOKEN-ENCRYPTION added IntegrationConnection.authData.
    expect(Object.keys(ENCRYPTED_FIELDS).sort()).toEqual([
      'BankConnection',
      'Business',
      'ChannelConnection',
      'IntegrationConnection',
      'SocialConnection',
      'Webhook',
    ]);
    expect(ENCRYPTED_FIELDS.BankConnection).toEqual(['accessToken']);
    expect(ENCRYPTED_FIELDS.ChannelConnection).toEqual(['token', 'refreshToken']);
    expect(ENCRYPTED_FIELDS.IntegrationConnection).toEqual(['authData']);
    expect(ENCRYPTED_FIELDS.SocialConnection).toEqual(['token', 'refreshToken']);
    expect(ENCRYPTED_FIELDS.Webhook).toEqual(['secret']);
    expect(ENCRYPTED_FIELDS.Business).toContain('gmailAccessToken');
    expect(ENCRYPTED_FIELDS.Business).toContain('calendarRefreshToken');
    expect(ENCRYPTED_FIELDS.Business).toHaveLength(16);
    expect(
      Object.isFrozen(ENCRYPTED_FIELDS) &&
        Object.isFrozen(ENCRYPTED_FIELDS.ChannelConnection) &&
        Object.isFrozen(ENCRYPTED_FIELDS.IntegrationConnection),
    ).toBe(true);
  });

  it('decrypts every encrypted column of a nested ChannelConnection and leaves the rest as read, without changing the row in place', () => {
    process.env.CONNECTOR_CREDENTIALS_KEY = key();
    const stored = { id: 'cc_1', provider: 'EMAIL', token: encryptToken('access-1'), refreshToken: encryptToken('refresh-1'), accountEmail: 'a@b.example', providerMeta: { boundBy: 'u1' } };
    const out = decryptNestedRecord('ChannelConnection', stored);
    expect(out).toEqual({ ...stored, token: 'access-1', refreshToken: 'refresh-1' });
    expect(stored.token).toMatch(/^enc:v1:/);
    expect(out).not.toBe(stored);
  });

  it('reads a legacy plaintext value as itself, leaves null and missing columns alone, and maps a list relation row by row', () => {
    process.env.CONNECTOR_CREDENTIALS_KEY = key();
    expect(decryptNestedRecord('ChannelConnection', { id: 'x', token: 'legacy-plain', refreshToken: null })).toEqual({ id: 'x', token: 'legacy-plain', refreshToken: null });
    expect(decryptNestedRecord('Webhook', { id: 'w' })).toEqual({ id: 'w' });
    const rows = [{ token: encryptToken('s1') }, { token: encryptToken('s2') }];
    expect(decryptNestedRecord('SocialConnection', rows)).toEqual([{ token: 's1' }, { token: 's2' }]);
    expect(decryptNestedRecord('Business', { gmailAccessToken: encryptToken('g'), name: 'Biz' })).toEqual({ gmailAccessToken: 'g', name: 'Biz' });
  });

  it('passes null and undefined through, and refuses a model outside the field map', () => {
    expect(decryptNestedRecord('ChannelConnection', null)).toBeNull();
    expect(decryptNestedRecord('ChannelConnection', undefined)).toBeUndefined();
    expect(() => decryptNestedRecord('Contact', { token: 'x' })).toThrow(/Contact/);
  });
});

describe('SEC-CONNECTOR-TOKEN-ENCRYPTION: IntegrationConnection.authData at-rest encryption', () => {
  const envKey = () => ['integration', 'conn', 'authdata', 'key'].join('-');
  const savedNodeEnv = process.env.NODE_ENV;
  const savedConnKey = process.env.CONNECTOR_CREDENTIALS_KEY;
  const savedCredKey = process.env.CREDENTIALS_ENCRYPTION_KEY;
  const savedJwtSecret = process.env.JWT_SECRET;

  afterEach(() => {
    process.env.NODE_ENV = savedNodeEnv;
    if (savedConnKey === undefined) delete process.env.CONNECTOR_CREDENTIALS_KEY;
    else process.env.CONNECTOR_CREDENTIALS_KEY = savedConnKey;
    if (savedCredKey === undefined) delete process.env.CREDENTIALS_ENCRYPTION_KEY;
    else process.env.CREDENTIALS_ENCRYPTION_KEY = savedCredKey;
    if (savedJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = savedJwtSecret;
  });

  function getIntegrationConnectionHooks() {
    let captured:
      | {
          query?: {
            integrationConnection?: Record<
              string,
              (ctx: { args: Record<string, unknown>; query: (a: Record<string, unknown>) => Promise<unknown> }) => Promise<unknown>
            >;
          };
        }
      | undefined;
    const ext = tokenEncryption.tokenEncryptionExtension as unknown as
      | ((client: { $extends: (def: unknown) => unknown }) => unknown)
      | { query?: { integrationConnection?: Record<string, (ctx: { args: Record<string, unknown>; query: (a: Record<string, unknown>) => Promise<unknown> }) => Promise<unknown>> } };
    if (typeof ext === 'function') {
      ext({
        $extends: (def) => {
          captured = def as typeof captured;
          return def;
        },
      });
    } else {
      captured = ext;
    }
    return captured?.query?.integrationConnection;
  }

  it('seals authData JSON objects into enc:v1: ciphertext on create/update/upsert/createMany/updateMany and decrypts on reads', async () => {
    process.env.CONNECTOR_CREDENTIALS_KEY = envKey();
    const hooks = getIntegrationConnectionHooks();
    expect(hooks, 'tokenEncryptionExtension must hook integrationConnection').toBeDefined();

    const secretPayload = { secretKey: 'sk_live_secret_999', access_token: 'tok_meta_888', nested: { apiKey: 'ak_777' } };
    let storedValue: unknown;

    const created = (await hooks!.create({
      args: { data: { businessId: 'b1', providerKey: 'stripe', authData: secretPayload } },
      query: async (a) => {
        storedValue = (a.data as Record<string, unknown>).authData;
        return { id: 'ic_1', businessId: 'b1', providerKey: 'stripe', authData: storedValue };
      },
    })) as Record<string, unknown>;

    expect(typeof storedValue).toBe('string');
    expect(storedValue as string).toMatch(/^enc:v1:/);
    expect(storedValue as string).not.toContain('sk_live_secret_999');
    expect(storedValue as string).not.toContain('tok_meta_888');
    expect(created.authData).toEqual(secretPayload);

    const found = (await hooks!.findFirst({
      args: { where: { id: 'ic_1' } },
      query: async () => ({ id: 'ic_1', authData: storedValue }),
    })) as Record<string, unknown>;
    expect(found.authData).toEqual(secretPayload);

    // Forged enc:v1: string input must still be sealed (prevents SEC-V72S-2 bypass).
    let storedForged: unknown;
    const forged = (await hooks!.update({
      args: { where: { id: 'ic_1' }, data: { authData: 'enc:v1:forged-caller-input' } },
      query: async (a) => {
        storedForged = (a.data as Record<string, unknown>).authData;
        return { id: 'ic_1', authData: storedForged };
      },
    })) as Record<string, unknown>;
    expect(storedForged).not.toBe('enc:v1:forged-caller-input');
    expect(String(storedForged)).toMatch(/^enc:v1:/);
    expect(forged.authData).toBe('enc:v1:forged-caller-input');

    // Legacy plaintext JSON row passes through intact on read.
    const legacy = (await hooks!.findUnique({
      args: { where: { id: 'ic_legacy' } },
      query: async () => ({ id: 'ic_legacy', authData: { apiKey: 'legacy-plain' } }),
    })) as Record<string, unknown>;
    expect(legacy.authData).toEqual({ apiKey: 'legacy-plain' });

    // Bulk createMany seals every row's authData.
    let storedMany: Array<Record<string, unknown>> = [];
    await hooks!.createMany({
      args: {
        data: [
          { businessId: 'b1', providerKey: 'slack', authData: { access_token: 'xoxb-1' } },
          { businessId: 'b1', providerKey: 'google', authData: null },
        ],
      },
      query: async (a) => {
        storedMany = a.data as Array<Record<string, unknown>>;
        return { count: 2 };
      },
    });
    expect(typeof storedMany[0].authData).toBe('string');
    expect(storedMany[0].authData as string).toMatch(/^enc:v1:/);
    expect(storedMany[1].authData).toBeNull();

    // Exercise upsert, updateMany, createManyAndReturn, updateManyAndReturn, findMany, findUniqueOrThrow, findFirstOrThrow.
    let upsertedCreate: unknown;
    let upsertedUpdate: unknown;
    const upserted = (await hooks!.upsert({
      args: {
        where: { id: 'ic_u' },
        create: { authData: { token: 'up_create' } },
        update: { authData: { token: 'up_update' } },
      },
      query: async (a) => {
        upsertedCreate = (a.create as Record<string, unknown>).authData;
        upsertedUpdate = (a.update as Record<string, unknown>).authData;
        return { id: 'ic_u', authData: upsertedUpdate };
      },
    })) as Record<string, unknown>;
    expect(String(upsertedCreate)).toMatch(/^enc:v1:/);
    expect(String(upsertedUpdate)).toMatch(/^enc:v1:/);
    expect(upserted.authData).toEqual({ token: 'up_update' });

    let updatedManyStored: unknown;
    await hooks!.updateMany({
      args: { where: { businessId: 'b1' }, data: { authData: { token: 'um_1' } } },
      query: async (a) => {
        updatedManyStored = (a.data as Record<string, unknown>).authData;
        return { count: 1 };
      },
    });
    expect(String(updatedManyStored)).toMatch(/^enc:v1:/);

    const createdRet = (await hooks!.createManyAndReturn({
      args: { data: [{ authData: { token: 'cmr_1' } }] },
      query: async (a) => (a.data as Array<Record<string, unknown>>).map((row, idx) => ({ id: `cmr_${idx}`, ...row })),
    })) as Array<Record<string, unknown>>;
    expect(createdRet[0].authData).toEqual({ token: 'cmr_1' });

    const updatedRet = (await hooks!.updateManyAndReturn({
      args: { where: { businessId: 'b1' }, data: { authData: { token: 'umr_1' } } },
      query: async (a) => [{ id: 'umr_0', authData: (a.data as Record<string, unknown>).authData }],
    })) as Array<Record<string, unknown>>;
    expect(updatedRet[0].authData).toEqual({ token: 'umr_1' });

    const manyRows = (await hooks!.findMany({
      args: {},
      query: async () => [{ id: 'ic_1', authData: storedValue }],
    })) as Array<Record<string, unknown>>;
    expect(manyRows[0].authData).toEqual(secretPayload);

    const uniqueOrThrow = (await hooks!.findUniqueOrThrow({
      args: { where: { id: 'ic_1' } },
      query: async () => ({ id: 'ic_1', authData: storedValue }),
    })) as Record<string, unknown>;
    expect(uniqueOrThrow.authData).toEqual(secretPayload);

    const firstOrThrow = (await hooks!.findFirstOrThrow({
      args: { where: { id: 'ic_1' } },
      query: async () => ({ id: 'ic_1', authData: storedValue }),
    })) as Record<string, unknown>;
    expect(firstOrThrow.authData).toEqual(secretPayload);
  });

  it('decryptNestedRecord decrypts IntegrationConnection.authData ciphertext back to the original object', () => {
    process.env.CONNECTOR_CREDENTIALS_KEY = envKey();
    const { decryptNestedRecord } = tokenEncryption as unknown as {
      decryptNestedRecord: <T>(model: string, row: T) => T;
    };
    const sealed = encryptToken(JSON.stringify({ apiToken: 'wa_secret_42' }));
    const out = decryptNestedRecord('IntegrationConnection', { id: 'ic_2', authData: sealed });
    expect(out).toEqual({ id: 'ic_2', authData: { apiToken: 'wa_secret_42' } });
  });

  it('fails closed in production when no encryption key is configured on IntegrationConnection write', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.CONNECTOR_CREDENTIALS_KEY;
    delete process.env.CREDENTIALS_ENCRYPTION_KEY;
    delete process.env.JWT_SECRET;
    const hooks = getIntegrationConnectionHooks();
    expect(hooks).toBeDefined();
    await expect(
      hooks!.create({
        args: { data: { businessId: 'b1', providerKey: 'stripe', authData: { secretKey: 'sk_prod' } } },
        query: async () => ({ id: 'should-not-run' }),
      }),
    ).rejects.toThrow(/requires a real key/i);
  });
});

describe('AUDIT-P0-WAVE-1: Full 12-op Prisma coverage & { set } scalar encryption across all 6 encrypted models', () => {
  const REQUIRED_OPS = [
    'create',
    'createMany',
    'createManyAndReturn',
    'update',
    'updateMany',
    'updateManyAndReturn',
    'upsert',
    'findUnique',
    'findUniqueOrThrow',
    'findFirst',
    'findFirstOrThrow',
    'findMany',
  ] as const;

  function getAllModelHooks() {
    let captured:
      | {
          query?: Record<
            string,
            Record<
              string,
              (ctx: { args: Record<string, unknown>; query: (a: Record<string, unknown>) => Promise<unknown> }) => Promise<unknown>
            >
          >;
        }
      | undefined;
    const ext = tokenEncryption.tokenEncryptionExtension as unknown as
      | ((client: { $extends: (def: unknown) => unknown }) => unknown)
      | { query?: Record<string, Record<string, (ctx: { args: Record<string, unknown>; query: (a: Record<string, unknown>) => Promise<unknown> }) => Promise<unknown>>> };
    if (typeof ext === 'function') {
      ext({
        $extends: (def) => {
          captured = def as typeof captured;
          return def;
        },
      });
    } else {
      captured = ext;
    }
    return captured?.query;
  }

  it('registers all 12 read/write Prisma query hooks on every encrypted model', () => {
    const queryHooks = getAllModelHooks();
    expect(queryHooks).toBeDefined();
    for (const model of [
      'business',
      'socialConnection',
      'channelConnection',
      'webhook',
      'bankConnection',
      'integrationConnection',
    ]) {
      const modelHooks = queryHooks?.[model];
      expect(modelHooks, `Missing hooks for model ${model}`).toBeDefined();
      for (const op of REQUIRED_OPS) {
        expect(typeof modelHooks?.[op], `Missing ${model}.${op} hook`).toBe('function');
      }
    }
  });

  it('encrypts Prisma { set: "..." } scalar updates and updateMany/createMany/findUniqueOrThrow across business, socialConnection, channelConnection, webhook, and bankConnection', async () => {
    process.env.CONNECTOR_CREDENTIALS_KEY = 'audit-p0-wave1-key';
    const queryHooks = getAllModelHooks()!;

    const cases: Array<{ model: string; field: string; secret: string }> = [
      { model: 'business', field: 'gmailAccessToken', secret: 'ya29.biz-gmail-secret' },
      { model: 'socialConnection', field: 'token', secret: 'soc-access-secret' },
      { model: 'channelConnection', field: 'refreshToken', secret: 'chan-refresh-secret' },
      { model: 'webhook', field: 'secret', secret: 'whsec_secret_123' },
      { model: 'bankConnection', field: 'accessToken', secret: 'bank-access-secret' },
    ];

    for (const { model, field, secret } of cases) {
      const hooks = queryHooks[model];

      // 1. Prisma scalar { set: "..." } syntax on update MUST encrypt (previously bypassed!).
      let storedSet: unknown;
      const updated = (await hooks.update({
        args: { where: { id: 'id_1' }, data: { [field]: { set: secret } } },
        query: async (a) => {
          const data = a.data as Record<string, { set?: string }>;
          storedSet = data[field]?.set;
          return { id: 'id_1', [field]: storedSet };
        },
      })) as Record<string, unknown>;
      expect(typeof storedSet, `${model}.${field} { set } must encrypt`).toBe('string');
      expect(storedSet as string).toMatch(/^enc:v1:/);
      expect(storedSet as string).not.toContain(secret);
      expect(updated[field]).toBe(secret);

      // 2. updateMany MUST encrypt both plain string and { set } writes.
      let storedUpdateMany: unknown;
      await hooks.updateMany({
        args: { where: { id: 'id_1' }, data: { [field]: secret } },
        query: async (a) => {
          storedUpdateMany = (a.data as Record<string, unknown>)[field];
          return { count: 1 };
        },
      });
      expect(String(storedUpdateMany)).toMatch(/^enc:v1:/);

      // 3. createMany MUST encrypt every row in array data.
      let storedCreateMany: Array<Record<string, unknown>> = [];
      await hooks.createMany({
        args: { data: [{ [field]: secret }] },
        query: async (a) => {
          storedCreateMany = a.data as Array<Record<string, unknown>>;
          return { count: 1 };
        },
      });
      expect(String(storedCreateMany[0][field])).toMatch(/^enc:v1:/);

      // 4. findUniqueOrThrow & findFirstOrThrow MUST decrypt stored ciphertext.
      const uniqueRow = (await hooks.findUniqueOrThrow({
        args: { where: { id: 'id_1' } },
        query: async () => ({ id: 'id_1', [field]: storedSet }),
      })) as Record<string, unknown>;
      expect(uniqueRow[field]).toBe(secret);

      const firstRow = (await hooks.findFirstOrThrow({
        args: { where: { id: 'id_1' } },
        query: async () => ({ id: 'id_1', [field]: storedSet }),
      })) as Record<string, unknown>;
      expect(firstRow[field]).toBe(secret);
    }
  });

  it('assertProductionTokenEncryptionKey fails fast in production when no key is set and allows valid keys (V1-72)', () => {
    const savedRing = process.env.TOKEN_ENCRYPTION_KEY_RING;
    try {
      delete process.env.CONNECTOR_CREDENTIALS_KEY;
      delete process.env.CREDENTIALS_ENCRYPTION_KEY;
      delete process.env.JWT_SECRET;
      delete process.env.TOKEN_ENCRYPTION_KEY_RING;

      // Dev/test never throws
      process.env.NODE_ENV = 'test';
      expect(() => tokenEncryption.assertProductionTokenEncryptionKey()).not.toThrow();

      // Production with zero keys throws [FATAL]
      process.env.NODE_ENV = 'production';
      expect(() => tokenEncryption.assertProductionTokenEncryptionKey()).toThrow(/\[FATAL\] Token encryption/);

      // Production with dedicated CONNECTOR_CREDENTIALS_KEY passes cleanly
      process.env.CONNECTOR_CREDENTIALS_KEY = 'a'.repeat(64);
      expect(() => tokenEncryption.assertProductionTokenEncryptionKey()).not.toThrow();
    } finally {
      if (savedRing === undefined) delete process.env.TOKEN_ENCRYPTION_KEY_RING;
      else process.env.TOKEN_ENCRYPTION_KEY_RING = savedRing;
    }
  });
});
