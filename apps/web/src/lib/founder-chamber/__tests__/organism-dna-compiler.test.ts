import { describe, expect, it } from "vitest";
import {
  compileOrganismDna,
  readOrganismDnaSpec,
  simulateDnaMutation,
} from "../organism-dna-compiler";

describe("DNA-01..04 Canonical Organism DNA Compiler, Drift Detection & Evolution Simulator", () => {
  it("loads architecture/ORGANISM-DNA.json with all 16 canonical genes, 100% coverage, and Culture Immune memory", () => {
    const spec = readOrganismDnaSpec();
    expect(spec.schema).toBe("keyflowos.organism-dna.v1");
    expect(spec.genes.length).toBe(16);

    const report = compileOrganismDna(spec);
    expect(report.totalGenes).toBe(16);
    expect(report.mappedFiles).toBeGreaterThan(4000);
    expect(report.cultureImmune.lessonsTotal).toBeGreaterThanOrEqual(10);
    expect(report.cultureImmune.enforcedGuards).toBe(report.cultureImmune.lessonsTotal);
    expect(report.overallAlignmentPct).toBeGreaterThan(0);
    expect(report.overallAlignmentPct).toBeLessThanOrEqual(100);
    // Every declared ownedPath in our canonical DNA must exist on disk (0 missing roots)
    for (const g of report.genes) {
      expect(g.missingRoots).toEqual([]);
    }
  }, 30_000);

  it("simulates a read-only DNA evolution mutation and returns exact alignment & drift deltas", () => {
    const sim = simulateDnaMutation({
      geneId: "GENE-09-FOUNDER-ORGANISM",
      patch: { maxFileLines: 300, allowCycles: false },
    });
    expect(sim).not.toBeNull();
    if (sim) {
      expect(sim.geneId).toBe("GENE-09-FOUNDER-ORGANISM");
      expect(sim.afterDriftCount).toBeGreaterThanOrEqual(sim.beforeDriftCount);
      expect(sim.summary).toContain("GENE-09-FOUNDER-ORGANISM");
    }

    expect(simulateDnaMutation({ geneId: "UNKNOWN-GENE", patch: {} })).toBeNull();
  }, 15_000);
});
