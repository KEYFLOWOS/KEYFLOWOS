import { Injectable } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';

export interface CodebaseAccountingSnapshot {
  schema: string;
  version: string;
  generator: string;
  graphMerkleRoot: string;
  topology: {
    runtimeFiles: number;
    moduleBuckets: number;
    routes: number;
    eventFlows: number;
    prismaModels: number;
    prismaSchemaLines: number;
  };
  constitutionTruth: {
    totalClauses: number;
    wiredRuntimeAppOrPkg: number;
    schemaOrSqlEnforced: number;
    ciOrScriptEnforced: number;
    jsonOnlyPaperGreen: number;
    unwiredRuntimeFiles: number;
    testOrFixtureOnlyProductionFiles: number;
  };
  moduleDag: {
    moduleCount: number;
    totalModuleEdges: number;
    maxSccSize: number;
    bidirectionalPairCount: number;
    forwardRefCount: number;
  };
  monoliths: {
    serverFilesOver500: number;
    serverFilesOver1000: number;
    serverFilesOver2000: number;
    webFilesOver500: number;
    webFilesOver1000: number;
  };
  topMonoliths: Array<{ path: string; lineCount: number; layer: string }>;
  rdAtlas: {
    taxonomyDivisionsTotal: number;
    taxonomyResearchQueue: number;
    multiLensItems: number;
  };
  moduleMerkleRoots: Record<string, string>;
}

export interface SystemMapResponse<T> {
  available: boolean;
  reason?: string;
  data?: T;
}

export interface SystemMapHealthSummary {
  graphMerkleRoot: string;
  runtimeFiles: number;
  routes: number;
  prismaModels: number;
  constitutionClauses: number;
  paperGreenViolations: number;
  maxSccSize: number;
  forwardRefCount: number;
  serverMonolithsOver1000: number;
  webMonolithsOver1000: number;
}

export interface SystemMapModuleLookup {
  moduleName: string;
  bucketKey: string;
  merkleRoot: string | null;
  topMonoliths: Array<{ path: string; lineCount: number; layer: string }>;
}

export interface SystemMapDeltaResult {
  status: 'UNCHANGED' | 'CHANGED';
  previousMerkleRoot: string;
  currentMerkleRoot: string;
}

function findAccountingFile(startDir: string): string | null {
  let dir = path.resolve(startDir);
  for (let depth = 0; depth < 8; depth += 1) {
    const candidate = path.join(dir, 'architecture', 'CODEBASE-ACCOUNTING.json');
    if (fs.existsSync(candidate)) {
      return candidate;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

@Injectable()
export class SystemMapService {
  private readonly overrideRoot: string | null = null;

  /**
   * Resolves and parses the compiled CODEBASE-ACCOUNTING.json snapshot.
   * Never fakes green: returns { available: false, reason } if absent or malformed.
   */
  loadAccountingSnapshot(searchRoot?: string): SystemMapResponse<CodebaseAccountingSnapshot> {
    const start = searchRoot ?? this.overrideRoot ?? process.cwd();
    const filePath = findAccountingFile(start);
    if (!filePath) {
      return {
        available: false,
        reason: 'CODEBASE-ACCOUNTING.json not present in runtime artifact; run scripts/ci/live-map.mjs --write',
      };
    }

    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<CodebaseAccountingSnapshot>;
      if (
        parsed.schema !== 'keyflowos.codebase-accounting.v1' ||
        typeof parsed.graphMerkleRoot !== 'string' ||
        !/^[a-f0-9]{64}$/.test(parsed.graphMerkleRoot)
      ) {
        return {
          available: false,
          reason: 'CODEBASE-ACCOUNTING.json failed schema or Merkle root integrity validation',
        };
      }
      return {
        available: true,
        data: parsed as CodebaseAccountingSnapshot,
      };
    } catch {
      return {
        available: false,
        reason: 'CODEBASE-ACCOUNTING.json could not be parsed cleanly',
      };
    }
  }

  getHealthSummary(searchRoot?: string): SystemMapResponse<SystemMapHealthSummary> {
    const loaded = this.loadAccountingSnapshot(searchRoot);
    if (!loaded.available || !loaded.data) {
      return { available: false, reason: loaded.reason };
    }
    const d = loaded.data;
    return {
      available: true,
      data: {
        graphMerkleRoot: d.graphMerkleRoot,
        runtimeFiles: d.topology.runtimeFiles,
        routes: d.topology.routes,
        prismaModels: d.topology.prismaModels,
        constitutionClauses: d.constitutionTruth.totalClauses,
        paperGreenViolations:
          d.constitutionTruth.jsonOnlyPaperGreen +
          d.constitutionTruth.unwiredRuntimeFiles +
          d.constitutionTruth.testOrFixtureOnlyProductionFiles,
        maxSccSize: d.moduleDag.maxSccSize,
        forwardRefCount: d.moduleDag.forwardRefCount,
        serverMonolithsOver1000: d.monoliths.serverFilesOver1000,
        webMonolithsOver1000: d.monoliths.webFilesOver1000,
      },
    };
  }

  getModuleLookup(moduleName: string, searchRoot?: string): SystemMapResponse<SystemMapModuleLookup> {
    const loaded = this.loadAccountingSnapshot(searchRoot);
    if (!loaded.available || !loaded.data) {
      return { available: false, reason: loaded.reason };
    }
    const bucketKey = `server/modules/${moduleName}`;
    const merkleRoot = loaded.data.moduleMerkleRoots[bucketKey] ?? null;
    const prefix = `apps/server/src/modules/${moduleName}/`;
    const topMonoliths = loaded.data.topMonoliths.filter((m) => m.path.startsWith(prefix));
    return {
      available: true,
      data: {
        moduleName,
        bucketKey,
        merkleRoot,
        topMonoliths,
      },
    };
  }

  compareMerkleRoot(previousMerkleRoot: string, searchRoot?: string): SystemMapResponse<SystemMapDeltaResult> {
    const loaded = this.loadAccountingSnapshot(searchRoot);
    if (!loaded.available || !loaded.data) {
      return { available: false, reason: loaded.reason };
    }
    const current = loaded.data.graphMerkleRoot;
    return {
      available: true,
      data: {
        status: current === previousMerkleRoot ? 'UNCHANGED' : 'CHANGED',
        previousMerkleRoot,
        currentMerkleRoot: current,
      },
    };
  }
}
