/**
 * UH-01 / Component C1 — Canonical Event & Provenance Spine (`HarnessEnvelopeV1`).
 *
 * Every external signal (webhook, email drop, WhatsApp message, bank statement,
 * PWA share capture, MCP tool result, browser clip) normalizes into a single
 * deterministic, content-addressed envelope before parsing or AI touches it.
 *
 * Guarantees:
 * - Zero delimiter collisions (RFC 8785 JCS instead of naive pipe-joined strings)
 * - Stable retries when `receivedAt` is absent (never hashes volatile `Date.now()`)
 * - Fail-closed provenance validation (rejects `VERIFIED` signature without `verifierKind`)
 * - Strictly tenant-scoped (`businessId` is part of both `contentSha256` and `dedupeKey`)
 */
import { sha256Hex } from '../self-model/bitemporal';
import { canonicalizeJcs, jcsSha256Hex } from './canonical-hash';

export const HARNESS_ENVELOPE_SCHEMA_V1 = 'keyflow.harness.envelope.v1' as const;

export type HarnessSignatureStatus =
  | 'VERIFIED'
  | 'UNVERIFIED'
  | 'FAILED'
  | 'NOT_APPLICABLE';

export type HarnessSensitivityClass =
  | 'PUBLIC'
  | 'INTERNAL'
  | 'FINANCIAL'
  | 'RESTRICTED';

export interface HarnessSender {
  readonly id: string | null;
  readonly name: string | null;
  readonly email: string | null;
  readonly phone: string | null;
}

export interface HarnessAttachmentMeta {
  readonly name: string;
  readonly mimeType: string | null;
  readonly sizeBytes: number | null;
  readonly contentSha256: string | null;
}

export interface HarnessProvenance {
  readonly rawPayloadSha256: string;
  readonly signatureStatus: HarnessSignatureStatus;
  readonly verifierKind: string | null;
  readonly sensitivityClass: HarnessSensitivityClass;
}

export interface HarnessEnvelopeV1 {
  readonly schema: typeof HARNESS_ENVELOPE_SCHEMA_V1;
  readonly businessId: string;
  readonly sourceType: string;
  readonly sourceConnectorType: string;
  readonly externalId: string | null;
  readonly sender: HarnessSender;
  readonly toDestination: string | null;
  readonly subject: string | null;
  readonly body: string | null;
  readonly receivedAtUtc: string | null;
  readonly attachments: readonly HarnessAttachmentMeta[];
  readonly contentSha256: string;
  readonly dedupeKey: string;
  readonly provenance: HarnessProvenance;
}

export interface HarnessEnvelopeInput {
  readonly businessId: string;
  readonly sourceType: string;
  readonly sourceConnectorType?: string | null;
  readonly externalId?: string | null;
  readonly sender?: {
    readonly id?: string | null;
    readonly name?: string | null;
    readonly email?: string | null;
    readonly phone?: string | null;
  } | null;
  readonly toDestination?: string | null;
  readonly subject?: string | null;
  readonly body?: string | null;
  readonly receivedAt?: Date | string | null;
  readonly attachments?: ReadonlyArray<{
    readonly name?: string | null;
    readonly mimeType?: string | null;
    readonly sizeBytes?: number | null;
    readonly size?: number | null;
    readonly contentSha256?: string | null;
  }> | null;
  readonly rawPayload?: unknown;
  readonly signatureStatus?: HarnessSignatureStatus;
  readonly verifierKind?: string | null;
  readonly sensitivityClass?: HarnessSensitivityClass;
}

const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

function normNullable(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normEmail(value: string | null | undefined): string | null {
  const n = normNullable(value);
  return n ? n.toLowerCase() : null;
}

function normTimestamp(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new Error('HARNESS_INVALID_TIMESTAMP');
    }
    return value.toISOString();
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`HARNESS_INVALID_TIMESTAMP: ${trimmed}`);
  }
  return parsed.toISOString();
}

