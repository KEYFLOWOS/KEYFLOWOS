import { describe, expect, it } from "vitest";
import {
  computeHotspotScore,
  organismEvolution,
  type OrganismPulseEvent,
} from "../evolution-engine";

describe("EVO-01..04 Continuous Temporal Evolution, 4D Churn Heatmap & Governed Self-Healing", () => {
  it("computes deterministic Tornhill 4D Hotspot risk scores with SCC cycle boost", () => {
    const cold = computeHotspotScore({ commits: 0, maxCommits: 10, lines: 100, inCycle: false });
    const medium = computeHotspotScore({ commits: 5, maxCommits: 10, lines: 500, inCycle: false });
    const cyclic = computeHotspotScore({ commits: 5, maxCommits: 10, lines: 500, inCycle: true });
    const maxed = computeHotspotScore({ commits: 20, maxCommits: 10, lines: 9000, inCycle: true });

    expect(cold).toBe(0);
    expect(medium).toBeGreaterThan(20);
    expect(cyclic).toBeGreaterThan(medium);
    expect(maxed).toBe(100);
  });

  it("builds a real 30-day temporal timeline with git churn hotspots and evolution snapshots", () => {
    const report = organismEvolution.buildTemporalTimeline(30);
    expect(report.windowDays).toBe(30);
    expect(report.headSha).toBeTruthy();
    expect(report.recentCommits.length).toBeGreaterThan(0);
    expect(report.snapshots.length).toBeGreaterThan(0);
    expect(report.hotspots.length).toBeGreaterThan(0);
  }, 15_000);

  it("emits live organism-delta pulses with blast-radius ripple paths when changes occur", () => {
    const received: OrganismPulseEvent[] = [];
    const unsub = organismEvolution.subscribe((p) => received.push(p));

    const pulse = organismEvolution.recordEvolution("ui-mesh-change", [
      "apps/web/src/lib/founder-chamber/founder-gate.ts",
    ]);
    unsub();

    expect(pulse.type).toBe("file-ripple");
    expect(pulse.changedPaths).toContain("apps/web/src/lib/founder-chamber/founder-gate.ts");
    expect(pulse.ripplePaths.length).toBeGreaterThan(0);
    expect(received.some((p) => p.id === pulse.id)).toBe(true);
  });

  it("runs a real governed file-blast-audit proof and returns deterministic findings", async () => {
    const res = await organismEvolution.runGovernedHealProof(
      "file-blast-audit",
      "apps/web/src/lib/founder-chamber/founder-gate.ts",
    );
    expect(res.check).toBe("file-blast-audit");
    expect(res.ok).toBe(true);
    expect(res.findings.length).toBeGreaterThan(2);
    expect(res.remediationSteps.length).toBeGreaterThan(0);
  });
});
