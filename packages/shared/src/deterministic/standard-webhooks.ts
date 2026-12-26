/**
 * UH-09 — Standard Webhooks v1 Specification & Declarative Zero-Eval Mapper.
 *
 * Pure, zero-dependency, browser- and Node-isomorphic module (no `node:*` imports).
 *
 * Implements:
 *   1. Standard Webhooks v1 header contract (`webhook-id`, `webhook-timestamp`,
 *      `webhook-signature` with `v1,<base64>` multi-signature key rotation) and
 *      replay-window enforcement (default ±300 seconds).
 *   2. Declarative, strictly zero-`eval` / zero-`new Function` inbound webhook
 *      field mapping with prototype-pollution blocking (`__proto__`, `constructor`,
 *      `prototype`) and exact integer-cent currency conversion.
 */

export const STANDARD_WEBHOOK_HEADERS = {
  id: 'webhook-id',
  timestamp: 'webhook-timestamp',
  signature: 'webhook-signature',
} as const;

export const STANDARD_WEBHOOK_DEFAULT_TOLERANCE_SECONDS = 300;
export const STANDARD_WEBHOOK_SECRET_PREFIX = 'whsec_';
export const MAX_WEBHOOK_MAPPING_RULES = 64;
export const MAX_WEBHOOK_PATH_DEPTH = 12;

const FORBIDDEN_PATH_SEGMENTS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

