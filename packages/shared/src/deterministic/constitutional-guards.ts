/**
 * Living Constitution Wave 3 — High-Risk Security & Governance Runtime Guards (Zero-AI, MECH:M02/M03/M04/M09).
 *
 * Enforces in deterministic code:
 *   - RULE-D-380: Scheduled Loop Approval Settings-Hash Drift Invalidation (approval stays valid
 *     only while loop settings hash matches; any settings mutation skips cleanly with audit reason).
 *   - RULE-D-352: Production MCP Hard-Off Gate (MCP cannot activate when NODE_ENV === 'production').
 *   - RULE-D-360: Personal Health / Biometric Consent Ledger Hard Gate (refuses PHI/biometric
 *     ingestion into KEY memory/knowledge without an explicit, unexpired, non-revoked consent proof).
 *   - RULE-D-361: Web-Learned Knowledge Provenance & Confidence Admission Gate (validates
 *     scheme, blocks SSRF/private hosts, bounds confidence to [0, 1], and computes content fingerprint).
 *   - RULE-D-83: Outbound Webhook Log URL Redaction (keys by host + webhookId, never persists raw URLs).
 */
import { canonicalJsonFingerprint } from './saga-outbox';

// ============================================================================
// RULE-D-380: Scheduled Loop Approval Settings-Hash Drift Invalidation
// ============================================================================

export interface ScheduledLoopApprovalEnvelope {
  readonly businessId: string;
  readonly loopId: string;
  readonly approvedByUserId: string;
  readonly settingsHash: string;
  readonly approvedAt: string;
  readonly revokedAt?: string | null;
  /** RULE-D-385: Even if the approver later leaves the business, a valid approval persists until settings change or explicit revocation. */
  readonly approverStillMember?: boolean;
}

export type ScheduledLoopApprovalVerdict =
  | { readonly valid: true; readonly settingsHash: string; readonly preservedAcrossApproverDeparture: boolean }
  | {
      readonly valid: false;
      readonly code:
        | 'APPROVAL_MISSING'
        | 'APPROVAL_REVOKED'
        | 'TENANT_OR_LOOP_MISMATCH'
        | 'APPROVAL_INVALIDATED_SETTINGS_DRIFT';
      readonly reason: string;
    };

export function computeLoopSettingsHash(
  businessId: string,
  loopId: string,
  settings: Readonly<Record<string, unknown>>,
): string {
  return canonicalJsonFingerprint({ businessId, loopId, settings });
}

export function verifyScheduledLoopApproval(
  approval: ScheduledLoopApprovalEnvelope | null | undefined,
  current: {
    readonly businessId: string;
    readonly loopId: string;
    readonly settings: Readonly<Record<string, unknown>>;
  },
): ScheduledLoopApprovalVerdict {
  if (!approval) {
    return {
      valid: false,
      code: 'APPROVAL_MISSING',
      reason: `RULE-D-380: Scheduled loop "${current.loopId}" has no recorded approval; execution skipped`,
    };
  }
  if (approval.revokedAt) {
    return {
      valid: false,
      code: 'APPROVAL_REVOKED',
      reason: `RULE-D-380: Scheduled loop "${current.loopId}" approval was revoked at ${approval.revokedAt}`,
    };
  }
  if (approval.businessId !== current.businessId || approval.loopId !== current.loopId) {
    return {
      valid: false,
      code: 'TENANT_OR_LOOP_MISMATCH',
      reason: `RULE-D-380: Approval envelope (${approval.businessId}/${approval.loopId}) does not match loop (${current.businessId}/${current.loopId})`,
    };
  }
  const currentHash = computeLoopSettingsHash(current.businessId, current.loopId, current.settings);
  if (currentHash !== approval.settingsHash) {
    return {
      valid: false,
      code: 'APPROVAL_INVALIDATED_SETTINGS_DRIFT',
      reason: `RULE-D-380: Loop "${current.loopId}" settings mutated after approval (expected=${approval.settingsHash}, actual=${currentHash}); re-approval required`,
    };
  }
  // RULE-D-385: approval stays valid even when approverStillMember === false, until settings drift or revoked.
  return {
    valid: true,
    settingsHash: currentHash,
    preservedAcrossApproverDeparture: approval.approverStillMember === false,
  };
}

