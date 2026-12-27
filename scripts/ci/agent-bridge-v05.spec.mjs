import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BRIDGE_POLICY_VERSION,
  EXPECTED_BRIDGE_AUDIENCE,
  checkConstitutionSyncHeader,
  evaluatePacketCompletionGate,
  signBridgeReceipt,
  verifyBridgeLifecycleStep,
  verifyOAuth21Context,
  verifyReadOnlyIngestionEnvelope,
} from "../../infrastructure/agent-bridge/policy-bridge-v05.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const SIGNING_KEY = "bridge-v05-test-signing-key-2026";
const MANIFEST = JSON.parse(
  fs.readFileSync(
    path.join(ROOT, "packages/shared/constitution/generated/manifest.sha256.json"),
    "utf8",
  ),
);

test("Agent Bridge v0.5.0 exports version 0.5.0 and enforces OAuth 2.1 fail-closed claims & scopes", () => {
  assert.equal(BRIDGE_POLICY_VERSION, "0.5.0");
  const nowMs = Date.parse("2026-12-19T00:00:00.000Z");

  const valid = verifyOAuth21Context(
    {
      iss: "https://osbfsyetfhlgxebyjsly.supabase.co/auth/v1",
      aud: EXPECTED_BRIDGE_AUDIENCE,
      sub: "antigravity-staging-worker",
      exp: Math.floor(nowMs / 1000) + 3600,
      scopes: ["packets:read", "packets:write", "evidence:submit", "constitution:sync"],
    },
    ["packets:write", "evidence:submit"],
    nowMs,
  );
  assert.equal(valid.valid, true, JSON.stringify(valid));

  // Negative controls: wildcard scope, expired token, untrusted issuer, revoked token
  const wildcard = verifyOAuth21Context(
    {
      iss: "https://osbfsyetfhlgxebyjsly.supabase.co/auth/v1",
      aud: EXPECTED_BRIDGE_AUDIENCE,
      sub: "attacker",
      exp: Math.floor(nowMs / 1000) + 3600,
      scopes: ["*"],
    },
    ["packets:write"],
    nowMs,
  );
  assert.equal(wildcard.valid, false);
  assert.ok(wildcard.reasons.includes("wildcard_scope_prohibited"));

  const expired = verifyOAuth21Context(
    {
      iss: "https://osbfsyetfhlgxebyjsly.supabase.co/auth/v1",
      aud: EXPECTED_BRIDGE_AUDIENCE,
      sub: "worker",
      exp: Math.floor(nowMs / 1000) - 60,
      scopes: ["packets:write"],
    },
    ["packets:write"],
    nowMs,
  );
  assert.equal(expired.valid, false);
  assert.ok(expired.reasons.includes("token_expired"));

  const revoked = verifyOAuth21Context(
    {
      iss: "https://evil.example.com",
      aud: "wrong-aud",
      sub: "worker",
      exp: Math.floor(nowMs / 1000) + 60,
      revoked: true,
      scopes: ["packets:read"],
    },
    ["packets:write"],
    nowMs,
  );
  assert.equal(revoked.valid, false);
  assert.ok(revoked.reasons.includes("token_revoked"));
  assert.ok(revoked.reasons.some((r) => r.startsWith("untrusted_issuer:")));
});