const UNSAFE_EXPRESSION_PATTERN =
  /(?:eval\s*\(|Function\s*\(|=>|\$\{|;|return\s+|process\.|globalThis|window\.|document\.|require\s*\(|import\s*\()/i;

const SAFE_PATH_SEGMENT_PATTERN = /^[a-zA-Z0-9_$-]+(?:\[\d+\])?$/;

export function buildStandardWebhookSigningPayload(
  webhookId: string,
  timestampSeconds: number,
  rawBody: string,
): string {
  if (!webhookId.trim()) {
    throw new Error('webhook-id must be a non-empty string');
  }
  if (!Number.isInteger(timestampSeconds) || timestampSeconds <= 0) {
    throw new Error('webhook-timestamp must be a positive integer Unix timestamp in seconds');
  }
  return `${webhookId.trim()}.${timestampSeconds}.${rawBody}`;
}

export function parseStandardWebhookSignatureHeader(
  signatureHeader: string | undefined | null,
): readonly string[] {
  if (!signatureHeader || typeof signatureHeader !== 'string') return [];
  const tokens = signatureHeader
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const v1Signatures: string[] = [];
  for (const token of tokens) {
    const commaIdx = token.indexOf(',');
    if (commaIdx <= 0) continue;
    const version = token.slice(0, commaIdx);
    const sig = token.slice(commaIdx + 1).trim();
    if (version === 'v1' && sig.length > 0 && /^[A-Za-z0-9+/=]+$/.test(sig)) {
      v1Signatures.push(sig);
    }
  }
  return v1Signatures;
}

export function isStandardWebhookTimestampFresh(
  timestampSeconds: number,
  nowSeconds: number,
  toleranceSeconds: number = STANDARD_WEBHOOK_DEFAULT_TOLERANCE_SECONDS,
): boolean {
  if (!Number.isInteger(timestampSeconds) || timestampSeconds <= 0) return false;
  if (!Number.isFinite(nowSeconds) || nowSeconds <= 0) return false;
  if (!Number.isFinite(toleranceSeconds) || toleranceSeconds < 0) return false;
  return Math.abs(Math.trunc(nowSeconds) - timestampSeconds) <= toleranceSeconds;
}

export function validateStandardWebhookSecret(secret: string): {
  readonly ok: boolean;
  readonly normalizedSecret?: string;
  readonly isBase64Prefixed?: boolean;
  readonly error?: string;
} {
  if (typeof secret !== 'string' || !secret.trim()) {
    return { ok: false, error: 'Webhook signing secret is required' };
  }
  const trimmed = secret.trim();
  if (trimmed.startsWith(STANDARD_WEBHOOK_SECRET_PREFIX)) {
    const b64 = trimmed.slice(STANDARD_WEBHOOK_SECRET_PREFIX.length);
    if (b64.length < 16 || !/^[A-Za-z0-9+/=_-]+$/.test(b64)) {
      return { ok: false, error: 'whsec_ secret must contain valid base64 key material (>= 16 chars)' };
    }
    return { ok: true, normalizedSecret: b64, isBase64Prefixed: true };
  }
  if (trimmed.length < 24) {
    return { ok: false, error: 'Raw webhook signing secret must be at least 24 characters' };
  }
  return { ok: true, normalizedSecret: trimmed, isBase64Prefixed: false };
}

/** Pure JS constant-time string comparison (browser & Node safe). */
export function constantTimeEqualStrings(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i += 1) {
    const codeA = i < a.length ? a.charCodeAt(i) : 0;
    const codeB = i < b.length ? b.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0;
}

/* ---------- Declarative Zero-Eval Inbound Webhook Mapper ---------- */

export type WebhookTransformKind =
  | 'string'
  | 'trim'
  | 'lowercase'
  | 'uppercase'
  | 'number'
  | 'integer_cents'
  | 'boolean'
  | 'iso_date';

export interface WebhookMappingRule {
  readonly targetField: string;
  readonly sourcePath: string;
  readonly transform?: WebhookTransformKind;
  readonly required?: boolean;
  readonly defaultValue?: string | number | boolean | null;
}

export interface WebhookMappingTemplate {
  readonly id: string;
  readonly name: string;
  readonly eventTypePath: string;
  readonly allowedEventTypes?: readonly string[];
  readonly idempotencyKeyPath: string;
  readonly rules: readonly WebhookMappingRule[];
}

export interface WebhookTemplateValidationResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

export interface WebhookMappingExecutionResult {
  readonly ok: boolean;
  readonly eventType: string | null;
  readonly idempotencyKey: string | null;
  readonly mapped: Readonly<Record<string, string | number | boolean | null>>;
  readonly missingRequiredFields: readonly string[];
  readonly errors: readonly string[];
}

function validateSafePath(path: string, label: string): string | null {
  if (typeof path !== 'string' || !path.trim()) {
    return `${label} must be a non-empty dot path`;
  }
  const trimmed = path.trim();
  if (UNSAFE_EXPRESSION_PATTERN.test(trimmed)) {
    return `${label} contains forbidden dynamic expression syntax (zero-eval policy)`;
  }
  const segments = trimmed.split('.');
  if (segments.length > MAX_WEBHOOK_PATH_DEPTH) {
    return `${label} exceeds max depth of ${MAX_WEBHOOK_PATH_DEPTH}`;
  }
  for (const seg of segments) {
    const baseName = seg.replace(/\[\d+\]$/, '');
    if (FORBIDDEN_PATH_SEGMENTS.has(baseName)) {
      return `${label} contains forbidden prototype segment "${baseName}"`;
    }
    if (!SAFE_PATH_SEGMENT_PATTERN.test(seg)) {
      return `${label} contains invalid path segment "${seg}"`;
    }
  }
  return null;
}

export function validateWebhookMappingTemplate(
  template: WebhookMappingTemplate,
): WebhookTemplateValidationResult {
  const errors: string[] = [];

  if (!template || typeof template !== 'object') {
    return { ok: false, errors: ['Template must be an object'] };
  }
  if (!template.id || typeof template.id !== 'string' || !template.id.trim()) {
    errors.push('Template id is required');
  }
  if (!template.name || typeof template.name !== 'string' || !template.name.trim()) {
    errors.push('Template name is required');
  }

  const eventErr = validateSafePath(template.eventTypePath, 'eventTypePath');
  if (eventErr) errors.push(eventErr);

  const idempErr = validateSafePath(template.idempotencyKeyPath, 'idempotencyKeyPath');
  if (idempErr) errors.push(idempErr);

  if (!Array.isArray(template.rules) || template.rules.length === 0) {
    errors.push('Template must define at least one mapping rule');
  } else if (template.rules.length > MAX_WEBHOOK_MAPPING_RULES) {
    errors.push(`Template exceeds max rule count of ${MAX_WEBHOOK_MAPPING_RULES}`);
  } else {
    const seenTargets = new Set<string>();
    for (let i = 0; i < template.rules.length; i += 1) {
      const rule = template.rules[i];
      if (!rule.targetField || !/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(rule.targetField)) {
        errors.push(`rules[${i}].targetField must be a safe identifier`);
      } else if (FORBIDDEN_PATH_SEGMENTS.has(rule.targetField)) {
        errors.push(`rules[${i}].targetField cannot be "${rule.targetField}"`);
      } else if (seenTargets.has(rule.targetField)) {
        errors.push(`Duplicate targetField "${rule.targetField}"`);
      } else {
        seenTargets.add(rule.targetField);
      }

      const srcErr = validateSafePath(rule.sourcePath, `rules[${i}].sourcePath`);
      if (srcErr) errors.push(srcErr);
    }
  }

  return { ok: errors.length === 0, errors };
}

export function resolveSafeJsonPath(payload: unknown, path: string): unknown {
  if (validateSafePath(path, 'path') !== null) {
    return undefined;
  }
  const segments = path.trim().split('.');
  let current: unknown = payload;

  for (const seg of segments) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return undefined;
    }
    const bracketMatch = seg.match(/^([a-zA-Z0-9_$-]+)\[(\d+)\]$/);
    if (bracketMatch) {
      const key = bracketMatch[1];
      const idx = Number.parseInt(bracketMatch[2], 10);
      if (FORBIDDEN_PATH_SEGMENTS.has(key)) return undefined;
      if (!Object.prototype.hasOwnProperty.call(current, key)) return undefined;
      const arr = (current as Record<string, unknown>)[key];
      if (!Array.isArray(arr) || idx < 0 || idx >= arr.length) return undefined;
      current = arr[idx];
    } else {
      if (FORBIDDEN_PATH_SEGMENTS.has(seg)) return undefined;
      if (!Object.prototype.hasOwnProperty.call(current, seg)) return undefined;
      current = (current as Record<string, unknown>)[seg];
    }
  }

  return current;
}

function parseExactIntegerCents(raw: unknown): number | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    return Math.round(raw * 100);
  }
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/,/g, '');
  const match = cleaned.match(/^(-?)(\d+)(?:\.(\d+))?$/);
  if (!match) return null;
  const sign = match[1] === '-' ? -1 : 1;
  const whole = Number.parseInt(match[2], 10);
  const frac = Number.parseInt((match[3] ?? '').slice(0, 2).padEnd(2, '0'), 10);
  const value = sign * (whole * 100 + frac);
  return Object.is(value, -0) ? 0 : value;
}

