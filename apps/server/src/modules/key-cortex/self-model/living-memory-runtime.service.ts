import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import {
  verifyLivingMemoryInvariants,
  type LivingMemoryArtifact,
  type LivingMemoryBaseline,
  type LivingMemoryGraphSnapshot,
  type LivingMemorySourceClass,
  type LivingMemoryVerificationResult,
} from '@keyflow/shared';

export interface LivingMemoryRuntimeStatus {
  readonly available: boolean;
  readonly graphHash: string | null;
  readonly generatedAtUtc: string | null;
  readonly scannedRuntimeSourceFiles: number;
  readonly verification: LivingMemoryVerificationResult | null;
  readonly bySourceClass: LivingMemoryGraphSnapshot['totals']['bySourceClass'] | null;
  readonly byGrade: LivingMemoryGraphSnapshot['totals']['byGrade'] | null;
  readonly paperGreenViolationIds: readonly string[];
  readonly error: string | null;
}

/**
 * Runtime loader & cryptographic verifier for KEYFLOWOS's permanent
 * Living Memory-to-Code Enforcement Graph (`architecture/LIVING-MEMORY-GRAPH.json`).
 *
 * Strictly read-only: exposes live, hash-verified memory-to-code enforcement
 * truth to KEY's Cognition Centre, sustained self-model heartbeat, and
 * super-admin audit endpoints without relying on chat history or prose.
 */
@Injectable()
export class LivingMemoryRuntimeService {
  private readonly logger = new Logger(LivingMemoryRuntimeService.name);
  private readonly repoRoot: string;

  constructor() {
    this.repoRoot = this.resolveRepoRoot();
  }

  private resolveRepoRoot(): string {
    const candidates = [
      process.cwd(),
      path.resolve(process.cwd(), '..', '..'),
      path.resolve(__dirname, '..', '..', '..', '..', '..', '..'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(path.join(candidate, 'architecture', 'LIVING-MEMORY-GRAPH.json'))) {
        return candidate;
      }
    }
    return process.cwd();
  }

  loadFromRoot(rootDir = this.repoRoot): {
    graph: LivingMemoryGraphSnapshot | null;
    baseline: LivingMemoryBaseline | null;
    error: string | null;
  } {
    const graphPath = path.join(rootDir, 'architecture', 'LIVING-MEMORY-GRAPH.json');
    const baselinePath = path.join(rootDir, 'architecture', 'LIVING-MEMORY-BASELINE.json');
    if (!fs.existsSync(graphPath) || !fs.existsSync(baselinePath)) {
      return {
        graph: null,
        baseline: null,
        error: 'LIVING_MEMORY_ARTIFACTS_NOT_FOUND',
      };
    }
    try {
      const graph = JSON.parse(fs.readFileSync(graphPath, 'utf8')) as LivingMemoryGraphSnapshot;
      const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8')) as LivingMemoryBaseline;
      return { graph, baseline, error: null };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`[LivingMemoryRuntime] failed to load graph: ${msg}`);
      return { graph: null, baseline: null, error: msg };
    }
  }

  computeCanonicalHash(graph: LivingMemoryGraphSnapshot): string {
    const canonicalBody = {
      schemaVersion: graph.schemaVersion,
      scannedRuntimeSourceFiles: graph.scannedRuntimeSourceFiles,
      totals: graph.totals,
      paperGreenViolationIds: graph.paperGreenViolationIds,
      openObligationSampleIds: graph.openObligationSampleIds,
      artifacts: graph.artifacts,
    };
    return createHash('sha256').update(JSON.stringify(canonicalBody), 'utf8').digest('hex');
  }

  getStatus(rootDir = this.repoRoot): LivingMemoryRuntimeStatus {
    const { graph, baseline, error } = this.loadFromRoot(rootDir);
    if (!graph || !baseline) {
      return {
        available: false,
        graphHash: null,
        generatedAtUtc: null,
        scannedRuntimeSourceFiles: 0,
        verification: null,
        bySourceClass: null,
        byGrade: null,
        paperGreenViolationIds: [],
        error: error ?? 'LIVING_MEMORY_UNAVAILABLE',
      };
    }

    const expectedHash = this.computeCanonicalHash(graph);
    const verification = verifyLivingMemoryInvariants(baseline, graph, expectedHash);
    return {
      available: true,
      graphHash: graph.graphHash,
      generatedAtUtc: graph.generatedAtUtc,
      scannedRuntimeSourceFiles: graph.scannedRuntimeSourceFiles,
      verification,
      bySourceClass: graph.totals.bySourceClass,
      byGrade: graph.totals.byGrade,
      paperGreenViolationIds: graph.paperGreenViolationIds,
      error: null,
    };
  }

  listOpenObligations(
    options: { sourceClass?: LivingMemorySourceClass; limit?: number } = {},
    rootDir = this.repoRoot,
  ): {
    available: boolean;
    totalOpen: number;
    items: readonly LivingMemoryArtifact[];
  } {
    const { graph } = this.loadFromRoot(rootDir);
    if (!graph) {
      return { available: false, totalOpen: 0, items: [] };
    }
    const open = graph.artifacts.filter((a) => {
      const isOpen =
        (a.claimStatus === 'OBLIGATION_OPEN' || a.claimStatus === 'ENFORCED') &&
        (a.grade === 'E0_UNBOUND_OBLIGATION' ||
          a.grade === 'E1_DOCS_OR_TEST_ONLY' ||
          a.grade === 'E2_CODED_UNWIRED');
      if (!isOpen) return false;
      if (options.sourceClass && a.sourceClass !== options.sourceClass) return false;
      return true;
    });
    const limit = Math.max(1, Math.min(200, options.limit ?? 50));
    return {
      available: true,
      totalOpen: open.length,
      items: open.slice(0, limit),
    };
  }
}
