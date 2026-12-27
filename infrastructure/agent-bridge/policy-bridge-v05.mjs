/**
 * KEYFLOW OS Agent Bridge v0.5.0 — Constitutional Policy, Evidence, OAuth 2.1 &
 * Read-Only Ingestion Governance Module (Wave E).
 *
 * Upgrades `keyflow-agent-hub-staging` from coordination-only (v0.3.0) to full
 * constitutional enforcement:
 *   1. OAuth 2.1 fail-closed token/issuer/audience/scope verifier
 *   2. Cryptographic HMAC-SHA256 IndependentReviewReceipt & fencing-token packet completion gate
 *   3. 12-Step operational lifecycle progression validator
 *   4. Read-only GitHub/Google Drive ingestion envelope guard (zero write mutations)
 *   5. Compiled constitution SHA-256 sync header enforcement
 *
 * Zero external dependencies — compatible with Node 22 ESM and Deno / Supabase Edge Functions.
 */

import crypto from "node:crypto";

export const BRIDGE_POLICY_VERSION = "0.5.0";
export const EXPECTED_BRIDGE_AUDIENCE = "keyflow-agent-hub-staging";

export const LIFECYCLE_ORDER = Object.freeze([
  "AUTHENTICATE",
  "SYNCHRONIZE",
  "INTERPRET",
  "CLASSIFY",
  "DECOMPOSE",
  "VALIDATE",
  "COORDINATE",
  "EXECUTE",
  "VERIFY",
  "REVIEW",
  "PERSIST",
  "IMPROVE",
]);

const PERMITTED_INGESTION_HOSTS = new Set([
  "api.github.com",
  "raw.githubusercontent.com",
  "www.googleapis.com",
]);

const PERMITTED_ISSUERS = new Set([
  "https://osbfsyetfhlgxebyjsly.supabase.co/auth/v1",
  "https://keyflowos.auth/oauth2",
]);

function canonicalJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(",")}]`;
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
}

export function signBridgeReceipt(receipt, signingKey) {
  if (!signingKey || signingKey.trim().length < 16) {
    throw new Error("Bridge signing key must be >= 16 characters");
  }
  const payload = {
    receiptId: receipt.receiptId,
    authorId: receipt.authorId,
    reviewerId: receipt.reviewerId,
    commitSha: receipt.commitSha,
    verdict: receipt.verdict,
    reviewedAt: receipt.reviewedAt,
    evidenceUri: receipt.evidenceUri,
    ciGreen: receipt.ciGreen,
  };
  const signature = crypto
    .createHmac("sha256", signingKey)
    .update(canonicalJson(payload), "utf8")
    .digest("hex");
  return {
    ...receipt,
    attestationMethod: "HMAC_SHA256",
    signature,
  };
}

export function verifyBridgeReceiptSignature(receipt, signingKey) {
  if (!receipt || typeof receipt !== "object") return false;
  if (typeof receipt.signature !== "string" || !/^[a-f0-9]{64}$/.test(receipt.signature)) {
    return false;
  }
  if (!signingKey || signingKey.trim().length < 16) return false;
  const payload = {
    receiptId: receipt.receiptId,
    authorId: receipt.authorId,
    reviewerId: receipt.reviewerId,
    commitSha: receipt.commitSha,
    verdict: receipt.verdict,
    reviewedAt: receipt.reviewedAt,
    evidenceUri: receipt.evidenceUri,
    ciGreen: receipt.ciGreen,
  };
  const expected = crypto
    .createHmac("sha256", signingKey)
    .update(canonicalJson(payload), "utf8")
    .digest("hex");
  return crypto.timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(receipt.signature, "hex"));
}

/**
 * 1. OAuth 2.1 Fail-Closed Token Context Verifier.
 */
export function verifyOAuth21Context(tokenClaims, requiredScopes = [], nowMs = Date.now()) {
  const reasons = [];
  if (!tokenClaims || typeof tokenClaims !== "object") {
    return { valid: false, reasons: ["missing_oauth_token_claims"] };
  }
  if (tokenClaims.revoked === true) {
    reasons.push("token_revoked");
  }
  if (!PERMITTED_ISSUERS.has(tokenClaims.iss)) {
    reasons.push(`untrusted_issuer:${String(tokenClaims.iss ?? "")}`);
  }
  if (tokenClaims.aud !== EXPECTED_BRIDGE_AUDIENCE) {
    reasons.push(`audience_mismatch:${String(tokenClaims.aud ?? "")}`);
  }
  if (typeof tokenClaims.sub !== "string" || !tokenClaims.sub.trim()) {
    reasons.push("missing_subject_identity");
  }
  if (typeof tokenClaims.exp !== "number" || tokenClaims.exp * 1000 <= nowMs) {
    reasons.push("token_expired");
  }
  const scopes = Array.isArray(tokenClaims.scopes)
    ? tokenClaims.scopes
    : typeof tokenClaims.scope === "string"
      ? tokenClaims.scope.split(/\s+/).filter(Boolean)
      : [];
  if (scopes.includes("*") || scopes.includes("admin:*")) {
    reasons.push("wildcard_scope_prohibited");
  }
  for (const reqScope of requiredScopes) {
    if (!scopes.includes(reqScope)) {
      reasons.push(`missing_required_scope:${reqScope}`);
    }
  }
  return { valid: reasons.length === 0, reasons };
}

/**
 * 2. Policy-Gated Packet Completion (LC-NO-FALSE-GREEN + fencing-token concurrency).
 */
export function evaluatePacketCompletionGate({
  packet,
  activeLease,
  evidence,
  signingKey,
  expectedConstitutionSha256,
  nowMs = Date.now(),
}) {
  const reasons = [];
  if (!packet || typeof packet !== "object") {
    return { allowed: false, reasons: ["missing_packet"] };
  }
  if (!activeLease || activeLease.packetId !== packet.packetId) {
    reasons.push("missing_active_packet_lease");
  } else {
    if (activeLease.fencingToken !== packet.fencingToken) {
      reasons.push("fencing_token_mismatch");
    }
    if (activeLease.holderAgentId !== packet.actorAgentId) {
      reasons.push("lease_holder_mismatch");
    }
    if (typeof activeLease.expiresAtMs === "number" && activeLease.expiresAtMs <= nowMs) {
      reasons.push("packet_lease_expired");
    }
  }

  if (
    expectedConstitutionSha256 &&
    packet.constitutionSha256 !== expectedConstitutionSha256
  ) {
    reasons.push("stale_or_missing_constitution_sha256");
  }

  if (!evidence || typeof evidence !== "object") {
    reasons.push("missing_completion_evidence");
  } else {
    if (evidence.implementationVerified !== true) reasons.push("implementation_not_verified");
    if (evidence.acceptanceTestsPassed !== true) reasons.push("acceptance_tests_not_passed");
    const r = evidence.reviewReceipt;
    if (!r) {
      reasons.push("missing_independent_review_receipt");
    } else {
      const author = String(r.authorId ?? "").trim().toLowerCase();
      const reviewer = String(r.reviewerId ?? "").trim().toLowerCase();
      if (!author || !reviewer || author === reviewer) {
        reasons.push("self_review_prohibited");
      }
      if (r.verdict !== "CONFIRMED") reasons.push("review_verdict_not_confirmed");
      if (r.ciGreen !== true) reasons.push("ci_not_green");
      if (!packet.commitSha || r.commitSha !== packet.commitSha) {
        reasons.push("commit_sha_mismatch");
      }
      if (!verifyBridgeReceiptSignature(r, signingKey)) {
        reasons.push("invalid_cryptographic_signature");
      }
    }
  }

  return {
    allowed: reasons.length === 0,
    reasons,
  };
}

/**
 * 3. 12-Step Lifecycle Monotonic Step Verifier for Bridge Handoffs.
 */
export function verifyBridgeLifecycleStep(currentStep, nextStep) {
  const curIdx = LIFECYCLE_ORDER.indexOf(currentStep);
  const nextIdx = LIFECYCLE_ORDER.indexOf(nextStep);
  if (curIdx === -1 || nextIdx === -1) {
    return { allowed: false, reason: `unknown_lifecycle_step:${currentStep}->${nextStep}` };
  }
  if (nextIdx !== curIdx + 1) {
    return {
      allowed: false,
      reason: `non_sequential_lifecycle_transition:${currentStep}->${nextStep}`,
    };
  }
  return { allowed: true, reason: "sequential_lifecycle_transition_valid" };
}

/**
 * 4. Read-Only GitHub / Google Drive Ingestion Envelope Verifier.
 * Prohibits write HTTP methods and untrusted external hosts.
 */
export function verifyReadOnlyIngestionEnvelope(envelope) {
  const reasons = [];
  if (!envelope || typeof envelope !== "object") {
    return { allowed: false, reasons: ["missing_ingestion_envelope"] };
  }
  if (String(envelope.method ?? "").toUpperCase() !== "GET") {
    reasons.push(`non_readonly_method_prohibited:${String(envelope.method ?? "")}`);
  }
  let parsedUrl;
  try {
    parsedUrl = new URL(String(envelope.url ?? ""));
  } catch {
    reasons.push("invalid_ingestion_url");
  }
  if (parsedUrl) {
    if (parsedUrl.protocol !== "https:") {
      reasons.push("https_required");
    }
    if (!PERMITTED_INGESTION_HOSTS.has(parsedUrl.hostname)) {
      reasons.push(`untrusted_ingestion_host:${parsedUrl.hostname}`);
    }
  }
  if (typeof envelope.contentSha256 !== "string" || !/^[a-f0-9]{64}$/.test(envelope.contentSha256)) {
    reasons.push("missing_content_sha256_pin");
  }
  return { allowed: reasons.length === 0, reasons };
}

/**
 * 5. Compiled Constitution Sync Header Verifier.
 */
export function checkConstitutionSyncHeader(headers, expectedManifestSha256) {
  const normalized = {};
  for (const [k, v] of Object.entries(headers ?? {})) {
    normalized[k.toLowerCase()] = String(v ?? "").trim();
  }
  const actual = normalized["x-keyflow-constitution-sha256"] ?? "";
  if (!actual) {
    return { valid: false, reason: "missing_constitution_sync_header" };
  }
  if (actual !== expectedManifestSha256) {
    return { valid: false, reason: "constitution_sync_sha256_mismatch" };
  }
  return { valid: true, reason: "constitution_sync_verified" };
}
