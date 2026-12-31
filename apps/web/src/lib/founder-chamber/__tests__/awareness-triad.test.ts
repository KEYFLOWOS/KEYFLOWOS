import { describe, expect, it } from "vitest";
import {
  compareHlc,
  computeChurnComplexityHotspots,
  computeTemporalCoupling,
  computeTemporalSpatialBlastRadius,
  createHlc,
  createW3cTraceparent,
  evaluateArchitecturalLayerFitness,
  evaluateAwarenessTriadScorecard,
  formatHlc,
  parseHlc,
  parseW3cTraceparent,
  receiveHlc,
  tickHlc,
} from "@keyflow/shared";

describe("awareness-triad (Wave 9: Self, Spatial & Temporal Awareness Gold Standards)", () => {
  it("enforces strict HLC monotonicity under backwards NTP clock jumps and fails closed on excessive drift", () => {
    const c0 = createHlc("server-1", 1_700_000_000_000);
    const c1 = tickHlc(c0, 1_699_999_995_000);
    expect(c1.physicalMs).toBe(1_700_000_000_000);
    expect(c1.logicalCounter).toBe(1);
    expect(compareHlc(c0, c1)).toBe(-1);

    const remote = { physicalMs: 1_700_000_005_000, logicalCounter: 3, nodeId: "phone-1" };
    const merged = receiveHlc(c1, remote, 1_700_000_002_000);
    expect(merged.physicalMs).toBe(1_700_000_005_000);
    expect(merged.logicalCounter).toBe(4);
    expect(compareHlc(remote, merged)).toBe(-1);

    const wire = formatHlc(merged);
    expect(parseHlc(wire)).toEqual(merged);

    const spoofed = { physicalMs: 1_700_000_999_000, logicalCounter: 0, nodeId: "bad-node" };
    expect(() => receiveHlc(c1, spoofed, 1_700_000_000_000, 60_000)).toThrow(/HLC drift guard/);
  });

  it("produces valid deterministic W3C Trace Context Level 1 traceparent headers", () => {
    const ctx = createW3cTraceparent("keyflow-self-model-tick-42", "discover");
    expect(ctx.traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
    expect(parseW3cTraceparent(ctx.traceparent)).toEqual(ctx);
    expect(parseW3cTraceparent("00-00000000000000000000000000000000-1234567890abcdef-01")).toBeNull();
  });

  it("detects hidden temporal coupling and churn x complexity hotspots while skipping bulk commits", () => {
    const commits = [
      { sha: "1", author: "founder", timestampIso: "2026-12-01T00:00:00Z", files: ["a.ts", "b.ts"] },
      { sha: "2", author: "founder", timestampIso: "2026-12-02T00:00:00Z", files: ["a.ts", "b.ts", "c.ts"] },
      { sha: "3", author: "founder", timestampIso: "2026-12-03T00:00:00Z", files: ["a.ts", "b.ts"] },
      { sha: "4", author: "founder", timestampIso: "2026-12-04T00:00:00Z", files: ["a.ts"] },
      { sha: "5", author: "founder", timestampIso: "2026-12-05T00:00:00Z", files: ["a.ts"] },
      {
        sha: "bulk",
        author: "bot",
        timestampIso: "2026-12-06T00:00:00Z",
        files: Array.from({ length: 50 }, (_, i) => `bulk-${i}.ts`),
      },
    ];

    const couplings = computeTemporalCoupling(commits, [{ from: "a.ts", to: "c.ts" }], {
      minCoChanges: 3,
      minCouplingRatio: 0.5,
    });
    expect(couplings).toHaveLength(1);
    expect(couplings[0]?.fileA).toBe("a.ts");
    expect(couplings[0]?.fileB).toBe("b.ts");
    expect(couplings[0]?.coChanges).toBe(3);
    expect(couplings[0]?.couplingRatio).toBe(1);
    expect(couplings[0]?.hiddenCoupling).toBe(true);

    const hotspots = computeChurnComplexityHotspots(
      new Map([
        ["a.ts", 512],
        ["b.ts", 64],
      ]),
      commits,
    );
    expect(hotspots[0]?.path).toBe("a.ts");
    expect(hotspots[0]?.churnCommits).toBe(5);
    expect(hotspots[0]?.busFactorRisk).toBe(true);
    expect(hotspots[0]?.hotspotScore).toBe(45);
  });

  it("computes K-hop structural + temporal blast radius and enforces architectural layer fitness rules", () => {
    const structuralEdges = [
      { from: "apps/web/src/a.ts", to: "packages/shared/src/core.ts" },
      { from: "apps/web/src/page.tsx", to: "apps/web/src/a.ts" },
    ];
    const hiddenCouplings = [
      {
        fileA: "packages/shared/src/core.ts",
        fileB: "apps/server/src/mirror.ts",
        coChanges: 4,
        changesA: 5,
        changesB: 4,
        couplingRatio: 1,
        hiddenCoupling: true,
      },
    ];
    const clauses = new Map<string, readonly string[]>([
      ["packages/shared/src/core.ts", ["D-141", "LC-D40a"]],
    ]);

    const blast = computeTemporalSpatialBlastRadius(
      ["packages/shared/src/core.ts"],
      structuralEdges,
      hiddenCouplings,
      clauses,
      3,
    );
    expect(blast.directDependents).toEqual(["apps/web/src/a.ts"]);
    expect(blast.transitiveDependents).toEqual(["apps/web/src/page.tsx"]);
    expect(blast.hiddenTemporalPeers).toEqual(["apps/server/src/mirror.ts"]);
    expect(blast.impactedConstitutionClauses).toEqual(["D-141", "LC-D40a"]);
    expect(blast.riskTier).toBe("MEDIUM");

    const fitness = evaluateArchitecturalLayerFitness([
      ...structuralEdges,
      { from: "packages/shared/src/bad.ts", to: "apps/server/src/secret.ts" },
      { from: "apps/web/src/bad.ts", to: "apps/server/src/db.ts" },
    ]);
    expect(fitness.passed).toBe(false);
    expect(fitness.violationCount).toBe(2);
    expect(fitness.violations.map((v) => v.ruleId)).toEqual([
      "SHARED_NO_APP_IMPORT",
      "WEB_NO_SERVER_IMPORT",
    ]);
  });

  it("computes honest Awareness Triad readiness scores with zero fake greens", () => {
    const full = evaluateAwarenessTriadScorecard({
      hasBitemporalSelfModel: true,
      hasConstitutionalRuntimeProbes: true,
      hasOrganismDnaImmuneGate: true,
      hasCycloneDxSbom: true,
      hasSpatialTopologyManifest: true,
      has3dSpatialOrganism: true,
      hasBlastRadiusAnalyzer: true,
      hasLayerFitnessGuard: true,
      hasHlcCausalOrdering: true,
      hasW3cTraceContext: true,
      hasTemporalCouplingAnalysis: true,
      hasMonotonicHeartbeatLedgers: true,
    });
    expect(full.overallPct).toBe(100);
    expect(full.missingCapabilities).toEqual([]);

    const partial = evaluateAwarenessTriadScorecard({
      hasBitemporalSelfModel: true,
      hasConstitutionalRuntimeProbes: true,
      hasOrganismDnaImmuneGate: true,
      hasCycloneDxSbom: false,
      hasSpatialTopologyManifest: true,
      has3dSpatialOrganism: true,
      hasBlastRadiusAnalyzer: false,
      hasLayerFitnessGuard: true,
      hasHlcCausalOrdering: false,
      hasW3cTraceContext: false,
      hasTemporalCouplingAnalysis: false,
      hasMonotonicHeartbeatLedgers: true,
    });
    expect(partial.selfAwarenessPct).toBe(75);
    expect(partial.spatialAwarenessPct).toBe(75);
    expect(partial.temporalAwarenessPct).toBe(25);
    expect(partial.missingCapabilities).toContain("hlc_causal_ordering");
  });
});
