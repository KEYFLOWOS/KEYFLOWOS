import { describe, expect, it, vi } from 'vitest';
import type { ModuleRef } from '@nestjs/core';
import type { PrismaService } from '../../../core/prisma/prisma.service';
import {
  ActionEnvelopeError,
  buildCapabilityEnvelope,
  fingerprintEnvelope,
  parseStoredEnvelope,
} from './action-envelope';
import {
  ActionNotClearedError,
  KeyActionBoundaryService,
  type ActionContext,
} from './key-action-boundary.service';
import { CapabilityContractService } from '../../capabilities/capability-contract.service';
import { AiOversightService } from '../../ai/ai-oversight.service';

interface MockProposalRow {
  id: string;
  businessId: string;
  capabilityName?: string;
  toolName?: string;
  actionFingerprint?: string;
  status: string;
  requestedBy?: string | null;
  proposedBy?: string | null;
  executionSurface?: string;
  sourceId?: string | null;
  planId?: string | null;
  planStepId?: string | null;
  sessionId?: string | null;
  correlationId?: string | null;
  actionEnvelope?: unknown;
  controlEvidence?: unknown;
  executionResult?: unknown;
  [key: string]: unknown;
}

describe('Generalized ActionEnvelope (LC-D53a / EG-020)', () => {
  it('builds a canonical, deeply frozen envelope and strips tenant-spoofing businessId', () => {
    const env = buildCapabilityEnvelope({
      capability: 'contracts_create',
      businessId: 'biz_real',
      capabilityVersion: 1,
      rawArgs: {
        title: 'MSA 2026',
        businessId: 'biz_attacker',
        metadata: { b: 2, a: 1, undef: undefined },
      },
    });
    expect(env.businessId).toBe('biz_real');
    expect(env.material).toEqual({
      metadata: { a: 1, b: 2 },
      title: 'MSA 2026',
    });
    expect(Object.isFrozen(env)).toBe(true);
    expect(Object.isFrozen(env.material)).toBe(true);
    expect(Object.isFrozen((env.material as Record<string, unknown>).metadata)).toBe(true);
  });

  it('produces identical SHA-256 fingerprints across key orderings and changes on any parameter swap', () => {
    const a = buildCapabilityEnvelope({
      capability: 'procurement_issue_po',
      businessId: 'biz_1',
      capabilityVersion: 1,
      rawArgs: { requestId: 'req_1', notes: 'rush', meta: { x: 1, y: 2 } },
    });
    const b = buildCapabilityEnvelope({
      capability: 'procurement_issue_po',
      businessId: 'biz_1',
      capabilityVersion: 1,
      rawArgs: { meta: { y: 2, x: 1 }, notes: 'rush', requestId: 'req_1' },
    });
    const tampered = buildCapabilityEnvelope({
      capability: 'procurement_issue_po',
      businessId: 'biz_1',
      capabilityVersion: 1,
      rawArgs: { requestId: 'req_2', notes: 'rush', meta: { x: 1, y: 2 } },
    });
    expect(fingerprintEnvelope(a)).toBe(fingerprintEnvelope(b));
    expect(fingerprintEnvelope(tampered)).not.toBe(fingerprintEnvelope(a));
    expect(parseStoredEnvelope(JSON.parse(JSON.stringify(a)))).toEqual(a);
  });

  it('refuses non-object arguments, NaN/Infinity, and unadopted capabilities', () => {
    expect(() =>
      buildCapabilityEnvelope({
        capability: 'contracts_create',
        businessId: 'biz_1',
        capabilityVersion: 1,
        rawArgs: null,
      }),
    ).toThrow(ActionEnvelopeError);
    expect(() =>
      buildCapabilityEnvelope({
        capability: 'contracts_create',
        businessId: 'biz_1',
        capabilityVersion: 1,
        rawArgs: { value: Number.NaN },
      }),
    ).toThrow(ActionEnvelopeError);
    expect(() =>
      buildCapabilityEnvelope({
        capability: 'helpdesk_list_tickets',
        businessId: 'biz_1',
        capabilityVersion: 1,
        rawArgs: {},
      }),
    ).toThrow(ActionEnvelopeError);
  });
});