function normalizeAttachments(
  attachments: HarnessEnvelopeInput['attachments'],
): readonly HarnessAttachmentMeta[] {
  if (!attachments || attachments.length === 0) return [];
  const normalized = attachments.map((att) => {
    const rawSize = att.sizeBytes ?? att.size ?? null;
    const sizeBytes =
      typeof rawSize === 'number' && Number.isFinite(rawSize) && rawSize >= 0
        ? Math.trunc(rawSize)
        : null;
    const hash = normNullable(att.contentSha256)?.toLowerCase() ?? null;
    if (hash !== null && !SHA256_HEX_RE.test(hash)) {
      throw new Error(`HARNESS_INVALID_ATTACHMENT_SHA256: ${hash}`);
    }
    return {
      name: normNullable(att.name) ?? 'unnamed',
      mimeType: normNullable(att.mimeType)?.toLowerCase() ?? null,
      sizeBytes,
      contentSha256: hash,
    };
  });
  // Canonical sort so attachment array permutation does not break idempotency.
  return normalized.sort((a, b) => {
    const ka = `${a.contentSha256 ?? ''}|${a.name}|${a.sizeBytes ?? -1}`;
    const kb = `${b.contentSha256 ?? ''}|${b.name}|${b.sizeBytes ?? -1}`;
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}

function computeContentHashFromFields(fields: {
  businessId: string;
  sourceType: string;
  sender: HarnessSender;
  toDestination: string | null;
  subject: string | null;
  body: string | null;
  receivedAtUtc: string | null;
  attachments: readonly HarnessAttachmentMeta[];
}): string {
  return jcsSha256Hex({
    schema: HARNESS_ENVELOPE_SCHEMA_V1,
    businessId: fields.businessId,
    sourceType: fields.sourceType,
    sender: fields.sender,
    toDestination: fields.toDestination,
    subject: fields.subject,
    body: fields.body,
    receivedAtUtc: fields.receivedAtUtc,
    attachments: fields.attachments,
  });
}

function computeDedupeKeyFromFields(
  businessId: string,
  sourceType: string,
  externalId: string | null,
  contentSha256: string,
): string {
  if (externalId !== null) {
    return sha256Hex(canonicalizeJcs(['ext', HARNESS_ENVELOPE_SCHEMA_V1, businessId, sourceType, externalId]));
  }
  return contentSha256;
}

/**
 * Normalizes any inbound signal into an immutable, content-addressed `HarnessEnvelopeV1`.
 * Fails closed on empty businessId/sourceType, invalid timestamps, or claimed
 * VERIFIED signature without an explicit verifierKind.
 */
export function buildHarnessEnvelopeV1(input: HarnessEnvelopeInput): HarnessEnvelopeV1 {
  const businessId = normNullable(input.businessId);
  if (!businessId) throw new Error('HARNESS_MISSING_BUSINESS_ID');

  const sourceType = normNullable(input.sourceType)?.toLowerCase() ?? null;
  if (!sourceType) throw new Error('HARNESS_MISSING_SOURCE_TYPE');

  const sourceConnectorType =
    normNullable(input.sourceConnectorType)?.toLowerCase() ?? sourceType;
  const externalId = normNullable(input.externalId);

  const signatureStatus: HarnessSignatureStatus = input.signatureStatus ?? 'NOT_APPLICABLE';
  const verifierKind = normNullable(input.verifierKind);
  if (signatureStatus === 'VERIFIED' && !verifierKind) {
    throw new Error('HARNESS_VERIFIED_WITHOUT_VERIFIER');
  }

  const sensitivityClass: HarnessSensitivityClass = input.sensitivityClass ?? 'INTERNAL';

  const sender: HarnessSender = {
    id: normNullable(input.sender?.id),
    name: normNullable(input.sender?.name),
    email: normEmail(input.sender?.email),
    phone: normNullable(input.sender?.phone),
  };

  const toDestination = normNullable(input.toDestination);
  const subject = normNullable(input.subject);
  const body = typeof input.body === 'string' && input.body.length > 0 ? input.body : null;
  const receivedAtUtc = normTimestamp(input.receivedAt);
  const attachments = normalizeAttachments(input.attachments);

  const rawPayloadSha256 =
    input.rawPayload === undefined
      ? sha256Hex('null')
      : typeof input.rawPayload === 'string'
        ? sha256Hex(input.rawPayload)
        : jcsSha256Hex(input.rawPayload);

  const contentSha256 = computeContentHashFromFields({
    businessId,
    sourceType,
    sender,
    toDestination,
    subject,
    body,
    receivedAtUtc,
    attachments,
  });

  const dedupeKey = computeDedupeKeyFromFields(
    businessId,
    sourceType,
    externalId,
    contentSha256,
  );

  return {
    schema: HARNESS_ENVELOPE_SCHEMA_V1,
    businessId,
    sourceType,
    sourceConnectorType,
    externalId,
    sender,
    toDestination,
    subject,
    body,
    receivedAtUtc,
    attachments,
    contentSha256,
    dedupeKey,
    provenance: {
      rawPayloadSha256,
      signatureStatus,
      verifierKind,
      sensitivityClass,
    },
  };
}

/**
 * Convenience helper for live ingestion callers needing the deterministic
 * content-addressed SHA-256 deduplication hash.
 */
export function computeHarnessDedupeHash(input: HarnessEnvelopeInput): string {
  return buildHarnessEnvelopeV1(input).contentSha256;
}

/**
 * Fail-closed validator verifying envelope schema, provenance integrity, and
 * exact recomputation of `contentSha256` and `dedupeKey`.
 */
export function validateHarnessEnvelopeV1(
  envelope: unknown,
): { readonly ok: true } | { readonly ok: false; readonly errors: readonly string[] } {
  const errors: string[] = [];
  if (!envelope || typeof envelope !== 'object') {
    return { ok: false, errors: ['envelope must be an object'] };
  }
  const e = envelope as Partial<HarnessEnvelopeV1>;
  if (e.schema !== HARNESS_ENVELOPE_SCHEMA_V1) {
    errors.push(`invalid schema: ${String(e.schema)}`);
  }
  if (!normNullable(e.businessId)) errors.push('missing businessId');
  if (!normNullable(e.sourceType)) errors.push('missing sourceType');
  if (!e.sender || typeof e.sender !== 'object') errors.push('missing sender object');
  if (!Array.isArray(e.attachments)) errors.push('attachments must be an array');

  if (!e.provenance || typeof e.provenance !== 'object') {
    errors.push('missing provenance');
  } else {
    if (!SHA256_HEX_RE.test(String(e.provenance.rawPayloadSha256 ?? ''))) {
      errors.push('invalid provenance.rawPayloadSha256');
    }
    if (e.provenance.signatureStatus === 'VERIFIED' && !normNullable(e.provenance.verifierKind)) {
      errors.push('provenance.signatureStatus=VERIFIED requires verifierKind');
    }
  }

  if (errors.length === 0) {
    const expectedContent = computeContentHashFromFields({
      businessId: e.businessId!,
      sourceType: e.sourceType!,
      sender: e.sender!,
      toDestination: e.toDestination ?? null,
      subject: e.subject ?? null,
      body: e.body ?? null,
      receivedAtUtc: e.receivedAtUtc ?? null,
      attachments: e.attachments!,
    });
    if (e.contentSha256 !== expectedContent) {
      errors.push('contentSha256 mismatch (tampered envelope)');
    }
    const expectedDedupe = computeDedupeKeyFromFields(
      e.businessId!,
      e.sourceType!,
      e.externalId ?? null,
      expectedContent,
    );
    if (e.dedupeKey !== expectedDedupe) {
      errors.push('dedupeKey mismatch (tampered envelope)');
    }
  }

  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}
