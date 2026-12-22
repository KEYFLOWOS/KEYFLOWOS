/**
 * UH-01 / Component C1 — Pure RFC 8785 JSON Canonicalization Scheme (JCS)
 * composed with KEYFLOWOS's existing isomorphic FIPS 180-4 `sha256Hex`
 * (`packages/shared/src/self-model/bitemporal.ts`).
 *
 * Zero third-party dependencies. Zero Node-only imports. Zero LLM calls.
 * Runs identically in Node.js server, Next.js browser, Service Worker, and
 * Manifest V3 browser extensions.
 */
import { sha256Hex } from '../self-model/bitemporal';

const MAX_JCS_DEPTH = 64;

/**
 * Serializes a JSON-compatible value according to RFC 8785 (JCS):
 * - Object keys sorted strictly by UTF-16 code unit order
 * - Undefined object properties omitted (undefined array elements become null)
 * - Finite numbers serialized per ES2015 Number.prototype.toString (-0 -> 0)
 * - Non-finite numbers (NaN, +/-Infinity), functions, symbols, and circular graphs fail closed
 */
export function canonicalizeJcs(value: unknown): string {
  const seen = new Set<object>();
  return serializeNode(value, seen, 0);
}

function serializeNode(value: unknown, seen: Set<object>, depth: number): string {
  if (depth > MAX_JCS_DEPTH) {
    throw new Error(`JCS_MAX_DEPTH_EXCEEDED: depth > ${MAX_JCS_DEPTH}`);
  }

  if (value === null) return 'null';

  const kind = typeof value;
  if (kind === 'boolean') return value ? 'true' : 'false';
  if (kind === 'string') return JSON.stringify(value);

  if (kind === 'number') {
    const num = value as number;
    if (!Number.isFinite(num)) {
      throw new Error(`JCS_NON_FINITE_NUMBER: ${String(num)}`);
    }
    return Object.is(num, -0) ? '0' : String(num);
  }

  if (kind === 'bigint') {
    return (value as bigint).toString(10);
  }

  if (kind !== 'object') {
    throw new Error(`JCS_UNSUPPORTED_TYPE: ${kind}`);
  }

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new Error('JCS_INVALID_DATE');
    }
    return JSON.stringify(value.toISOString());
  }

  const obj = value as Record<string, unknown>;
  if (seen.has(obj)) {
    throw new Error('JCS_CIRCULAR_REFERENCE');
  }
  seen.add(obj);

  try {
    if (Array.isArray(obj)) {
      const items: string[] = [];
      for (let i = 0; i < obj.length; i++) {
        const el = obj[i];
        items.push(el === undefined ? 'null' : serializeNode(el, seen, depth + 1));
      }
      return `[${items.join(',')}]`;
    }

    // RFC 8785 §3.2.3: sort property names by UTF-16 code units.
    const keys = Object.keys(obj).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const entries: string[] = [];
    for (const key of keys) {
      const prop = obj[key];
      if (prop === undefined) continue;
      entries.push(`${JSON.stringify(key)}:${serializeNode(prop, seen, depth + 1)}`);
    }
    return `{${entries.join(',')}}`;
  } finally {
    seen.delete(obj);
  }
}

/**
 * RFC 8785 JCS canonicalization followed by FIPS 180-4 SHA-256 hex digest.
 */
export function jcsSha256Hex(value: unknown): string {
  return sha256Hex(canonicalizeJcs(value));
}
