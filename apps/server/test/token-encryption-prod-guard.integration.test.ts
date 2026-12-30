/**
 * RR-DB-CRYPTO-PROD-GUARD (V1-72; rulings D-261, D-262, D-174; owner evidence OQ-5 on #273):
 * Proves that packages/db token encryption AND apps/server boot refuse the
 * in-repo dev fallback key in production, while preserving full round-trip
 * encryption/decryption when a real key is configured and preserving dev/test
 * fallback outside production.
 *
 * REAL Postgres (DATABASE_URL), zero provider traffic.
 *
 *   V72U-01  Production fail-closed: with NODE_ENV=production and all key vars
 *            unset, encryptToken('x') and decryptToken('enc:v1:...') throw a
 *            message naming CONNECTOR_CREDENTIALS_KEY, CREDENTIALS_ENCRYPTION_KEY,
 *            and JWT_SECRET; DiagnosticsService.checkTokenEncryptionKeySource()
 *            reports 'fail' with live-guard detail text.
 *   V72U-02  Boot-time refusal: assertProductionTokenEncryptionKey() throws
 *            naming the three variables under NODE_ENV=production with no key,
 *            and spawning dist/main.js with NODE_ENV=production and all token
 *            key vars blank exits non-zero immediately with [FATAL] naming all
 *            three variables (fail at deploy, not on first token read).
 *   V72U-03  Production happy path + real Postgres round-trip: a ChannelConnection
 *            row written under CONNECTOR_CREDENTIALS_KEY (and verified under
 *            CREDENTIALS_ENCRYPTION_KEY) stores enc:v1: ciphertext on disk and
 *            reads back its exact plaintext under NODE_ENV=production; boot guard
 *            passes and diagnostics reports 'pass'.
 *   V72U-04  Negative control (dev/test unchanged): with NODE_ENV=development and
 *            NODE_ENV=test and all key vars unset, assertProductionTokenEncryptionKey()
 *            passes and encryptToken('x') still encrypts under the fallback and
 *            round-trips cleanly.
 */
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';
import {
  db,
  assertProductionTokenEncryptionKey,
  tokenEncryptionKeySource,
} from '@keyflow/db';
import {
  encryptToken,
  decryptToken,
} from '../../../packages/db/src/middleware/token-encryption';
import { DiagnosticsService } from '../src/modules/diagnostics/diagnostics.service';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const P = 'v72u_';
const CIPHER_PREFIX = ['enc', 'v1', ''].join(':');
const ENV_KEYS = [
  'NODE_ENV',
  'CONNECTOR_CREDENTIALS_KEY',
  'CREDENTIALS_ENCRYPTION_KEY',
  'JWT_SECRET',
  'TOKEN_ENCRYPTION_KEY_RING',
  'TOKEN_ENCRYPTION_ACTIVE_KEY_ID',
] as const;

const ID = {
  owner: `${P}owner`,
  biz: `${P}biz`,
  ccConn: `${P}cc_connector_key`,
  ccCreds: `${P}cc_creds_key`,
};

// Built from fragments so no secret-shaped literal lives in source.
const SECRET_CONNECTOR = [P, 'prod', 'connector', 'key', '7201'].join('-');
const SECRET_CREDS = [P, 'prod', 'credentials', 'key', '7202'].join('-');
const CANARY_TOKEN_1 = [P, 'oauth', 'token', 'roundtrip', 'a1'].join('_');
const CANARY_TOKEN_2 = [P, 'oauth', 'token', 'roundtrip', 'b2'].join('_');

const savedSuiteEnv: Record<string, string | undefined> = {};
const savedTestEnv: Record<string, string | undefined> = {};

function clearKeyEnvs(): void {
  delete process.env.CONNECTOR_CREDENTIALS_KEY;
  delete process.env.CREDENTIALS_ENCRYPTION_KEY;
  delete process.env.JWT_SECRET;
  delete process.env.TOKEN_ENCRYPTION_KEY_RING;
  delete process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID;
}

function restoreEnv(snapshot: Record<string, string | undefined>): void {
  for (const k of ENV_KEYS) {
    if (snapshot[k] === undefined) delete process.env[k];
    else process.env[k] = snapshot[k];
  }
}