function applyTransform(
  raw: unknown,
  transform: WebhookTransformKind | undefined,
): string | number | boolean | null {
  if (raw === null || raw === undefined) return null;
  switch (transform ?? 'string') {
    case 'string':
      return String(raw);
    case 'trim':
      return String(raw).trim();
    case 'lowercase':
      return String(raw).trim().toLowerCase();
    case 'uppercase':
      return String(raw).trim().toUpperCase();
    case 'number': {
      const num = typeof raw === 'number' ? raw : Number(String(raw).trim());
      return Number.isFinite(num) ? num : null;
    }
    case 'integer_cents':
      return parseExactIntegerCents(raw);
    case 'boolean':
      if (typeof raw === 'boolean') return raw;
      if (typeof raw === 'string') {
        const lower = raw.trim().toLowerCase();
        if (lower === 'true' || lower === '1' || lower === 'yes') return true;
        if (lower === 'false' || lower === '0' || lower === 'no') return false;
      }
      if (typeof raw === 'number') return raw !== 0;
      return null;
    case 'iso_date': {
      const dt =
        typeof raw === 'number'
          ? new Date(raw > 1e12 ? raw : raw * 1000)
          : new Date(String(raw));
      return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
    }
  }
}

export function applyDeclarativeWebhookMapping(
  template: WebhookMappingTemplate,
  payload: unknown,
): WebhookMappingExecutionResult {
  const validation = validateWebhookMappingTemplate(template);
  if (!validation.ok) {
    return {
      ok: false,
      eventType: null,
      idempotencyKey: null,
      mapped: {},
      missingRequiredFields: [],
      errors: validation.errors,
    };
  }

  const rawEventType = resolveSafeJsonPath(payload, template.eventTypePath);
  const eventType =
    rawEventType !== undefined && rawEventType !== null && String(rawEventType).trim()
      ? String(rawEventType).trim()
      : null;

  const rawIdemp = resolveSafeJsonPath(payload, template.idempotencyKeyPath);
  const idempotencyKey =
    rawIdemp !== undefined && rawIdemp !== null && String(rawIdemp).trim()
      ? String(rawIdemp).trim()
      : null;

  const errors: string[] = [];
  if (!eventType) {
    errors.push(`Missing eventType at "${template.eventTypePath}"`);
  } else if (
    Array.isArray(template.allowedEventTypes) &&
    template.allowedEventTypes.length > 0 &&
    !template.allowedEventTypes.includes(eventType)
  ) {
    errors.push(`Event type "${eventType}" is not permitted by template "${template.id}"`);
  }

  if (!idempotencyKey) {
    errors.push(`Missing idempotencyKey at "${template.idempotencyKeyPath}"`);
  }

  const mapped: Record<string, string | number | boolean | null> = Object.create(null) as Record<
    string,
    string | number | boolean | null
  >;
  const missingRequiredFields: string[] = [];

  for (const rule of template.rules) {
    const rawVal = resolveSafeJsonPath(payload, rule.sourcePath);
    const transformed =
      rawVal !== undefined && rawVal !== null
        ? applyTransform(rawVal, rule.transform)
        : rule.defaultValue !== undefined
          ? rule.defaultValue
          : null;

    if (rule.required && (transformed === null || transformed === '')) {
      missingRequiredFields.push(rule.targetField);
    }
    mapped[rule.targetField] = transformed;
  }

  if (missingRequiredFields.length > 0) {
    errors.push(`Missing required mapped fields: ${missingRequiredFields.join(', ')}`);
  }

  return {
    ok: errors.length === 0,
    eventType,
    idempotencyKey,
    mapped: { ...mapped },
    missingRequiredFields,
    errors,
  };
}
