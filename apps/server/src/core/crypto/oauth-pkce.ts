import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

const PKCE_SEAL_PREFIX = 'pkce:v1:';
const PKCE_IV_LENGTH = 12;
const PKCE_TAG_LENGTH = 16;

export interface PkcePair {
  codeVerifier: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
}

/**
 * Generates an RFC 7636 PKCE verifier/challenge pair using SHA-256 (`S256`).
 */
export function generatePkcePair(): PkcePair {
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge, codeChallengeMethod: 'S256' };
}

function derivePkceKey(stateSecret: string): Buffer {
  return createHash('sha256').update(`keyflow-oauth-pkce-v1:${stateSecret}`).digest();
}

/**
 * Seals a PKCE `code_verifier` with AES-256-GCM under a key derived from the
 * flow's `stateSecret`, allowing stateless multi-replica OAuth callbacks without
 * exposing the plaintext verifier inside the browser redirect `state` URL.
 */
export function sealPkceVerifier(codeVerifier: string, stateSecret: string): string {
  if (!stateSecret) throw new Error('PKCE sealing requires a non-empty stateSecret');
  const key = derivePkceKey(stateSecret);
  const iv = randomBytes(PKCE_IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(codeVerifier, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PKCE_SEAL_PREFIX + Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

/**
 * Authenticates and unseals a PKCE `code_verifier`. Returns `null` if the value
 * is malformed, tampered, or sealed under a different secret.
 */
export function unsealPkceVerifier(sealed: string, stateSecret: string): string | null {
  if (!stateSecret || typeof sealed !== 'string' || !sealed.startsWith(PKCE_SEAL_PREFIX)) {
    return null;
  }
  try {
    const raw = Buffer.from(sealed.slice(PKCE_SEAL_PREFIX.length), 'base64url');
    if (raw.length <= PKCE_IV_LENGTH + PKCE_TAG_LENGTH) return null;
    const iv = raw.subarray(0, PKCE_IV_LENGTH);
    const tag = raw.subarray(PKCE_IV_LENGTH, PKCE_IV_LENGTH + PKCE_TAG_LENGTH);
    const ciphertext = raw.subarray(PKCE_IV_LENGTH + PKCE_TAG_LENGTH);
    const key = derivePkceKey(stateSecret);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return plaintext.length > 0 ? plaintext : null;
  } catch (__nfErr) { __kfNfLogger.warn(`[oauth-pkce] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
    return null;
  }
}
