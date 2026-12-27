import { getApiBase } from "@/lib/api-base";
import { getAuthHeaders } from "@/lib/api";

export type CognitionFacetAvailability =
  | { status: "available"; entityCount: number; edgeCount: number; measuredAt: string }
  | { status: "unavailable"; error: string; measuredAt: string };

export interface CognitionEpistemicClaim {
  subjectKey: string;
  predicate: string;
  truthValue: "TRUE" | "FALSE" | "UNKNOWN" | "CONFLICT";
  claimedValue: unknown;
  confidence: number;
  provenanceUri: string;
  provenanceHash: string;
  observedAt: string;
  expiresAt?: string | null;
  conflictSources?: string[];
}

export interface CognitionCalibration {
  sampleCount: number;
  brierScore: number | null;
  expectedCalibrationError: number | null;
  calibrationDriftDetected: boolean;
  autonomyDampingFactor: number;
}

export interface CognitionSnapshotSummary {
  id?: string;
  scope: string;
  stateKind: "HISTORICAL" | "CURRENT" | "PROPOSED";
  version: number;
  commitSha: string;
  contentHash: string;
  parentHash: string | null;
  validFrom: string;
  validTo: string | null;
  recordedAt: string;
  facets: Record<string, CognitionFacetAvailability>;
  unavailableFacets: string[];
  calibration: CognitionCalibration;
  createdBy: string;
  verifiedReceipt: {
    receiptId: string;
    reviewerId: string;
    authorId: string;
    verdict: string;
    commitSha: string;
  } | null;
  summary?: Record<string, unknown>;
}

export interface CognitionSustainedHeartbeat {
  enabled: boolean;
  healthy: boolean;
  schedule: string;
  totalTicks: number;
  consecutiveFailures: number;
  lastTickAt: string | null;
  lastSnapshotVersion: number | null;
  lastSnapshotHash: string | null;
  lastDriftDetected: boolean;
  lastError: string | null;
}

export interface CognitionCurrentResponse {
  status: "AVAILABLE" | "UNINITIALIZED";
  snapshot: CognitionSnapshotSummary | null;
  sustainedHeartbeat?: CognitionSustainedHeartbeat | null;
}

export interface CognitionHistoryResponse {
  count: number;
  snapshots: CognitionSnapshotSummary[];
}

export interface CognitionEpistemicResponse {
  status: "AVAILABLE" | "UNINITIALIZED";
  snapshotId?: string;
  contentHash?: string;
  totalClaims?: number;
  conflictCount?: number;
  unknownCount?: number;
  conflicts: CognitionEpistemicClaim[];
  unknowns: CognitionEpistemicClaim[];
  claims: CognitionEpistemicClaim[];
}

export interface CognitionMechanismCoverage {
  totalClauses: number;
  enforceableTotal: number;
  fullyVerifiedCount: number;
  partiallyEnforcedCount: number;
  humanJudgmentOrDirectiveCount: number;
  deferredOrSupersededCount: number;
  missingImplementationCount: number;
  ciLiveVerdictVerified: boolean;
  mechanisms: {
    formalSpecificationPct: number;
    codeImplementationPct: number;
    ciVerificationPct: number;
    runtimeEnforcementPct: number;
    agentCompliancePct: number;
    independentEvidencePct: number;
  };
  proofDepthBreakdown: {
    P5_LIVE_PROBE: number;
    P4_INTEGRATION_DB: number;
    P3_BEHAVIORAL_UNIT: number;
    P2_STRUCTURAL_AST: number;
    P1_PRESENCE: number;
    NON_CODE: number;
  };
  antiFalseGreenNote: string;
}

export interface CognitionRuntimeProbeItem {
  probeId: string;
  status: "PASS" | "FAIL";
  commitSha: string;
  measuredAt: string;
  signatureVerified: boolean;
  detail: string;
  coveredRuleCount: number;
}

export interface CognitionConstitutionResponse {
  totalClauses: number;
  activeCommitSha: string;
  deployedCommitSha: string | null;
  measuredAt: string;
  countsByTier: Record<
    "STATIC_CODE" | "CI_PROOF" | "DEPLOYED_SHA" | "RUNTIME_PROBE",
    Record<"VERIFIED" | "STALE" | "UNVERIFIED" | "DRIFTED" | "NOT_APPLICABLE", number>
  >;
  driftedRuleIds: string[];
  unverifiedRuntimeRuleIds: string[];
  mechanismCoverage?: CognitionMechanismCoverage;
  runtimeProbeReceipts?: CognitionRuntimeProbeItem[];
}

export interface CognitionFetchResult<T> {
  data: T | null;
  error: string | null;
  statusCode: number;
}

async function fetchCognition<T>(
  endpoint: string,
  init?: RequestInit,
): Promise<CognitionFetchResult<T>> {
  try {
    const res = await fetch(`${getApiBase()}${endpoint}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
        ...(init?.headers ?? {}),
      },
      credentials: "include",
    });
    if (!res.ok) {
      return {
        data: null,
        error: `HTTP ${res.status} (${endpoint})`,
        statusCode: res.status,
      };
    }
    const json = (await res.json()) as T;
    return { data: json, error: null, statusCode: res.status };
  } catch (err) {
    return {
      data: null,
      error: err instanceof Error ? err.message : "Network error",
      statusCode: 0,
    };
  }
}

export function fetchCurrentSelfModel() {
  return fetchCognition<CognitionCurrentResponse>("/api/cognition/self-model/current");
}

export function fetchSelfModelHistory(limit = 15) {
  return fetchCognition<CognitionHistoryResponse>(
    `/api/cognition/self-model/history?limit=${encodeURIComponent(String(limit))}`,
  );
}

export function fetchEpistemicLedger() {
  return fetchCognition<CognitionEpistemicResponse>("/api/cognition/self-model/epistemic");
}

export function fetchConstitutionalMatrix() {
  return fetchCognition<CognitionConstitutionResponse>("/api/cognition/constitution");
}

export function triggerSelfModelDiscovery(payload?: { commitSha?: string }) {
  return fetchCognition<{ snapshot: CognitionSnapshotSummary }>("/api/cognition/self-model/discover", {
    method: "POST",
    body: JSON.stringify(payload ?? {}),
  });
}
