import { describe, it, expect, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { AiController } from './ai.controller';

describe('AiController.resolveLegacyApproval riskLevel-to-tier enforcement', () => {
  function makeController(riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL', memberMaxTier: number) {
    const c = Object.create(AiController.prototype) as {
      proposals: { get: ReturnType<typeof vi.fn>; viewForReader: ReturnType<typeof vi.fn> };
      prisma: {
        client: {
          user: { findUnique: ReturnType<typeof vi.fn> };
          membership: { findFirst: ReturnType<typeof vi.fn> };
        };
      };
      approvalOrchestrator: { approve: ReturnType<typeof vi.fn>; reject: ReturnType<typeof vi.fn> };
      resolveLegacyApproval: (
        businessId: string,
        approvalId: string,
        resolution: 'approved' | 'rejected' | 'deferred',
        userId: string,
        role?: string,
      ) => Promise<unknown>;
    };
    const proposal = {
      id: 'kap_1',
      businessId: 'biz_1',
      status: 'PENDING',
      riskLevel,
      actionType: 'EXECUTE_TOOL',
      title: 'High-risk action',
      evidence: [],
      payload: {},
      requiresApproval: true,
      sourceType: 'KEY_CORTEX',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    c.proposals = {
      get: vi.fn().mockResolvedValue(proposal),
      viewForReader: vi.fn().mockImplementation(async (_b, p) => p),
    };
    c.prisma = {
      client: {
        user: { findUnique: vi.fn().mockResolvedValue({ id: 'u_tier2', role: 'USER' }) },
        membership: {
          findFirst: vi.fn().mockResolvedValue({
            userId: 'u_tier2',
            businessId: 'biz_1',
            role: 'STAFF',
            maxApprovalTier: memberMaxTier,
            permissionScopes: { ai: 'write' },
          }),
        },
      },
    };
    c.approvalOrchestrator = {
      approve: vi.fn().mockResolvedValue({ ...proposal, status: 'APPROVED' }),
      reject: vi.fn().mockResolvedValue({ ...proposal, status: 'REJECTED' }),
    };
    return c;
  }

  it('rejects a tier-2 member resolving a HIGH (tier-3) proposal', async () => {
    const c = makeController('HIGH', 2);
    await expect(
      c.resolveLegacyApproval('biz_1', 'kap_1', 'approved', 'u_tier2', 'USER'),
    ).rejects.toThrow(ForbiddenException);
    expect(c.approvalOrchestrator.approve).not.toHaveBeenCalled();
  });

  it('rejects a tier-3 member resolving a CRITICAL (tier-4) proposal', async () => {
    const c = makeController('CRITICAL', 3);
    await expect(
      c.resolveLegacyApproval('biz_1', 'kap_1', 'approved', 'u_tier2', 'USER'),
    ).rejects.toThrow(ForbiddenException);
    expect(c.approvalOrchestrator.approve).not.toHaveBeenCalled();
  });

  it('allows a tier-3 member to resolve a HIGH (tier-3) proposal', async () => {
    const c = makeController('HIGH', 3);
    const out = await c.resolveLegacyApproval('biz_1', 'kap_1', 'approved', 'u_tier2', 'USER');
    expect(c.approvalOrchestrator.approve).toHaveBeenCalledOnce();
    expect(out).toMatchObject({ id: 'kap_1', status: 'APPROVED' });
  });

  it('allows a tier-1 member to resolve a LOW (tier-1) proposal', async () => {
    const c = makeController('LOW', 1);
    const out = await c.resolveLegacyApproval('biz_1', 'kap_1', 'approved', 'u_tier2', 'USER');
    expect(c.approvalOrchestrator.approve).toHaveBeenCalledOnce();
    expect(out).toMatchObject({ id: 'kap_1', status: 'APPROVED' });
  });
});