// ============================================================================
// RULE-D-352: Production MCP Hard-Off Gate
// ============================================================================

export class McpDisabledInProductionError extends Error {
  readonly code = 'MCP_DISABLED_IN_PRODUCTION' as const;

  constructor() {
    super('RULE-D-352: MCP transport and tool bridges are disabled in production');
    this.name = 'McpDisabledInProductionError';
  }
}

export function assertMcpPermitted(env: Readonly<Record<string, string | undefined>>): void {
  const nodeEnv = (env.NODE_ENV ?? '').trim().toLowerCase();
  const railwayEnv = (env.RAILWAY_ENVIRONMENT ?? '').trim().toLowerCase();
  if (nodeEnv === 'production' || railwayEnv === 'production') {
    throw new McpDisabledInProductionError();
  }
}

// ============================================================================
// RULE-D-360: Personal Health / Biometric Consent Ledger Hard Gate
// ============================================================================

export interface HealthcareConsentProof {
  readonly consentId: string;
  readonly businessId: string;
  readonly subjectId: string;
  readonly scope: 'HEALTHCARE_MEMORY' | 'BIOMETRIC_MEMORY';
  readonly grantedAt: string;
  readonly expiresAt?: string | null;
  readonly revokedAt?: string | null;
}

export class HealthcareConsentRequiredError extends Error {
  readonly code = 'HEALTHCARE_CONSENT_REQUIRED' as const;
  readonly matchedSignals: readonly string[];

  constructor(matchedSignals: readonly string[], detail?: string) {
    super(
      `RULE-D-360: Personal health or biometric data (${matchedSignals.join(', ')}) cannot enter KEY state without a valid healthcare consent ledger proof${detail ? `: ${detail}` : ''}`,
    );
    this.name = 'HealthcareConsentRequiredError';
    this.matchedSignals = matchedSignals;
  }
}