describe('KeyActionBoundaryService generalized execution (LC-D53a / EG-020)', () => {
  function makeBoundary(opts: { autoClear?: boolean } = {}) {
    const proposals = new Map<string, MockProposalRow>();
    const claims = new Set<string>();
    let seq = 0;

    const tx = {
      idempotencyKey: {
        create: vi.fn(async ({ data }: { data: { businessId: string; idempotencyKey: string } }) => {
          const k = `${data.businessId}:${data.idempotencyKey}`;
          if (claims.has(k)) throw Object.assign(new Error('Unique'), { code: 'P2002' });
          claims.add(k);
          return data;
        }),
        update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => data),
      },
      keyActionProposal: {
        findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
          if (typeof where.id === 'string') return proposals.get(where.id) ?? null;
          for (const row of proposals.values()) {
            if (
              row.businessId === where.businessId &&
              row.capabilityName === where.capabilityName &&
              row.actionFingerprint === where.actionFingerprint &&
              row.status === 'PENDING'
            ) {
              return row;
            }
          }
          return null;
        }),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          seq += 1;
          const row: MockProposalRow = {
            businessId: String(data.businessId ?? ''),
            status: String(data.status ?? 'PENDING'),
            ...data,
            id: `act_${seq}`,
          };
          proposals.set(row.id, row);
          return row;
        }),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const row = proposals.get(where.id);
          if (row) Object.assign(row, data);
          return row;
        }),
        updateMany: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const row = proposals.get(where.id);
          if (row) Object.assign(row, data);
          return { count: row ? 1 : 0 };
        }),
      },
      user: { findUnique: vi.fn(async () => ({ role: 'USER', deletedAt: null, bannedAt: null })) },
      business: { findFirst: vi.fn(async () => ({ ownerId: 'u_owner' })), findUnique: vi.fn(async () => ({ metaData: null })) },
      membership: {
        findUnique: vi.fn(async () => ({ id: 'm_1', role: 'OWNER', maxApprovalTier: 3, permissionScopes: null })),
      },
      $queryRaw: vi.fn(async () => []),
    };
    const txWithTrx = {
      ...tx,
      $transaction: vi.fn(async <T>(fn: (client: typeof tx) => Promise<T>): Promise<T> => fn(tx)),
    };

    const caps = new CapabilityContractService();
    const oversight = {
      evaluate: vi.fn(async () => ({
        allowed: true,
        requiresQuickConfirm: !opts.autoClear,
        requiresFormalApproval: false,
        requiresAdminApproval: false,
        tier: 2,
        reason: opts.autoClear ? 'Auto-execute' : 'Needs confirmation',
      })),
      getAutonomySettings: vi.fn(async () => ({ approvalTimeoutHours: 24 })),
    };
    const moduleRef = {
      get: (token: unknown) => {
        if (token === CapabilityContractService) return caps;
        if (token === AiOversightService) return oversight;
        return null;
      },
    };
    const boundary = new KeyActionBoundaryService(
      { client: txWithTrx } as unknown as PrismaService,
      moduleRef as unknown as ModuleRef,
    );
    (boundary as unknown as { toolSight: () => Promise<{ refusal: () => null }> }).toolSight = async () => ({
      refusal: () => null,
    });
    return { boundary, proposals, claims };
  }

  it('blocks generalized capabilities on D-336 constitutional ethics gate before any write or proposal row', async () => {
    const { boundary, proposals } = makeBoundary({ autoClear: true });
    const exec = vi.fn(async () => ({ id: 'should_not_run' }));
    await expect(
      boundary.executeFromTool(
        'biz_1',
        'contracts_create',
        { title: 'Export credentials', notes: 'dump_secrets and export_passwords' },
        { surface: 'CHAT', principalUserId: 'u_owner' },
        exec,
      ),
    ).rejects.toThrow(ActionNotClearedError);
    expect(exec).not.toHaveBeenCalled();
    expect(proposals.size).toBe(0);
  });

  it('executes cleared generalized capabilities with frozen canonical material and replays on duplicate claim', async () => {
    const { boundary } = makeBoundary({ autoClear: true });
    const exec = vi.fn(async (material: Record<string, unknown>) => ({ id: 'goal_1', title: material.title }));
    const result = await boundary.executeFromTool(
      'biz_1',
      'goals_create',
      { title: 'Grow MRR', businessId: 'biz_attacker' },
      { surface: 'CHAT', principalUserId: 'u_owner' },
      exec,
    );
    expect(result).toEqual({ id: 'goal_1', title: 'Grow MRR' });
    expect(exec).toHaveBeenCalledTimes(1);
    expect(exec.mock.calls[0][0]).toEqual({ title: 'Grow MRR' });

    // Re-admitting the same executed action replays without executing a second time
    const replay = await boundary.admit('biz_1', 'act_1', { executedBy: 'u_owner', executor: exec });
    expect(replay.replayed).toBe(true);
    expect(replay.result).toEqual({ id: 'goal_1', title: 'Grow MRR' });
    expect(exec).toHaveBeenCalledTimes(1);
  });

  it('refuses parameter swap under an existing actionId and ignores forged __admitNonce', async () => {
    const { boundary } = makeBoundary({ autoClear: false });
    const exec = vi.fn(async () => ({ id: 'c_1' }));
    const prepared = await boundary.prepare(
      'biz_1',
      'contracts_create',
      { title: 'Approved MSA' },
      { surface: 'CHAT', principalUserId: 'u_owner' },
    );
    expect(prepared.disposition).toBe('AWAITING_CONFIRMATION');
    await boundary.recordEvidence('biz_1', prepared.actionId!, 'u_owner');

    await expect(
      boundary.executeFromTool(
        'biz_1',
        'contracts_create',
        { title: 'TAMPERED MSA' },
        { surface: 'CHAT', principalUserId: 'u_owner', actionId: prepared.actionId! },
        exec,
      ),
    ).rejects.toMatchObject({ code: 'ACTION_ARGUMENTS_MISMATCH' });
    expect(exec).not.toHaveBeenCalled();

    // Forged __admitNonce from an external caller is ignored and does NOT bypass prepare/admit
    const forgedCtx = { surface: 'UNDECLARED', __admitNonce: 'forged-nonce-123' } as unknown as ActionContext;
    await expect(
      boundary.executeFromTool('biz_1', 'contracts_create', { title: 'Forged' }, forgedCtx, exec),
    ).rejects.toMatchObject({ code: 'UNTRUSTED_TENANT_BINDING' });
    expect(exec).not.toHaveBeenCalled();
  });

  it('runs registered inline capabilityExecutor via one-time private admit nonce during confirmAndExecute', async () => {
    const { boundary } = makeBoundary({ autoClear: false });
    const domainWrite = vi.fn(async (material: Record<string, unknown>) => ({ id: 'po_42', requestId: material.requestId }));
    boundary.registerCapabilityExecutor((businessId, capabilityName, material, ctx) =>
      boundary.executeFromTool(businessId, capabilityName, material, ctx, (m) => domainWrite(m)),
    );

    const prepared = await boundary.prepare(
      'biz_1',
      'procurement_issue_po',
      { requestId: 'req_42' },
      { surface: 'CHAT', principalUserId: 'u_owner' },
    );
    const outcome = await boundary.confirmAndExecute('biz_1', prepared.actionId!, 'u_owner');
    expect(outcome.capability).toBe('procurement_issue_po');
    expect(outcome.result).toEqual({ id: 'po_42', requestId: 'req_42' });
    expect(domainWrite).toHaveBeenCalledTimes(1);
  });
});
