import { logNonFatalError } from '../observability/non-fatal-error';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import type { ConnectorCredentialField, ConnectorType } from './connector.interface';

/**
 * Stores per-connector credentials (API keys, access tokens, OAuth tokens, etc.) inside
 * `ConnectorStatus.metadata.encryptedCredentials` using AES-256-GCM. This replaces the legacy
 * pattern of writing plaintext keys onto `Business.metaData`.
 *
 * The plaintext is never returned to clients — only `getMaskedCredentials` is exposed via
 * the API, which returns a "•••• <last4>" preview per secret field. Connectors call
 * `getCredentials` server-side to read the raw values when they need to make API calls.
 */

const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32;
const IV_LENGTH = 16;
const TAG_LENGTH = 16;
const PREFIX = 'enc:v1:';
const SALT = 'connector-credentials-salt';

@Injectable()
export class ConnectorCredentialsService {
  private readonly logger = new Logger(ConnectorCredentialsService.name);

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /**
   * Encrypt + persist credentials for a connector. Marks the ConnectorStatus row as
   * connected and records the optional `accountLabel` for display in the dashboard.
   *
   * SWEEP-P0-SCOPES round 2 class repair (CLASS A; WHP-1, WHP-2): `boundBy` records the member who
   * bound the account (the export's receiver; core/connectors/connector-exports.ts). A save that names
   * no binder (a webhook secret added beside the stored credentials) keeps the one recorded.
   */
  async setCredentials(
    businessId: string,
    connectorType: ConnectorType,
    values: Record<string, string>,
    opts: { accountLabel?: string; boundBy?: string } = {},
  ): Promise<void> {
    const encrypted = encrypt(values);
    const existing = await this.prisma.client.connectorStatus.findUnique({
      where: { businessId_connectorType: { businessId, connectorType } },
      select: { metadata: true },
    });
    const existingMeta: Record<string, unknown> =
      typeof existing?.metadata === 'object' && existing?.metadata !== null
        ? { ...(existing.metadata as Record<string, unknown>) }
        : {};
    // Scrub any legacy plaintext copies of credential fields being sealed into encryptedCredentials.
    for (const key of Object.keys(values)) {
      if (key !== 'encryptedCredentials' && key !== 'boundBy') {
        delete existingMeta[key];
      }
    }
    const merged = {
      ...existingMeta,
      encryptedCredentials: encrypted,
      ...(opts.boundBy ? { boundBy: opts.boundBy } : {}),
    };
    await this.prisma.client.connectorStatus.upsert({
      where: { businessId_connectorType: { businessId, connectorType } },
      create: {
        businessId,
        connectorType,
        status: 'connected',
        connectedAt: new Date(),
        connectedAccount: opts.accountLabel ?? null,
        metadata: merged,
      },
      update: {
        status: 'connected',
        connectedAt: new Date(),
        connectedAccount: opts.accountLabel ?? undefined,
        metadata: merged,
        lastError: null,
        lastErrorAt: null,
        errorCount: 0,
      },
    });
  }

