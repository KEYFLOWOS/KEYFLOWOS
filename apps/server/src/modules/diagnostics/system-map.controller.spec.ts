import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SystemMapController } from './system-map.controller';
import { SystemMapService, type CodebaseAccountingSnapshot } from './system-map.service';

function makeReq(user?: { role?: string }, authKind?: 'admin' | 'supabase'): Request {
  return {
    user,
    authKind,
  } as unknown as Request;
}

function makeFixtureAccounting(): CodebaseAccountingSnapshot {
  return {
    schema: 'keyflowos.codebase-accounting.v1',
    version: '1.0.0',
    generator: 'scripts/ci/live-map.mjs',
    graphMerkleRoot: 'a'.repeat(64),
    topology: {
      runtimeFiles: 3560,
      moduleBuckets: 186,
      routes: 2609,
      eventFlows: 326,
      prismaModels: 448,
      prismaSchemaLines: 13104,
    },
    constitutionTruth: {
      totalClauses: 563,
      wiredRuntimeAppOrPkg: 312,
      schemaOrSqlEnforced: 0,
      ciOrScriptEnforced: 36,
      jsonOnlyPaperGreen: 0,
      unwiredRuntimeFiles: 0,
      testOrFixtureOnlyProductionFiles: 0,
    },
    moduleDag: {
      moduleCount: 111,
      totalModuleEdges: 321,
      maxSccSize: 39,
      bidirectionalPairCount: 22,
      forwardRefCount: 160,
    },
    monoliths: {
      serverFilesOver500: 290,
      serverFilesOver1000: 74,
      serverFilesOver2000: 19,
      webFilesOver500: 197,
      webFilesOver1000: 20,
    },
    topMonoliths: [
      { path: 'apps/server/src/modules/commerce/commerce.service.ts', lineCount: 7136, layer: 'server-module' },
    ],
    rdAtlas: {
      taxonomyDivisionsTotal: 50,
      taxonomyResearchQueue: 29,
      multiLensItems: 23,
    },
    moduleMerkleRoots: {
      'server/modules/commerce': 'b'.repeat(64),
    },
  };
}

describe('SE-02 SystemMapController & SystemMapService', () => {
  const service = new SystemMapService();
  const controller = new SystemMapController(service);

  it('NC-MAP-05: rejects tenant OWNER, STAFF, unauthenticated, and non-admin-signin SUPER_ADMIN fail-closed (403)', () => {
    expect(() => controller.getAccounting(makeReq(undefined))).toThrow(ForbiddenException);
    expect(() => controller.getHealth(makeReq({ role: 'OWNER' }, 'admin'))).toThrow(ForbiddenException);
    expect(() => controller.getModule(makeReq({ role: 'STAFF' }, 'admin'), 'commerce')).toThrow(ForbiddenException);
    // D-291: SUPER_ADMIN via ordinary tenant session (not admin sign-in) must still be denied
    expect(() => controller.getAccounting(makeReq({ role: 'SUPER_ADMIN' }, 'supabase'))).toThrow(ForbiddenException);
  });

  it('NC-MAP-06: rejects path-traversal and malformed module or Merkle queries fail-closed (400)', () => {
    const adminReq = makeReq({ role: 'SUPER_ADMIN' }, 'admin');
    expect(() => controller.getModule(adminReq, '../etc/passwd')).toThrow(BadRequestException);
    expect(() => controller.getModule(adminReq, 'commerce;rm')).toThrow(BadRequestException);
    expect(() => controller.getModule(adminReq, '')).toThrow(BadRequestException);
    expect(() => controller.getDelta(adminReq, 'not-a-sha256')).toThrow(BadRequestException);
  });

  it('NC-MAP-07: returns honest { available: false } instead of faking green when accounting artifact is absent', () => {
    const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-se02-empty-'));
    try {
      const res = service.loadAccountingSnapshot(emptyDir);
      expect(res.available).toBe(false);
      expect(res.reason).toContain('CODEBASE-ACCOUNTING.json');
      expect(service.getHealthSummary(emptyDir).available).toBe(false);
    } finally {
      fs.rmSync(emptyDir, { recursive: true, force: true });
    }
  });

  it('positive control: serves compiled health, module lookup, and Merkle delta for valid snapshot', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-se02-valid-'));
    try {
      const archDir = path.join(tmpDir, 'architecture');
      fs.mkdirSync(archDir, { recursive: true });
      fs.writeFileSync(
        path.join(archDir, 'CODEBASE-ACCOUNTING.json'),
        JSON.stringify(makeFixtureAccounting(), null, 2),
        'utf8',
      );

      const health = service.getHealthSummary(tmpDir);
      expect(health.available).toBe(true);
      expect(health.data?.paperGreenViolations).toBe(0);
      expect(health.data?.maxSccSize).toBe(39);

      const mod = service.getModuleLookup('commerce', tmpDir);
      expect(mod.available).toBe(true);
      expect(mod.data?.merkleRoot).toBe('b'.repeat(64));
      expect(mod.data?.topMonoliths).toHaveLength(1);

      const unchanged = service.compareMerkleRoot('a'.repeat(64), tmpDir);
      expect(unchanged.data?.status).toBe('UNCHANGED');

      const changed = service.compareMerkleRoot('c'.repeat(64), tmpDir);
      expect(changed.data?.status).toBe('CHANGED');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
