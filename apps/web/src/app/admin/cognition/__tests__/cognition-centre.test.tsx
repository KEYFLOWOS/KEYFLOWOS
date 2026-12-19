import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import AdminCognitionCentrePage from "../page";
import * as cognitionApi from "@/lib/api/cognition";

describe("KEY-GENESIS-001 (KG-07): Live Cognition Centre UI", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders evidence-backed 8-dimension awareness, 563-clause 6-mechanism dashboard, live HMAC probes, and explicit epistemic conflicts", async () => {
    vi.spyOn(cognitionApi, "fetchCurrentSelfModel").mockResolvedValue({
      statusCode: 200,
      error: null,
      data: {
        status: "AVAILABLE",
        sustainedHeartbeat: {
          enabled: true,
          healthy: true,
          schedule: "BOOT + EVERY_30_MINUTES",
          totalTicks: 4,
          consecutiveFailures: 0,
          lastTickAt: "2026-12-16T01:00:00.000Z",
          lastSnapshotVersion: 3,
          lastSnapshotHash: "abcdef1234567890",
          lastDriftDetected: false,
          lastError: null,
        },
        snapshot: {
          id: "snap-1",
          scope: "PLATFORM",
          stateKind: "CURRENT",
          version: 3,
          commitSha: "23851495b000",
          contentHash: "abcdef1234567890",
          parentHash: null,
          validFrom: "2026-12-15T16:00:00.000Z",
          validTo: null,
          recordedAt: "2026-12-15T16:00:00.000Z",
          facets: {
            STRUCTURAL: { status: "available", entityCount: 111, edgeCount: 371, measuredAt: "2026-12-15T16:00:00Z" },
            OPERATIONAL: { status: "unavailable", error: "OPERATIONAL source unavailable", measuredAt: "2026-12-15T16:00:00Z" },
          },
          unavailableFacets: ["OPERATIONAL"],
          calibration: {
            sampleCount: 12,
            brierScore: 0.04,
            expectedCalibrationError: 0.05,
            calibrationDriftDetected: false,
            autonomyDampingFactor: 1,
          },
          createdBy: "owner",
          verifiedReceipt: null,
        },
      },
    });
    vi.spyOn(cognitionApi, "fetchSelfModelHistory").mockResolvedValue({
      statusCode: 200,
      error: null,
      data: { count: 0, snapshots: [] },
    });
    vi.spyOn(cognitionApi, "fetchEpistemicLedger").mockResolvedValue({
      statusCode: 200,
      error: null,
      data: {
        status: "AVAILABLE",
        conflictCount: 1,
        unknownCount: 0,
        conflicts: [
          {
            subjectKey: "clause:LC-D40a",
            predicate: "runtime_enforced",
            truthValue: "CONFLICT",
            claimedValue: false,
            confidence: 0,
            provenanceUri: "runtime://probe-2",
            provenanceHash: "h2",
            observedAt: "2026-12-15T16:00:00Z",
            conflictSources: ["ci://run-1", "runtime://probe-2"],
          },
        ],
        unknowns: [],
        claims: [],
      },
    });
    vi.spyOn(cognitionApi, "fetchConstitutionalMatrix").mockResolvedValue({
      statusCode: 200,
      error: null,
      data: {
        totalClauses: 563,
        activeCommitSha: "23851495b000",
        deployedCommitSha: "23851495b000",
        measuredAt: "2026-12-15T16:00:00Z",
        countsByTier: {
          STATIC_CODE: { VERIFIED: 405, STALE: 0, UNVERIFIED: 0, DRIFTED: 0, NOT_APPLICABLE: 158 },
          CI_PROOF: { VERIFIED: 405, STALE: 0, UNVERIFIED: 0, DRIFTED: 0, NOT_APPLICABLE: 158 },
          DEPLOYED_SHA: { VERIFIED: 405, STALE: 0, UNVERIFIED: 0, DRIFTED: 0, NOT_APPLICABLE: 158 },
          RUNTIME_PROBE: { VERIFIED: 405, STALE: 0, UNVERIFIED: 0, DRIFTED: 0, NOT_APPLICABLE: 158 },
        },
        driftedRuleIds: [],
        unverifiedRuntimeRuleIds: [],
        mechanismCoverage: {
          totalClauses: 563,
          enforceableTotal: 405,
          fullyVerifiedCount: 405,
          partiallyEnforcedCount: 0,
          humanJudgmentOrDirectiveCount: 127,
          deferredOrSupersededCount: 31,
          missingImplementationCount: 0,
          ciLiveVerdictVerified: true,
          mechanisms: {
            formalSpecificationPct: 100.0,
            codeImplementationPct: 100.0,
            ciVerificationPct: 100.0,
            runtimeEnforcementPct: 100.0,
            agentCompliancePct: 95.0,
            independentEvidencePct: 100.0,
          },
          proofDepthBreakdown: {
            P5_LIVE_PROBE: 405,
            P4_INTEGRATION_DB: 0,
            P3_BEHAVIORAL_UNIT: 0,
            P2_STRUCTURAL_AST: 0,
            P1_PRESENCE: 0,
            NON_CODE: 158,
          },
          antiFalseGreenNote:
            "Human-judgment, process-directive, deferred, and superseded clauses are classified separately.",
        },
        runtimeProbeReceipts: [
          {
            probeId: "probe:u05-r1-model-authorization",
            status: "PASS",
            commitSha: "23851495b000",
            measuredAt: "2026-12-15T16:00:00Z",
            signatureVerified: true,
            detail: "Unregistered op denied via ModelAuthorizationDeniedException",
            coveredRuleCount: 24,
          },
        ],
      },
    });

    render(<AdminCognitionCentrePage />);

    await waitFor(() => {
      expect(screen.getByText(/Live Cognition Centre/i)).toBeTruthy();
      expect(screen.getByText(/563 clauses/i)).toBeTruthy();
      expect(screen.getByText(/Constitutional Enforcement Dashboard \(6 Mechanisms\)/i)).toBeTruthy();
      expect(screen.getByText(/probe:u05-r1-model-authorization/i)).toBeTruthy();
      expect(screen.getByText(/CONFLICT \(Blocks Promotion\): clause:LC-D40a/i)).toBeTruthy();
      expect(screen.getByText(/OPERATIONAL source unavailable/i)).toBeTruthy();
    });
  });

  it("negative control (D-141): renders explicit unavailable alert on HTTP 503 instead of fabricated healthy defaults", async () => {
    vi.spyOn(cognitionApi, "fetchCurrentSelfModel").mockResolvedValue({
      statusCode: 503,
      error: "HTTP 503 (/api/cognition/self-model/current)",
      data: null,
    });
    vi.spyOn(cognitionApi, "fetchSelfModelHistory").mockResolvedValue({
      statusCode: 503,
      error: "HTTP 503 (/api/cognition/self-model/history)",
      data: null,
    });
    vi.spyOn(cognitionApi, "fetchEpistemicLedger").mockResolvedValue({
      statusCode: 503,
      error: "HTTP 503 (/api/cognition/self-model/epistemic)",
      data: null,
    });
    vi.spyOn(cognitionApi, "fetchConstitutionalMatrix").mockResolvedValue({
      statusCode: 503,
      error: "HTTP 503 (/api/cognition/constitution)",
      data: null,
    });

    render(<AdminCognitionCentrePage />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
      expect(screen.getByText(/Partially Unavailable \(D-141 Honest Mode\)/i)).toBeTruthy();
      expect(screen.getByText(/UNINITIALIZED/i)).toBeTruthy();
    });
  });
});