const HEALTHCARE_BIOMETRIC_PATTERNS: ReadonlyArray<{ readonly label: string; readonly re: RegExp }> = [
  { label: 'biometric_template', re: /\b(biometric\s+(template|scan|hash|vector)|fingerprint\s+template|retina\s+scan|iris\s+scan|voiceprint|facial\s+geometry|dna\s+profile)\b/i },
  { label: 'clinical_diagnosis', re: /\b(icd-10\s*[:#]?\s*[a-z]\d{2}|medical\s+record\s+number|mrn\s*[:#]\s*\w+|patient\s+diagnosis|clinical\s+diagnosis|psychiatric\s+evaluation|hiv\s+status|blood\s+type\s*[:=]\s*(?:a|b|ab|o)[+-])\b/i },
  { label: 'phi_vitals_labs', re: /\b(lab\s+result\s*[:=]|hemoglobin\s+a1c|hba1c\s*[:=]|blood\s+pressure\s*[:=]\s*\d{2,3}\/\d{2,3}|prescription\s+dosage\s*[:=])\b/i },
];

export function detectHealthcareOrBiometricSignals(text: string): string[] {
  if (!text) return [];
  const hits: string[] = [];
  for (const p of HEALTHCARE_BIOMETRIC_PATTERNS) {
    if (p.re.test(text)) hits.push(p.label);
  }
  return hits;
}

export function assertHealthcareConsentForMemoryWrite(
  input: { readonly businessId: string; readonly text: string; readonly nowIso?: string },
  consent?: HealthcareConsentProof | null,
): void {
  const signals = detectHealthcareOrBiometricSignals(input.text);
  if (signals.length === 0) return;

  if (!consent) {
    throw new HealthcareConsentRequiredError(signals, 'no consent proof supplied');
  }
  if (consent.businessId !== input.businessId) {
    throw new HealthcareConsentRequiredError(signals, 'consent businessId mismatch');
  }
  if (!consent.consentId.trim() || !consent.subjectId.trim() || !consent.grantedAt.trim()) {
    throw new HealthcareConsentRequiredError(signals, 'incomplete consent ledger proof');
  }
  if (consent.revokedAt) {
    throw new HealthcareConsentRequiredError(signals, `consent revoked at ${consent.revokedAt}`);
  }
  if (consent.expiresAt) {
    const nowMs = Date.parse(input.nowIso ?? new Date().toISOString());
    const expMs = Date.parse(consent.expiresAt);
    if (!Number.isFinite(expMs) || nowMs > expMs) {
      throw new HealthcareConsentRequiredError(signals, `consent expired at ${consent.expiresAt}`);
    }
  }
  if (signals.includes('biometric_template') && consent.scope !== 'BIOMETRIC_MEMORY') {
    throw new HealthcareConsentRequiredError(signals, 'biometric data requires BIOMETRIC_MEMORY scope');
  }
}

// ============================================================================
// RULE-D-361: Web-Learned Knowledge Provenance & Confidence Admission Gate
// ============================================================================

export class WebKnowledgeAdmissionError extends Error {
  readonly code: 'INVALID_SOURCE_URL' | 'SSRF_HOST_BLOCKED' | 'INVALID_CONFIDENCE';

  constructor(code: 'INVALID_SOURCE_URL' | 'SSRF_HOST_BLOCKED' | 'INVALID_CONFIDENCE', message: string) {
    super(`RULE-D-361: ${message}`);
    this.name = 'WebKnowledgeAdmissionError';
    this.code = code;
  }
}

export interface ValidatedWebKnowledgeProvenance {
  readonly normalizedUrl: string;
  readonly host: string;
  readonly contentFingerprint: string;
  readonly confidence: number;
  readonly verifiedAt: string;
}

const PRIVATE_OR_LOOPBACK_HOST_RE =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|0\.0\.0\.0|\[::1\]|::1|.*\.local|.*\.internal)$/i;

export function validateWebKnowledgeAdmission(input: {
  readonly sourceUrl: string;
  readonly content: string;
  readonly confidence?: number;
  readonly verifiedAt?: string;
}): ValidatedWebKnowledgeProvenance {
  let parsed: URL;
  try {
    parsed = new URL(input.sourceUrl);
  } catch {
    throw new WebKnowledgeAdmissionError('INVALID_SOURCE_URL', `Malformed web source URL: "${input.sourceUrl}"`);
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new WebKnowledgeAdmissionError(
      'INVALID_SOURCE_URL',
      `Unsupported protocol "${parsed.protocol}" (only http/https permitted)`,
    );
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || PRIVATE_OR_LOOPBACK_HOST_RE.test(host)) {
    throw new WebKnowledgeAdmissionError('SSRF_HOST_BLOCKED', `Private or loopback host "${host}" rejected`);
  }

  const confidence = input.confidence ?? 0.5;
  if (typeof confidence !== 'number' || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    throw new WebKnowledgeAdmissionError(
      'INVALID_CONFIDENCE',
      `Confidence must be a finite number in [0, 1], received ${String(confidence)}`,
    );
  }

  return {
    normalizedUrl: parsed.toString(),
    host,
    contentFingerprint: canonicalJsonFingerprint({ host, content: input.content }),
    confidence,
    verifiedAt: input.verifiedAt ?? new Date().toISOString(),
  };
}

// ============================================================================
// RULE-D-83: Outbound Webhook Log URL Redaction
// ============================================================================

export interface SanitizedWebhookDeliveryLog {
  readonly webhookId: string;
  readonly host: string;
  readonly statusCode: number | null;
  readonly attempt: number;
  readonly ok: boolean;
  readonly recordedAt: string;
}

/**
 * RULE-D-83: Keys outbound webhook delivery logs strictly by `(host, webhookId)` and NEVER
 * stores the raw URL, path secrets, query parameters, or credentials.
 */
export function sanitizeWebhookDeliveryLog(entry: {
  readonly webhookId: string;
  readonly rawUrl: string;
  readonly statusCode: number | null;
  readonly attempt?: number;
  readonly ok: boolean;
  readonly recordedAt?: string;
}): SanitizedWebhookDeliveryLog {
  let host = 'invalid-host';
  try {
    host = new URL(entry.rawUrl).hostname.toLowerCase() || 'invalid-host';
  } catch {
    host = 'invalid-host';
  }
  return {
    webhookId: entry.webhookId,
    host,
    statusCode: entry.statusCode,
    attempt: Math.max(1, Math.trunc(entry.attempt ?? 1)),
    ok: entry.ok,
    recordedAt: entry.recordedAt ?? new Date().toISOString(),
  };
}
