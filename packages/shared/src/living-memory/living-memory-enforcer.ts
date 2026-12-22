/**
 * KEYFLOWOS Living Memory-to-Code Enforcement Engine (`@keyflow/shared`).
 *
 * Unifies EVERY permanent source of truth in KEYFLOWOS into ONE deterministic,
 * monotonically growing, code-enforced memory graph:
 *   1. Living Constitution clauses (`CONSTITUTION_CLAUSE`)
 *   2. Owner rulings & decisions (`OWNER_RULING`)
 *   3. R&D Atlas, seed papers, Multi-Lens corpus & RND-* records (`RD_ARTEFACT`)
 *   4. Parallel chat packets, follow-ups & merged/open PRs (`PACKET_AND_PR`)
 *   5. All repository markdown specs, policies & architecture docs (`MARKDOWN_DOCUMENT`)
 *   6. Verified live runtime code symbols & CI gates (`RUNTIME_CODE_ENFORCEMENT`)
 *
 * Zero LLM calls. Pure deterministic invariants. Fail-closed against:
 *   - Cognitive amnesia (memory shrinkage)
 *   - Enforcement regression (`E3+` live-wired code shrinkage)
 *   - Paper-green claims (claiming `ENFORCED` while grade < `E3_RUNTIME_WIRED`)
 *   - Orphan specs / unindexed R&D records
 */

export type LivingMemorySourceClass =
  | 'CONSTITUTION_CLAUSE'
  | 'OWNER_RULING'
  | 'RD_ARTEFACT'
  | 'PACKET_AND_PR'
  | 'MARKDOWN_DOCUMENT'
  | 'RUNTIME_CODE_ENFORCEMENT';

export type EnforcementGrade =
  | 'E0_UNBOUND_OBLIGATION'
  | 'E1_DOCS_OR_TEST_ONLY'
  | 'E2_CODED_UNWIRED'
  | 'E3_RUNTIME_WIRED'
  | 'E4_RUNTIME_AND_TESTED'
  | 'E5_CI_GATED_END_TO_END';

export type EnforcementClaimStatus =
  | 'ENFORCED'
  | 'OBLIGATION_OPEN'
  | 'ARCHIVED_CONTEXT'
  | 'DEFERRED_OR_HUMAN';

export interface CodeBindingEvidence {
  readonly runtimeFiles: readonly string[];
  readonly wiredRuntimeFiles: readonly string[];
  readonly unwiredRuntimeFiles: readonly string[];
  readonly testFiles: readonly string[];
  readonly ciGateFiles: readonly string[];
  readonly totalLiveCallers: number;
}

export interface LivingMemoryArtifact {
  readonly id: string;
  readonly sourceClass: LivingMemorySourceClass;
  readonly title: string;
  readonly sourcePath: string;
  readonly contentSha256: string | null;
  readonly claimStatus: EnforcementClaimStatus;
  readonly grade: EnforcementGrade;
  readonly binding: CodeBindingEvidence;
}

export interface LivingMemoryTotals {
  readonly totalArtifacts: number;
  readonly bySourceClass: Readonly<Record<LivingMemorySourceClass, number>>;
  readonly byGrade: Readonly<Record<EnforcementGrade, number>>;
  readonly enforcedE3Plus: number;
  readonly openObligationsE0ToE2: number;
  readonly paperGreenViolations: number;
}

export interface LivingMemoryGraphSnapshot {
  readonly schemaVersion: 'keyflow.living-memory-graph.v1';
  readonly generatedAtUtc: string;
  readonly scannedRuntimeSourceFiles: number;
  readonly graphHash: string;
  readonly totals: LivingMemoryTotals;
  readonly paperGreenViolationIds: readonly string[];
  readonly openObligationSampleIds: readonly string[];
  readonly artifacts: readonly LivingMemoryArtifact[];
}

export interface LivingMemoryBaseline {
  readonly schemaVersion: 'keyflow.living-memory-baseline.v1';
  readonly lockedAtUtc: string;
  readonly minTotalArtifacts: number;
  readonly minConstitutionClauses: number;
  readonly minRdArtefacts: number;
  readonly minMarkdownDocuments: number;
  readonly minPacketsAndPrs: number;
  readonly minEnforcedE3Plus: number;
  readonly maxPaperGreenViolations: number;
}

export interface LivingMemoryViolation {
  readonly code:
    | 'AMNESIA_TOTAL_ARTIFACTS_SHRUNK'
    | 'AMNESIA_CONSTITUTION_SHRUNK'
    | 'AMNESIA_RD_SHRUNK'
    | 'AMNESIA_MARKDOWN_SHRUNK'
    | 'AMNESIA_PACKETS_SHRUNK'
    | 'ENFORCEMENT_REGRESSION_E3_SHRUNK'
    | 'PAPER_GREEN_VIOLATION_INCREASED'
    | 'INVALID_GRAPH_HASH';
  readonly message: string;
  readonly baselineValue: number | string;
  readonly currentValue: number | string;
}

