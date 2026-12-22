import { logNonFatalError } from '../observability/non-fatal-error';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32;
const IV_LENGTH = 16;
const TAG_LENGTH = 16;
const PREFIX = 'enc:v1:';
const V2_PREFIX = 'enc:v2:';
const VALID_KEY_ID = /^[A-Za-z0-9_-]{1,32}$/;
const FORBIDDEN_KEY_IDS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty',
]);
const DEV_FALLBACK_SECRET = 'dev-only-local-key-not-for-production';

function isValidKeyId(kid: string): boolean {
  return VALID_KEY_ID.test(kid) && !FORBIDDEN_KEY_IDS.has(kid);
}

export interface TokenKeyVersionInfo {
  format: 'plaintext' | 'v1' | 'v2';
  keyId: string | null;
  needsRotation: boolean;
}

interface ParsedKeyRing {
  ring: Map<string, string>;
  activeKeyId: string;
}

function parseKeyRing(): ParsedKeyRing | null {
  const rawRing = process.env.TOKEN_ENCRYPTION_KEY_RING?.trim();
  const rawActiveKeyId = process.env.TOKEN_ENCRYPTION_ACTIVE_KEY_ID?.trim();
  if (!rawRing) {
    if (rawActiveKeyId) {
      throw new Error('TOKEN_ENCRYPTION_ACTIVE_KEY_ID is set without TOKEN_ENCRYPTION_KEY_RING');
    }
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawRing);
  } catch (__nfErr) { logNonFatalError('token-crypto', __nfErr);
    throw new Error('Invalid TOKEN_ENCRYPTION_KEY_RING: must be a JSON object mapping key IDs to secrets', { cause: __nfErr });
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid TOKEN_ENCRYPTION_KEY_RING: must be a non-empty JSON object');
  }
  const ring = new Map<string, string>();
  for (const [kid, secret] of Object.entries(parsed as Record<string, unknown>)) {
    if (!isValidKeyId(kid)) {
      throw new Error(`Invalid TOKEN_ENCRYPTION_KEY_RING key id: ${kid}`);
    }
    if (typeof secret !== 'string' || !secret.trim() || secret.trim() === DEV_FALLBACK_SECRET) {
      throw new Error(`Invalid TOKEN_ENCRYPTION_KEY_RING secret for key id: ${kid}`);
    }
    ring.set(kid, secret);
  }
  if (ring.size === 0) {
    throw new Error('Invalid TOKEN_ENCRYPTION_KEY_RING: must contain at least one key');
  }

  const activeKeyId = rawActiveKeyId ?? '';
  if (!activeKeyId || !isValidKeyId(activeKeyId) || !ring.has(activeKeyId)) {
    throw new Error('TOKEN_ENCRYPTION_ACTIVE_KEY_ID must name an entry present in TOKEN_ENCRYPTION_KEY_RING');
  }
  return { ring, activeKeyId };
}

function parseV2Token(value: string): { keyId: string; payload: string } | null {
  if (!value.startsWith(V2_PREFIX)) return null;
  const sep = value.indexOf(':', V2_PREFIX.length);
  if (sep === -1) return null;
  const keyId = value.slice(V2_PREFIX.length, sep);
  const payload = value.slice(sep + 1);
  if (!isValidKeyId(keyId) || !payload) return null;
  return { keyId, payload };
}

function getLegacySecret(): string | undefined {
  for (const envVar of [
    'CONNECTOR_CREDENTIALS_KEY',
    'CREDENTIALS_ENCRYPTION_KEY',
    'DRIVE_TOKEN_ENCRYPTION_SECRET',
    'JWT_SECRET',
  ] as const) {
    const raw = process.env[envVar];
    const trimmed = raw?.trim();
    if (trimmed && trimmed !== DEV_FALLBACK_SECRET) {
      return raw;
    }
  }
  return undefined;
}

function getDerivedKey(): Buffer {
  const secret = getLegacySecret();
  if (!secret) {
    if ((process.env.NODE_ENV ?? '').trim().toLowerCase() === 'production') {
      throw new Error(
        'CONNECTOR_CREDENTIALS_KEY or CREDENTIALS_ENCRYPTION_KEY or JWT_SECRET must be set in production',
      );
    }
    return deriveOnce(DEV_FALLBACK_SECRET);
  }
  return deriveOnce(secret);
}

// scryptSync is synchronous and deliberately slow; deriving on every encrypt
// and decrypt blocked the event loop once per token. The key is a pure function
// of (secret, salt), so it is derived once per secret value; a rotated secret is
// a new cache key, so rotation behaves exactly as before.
const derivedKeys = new Map<string, Buffer>();

function deriveOnce(secret: string): Buffer {
  let key = derivedKeys.get(secret);
  if (!key) {
    key = scryptSync(secret, 'keyflow-token-salt-v1', KEY_LENGTH);
    derivedKeys.set(secret, key);
  }
  return key;
}

