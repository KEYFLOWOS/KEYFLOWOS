import { describe, expect, it } from "vitest";
import {
  computeLakosLevels,
  computeTarjanSCC,
  getFullRepoGraph,
  querySubgraphAndBlastRadius,
  searchFullWorkspace,
} from "../full-repo-graph-engine";

describe("ORG-01..04 Full-Codebase Computational Organism (Tarjan SCC, Lakos, Reflexes, Blast Radius)", () => {
  it("computes exact Tarjan SCC cycles and Lakos levels on directed graphs", () => {
    // E -> A -> B -> C -> A, and C -> D (leaf)
    const nodes = ["A", "B", "C", "D", "E"];
    const outgoing = new Map<string, Array<{ to: string }>>([
      ["A", [{ to: "B" }]],
      ["B", [{ to: "C" }]],
      ["C", [{ to: "A" }, { to: "D" }]],
      ["D", []],
      ["E", [{ to: "A" }]],
    ]);

    const { sccOf, sccMembers } = computeTarjanSCC(nodes, outgoing);
    expect(sccOf.get("A")).toBe(sccOf.get("B"));
    expect(sccOf.get("B")).toBe(sccOf.get("C"));
    expect(sccMembers.get(sccOf.get("A")!)?.length).toBe(3);
    expect(sccMembers.get(sccOf.get("D")!)?.length).toBe(1);
    expect(sccMembers.get(sccOf.get("E")!)?.length).toBe(1);

    const { levelByScc, maxLevel } = computeLakosLevels(sccMembers, sccOf, outgoing);
    expect(levelByScc.get(sccOf.get("D")!)).toBe(0);
    expect(levelByScc.get(sccOf.get("A")!)).toBe(1);
    expect(levelByScc.get(sccOf.get("E")!)).toBe(2);
    expect(maxLevel).toBe(2);
  });

  it("scans 100% of KEYFLOWOS workspace (>=3,000 files, >=5,000 edges) with zero secret leaks", () => {
    const full = getFullRepoGraph(true);
    expect(full.totals.files).toBeGreaterThanOrEqual(3000);
    expect(full.totals.totalEdges).toBeGreaterThanOrEqual(5000);
    expect(full.galaxies.length).toBe(7);
    expect(full.topKeystones.length).toBeGreaterThan(0);

    // Negative control: secret files must NEVER appear in the indexed graph
    expect(full.nodes.some((n) => /(^|\/)\.env($|\.)|\.(pem|key)$/i.test(n.id))).toBe(false);
  }, 15_000);

  it("computes real upstream callers, downstream dependencies, and global symbol/reflex search", () => {
    const sub = querySubgraphAndBlastRadius("apps/web/src/lib/founder-chamber/founder-gate.ts", 2);
    expect(sub).not.toBeNull();
    if (sub) {
      expect(sub.upstreamCallers.length).toBeGreaterThan(0);
      expect(sub.edges.length).toBeGreaterThan(0);
      expect(sub.blastRadiusTotal).toBeGreaterThan(0);
    }

    const hits = searchFullWorkspace("authorizeFounderRequest", "all", 20);
    expect(hits.some((h) => h.id === "apps/web/src/lib/founder-chamber/founder-gate.ts")).toBe(true);

    const missing = querySubgraphAndBlastRadius(".env", 2);
    expect(missing).toBeNull();
  });
});