export interface LivingMemoryVerificationResult {
  readonly ok: boolean;
  readonly violations: readonly LivingMemoryViolation[];
  readonly summary: {
    readonly totalArtifacts: number;
    readonly enforcedE3Plus: number;
    readonly openObligationsE0ToE2: number;
    readonly paperGreenViolations: number;
    readonly enforcementCoveragePct: number;
  };
}

const GRADE_ORDER: Record<EnforcementGrade, number> = {
  E0_UNBOUND_OBLIGATION: 0,
  E1_DOCS_OR_TEST_ONLY: 1,
  E2_CODED_UNWIRED: 2,
  E3_RUNTIME_WIRED: 3,
  E4_RUNTIME_AND_TESTED: 4,
  E5_CI_GATED_END_TO_END: 5,
};

export function isEnforcedGrade(grade: EnforcementGrade): boolean {
  return GRADE_ORDER[grade] >= GRADE_ORDER.E3_RUNTIME_WIRED;
}

/**
 * Deterministically grades an artifact's REAL end-to-end code enforcement
 * purely from observed code/test/CI bindings (never from prose claims).
 */
export function classifyEnforcementGrade(binding: CodeBindingEvidence): EnforcementGrade {
  const hasWiredRuntime = binding.wiredRuntimeFiles.length > 0 && binding.totalLiveCallers > 0;
  const hasCiGate = binding.ciGateFiles.length > 0;
  const hasTests = binding.testFiles.length > 0;
  const hasAnyRuntime = binding.runtimeFiles.length > 0;

  if (hasWiredRuntime && hasTests && hasCiGate) return 'E5_CI_GATED_END_TO_END';
  if (hasWiredRuntime && hasTests) return 'E4_RUNTIME_AND_TESTED';
  if (hasWiredRuntime || (hasCiGate && !hasAnyRuntime)) return 'E3_RUNTIME_WIRED';
  if (hasAnyRuntime) return 'E2_CODED_UNWIRED';
  if (hasTests) return 'E1_DOCS_OR_TEST_ONLY';
  return 'E0_UNBOUND_OBLIGATION';
}

export function isPaperGreenArtifact(artifact: Pick<LivingMemoryArtifact, 'claimStatus' | 'grade'>): boolean {
  return artifact.claimStatus === 'ENFORCED' && !isEnforcedGrade(artifact.grade);
}

export function computeLivingMemoryTotals(
  artifacts: readonly LivingMemoryArtifact[],
): {
  totals: LivingMemoryTotals;
  paperGreenViolationIds: string[];
  openObligationSampleIds: string[];
} {
  const bySourceClass: Record<LivingMemorySourceClass, number> = {
    CONSTITUTION_CLAUSE: 0,
    OWNER_RULING: 0,
    RD_ARTEFACT: 0,
    PACKET_AND_PR: 0,
    MARKDOWN_DOCUMENT: 0,
    RUNTIME_CODE_ENFORCEMENT: 0,
  };
  const byGrade: Record<EnforcementGrade, number> = {
    E0_UNBOUND_OBLIGATION: 0,
    E1_DOCS_OR_TEST_ONLY: 0,
    E2_CODED_UNWIRED: 0,
    E3_RUNTIME_WIRED: 0,
    E4_RUNTIME_AND_TESTED: 0,
    E5_CI_GATED_END_TO_END: 0,
  };

  let enforcedE3Plus = 0;
  let openObligationsE0ToE2 = 0;
  const paperGreenViolationIds: string[] = [];
  const openObligationSampleIds: string[] = [];

  for (const art of artifacts) {
    bySourceClass[art.sourceClass] += 1;
    byGrade[art.grade] += 1;
    if (isEnforcedGrade(art.grade)) {
      enforcedE3Plus += 1;
    } else if (art.claimStatus === 'OBLIGATION_OPEN' || art.claimStatus === 'ENFORCED') {
      openObligationsE0ToE2 += 1;
      if (openObligationSampleIds.length < 50) {
        openObligationSampleIds.push(art.id);
      }
    }
    if (isPaperGreenArtifact(art)) {
      paperGreenViolationIds.push(art.id);
    }
  }

  return {
    totals: {
      totalArtifacts: artifacts.length,
      bySourceClass,
      byGrade,
      enforcedE3Plus,
      openObligationsE0ToE2,
      paperGreenViolations: paperGreenViolationIds.length,
    },
    paperGreenViolationIds,
    openObligationSampleIds,
  };
}

