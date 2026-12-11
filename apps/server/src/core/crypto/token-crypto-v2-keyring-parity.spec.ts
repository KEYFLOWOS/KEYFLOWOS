import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  decryptConnectorCredentials,
  encryptConnectorCredentials,
} from '../connectors/connector-credentials.service';
import {
  decryptCredentials as decryptSupplierCredentials,
  encryptCredentials as encryptSupplierCredentials,
} from '../../modules/supplier/credentials.util';

const SAVED_ENV_KEYS = [
  'TOKEN_ENCRYPTION_KEY_RING',
  'TOKEN_ENCRYPTION_ACTIVE_KEY_ID',
  'CONNECTOR_CREDENTIALS_KEY',
  'CREDENTIALS_ENCRYPTION_KEY',
  'JWT_SECRET',
  'NODE_ENV',
] as const;

describe('EG-016: unified TOKEN_ENCRYPTION_KEY_RING enc:v2 parity across credential stores', () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of SAVED_ENV_KEYS) {
      saved[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of SAVED_ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it('connector-credentials supports enc:v2 key-ring sealing, rotation, AAD tamper refusal, and zero-downtime enc:v1 fallback', () => {
    process.env.CONNECTOR_CREDENTIALS_KEY = 'legacy-connector-secret-1';
    const legacyCt = encryptConnectorCredentials({ apiKey: 'sk-legacy' });
    expect(legacyCt).toMatch(/^enc:v1:/);

    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({
      k1: 'ring-secret-alpha-2026',
      k2: 'ring-secret-beta-2026',
    });
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k1';

    // Zero-downtime decryption of pre-ring enc:v1 ciphertext
    expect(decryptConnectorCredentials(legacyCt)).toEqual({ apiKey: 'sk-legacy' });

    const v2k1 = encryptConnectorCredentials({ apiKey: 'sk-v2-k1', secret: 'shh' });
    expect(v2k1).toMatch(/^enc:v2:k1:/);
    expect(decryptConnectorCredentials(v2k1)).toEqual({ apiKey: 'sk-v2-k1', secret: 'shh' });

    // Key rotation: activate k2 while retaining k1 in ring
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 'k2';
    const v2k2 = encryptConnectorCredentials({ apiKey: 'sk-v2-k2' });
    expect(v2k2).toMatch(/^enc:v2:k2:/);
    expect(decryptConnectorCredentials(v2k1)).toEqual({ apiKey: 'sk-v2-k1', secret: 'shh' });
    expect(decryptConnectorCredentials(v2k2)).toEqual({ apiKey: 'sk-v2-k2' });

    // GCM AAD binds key ID — rewriting k1 -> k2 must fail authentication
    const tamperedKid = v2k1.replace(/^enc:v2:k1:/, 'enc:v2:k2:');
    expect(() => decryptConnectorCredentials(tamperedKid)).toThrow();

    // Removing k1 fails closed with unknown key id
    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({ k2: 'ring-secret-beta-2026' });
    expect(() => decryptConnectorCredentials(v2k1)).toThrow(/Unknown token encryption key id: k1/);
  });

  it('supplier credentials.util supports enc:v2 key-ring sealing, rotation, AAD tamper refusal, and zero-downtime enc:v1 fallback', () => {
    process.env.CREDENTIALS_ENCRYPTION_KEY = 'legacy-supplier-secret-1';
    const legacyCt = encryptSupplierCredentials({ token: 'sup-legacy' });
    expect(legacyCt).toMatch(/^enc:v1:/);

    process.env.TOKEN_ENCRYPTION_KEY_RING = JSON.stringify({
      s1: 'supplier-ring-secret-1',
      s2: 'supplier-ring-secret-2',
    });
    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 's1';

    expect(decryptSupplierCredentials(legacyCt)).toEqual({ token: 'sup-legacy' });

    const v2s1 = encryptSupplierCredentials({ token: 'sup-v2-s1' });
    expect(v2s1).toMatch(/^enc:v2:s1:/);
    expect(decryptSupplierCredentials(v2s1)).toEqual({ token: 'sup-v2-s1' });

    process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID = 's2';
    const v2s2 = encryptSupplierCredentials({ token: 'sup-v2-s2' });
    expect(v2s2).toMatch(/^enc:v2:s2:/);
    expect(decryptSupplierCredentials(v2s1)).toEqual({ token: 'sup-v2-s1' });
    expect(decryptSupplierCredentials(v2s2)).toEqual({ token: 'sup-v2-s2' });

    const tamperedKid = v2s1.replace(/^enc:v2:s1:/, 'enc:v2:s2:');
    expect(() => decryptSupplierCredentials(tamperedKid)).toThrow();

    // Fail-closed on active key id without ring
    delete process.env.TOKEN_ENCRYPTION_KEY_RING;
    expect(() => encryptSupplierCredentials({ token: 'x' })).toThrow(/TOKEN_ENCRYPTION_ACTIVE_KEY_ID/);
  });
});