  /**
   * Decrypt and return the stored credentials. Returns `null` if no credentials exist.
   */
  async getCredentials(
    businessId: string,
    connectorType: ConnectorType,
  ): Promise<Record<string, string> | null> {
    const row = await this.prisma.client.connectorStatus.findUnique({
      where: { businessId_connectorType: { businessId, connectorType } },
      select: { metadata: true },
    });
    if (!row?.metadata || typeof row.metadata !== 'object') return null;
    const raw = (row.metadata as Record<string, unknown>).encryptedCredentials;
    if (typeof raw !== 'string' || !raw.length) return null;
    try {
      return decrypt(raw);
    } catch (err: any) {
      this.logger.error(`Failed to decrypt ${connectorType} credentials for ${businessId}: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }

  /**
   * Returns a per-field preview suitable for sending back to the browser:
   *  - Secret fields (`secret: true`) are masked: `•••• <last4>` (or empty when not set).
   *  - Non-secret fields are returned as-is so the user can confirm what's stored.
   */
  async getMaskedCredentials(
    businessId: string,
    connectorType: ConnectorType,
    schema: ConnectorCredentialField[],
  ): Promise<Record<string, string>> {
    const stored = (await this.getCredentials(businessId, connectorType)) ?? {};
    const out: Record<string, string> = {};
    for (const field of schema) {
      const raw = stored[field.key];
      if (!raw) {
        out[field.key] = '';
      } else if (field.secret) {
        out[field.key] = raw.length > 4 ? `•••• ${raw.slice(-4)}` : '••••';
      } else {
        out[field.key] = raw;
      }
    }
    return out;
  }

  async hasCredentials(businessId: string, connectorType: ConnectorType): Promise<boolean> {
    const creds = await this.getCredentials(businessId, connectorType);
    if (!creds) return false;
    return Object.values(creds).some((v) => typeof v === 'string' && v.length > 0);
  }

  async clearCredentials(businessId: string, connectorType: ConnectorType): Promise<void> {
    const existing = await this.prisma.client.connectorStatus.findUnique({
      where: { businessId_connectorType: { businessId, connectorType } },
      select: { metadata: true },
    });
    const meta = (typeof existing?.metadata === 'object' && existing?.metadata !== null
      ? { ...(existing.metadata as Record<string, unknown>) }
      : {}) as Record<string, unknown>;
    delete meta.encryptedCredentials;
    // the account is gone, and with it its receiver (round 2, CLASS A)
    delete meta.boundBy;
    await this.prisma.client.connectorStatus.upsert({
      where: { businessId_connectorType: { businessId, connectorType } },
      create: { businessId, connectorType, status: 'disconnected', metadata: meta },
      update: { status: 'disconnected', metadata: meta, connectedAccount: null, connectedAt: null },
    });
  }

  /**
   * Helper that connectors use to read a single credential value with backwards-compatible
   * fallback to `Business.metaData[<legacyKey>]`. This allows existing dev/test installs
   * (which used the manually-pasted token pattern) to keep working while we migrate.
   */
  async readCredential(
    businessId: string,
    connectorType: ConnectorType,
    key: string,
    legacyMetaKey?: string,
  ): Promise<string | null> {
    const stored = await this.getCredentials(businessId, connectorType);
    const fromStore = stored?.[key];
    if (fromStore) return fromStore;
    if (!legacyMetaKey) return null;
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { metaData: true },
    });
    const meta = (business?.metaData as Record<string, unknown> | null) ?? {};
    const legacy = meta[legacyMetaKey];
    return typeof legacy === 'string' && legacy.length ? legacy : null;
  }
}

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
  } catch (__nfErr) { logNonFatalError('connector-credentials.service', __nfErr);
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
    key = scryptSync(secret, SALT, KEY_LENGTH);
    derivedKeys.set(secret, key);
  }
  return key;
}

function getLegacySecret(): string | undefined {
  for (const envVar of [
    'CONNECTOR_CREDENTIALS_KEY',
    'CREDENTIALS_ENCRYPTION_KEY',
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
      throw new Error('CONNECTOR_CREDENTIALS_KEY or JWT_SECRET must be set in production');
    }
    return deriveOnce(LEGACY_DEV_FALLBACK_SECRET);
  }
  return deriveOnce(secret);
}

function decryptBuffer(data: Buffer, key: Buffer, aad?: string): Record<string, string> {
  if (data.length < IV_LENGTH + TAG_LENGTH) {
    throw new Error('Malformed encrypted connector credential payload');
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
  const parsed = JSON.parse(decrypted.toString('utf8')) as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

export function encryptConnectorCredentials(data: Record<string, unknown>): string {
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
  const body = Buffer.concat([iv, tag, encrypted]).toString('base64');
  return keyRing ? `${V2_PREFIX}${keyRing.activeKeyId}:${body}` : `${PREFIX}${body}`;
}

export function decryptConnectorCredentials(payload: string): Record<string, string> {
  if (payload.startsWith(V2_PREFIX)) {
    const parsed = parseV2Payload(payload);
    if (!parsed) throw new Error('Malformed enc:v2 connector credential ciphertext');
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
  if (!payload.startsWith(PREFIX)) {
    try {
      return JSON.parse(payload);
    } catch (__nfErr) { logNonFatalError('connector-credentials.service', __nfErr);
      return {};
    }
  }
  const data = Buffer.from(payload.slice(PREFIX.length), 'base64');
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

function encrypt(data: Record<string, unknown>): string {
  return encryptConnectorCredentials(data);
}

function decrypt(payload: string): Record<string, string> {
  return decryptConnectorCredentials(payload);
}
