import fs from "node:fs";
import path from "node:path";
import { resolveRepoRoot } from "./founder-gate";
import { getFullRepoGraph, type FullRepoGraphSummary } from "./full-repo-graph-engine";

/**
 * DNA-01 — Canonical Organism DNA Compiler, Drift Detector & Evolution Simulator
 *
 * Reads the single source of truth (`architecture/ORGANISM-DNA.json`) and compiles it
 * deterministically against the live 6,241-file workspace graph to produce:
 *   - Per-gene alignment score (0..100%)
 *   - Exact DNA <-> Code drift items (size ceiling breaches, forbidden SCC cycles, missing roots)
 *   - Lineage map (`geneByPath`) connecting code files back to their canonical DNA gene
 *   - Read-only Evolution Simulation (`simulateDnaMutation`) to preview the exact impact
 *     of mutating DNA constraints or adding new genes before writing a single line of code.
 */

export interface OrganismDnaGene {
  id: string;
  name: string;
  strand: string;
  color: string;
  purpose: string;
  ownedPaths: string[];
  invariants: string[];
  maxFileLines: number;
  allowCycles: boolean;
}

export interface OrganismDnaSpec {
  schema: "keyflowos.organism-dna.v1";
  version: string;
  updatedAt: string;
  canonicalSources: string[];
  evolutionPolicy: {
    deterministicFirst: boolean;
    zeroPaperGreen: boolean;
    requireHumanApprovalForMutations: boolean;
    noProductionDeployByAgents: boolean;
  };
  genes: OrganismDnaGene[];
}

export interface DnaDriftItem {
  geneId: string;
  severity: "warning" | "conflict";
  kind: "missing-root" | "line-ceiling" | "forbidden-cycle";
  relPath: string;
  detail: string;
}

export interface CompiledGeneStatus {
  gene: OrganismDnaGene;
  fileCount: number;
  runtimeFileCount: number;
  totalLines: number;
  cycleFileCount: number;
  overCeilingCount: number;
  missingRoots: string[];
  alignmentPct: number;
  driftItems: DnaDriftItem[];
}

export interface CompiledOrganismDnaReport {
  generatedAt: string;
  schema: string;
  version: string;
  headSha: string;
  overallAlignmentPct: number;
  totalGenes: number;
  mappedFiles: number;
  unmappedFiles: number;
  totalDriftCount: number;
  cultureImmune: {
    lessonsTotal: number;
    enforcedGuards: number;
    sweepQueueCount: number;
    recentLessons: Array<{ id: string; category: string; preventiveInvariant: string }>;
  };
  convergenceBackbone: {
    epochSha256: string | null;
    totalClauses: number;
    casPct: number;
    efiPct: number;
    burndownZeroDebtPassing: number;
    burndownZeroDebtTotal: number;
    spatialManifestModules: number;
    spatialManifestTools: number;
    spatialConstellationRoute: string;
    systemMapApiRoute: string;
    orchestrationMode: string;
    perStreamSharding: boolean;
    maxParallelPerWave: number;
    hubFileMagnetsCount: number;
  };
  genes: CompiledGeneStatus[];
  topDrift: DnaDriftItem[];
  /** Compact map of mapped file -> gene color hex for 3D DNA Lineage coloring. */
  geneColorByPath: Record<string, string>;
}

export interface DnaEvolutionSimulationInput {
  geneId: string;
  patch: {
    maxFileLines?: number;
    allowCycles?: boolean;
    addOwnedPath?: string;
    addInvariant?: string;
  };
}

export interface DnaEvolutionSimulationResult {
  geneId: string;
  beforeAlignmentPct: number;
  afterAlignmentPct: number;
  alignmentDelta: number;
  beforeDriftCount: number;
  afterDriftCount: number;
  driftDelta: number;
  summary: string;
  newlyFlagged: DnaDriftItem[];
  resolvedItems: DnaDriftItem[];
}

export function readOrganismDnaSpec(): OrganismDnaSpec {
  const repoRoot = resolveRepoRoot();
  const dnaPath = path.join(repoRoot, "architecture", "ORGANISM-DNA.json");
  const raw = fs.readFileSync(dnaPath, "utf8");
  return JSON.parse(raw) as OrganismDnaSpec;
}