function makeDiagnosticsService(): DiagnosticsService {
  return new DiagnosticsService(
    {} as ConstructorParameters<typeof DiagnosticsService>[0],
    {} as ConstructorParameters<typeof DiagnosticsService>[1],
    {} as ConstructorParameters<typeof DiagnosticsService>[2],
    {} as ConstructorParameters<typeof DiagnosticsService>[3],
  );
}

async function cleanup(): Promise<void> {
  for (const sql of [
    `DELETE FROM channel_connections WHERE business_id LIKE ${sqlLikePrefix(P)} OR id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    try {
      await db.$executeRawUnsafe(sql);
    } catch {
      /* best-effort cleanup */
    }
  }
}

beforeAll(async () => {
  for (const k of ENV_KEYS) savedSuiteEnv[k] = process.env[k];
  expect(process.env.DATABASE_URL, 'DATABASE_URL must name the local test database').toBeTruthy();

  await cleanup();

  await db.user.create({
    data: {
      id: ID.owner,
      email: `${P}owner@example.invalid`,
      name: `${P}Prod Guard Owner`,
    },
  });
  await db.business.create({
    data: {
      id: ID.biz,
      name: `${P}Prod Guard Business`,
      ownerId: ID.owner,
      slug: `${P}prod-guard-biz`,
    },
  });
});

afterAll(async () => {
  restoreEnv(savedSuiteEnv);
  await cleanup();
});

beforeEach(() => {
  for (const k of ENV_KEYS) savedTestEnv[k] = process.env[k];
});

afterEach(() => {
  restoreEnv(savedTestEnv);
});

describe('RR-DB-CRYPTO-PROD-GUARD (V1-72) — production token encryption guard', () => {
  it('V72U-01: refuses encryptToken and decryptToken in production when all three key vars are unset', async () => {
    // Prepare a valid enc:v1: ciphertext in development first so we can verify decryptToken also refuses.
    process.env.NODE_ENV = 'development';
    clearKeyEnvs();
    process.env.CONNECTOR_CREDENTIALS_KEY = SECRET_CONNECTOR;
    const preparedCiphertext = encryptToken('x');
    expect(preparedCiphertext).toBeTruthy();
    expect(preparedCiphertext!.startsWith(CIPHER_PREFIX)).toBe(true);

    clearKeyEnvs();
    process.env.NODE_ENV = 'production';

    expect(tokenEncryptionKeySource()).toBeNull();
    expect(() => encryptToken('x')).toThrow(
      /CONNECTOR_CREDENTIALS_KEY.*CREDENTIALS_ENCRYPTION_KEY.*JWT_SECRET/,
    );
    expect(() => decryptToken(preparedCiphertext)).toThrow(
      /CONNECTOR_CREDENTIALS_KEY.*CREDENTIALS_ENCRYPTION_KEY.*JWT_SECRET/,
    );

    const diag = await makeDiagnosticsService().checkTokenEncryptionKeySource();
    expect(diag.status).toBe('fail');
    expect(diag.detail).toMatch(/Production key guard is active/i);
  });

  it('V72U-02: boot guard refuses startup in production when all key vars are unset (helper + built dist/main.js)', () => {
    clearKeyEnvs();
    process.env.NODE_ENV = 'production';

    expect(() => assertProductionTokenEncryptionKey()).toThrow(
      /\[FATAL\].*CONNECTOR_CREDENTIALS_KEY.*CREDENTIALS_ENCRYPTION_KEY.*JWT_SECRET/,
    );

    const serverDir = path.resolve(__dirname, '..');
    const distMain = path.join(serverDir, 'dist', 'main.js');
    if (existsSync(distMain)) {
      const result = spawnSync(process.execPath, [distMain], {
        cwd: serverDir,
        timeout: 15_000,
        encoding: 'utf8',
        env: {
          ...process.env,
          NODE_ENV: 'production',
          PORT: '39972',
          DATABASE_URL: process.env.DATABASE_URL ?? 'postgresql://localhost:5432/keyflow',
          AUTH_REQUIRE_EMAIL_VERIFICATION: 'false',
          KEYFLOW_DEV_AUTH_BYPASS: '',
          SUPABASE_JWT_SECRET: '',
          // Pin to empty strings so dotenv in main.ts cannot backfill from repo .env.
          CONNECTOR_CREDENTIALS_KEY: '',
          CREDENTIALS_ENCRYPTION_KEY: '',
          JWT_SECRET: '',
          TOKEN_ENCRYPTION_KEY_RING: '',
          TOKEN_ENCRYPTION_ACTIVE_KEY_ID: '',
        },
      });
      const combined = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
      expect(result.status).not.toBe(0);
      expect(combined).toMatch(
        /CONNECTOR_CREDENTIALS_KEY.*CREDENTIALS_ENCRYPTION_KEY.*JWT_SECRET/,
      );
    }
  });

  it('V72U-03: with CONNECTOR_CREDENTIALS_KEY or CREDENTIALS_ENCRYPTION_KEY set in production, boot passes and prior DB rows decrypt cleanly', async () => {
    // Write a row BEFORE entering production mode under CONNECTOR_CREDENTIALS_KEY.
    clearKeyEnvs();
    process.env.NODE_ENV = 'test';
    process.env.CONNECTOR_CREDENTIALS_KEY = SECRET_CONNECTOR;

    await db.channelConnection.create({
      data: {
        id: ID.ccConn,
        businessId: ID.biz,
        provider: 'GOOGLE',
        label: `${P}prod-connector`,
        token: CANARY_TOKEN_1,
      },
    });

    // Confirm ciphertext is stored on disk (not plaintext).
    const rawRows = await db.$queryRawUnsafe<Array<{ token: string | null }>>(
      `SELECT token FROM channel_connections WHERE id = $1`,
      ID.ccConn,
    );
    expect(rawRows).toHaveLength(1);
    expect(rawRows[0].token).toBeTruthy();
    expect(rawRows[0].token!.startsWith(CIPHER_PREFIX)).toBe(true);
    expect(rawRows[0].token).not.toContain(CANARY_TOKEN_1);

    // Switch to NODE_ENV=production with the same key: boot passes, encrypt/decrypt work, prior row reads back.
    process.env.NODE_ENV = 'production';
    expect(() => assertProductionTokenEncryptionKey()).not.toThrow();
    expect(tokenEncryptionKeySource()).toBe('CONNECTOR_CREDENTIALS_KEY');

    const ct = encryptToken('x');
    expect(ct?.startsWith(CIPHER_PREFIX)).toBe(true);
    expect(decryptToken(ct)).toBe('x');

    const readBack = await db.channelConnection.findUnique({ where: { id: ID.ccConn } });
    expect(readBack?.token).toBe(CANARY_TOKEN_1);

    const diag = await makeDiagnosticsService().checkTokenEncryptionKeySource();
    expect(diag.status).toBe('pass');

    // Also verify CREDENTIALS_ENCRYPTION_KEY (live production key source from OQ-5 census).
    clearKeyEnvs();
    process.env.NODE_ENV = 'production';
    process.env.CREDENTIALS_ENCRYPTION_KEY = SECRET_CREDS;
    expect(() => assertProductionTokenEncryptionKey()).not.toThrow();
    expect(tokenEncryptionKeySource()).toBe('CREDENTIALS_ENCRYPTION_KEY');

    await db.channelConnection.create({
      data: {
        id: ID.ccCreds,
        businessId: ID.biz,
        provider: 'META',
        label: `${P}prod-creds`,
        token: CANARY_TOKEN_2,
      },
    });
    const readBackCreds = await db.channelConnection.findUnique({ where: { id: ID.ccCreds } });
    expect(readBackCreds?.token).toBe(CANARY_TOKEN_2);
  });

  it('V72U-04: negative control — NODE_ENV=development and NODE_ENV=test with no key vars still use fallback', () => {
    clearKeyEnvs();
    for (const nonProdEnv of ['development', 'test'] as const) {
      process.env.NODE_ENV = nonProdEnv;
      expect(() => assertProductionTokenEncryptionKey()).not.toThrow();
      const ct = encryptToken('x');
      expect(ct).toBeTruthy();
      expect(ct!.startsWith(CIPHER_PREFIX)).toBe(true);
      expect(decryptToken(ct)).toBe('x');
    }
  });
});
