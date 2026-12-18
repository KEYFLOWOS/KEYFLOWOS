import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';
import { Logger } from '@nestjs/common';

const logger = new Logger('CredentialsUtil');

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
const LEGACY_DEV_FALLBACK_SECRET = 'dev-only-local-key';

function isValidKeyId(kid: string): boolean {
  return VALID_KEY_ID.test(kid) && !FORBIDDEN_KEY_IDS.has(kid);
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
  } catch (__nfErr) { __kfNfLogger.warn(`[credentials.util] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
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
    if (
      typeof secret !== 'string' ||
      !secret.trim() ||
      secret.trim() === DEV_FALLBACK_SECRET ||
      secret.trim() === LEGACY_DEV_FALLBACK_SECRET
    ) {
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

function parseV2Payload(value: string): { keyId: string; payload: string } | null {
  if (!value.startsWith(V2_PREFIX)) return null;
  const sep = value.indexOf(':', V2_PREFIX.length);
  if (sep === -1) return null;
  const keyId = value.slice(V2_PREFIX.length, sep);
  const payload = value.slice(sep + 1);
  if (!isValidKeyId(keyId) || !payload) return null;
  return { keyId, payload };
}

const derivedKeys = new Map<string, Buffer>();

function deriveOnce(secret: string): Buffer {
  let key = derivedKeys.get(secret);
  if (!key) {
    key = scryptSync(secret, 'supplier-credentials-salt', KEY_LENGTH);
    derivedKeys.set(secret, key);
  }
  return key;
}

function getLegacySecret(): string | undefined {
  for (const envVar of ['CREDENTIALS_ENCRYPTION_KEY', 'JWT_SECRET'] as const) {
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
      throw new Error('CREDENTIALS_ENCRYPTION_KEY or JWT_SECRET must be set in production');
    }
    logger.warn('CREDENTIALS_ENCRYPTION_KEY is not set — using dev-only fallback. Set a proper key for production.');
    return deriveOnce(LEGACY_DEV_FALLBACK_SECRET);
  }
  return deriveOnce(secret);
}

function decryptBuffer(data: Buffer, key: Buffer, aad?: string): Record<string, unknown> {
  if (data.length < IV_LENGTH + TAG_LENGTH) {
    throw new Error('Malformed encrypted supplier credential payload');
  }
  const iv = data.subarray(0, IV_LENGTH);
  const tag = data.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const ciphertext = data.subarray(IV_LENGTH + TAG_LENGTH);

  const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH });
  if (aad !== undefined) {
    decipher.setAAD(Buffer.from(aad, 'utf8'));
  }
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8'));
}

export function encryptCredentials(data: Record<string, unknown>): string {
  const keyRing = parseKeyRing();
  const key = keyRing ? deriveOnce(keyRing.ring.get(keyRing.activeKeyId)!) : getDerivedKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH });
  if (keyRing) {
    cipher.setAAD(Buffer.from(`${V2_PREFIX}${keyRing.activeKeyId}`, 'utf8'));
  }
  const plaintext = JSON.stringify(data);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const combined = Buffer.concat([iv, tag, encrypted]).toString('base64');
  return keyRing ? `${V2_PREFIX}${keyRing.activeKeyId}:${combined}` : `${PREFIX}${combined}`;
}

export function decryptCredentials(encrypted: string): Record<string, unknown> {
  if (encrypted && encrypted.startsWith(V2_PREFIX)) {
    const parsed = parseV2Payload(encrypted);
    if (!parsed) throw new Error('Malformed enc:v2 supplier credential ciphertext');
    const keyRing = parseKeyRing();
    const secret = keyRing?.ring.get(parsed.keyId);
    if (!secret) {
      throw new Error(`Unknown token encryption key id: ${parsed.keyId}`);
    }
    return decryptBuffer(
      Buffer.from(parsed.payload, 'base64'),
      deriveOnce(secret),
      `${V2_PREFIX}${parsed.keyId}`,
    );
  }
  if (!encrypted || !encrypted.startsWith(PREFIX)) {
    logger.warn('Credentials are not encrypted or in unexpected format');
    try {
      return JSON.parse(encrypted);
    } catch (__nfErr) { __kfNfLogger.warn(`[credentials.util] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
      return {};
    }
  }

  const data = Buffer.from(encrypted.slice(PREFIX.length), 'base64');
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
        return decryptBuffer(data, deriveOnce(secret));
      } catch (err: unknown) {
        lastError = err;
      }
    }
    throw lastError;
  }
  return decryptBuffer(data, getDerivedKey());
}