function matchesOwnedPath(relPath: string, ownedPath: string): boolean {
  const cleanOwned = ownedPath.replace(/\\/g, "/").replace(/\/+$/, "");
  return relPath === cleanOwned || relPath.startsWith(`${cleanOwned}/`);
}

export function compileOrganismDna(
  specOverride?: OrganismDnaSpec,
  graphOverride?: FullRepoGraphSummary,
): CompiledOrganismDnaReport {
  const spec = specOverride ?? readOrganismDnaSpec();
  const full = graphOverride ?? getFullRepoGraph(false);
  const repoRoot = resolveRepoRoot();

  const mappedSet = new Set<string>();
  const geneColorByPath: Record<string, string> = {};
  const allDrift: DnaDriftItem[] = [];
  const compiledGenes: CompiledGeneStatus[] = [];

  for (const gene of spec.genes) {
    const missingRoots: string[] = [];
    const driftItems: DnaDriftItem[] = [];

    for (const root of gene.ownedPaths) {
      if (!fs.existsSync(path.join(repoRoot, root))) {
        missingRoots.push(root);
        driftItems.push({
          geneId: gene.id,
          severity: "conflict",
          kind: "missing-root",
          relPath: root,
          detail: `Declared DNA path "${root}" does not exist on disk.`,
        });
      }
    }

    let fileCount = 0;
    let runtimeFileCount = 0;
    let totalLines = 0;
    let cycleFileCount = 0;
    let overCeilingCount = 0;

    for (const node of full.nodes) {
      if (!gene.ownedPaths.some((p) => matchesOwnedPath(node.id, p))) continue;
      fileCount += 1;
      totalLines += node.l;
      mappedSet.add(node.id);
      if (!geneColorByPath[node.id]) {
        geneColorByPath[node.id] = gene.color;
      }

      if (!node.t) {
        runtimeFileCount += 1;
        if (node.l > gene.maxFileLines) {
          overCeilingCount += 1;
          driftItems.push({
            geneId: gene.id,
            severity: node.l > gene.maxFileLines * 1.5 ? "conflict" : "warning",
            kind: "line-ceiling",
            relPath: node.id,
            detail: `${node.l}L exceeds ${gene.id} ceiling (${gene.maxFileLines}L).`,
          });
        }
        if (!gene.allowCycles && node.cy) {
          cycleFileCount += 1;
          driftItems.push({
            geneId: gene.id,
            severity: "conflict",
            kind: "forbidden-cycle",
            relPath: node.id,
            detail: `Inside Tarjan SCC circular dependency (${gene.id} requires acyclic code).`,
          });
        }
      }
    }

    // Deterministic alignment score: penalize missing roots, cycle ratio, and ceiling breach ratio
    const denom = Math.max(1, runtimeFileCount);
    const missingPenalty = missingRoots.length * 20;
    const cyclePenalty = Math.min(45, Math.round((cycleFileCount / denom) * 180));
    const ceilingPenalty = Math.min(45, Math.round((overCeilingCount / denom) * 160));
    const alignmentPct = Math.max(0, Math.min(100, 100 - missingPenalty - cyclePenalty - ceilingPenalty));

    allDrift.push(...driftItems);
    compiledGenes.push({
      gene,
      fileCount,
      runtimeFileCount,
      totalLines,
      cycleFileCount,
      overCeilingCount,
      missingRoots,
      alignmentPct,
      driftItems: driftItems.slice(0, 30),
    });
  }

  const overallAlignmentPct =
    compiledGenes.length > 0
      ? Math.round(compiledGenes.reduce((s, g) => s + g.alignmentPct, 0) / compiledGenes.length)
      : 100;

  // Sort drift with conflicts first
  allDrift.sort((a, b) => (a.severity === b.severity ? a.relPath.localeCompare(b.relPath) : a.severity === "conflict" ? -1 : 1));

  // Hydrate Culture-As-Code Anti-Repeat Immune Memory from architecture/MISTAKE-AND-DRIFT-LEDGER.json
  let cultureImmune: CompiledOrganismDnaReport["cultureImmune"] = {
    lessonsTotal: 0,
    enforcedGuards: 0,
    sweepQueueCount: 0,
    recentLessons: [],
  };
  try {
    const ledgerPath = path.join(repoRoot, "architecture", "MISTAKE-AND-DRIFT-LEDGER.json");
    if (fs.existsSync(ledgerPath)) {
      const ledger = JSON.parse(fs.readFileSync(ledgerPath, "utf8")) as {
        cultureLessons?: Array<{
          id: string;
          status: string;
          category: string;
          preventiveInvariant: string;
        }>;
        sweepQueue?: unknown[];
      };
      const lessons = Array.isArray(ledger.cultureLessons) ? ledger.cultureLessons : [];
      cultureImmune = {
        lessonsTotal: lessons.length,
        enforcedGuards: lessons.filter((l) => l.status === "ENFORCED").length,
        sweepQueueCount: Array.isArray(ledger.sweepQueue) ? ledger.sweepQueue.length : 0,
        recentLessons: lessons.slice(0, 10).map((l) => ({
          id: l.id,
          category: l.category,
          preventiveInvariant: l.preventiveInvariant,
        })),
      };
    }
  } catch {
    // Non-fatal
  }

  // Hydrate unified Convergence Epoch, Live Burn-Down & Spatial Topology Manifest backbone
  const convergenceBackbone: CompiledOrganismDnaReport["convergenceBackbone"] = {
    epochSha256: null,
    totalClauses: 0,
    casPct: 0,
    efiPct: 0,
    burndownZeroDebtPassing: 0,
    burndownZeroDebtTotal: 0,
    spatialManifestModules: 0,
    spatialManifestTools: 0,
    spatialConstellationRoute: "/admin/cognition/constellation",
    systemMapApiRoute: "/api/system/map",
    orchestrationMode: "unbounded-n-stream",
    perStreamSharding: true,
    maxParallelPerWave: 6,
    hubFileMagnetsCount: 6,
  };
  try {
    const epochPath = path.join(repoRoot, "architecture", "CONVERGENCE-EPOCH.json");
    if (fs.existsSync(epochPath)) {
      const epoch = JSON.parse(fs.readFileSync(epochPath, "utf8")) as {
        epochSha256?: string;
        constitution?: { totalClauses?: number };
        ratings?: { constitutionalAlignmentScorePct?: number; epochFreshnessIndexPct?: number };
        orchestration?: {
          mode?: string;
          perStreamSharding?: boolean;
          maxParallelPerWave?: number;
          hubFileMagnetsCount?: number;
        };
      };
      convergenceBackbone.epochSha256 = epoch.epochSha256 ?? null;
      convergenceBackbone.totalClauses = Number(epoch.constitution?.totalClauses ?? 0);
      convergenceBackbone.casPct = Number(epoch.ratings?.constitutionalAlignmentScorePct ?? 0);
      convergenceBackbone.efiPct = Number(epoch.ratings?.epochFreshnessIndexPct ?? 0);
      if (epoch.orchestration) {
        convergenceBackbone.orchestrationMode = epoch.orchestration.mode ?? "unbounded-n-stream";
        convergenceBackbone.perStreamSharding = Boolean(epoch.orchestration.perStreamSharding ?? true);
        convergenceBackbone.maxParallelPerWave = Number(epoch.orchestration.maxParallelPerWave ?? 6);
        convergenceBackbone.hubFileMagnetsCount = Number(epoch.orchestration.hubFileMagnetsCount ?? 6);
      }
    }
    const burndownPath = path.join(repoRoot, "architecture", "LIVE-BURNDOWN-AND-LEDGER.json");
    if (fs.existsSync(burndownPath)) {
      const bd = JSON.parse(fs.readFileSync(burndownPath, "utf8")) as {
        zeroDebtLocks?: Array<{ value: number }>;
      };
      const locks = Array.isArray(bd.zeroDebtLocks) ? bd.zeroDebtLocks : [];
      convergenceBackbone.burndownZeroDebtTotal = locks.length;
      convergenceBackbone.burndownZeroDebtPassing = locks.filter((l) => l.value === 0).length;
    }
    const spatialPath = path.join(repoRoot, "architecture", "self-model", "SPATIAL-TOPOLOGY-MANIFEST.json");
    if (fs.existsSync(spatialPath)) {
      // Read only the first 4KB header to extract summary counts in <1ms without parsing the 4MB manifest
      const fd = fs.openSync(spatialPath, "r");
      try {
        const buf = Buffer.alloc(4096);
        const bytesRead = fs.readSync(fd, buf, 0, 4096, 0);
        const head = buf.subarray(0, bytesRead).toString("utf8");
        const modMatch = head.match(/"moduleCount"\s*:\s*(\d+)/);
        const toolMatch = head.match(/"keyToolCount"\s*:\s*(\d+)/);
        if (modMatch) convergenceBackbone.spatialManifestModules = Number(modMatch[1]);
        if (toolMatch) convergenceBackbone.spatialManifestTools = Number(toolMatch[1]);
      } finally {
        fs.closeSync(fd);
      }
    }
  } catch {
    // Non-fatal
  }

  return {
    generatedAt: new Date().toISOString(),
    schema: spec.schema,
    version: spec.version,
    headSha: full.headSha,
    overallAlignmentPct,
    totalGenes: spec.genes.length,
    mappedFiles: mappedSet.size,
    unmappedFiles: Math.max(0, full.totals.files - mappedSet.size),
    totalDriftCount: allDrift.length,
    cultureImmune,
    convergenceBackbone,
    genes: compiledGenes,
    topDrift: allDrift.slice(0, 50),
    geneColorByPath,
  };
}