/**
 * Enforces monotonic anti-amnesia & anti-paper-green laws against the locked baseline.
 */
export function verifyLivingMemoryInvariants(
  baseline: LivingMemoryBaseline,
  snapshot: LivingMemoryGraphSnapshot,
  expectedHash?: string,
): LivingMemoryVerificationResult {
  const violations: LivingMemoryViolation[] = [];
  const t = snapshot.totals;

  if (expectedHash && snapshot.graphHash !== expectedHash) {
    violations.push({
      code: 'INVALID_GRAPH_HASH',
      message: `Living memory graph hash mismatch: expected ${expectedHash}, got ${snapshot.graphHash}`,
      baselineValue: expectedHash,
      currentValue: snapshot.graphHash,
    });
  }

  if (t.totalArtifacts < baseline.minTotalArtifacts) {
    violations.push({
      code: 'AMNESIA_TOTAL_ARTIFACTS_SHRUNK',
      message: `Total living memory artifacts shrank from ${baseline.minTotalArtifacts} to ${t.totalArtifacts} (memory must only grow).`,
      baselineValue: baseline.minTotalArtifacts,
      currentValue: t.totalArtifacts,
    });
  }

  if (t.bySourceClass.CONSTITUTION_CLAUSE < baseline.minConstitutionClauses) {
    violations.push({
      code: 'AMNESIA_CONSTITUTION_SHRUNK',
      message: `Tracked Living Constitution clauses shrank from ${baseline.minConstitutionClauses} to ${t.bySourceClass.CONSTITUTION_CLAUSE}.`,
      baselineValue: baseline.minConstitutionClauses,
      currentValue: t.bySourceClass.CONSTITUTION_CLAUSE,
    });
  }

  if (t.bySourceClass.RD_ARTEFACT < baseline.minRdArtefacts) {
    violations.push({
      code: 'AMNESIA_RD_SHRUNK',
      message: `Tracked R&D artefacts shrank from ${baseline.minRdArtefacts} to ${t.bySourceClass.RD_ARTEFACT}.`,
      baselineValue: baseline.minRdArtefacts,
      currentValue: t.bySourceClass.RD_ARTEFACT,
    });
  }

  if (t.bySourceClass.MARKDOWN_DOCUMENT < baseline.minMarkdownDocuments) {
    violations.push({
      code: 'AMNESIA_MARKDOWN_SHRUNK',
      message: `Tracked markdown specs/docs shrank from ${baseline.minMarkdownDocuments} to ${t.bySourceClass.MARKDOWN_DOCUMENT}.`,
      baselineValue: baseline.minMarkdownDocuments,
      currentValue: t.bySourceClass.MARKDOWN_DOCUMENT,
    });
  }

  if (t.bySourceClass.PACKET_AND_PR < baseline.minPacketsAndPrs) {
    violations.push({
      code: 'AMNESIA_PACKETS_SHRUNK',
      message: `Tracked packets & parallel PRs shrank from ${baseline.minPacketsAndPrs} to ${t.bySourceClass.PACKET_AND_PR}.`,
      baselineValue: baseline.minPacketsAndPrs,
      currentValue: t.bySourceClass.PACKET_AND_PR,
    });
  }

  if (t.enforcedE3Plus < baseline.minEnforcedE3Plus) {
    violations.push({
      code: 'ENFORCEMENT_REGRESSION_E3_SHRUNK',
      message: `Real live-wired (E3+) code enforcements regressed from ${baseline.minEnforcedE3Plus} to ${t.enforcedE3Plus}.`,
      baselineValue: baseline.minEnforcedE3Plus,
      currentValue: t.enforcedE3Plus,
    });
  }

  if (t.paperGreenViolations > baseline.maxPaperGreenViolations) {
    violations.push({
      code: 'PAPER_GREEN_VIOLATION_INCREASED',
      message: `Paper-green claims (ENFORCED but grade < E3) rose from max ${baseline.maxPaperGreenViolations} to ${t.paperGreenViolations}.`,
      baselineValue: baseline.maxPaperGreenViolations,
      currentValue: t.paperGreenViolations,
    });
  }

  const actionableDenominator = t.enforcedE3Plus + t.openObligationsE0ToE2;
  const enforcementCoveragePct =
    actionableDenominator > 0
      ? Number(((t.enforcedE3Plus / actionableDenominator) * 100).toFixed(1))
      : 100;

  return {
    ok: violations.length === 0,
    violations,
    summary: {
      totalArtifacts: t.totalArtifacts,
      enforcedE3Plus: t.enforcedE3Plus,
      openObligationsE0ToE2: t.openObligationsE0ToE2,
      paperGreenViolations: t.paperGreenViolations,
      enforcementCoveragePct,
    },
  };
}
