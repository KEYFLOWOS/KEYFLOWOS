/**
 * LC-D41 Wave 4 (EG-017 / M01 & M02): Zero-Dependency RFC 6238 TOTP MFA & Recovery Codes.
 *
 * Uses Node.js built-in `node:crypto` exclusively (zero third-party libraries).
 * Provides:
 *   - RFC 4648 Base32 secret generation, encoding, and decoding
 *   - RFC 6238 TOTP generation (SHA-1 default for authenticator compatibility, SHA-256/512 supported)
 *   - Constant-time verification (`crypto.timingSafeEqual`) with skew window and
 *     replay-step rejection (`lastAcceptedStep`)
 *   - `otpauth://totp/...` provisioning URI builder
 *   - Single-use SHA-256 hashed recovery code generation & constant-time verification
 */
import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BASE32_LOOKUP = new Map<string, number>(
  [...BASE32_ALPHABET].map((ch, idx) => [ch, idx]),
);

export type TotpAlgorithm = 'sha1' | 'sha256' | 'sha512';

export interface TotpOptions {
  /** Time-step duration in seconds (RFC 6238 default: 30). */
  stepSeconds?: number;
  /** Number of decimal digits (6 or 8; default: 6). */
  digits?: 6 | 8;
  /** HMAC algorithm (default: 'sha1'). */
  algorithm?: TotpAlgorithm;
  /** Timestamp in milliseconds (default: Date.now()). */
  timestampMs?: number;
}

export interface TotpVerifyOptions extends TotpOptions {
  /** Allowed step drift (+/- window steps, default: 1, max: 2). */
  window?: number;
  /**
   * Monotonic replay guard: the last accepted counter step for this user.
   * Any token from a step <= lastAcceptedStep is rejected so a captured OTP
   * cannot be replayed within the same 30-second window.
   */
  lastAcceptedStep?: number | null;
}