test("Agent Bridge v0.5.0 packet completion gate enforces fencing token, constitution SHA, non-self review, and HMAC signature", () => {
  const nowMs = Date.parse("2026-12-19T00:00:00.000Z");
  const packet = {
    packetId: "PKT-CONST-001",
    actorAgentId: "antigravity-staging-worker",
    fencingToken: "fence-42",
    commitSha: "commit-abc123",
    constitutionSha256: MANIFEST.manifestSha256,
  };
  const lease = {
    packetId: "PKT-CONST-001",
    holderAgentId: "antigravity-staging-worker",
    fencingToken: "fence-42",
    expiresAtMs: nowMs + 60_000,
  };
  const goodReceipt = signBridgeReceipt(
    {
      receiptId: "rcpt-01",
      authorId: "antigravity-staging-worker",
      reviewerId: "claude-reviewer",
      commitSha: "commit-abc123",
      verdict: "CONFIRMED",
      reviewedAt: "2026-12-18T23:55:00.000Z",
      evidenceUri: "https://github.com/KEYFLOWOS/KEYFLOWOS/pull/950",
      ciGreen: true,
    },
    SIGNING_KEY,
  );

  const ok = evaluatePacketCompletionGate({
    packet,
    activeLease: lease,
    evidence: {
      implementationVerified: true,
      acceptanceTestsPassed: true,
      reviewReceipt: goodReceipt,
    },
    signingKey: SIGNING_KEY,
    expectedConstitutionSha256: MANIFEST.manifestSha256,
    nowMs,
  });
  assert.equal(ok.allowed, true, JSON.stringify(ok));

  // Negative control 1: stale fencing token (split-brain contender)
  const badFence = evaluatePacketCompletionGate({
    packet: { ...packet, fencingToken: "fence-41-stale" },
    activeLease: lease,
    evidence: { implementationVerified: true, acceptanceTestsPassed: true, reviewReceipt: goodReceipt },
    signingKey: SIGNING_KEY,
    expectedConstitutionSha256: MANIFEST.manifestSha256,
    nowMs,
  });
  assert.equal(badFence.allowed, false);
  assert.ok(badFence.reasons.includes("fencing_token_mismatch"));

  // Negative control 2: self-review receipt
  const selfReceipt = signBridgeReceipt(
    { ...goodReceipt, reviewerId: "antigravity-staging-worker" },
    SIGNING_KEY,
  );
  const badSelf = evaluatePacketCompletionGate({
    packet,
    activeLease: lease,
    evidence: { implementationVerified: true, acceptanceTestsPassed: true, reviewReceipt: selfReceipt },
    signingKey: SIGNING_KEY,
    expectedConstitutionSha256: MANIFEST.manifestSha256,
    nowMs,
  });
  assert.equal(badSelf.allowed, false);
  assert.ok(badSelf.reasons.includes("self_review_prohibited"));

  // Negative control 3: forged signature
  const badSig = evaluatePacketCompletionGate({
    packet,
    activeLease: lease,
    evidence: {
      implementationVerified: true,
      acceptanceTestsPassed: true,
      reviewReceipt: { ...goodReceipt, signature: "0".repeat(64) },
    },
    signingKey: SIGNING_KEY,
    expectedConstitutionSha256: MANIFEST.manifestSha256,
    nowMs,
  });
  assert.equal(badSig.allowed, false);
  assert.ok(badSig.reasons.includes("invalid_cryptographic_signature"));
});

test("Agent Bridge v0.5.0 enforces 12-step sequential lifecycle, read-only GitHub/Drive ingestion, and constitution sync header", () => {
  assert.equal(verifyBridgeLifecycleStep("EXECUTE", "VERIFY").allowed, true);
  assert.equal(verifyBridgeLifecycleStep("EXECUTE", "PERSIST").allowed, false);

  const okIngest = verifyReadOnlyIngestionEnvelope({
    method: "GET",
    url: "https://api.github.com/repos/KEYFLOWOS/KEYFLOWOS/issues/273/comments",
    contentSha256: "a".repeat(64),
  });
  assert.equal(okIngest.allowed, true);

  const writeAttempt = verifyReadOnlyIngestionEnvelope({
    method: "POST",
    url: "https://www.googleapis.com/drive/v3/files",
    contentSha256: "a".repeat(64),
  });
  assert.equal(writeAttempt.allowed, false);
  assert.ok(writeAttempt.reasons.some((r) => r.startsWith("non_readonly_method_prohibited:")));

  const evilHost = verifyReadOnlyIngestionEnvelope({
    method: "GET",
    url: "https://attacker.example.com/payload",
    contentSha256: "a".repeat(64),
  });
  assert.equal(evilHost.allowed, false);
  assert.ok(evilHost.reasons.some((r) => r.startsWith("untrusted_ingestion_host:")));

  assert.equal(
    checkConstitutionSyncHeader(
      { "X-Keyflow-Constitution-Sha256": MANIFEST.manifestSha256 },
      MANIFEST.manifestSha256,
    ).valid,
    true,
  );
  assert.equal(
    checkConstitutionSyncHeader({ "X-Keyflow-Constitution-Sha256": "stale" }, MANIFEST.manifestSha256)
      .valid,
    false,
  );
});