export function simulateDnaMutation(
  input: DnaEvolutionSimulationInput,
): DnaEvolutionSimulationResult | null {
  const baseSpec = readOrganismDnaSpec();
  const idx = baseSpec.genes.findIndex((g) => g.id === input.geneId);
  if (idx < 0) return null;

  const full = getFullRepoGraph(false);
  const before = compileOrganismDna(baseSpec, full);

  const mutatedGenes = baseSpec.genes.map((g, i) => {
    if (i !== idx) return g;
    return {
      ...g,
      maxFileLines:
        typeof input.patch.maxFileLines === "number" && input.patch.maxFileLines >= 100
          ? Math.floor(input.patch.maxFileLines)
          : g.maxFileLines,
      allowCycles:
        typeof input.patch.allowCycles === "boolean" ? input.patch.allowCycles : g.allowCycles,
      ownedPaths:
        input.patch.addOwnedPath && input.patch.addOwnedPath.trim()
          ? [...g.ownedPaths, input.patch.addOwnedPath.trim()]
          : g.ownedPaths,
      invariants:
        input.patch.addInvariant && input.patch.addInvariant.trim()
          ? [...g.invariants, input.patch.addInvariant.trim()]
          : g.invariants,
    };
  });

  const after = compileOrganismDna({ ...baseSpec, genes: mutatedGenes }, full);

  const beforeGene = before.genes[idx];
  const afterGene = after.genes[idx];

  const keyOf = (d: DnaDriftItem) => `${d.kind}|${d.relPath}`;
  const beforeKeys = new Set(beforeGene.driftItems.map(keyOf));
  const afterKeys = new Set(afterGene.driftItems.map(keyOf));

  const newlyFlagged = afterGene.driftItems.filter((d) => !beforeKeys.has(keyOf(d)));
  const resolvedItems = beforeGene.driftItems.filter((d) => !afterKeys.has(keyOf(d)));

  const alignmentDelta = afterGene.alignmentPct - beforeGene.alignmentPct;
  const driftDelta = afterGene.driftItems.length - beforeGene.driftItems.length;

  return {
    geneId: input.geneId,
    beforeAlignmentPct: beforeGene.alignmentPct,
    afterAlignmentPct: afterGene.alignmentPct,
    alignmentDelta,
    beforeDriftCount: beforeGene.driftItems.length,
    afterDriftCount: afterGene.driftItems.length,
    driftDelta,
    summary: `Simulated DNA mutation on ${input.geneId}: alignment ${beforeGene.alignmentPct}% → ${afterGene.alignmentPct}% (${alignmentDelta >= 0 ? "+" : ""}${alignmentDelta}%), drift ${beforeGene.driftItems.length} → ${afterGene.driftItems.length}.`,
    newlyFlagged: newlyFlagged.slice(0, 15),
    resolvedItems: resolvedItems.slice(0, 15),
  };
}