export interface TotpVerifyResult {
  valid: boolean;
  /** Accepted counter step when valid (persist as next `lastAcceptedStep`). */
  acceptedStep: number | null;
  /** Step offset (-window..+window) when valid. */
  delta: number | null;
  reason: 'OK' | 'INVALID_FORMAT' | 'INVALID_SECRET' | 'REPLAYED_STEP' | 'MISMATCH';
}

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(encoded: string): Buffer {
  const cleaned = encoded.toUpperCase().replace(/[\s=-]+/g, '');
  if (!cleaned) {
    throw new Error('Base32 secret must not be empty');
  }
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_LOOKUP.get(ch);
    if (idx === undefined) {
      throw new Error(`Invalid Base32 character: ${ch}`);
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/**
 * Generates a CSPRNG Base32-encoded TOTP shared secret (default 20 bytes = 160 bits per RFC 4226).
 */
export function generateTotpSecret(numBytes = 20): string {
  if (!Number.isInteger(numBytes) || numBytes < 16 || numBytes > 64) {
    throw new Error('TOTP secret length must be between 16 and 64 bytes');
  }
  return base32Encode(randomBytes(numBytes));
}

export function computeTotpForCounter(
  secretBytes: Buffer,
  counter: number,
  digits: 6 | 8 = 6,
  algorithm: TotpAlgorithm = 'sha1',
): string {
  if (!Number.isSafeInteger(counter) || counter < 0) {
    throw new Error('TOTP counter must be a non-negative safe integer');
  }
  const counterBuf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  counterBuf.writeUInt32BE(high, 0);
  counterBuf.writeUInt32BE(low, 4);

  const digest = createHmac(algorithm, secretBytes).update(counterBuf).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);

  const modulo = digits === 8 ? 100_000_000 : 1_000_000;
  return String(binary % modulo).padStart(digits, '0');
}

export function generateTotpCode(secretBase32: string, opts: TotpOptions = {}): string {
  const stepSeconds = opts.stepSeconds ?? 30;
  const digits = opts.digits ?? 6;
  const algorithm = opts.algorithm ?? 'sha1';
  const timestampMs = opts.timestampMs ?? Date.now();
  const counter = Math.floor(timestampMs / 1000 / stepSeconds);
  return computeTotpForCounter(base32Decode(secretBase32), counter, digits, algorithm);
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Verifies a user-supplied TOTP token with constant-time comparison and monotonic
 * replay protection (`lastAcceptedStep`).
 */
export function verifyTotpCode(
  secretBase32: string,
  candidateToken: string,
  opts: TotpVerifyOptions = {},
): TotpVerifyResult {
  const stepSeconds = opts.stepSeconds ?? 30;
  const digits = opts.digits ?? 6;
  const algorithm = opts.algorithm ?? 'sha1';
  const window = Math.min(2, Math.max(0, Math.floor(opts.window ?? 1)));
  const timestampMs = opts.timestampMs ?? Date.now();
  const lastAcceptedStep = opts.lastAcceptedStep ?? null;

  const normalized = typeof candidateToken === 'string' ? candidateToken.replace(/\s+/g, '') : '';
  if (normalized.length !== digits || !/^\d+$/.test(normalized)) {
    return { valid: false, acceptedStep: null, delta: null, reason: 'INVALID_FORMAT' };
  }

  let secretBytes: Buffer;
  try {
    secretBytes = base32Decode(secretBase32);
    if (secretBytes.length < 10) {
      return { valid: false, acceptedStep: null, delta: null, reason: 'INVALID_SECRET' };
    }
  } catch (__nfErr) { __kfNfLogger.warn(`[totp-mfa.util] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
    return { valid: false, acceptedStep: null, delta: null, reason: 'INVALID_SECRET' };
  }

  const baseCounter = Math.floor(timestampMs / 1000 / stepSeconds);
  for (let delta = -window; delta <= window; delta++) {
    const step = baseCounter + delta;
    if (step < 0) continue;
    const expected = computeTotpForCounter(secretBytes, step, digits, algorithm);
    if (timingSafeStringEqual(normalized, expected)) {
      if (lastAcceptedStep !== null && step <= lastAcceptedStep) {
        return { valid: false, acceptedStep: null, delta: null, reason: 'REPLAYED_STEP' };
      }
      return { valid: true, acceptedStep: step, delta, reason: 'OK' };
    }
  }

  return { valid: false, acceptedStep: null, delta: null, reason: 'MISMATCH' };
}

export function buildOtpAuthUri(params: {
  issuer: string;
  accountName: string;
  secretBase32: string;
  digits?: 6 | 8;
  stepSeconds?: number;
  algorithm?: TotpAlgorithm;
}): string {
  const issuer = params.issuer.trim();
  const account = params.accountName.trim();
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  const query = new URLSearchParams({
    secret: params.secretBase32.toUpperCase().replace(/\s+/g, ''),
    issuer,
    algorithm: (params.algorithm ?? 'sha1').toUpperCase(),
    digits: String(params.digits ?? 6),
    period: String(params.stepSeconds ?? 30),
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

export interface RecoveryCodeBundle {
  /** Plaintext recovery codes to display ONCE to the user on enrollment. */
  plaintextCodes: string[];
  /** SHA-256 hex digests safe to persist at rest. */
  hashedCodes: string[];
}

export function hashRecoveryCode(code: string): string {
  const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return createHash('sha256').update(`keyflow-recovery-v1:${normalized}`).digest('hex');
}

/**
 * Generates single-use human-readable recovery codes (e.g. `ABCD-EFGH`) and their
 * SHA-256 hashes for storage.
 */
export function generateRecoveryCodes(count = 10): RecoveryCodeBundle {
  if (!Number.isInteger(count) || count < 1 || count > 20) {
    throw new Error('Recovery code count must be between 1 and 20');
  }
  const plaintextCodes: string[] = [];
  const hashedCodes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = base32Encode(randomBytes(5)).slice(0, 8);
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
    plaintextCodes.push(formatted);
    hashedCodes.push(hashRecoveryCode(formatted));
  }
  return { plaintextCodes, hashedCodes };
}

/**
 * Verifies a recovery code in constant time across the full hash list and returns
 * the remaining unused hashes when valid (single-use consumption).
 */
export function consumeRecoveryCode(
  candidateCode: string,
  storedHashes: readonly string[],
): { valid: boolean; remainingHashes: string[] } {
  if (typeof candidateCode !== 'string' || !candidateCode.trim()) {
    return { valid: false, remainingHashes: [...storedHashes] };
  }
  const candidateHash = hashRecoveryCode(candidateCode);
  let matchedIndex = -1;
  for (let i = 0; i < storedHashes.length; i++) {
    if (timingSafeStringEqual(candidateHash, storedHashes[i])) {
      matchedIndex = i;
    }
  }
  if (matchedIndex === -1) {
    return { valid: false, remainingHashes: [...storedHashes] };
  }
  return {
    valid: true,
    remainingHashes: storedHashes.filter((_, idx) => idx !== matchedIndex),
  };
}
