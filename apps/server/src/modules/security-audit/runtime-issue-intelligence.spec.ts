import { ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ErrorSnapshot } from '../../core/observability/error-registry';
import type { SecuritySignalsSnapshot } from '../../core/observability/security-signals';
import { RuntimeIssueIntelligenceController } from './runtime-issue-intelligence.controller';
import { RuntimeIssueIntelligenceService } from './runtime-issue-intelligence.service';

function makeReq(user?: { role?: string }, authKind?: 'admin' | 'supabase'): Request {
  return { user, authKind } as unknown as Request;
}

const EMPTY_ERRORS: ErrorSnapshot = {
  distinct: 0,
  total: 0,
  dropped: 0,
  since: '2026-12-24T00:00:00.000Z',
  bySource: { http: 0, background: 0, boot: 0, other: 0 },
  entries: [],
};

const EMPTY_SECURITY: SecuritySignalsSnapshot = {
  startedAt: '2026-12-24T00:00:00.000Z',
  counts: {
    bearer_verification_failed: 0,
    cross_business_refusal: 0,
    webhook_signature_failed: 0,
    authority_shadow_mismatch: 0,
  },
  byLabel: {
    bearer_verification_failed: {},
    cross_business_refusal: {},
    webhook_signature_failed: {},
    authority_shadow_mismatch: {},
  },
  hourly: [],
};

describe('SE-04 RuntimeIssueIntelligenceService & Controller', () => {
  const service = new RuntimeIssueIntelligenceService();
  const controller = new RuntimeIssueIntelligenceController(service);

  it('NC-IMM-05: rejects unauthenticated, tenant OWNER/STAFF, and non-admin-signin SUPER_ADMIN fail-closed (403)', () => {
    expect(() => controller.getLiveIssues(makeReq(undefined))).toThrow(ForbiddenException);
    expect(() => controller.getLiveIssues(makeReq({ role: 'OWNER' }, 'admin'))).toThrow(ForbiddenException);
    expect(() => controller.getRemediationPackets(makeReq({ role: 'STAFF' }, 'admin'))).toThrow(ForbiddenException);
    expect(() => controller.getLiveIssues(makeReq({ role: 'SUPER_ADMIN' }, 'supabase'))).toThrow(ForbiddenException);
  });

  it('NC-IMM-06: live security signals & HTTP 500s score P0_CRITICAL and emit strictly candidate-only RemediationPackets', () => {
    const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-se04-live-'));
    try {
      const errorSnapshot: ErrorSnapshot = {
        ...EMPTY_ERRORS,
        distinct: 1,
        total: 4,
        bySource: { http: 4, background: 0, boot: 0, other: 0 },
        entries: [
          {
            source: 'http',
            label: 'POST /api/commerce/invoices',
            message: 'Database timeout',
            release: '6c60aeba0',
            replica: 'api:1',
            failureClass: 'PrismaClientKnownRequestError',
            firstSeen: '2026-12-24T16:00:00.000Z',
            lastSeen: '2026-12-24T16:10:00.000Z',
            count: 4,
          },
        ],
      };
      const securitySnapshot: SecuritySignalsSnapshot = {
        ...EMPTY_SECURITY,
        counts: {
          ...EMPTY_SECURITY.counts,
          cross_business_refusal: 3,
          authority_shadow_mismatch: 1,
        },
      };

      const snap = service.collectLiveSnapshot({
        errorSnapshot,
        securitySnapshot,
        searchRoot: emptyDir,
      });
      expect(snap.staticLedgerAvailable).toBe(false);
      expect(snap.runtimeErrorTotal).toBe(4);
      expect(snap.securitySignalTotal).toBe(4);
      expect(snap.issues.length).toBe(3);
      expect(snap.issues[0].bucket).toBe('P0_CRITICAL');
      expect(snap.issues[0].unitRpn).toBeGreaterThanOrEqual(1600);

      const packets = service.buildRemediationPackets(snap, 5);
      expect(packets).toHaveLength(3);
      for (const p of packets) {
        expect(p.candidateOnly).toBe(true);
        expect(p.lifecycleStage).toBe('CANDIDATE_PACKET');
        expect(p.verificationContract.requireRedBeforeFix).toBe(true);
        expect(p.verificationContract.requireGreenAfterFix).toBe(true);
        expect(p.verificationContract.requireGuardTheBar).toBe(true);
        expect(p.verificationContract.requireMonotonicRatchet).toBe(true);
      }
    } finally {
      fs.rmSync(emptyDir, { recursive: true, force: true });
    }
  });

  it('NC-IMM-07: clamps oversized/NaN limit queries and reports honest staticLedgerAvailable when missing', () => {
    const adminReq = makeReq({ role: 'SUPER_ADMIN' }, 'admin');
    const res1 = controller.getRemediationPackets(adminReq, '99999');
    expect(res1.candidateOnly).toBe(true);
    expect(res1.packets.length).toBeLessThanOrEqual(20);

    const res2 = controller.getLiveIssues(adminReq, 'not-a-number');
    expect(res2.schema).toBe('keyflowos.runtime-issue-intelligence.v1');
    expect(res2.issues.length).toBeLessThanOrEqual(50);
  });
});