function sealWithActiveKey(plaintext: string): string {
  const keyRing = parseKeyRing();
  const key = keyRing ? deriveOnce(keyRing.ring.get(keyRing.activeKeyId)!) : getDerivedKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH });
  if (keyRing) {
    cipher.setAAD(Buffer.from(`${V2_PREFIX}${keyRing.activeKeyId}`, 'utf8'));
  }
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const body = Buffer.concat([iv, tag, encrypted]).toString('base64');
  return keyRing ? `${V2_PREFIX}${keyRing.activeKeyId}:${body}` : `${PREFIX}${body}`;
}

function decryptBufferWithKey(data: Buffer, key: Buffer, aad?: string): string {
  if (data.length < IV_LENGTH + TAG_LENGTH) {
    const err = new Error('Malformed encrypted token payload') as NodeJS.ErrnoException;
    err.code = 'ERR_CRYPTO_INVALID_ARG_VALUE';
    throw err;
  }
  const iv = data.subarray(0, IV_LENGTH);
  const tag = data.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const encrypted = data.subarray(IV_LENGTH + TAG_LENGTH);
  const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH });
  if (aad !== undefined) {
    decipher.setAAD(Buffer.from(aad, 'utf8'));
  }
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Encrypt a plaintext string. Returns a prefixed base64 blob (`enc:v2:<kid>:`
 * when `TOKEN_ENCRYPTION_KEY_RING` is configured, else `enc:v1:`).
 * Safe to store in the database. Idempotent: already-encrypted
 * tokens are returned unchanged.
 */
export function encryptToken(plaintext: string | null | undefined): string | null {
  if (!plaintext) return plaintext ?? null;
  const keyRing = parseKeyRing();
  if (!keyRing) getDerivedKey();
  if (isTokenEncrypted(plaintext)) return plaintext;
  return sealWithActiveKey(plaintext);
}

/**
 * Decrypt a token. Handles:
 * 1. Versioned key-ring tokens (`enc:v2:<kid>:`) with GCM AAD binding
 * 2. Legacy v1 encrypted tokens (`enc:v1:`) with zero-downtime ring fallback
 * 3. Legacy plaintext tokens (backwards compatible)
 * 4. null/undefined inputs
 */
export function decryptToken(ciphertext: string | null | undefined): string | null {
  if (!ciphertext) return null;
  if (ciphertext.startsWith(V2_PREFIX)) {
    const parsed = parseV2Token(ciphertext);
    if (!parsed) throw new Error('Malformed enc:v2 token ciphertext');
    const keyRing = parseKeyRing();
    const secret = keyRing?.ring.get(parsed.keyId);
    if (!secret) {
      throw new Error(`Unknown token encryption key id: ${parsed.keyId}`);
    }
    const data = Buffer.from(parsed.payload, 'base64');
    return decryptBufferWithKey(data, deriveOnce(secret), `${V2_PREFIX}${parsed.keyId}`);
  }
  if (!ciphertext.startsWith(PREFIX)) {
    return ciphertext;
  }
  const data = Buffer.from(ciphertext.slice(PREFIX.length), 'base64');
  const keyRing = parseKeyRing();
  if (keyRing) {
    const candidates: string[] = [
      keyRing.ring.get(keyRing.activeKeyId)!,
      ...[...keyRing.ring.entries()]
        .filter(([kid]) => kid !== keyRing.activeKeyId)
        .map(([, secret]) => secret),
    ];
    const legacySecret = getLegacySecret();
    if (legacySecret && !candidates.includes(legacySecret)) {
      candidates.push(legacySecret);
    }
    let lastError: unknown;
    for (const secret of candidates) {
      try {
        return decryptBufferWithKey(data, deriveOnce(secret));
      } catch (err: unknown) {
        lastError = err;
      }
    }
    throw lastError;
  }
  return decryptBufferWithKey(data, getDerivedKey());
}

/**
 * Returns true if the token appears to be encrypted (`enc:v1:` or `enc:v2:<kid>:`).
 */
export function isTokenEncrypted(ciphertext: string | null | undefined): boolean {
  return Boolean(ciphertext && (ciphertext.startsWith(PREFIX) || parseV2Token(ciphertext) !== null));
}

export function inspectTokenKeyVersion(value: string | null | undefined): TokenKeyVersionInfo {
  if (!value) return { format: 'plaintext', keyId: null, needsRotation: false };
  let activeKeyId: string | null;
  try {
    activeKeyId = parseKeyRing()?.activeKeyId ?? null;
  } catch (__nfErr) { logNonFatalError('token-crypto', __nfErr);
    activeKeyId = null;
  }
  const v2 = parseV2Token(value);
  if (v2) {
    return { format: 'v2', keyId: v2.keyId, needsRotation: v2.keyId !== activeKeyId };
  }
  if (value.startsWith(PREFIX)) {
    return { format: 'v1', keyId: null, needsRotation: activeKeyId !== null };
  }
  return { format: 'plaintext', keyId: null, needsRotation: true };
}

export function reencryptToken(value: string | null | undefined): string | null {
  if (!value) return value ?? null;
  const keyRing = parseKeyRing();
  const plaintext = decryptToken(value);
  if (plaintext === null) return null;
  if (keyRing) {
    const info = inspectTokenKeyVersion(value);
    if (info.format === 'v2' && info.keyId === keyRing.activeKeyId) {
      return value;
    }
  }
  return sealWithActiveKey(plaintext);
}
