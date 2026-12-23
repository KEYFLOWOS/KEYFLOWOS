/**
 * V1-E4-POLICY-STATES / H1-E4-POLICY-SCHEMA (D-383 A, D-388, D-414 OQ-E4-01 / OQ-E4-04 / OQ-SPEND-BATCH4):
 *
 * Proves:
 *  1. Immutable AuthorityPolicyVersion and append-only AuthorityDecision Prisma models,
 *     migration (with FORCE ROW LEVEL SECURITY + PostgreSQL immutability triggers + JSON backfill),
 *     and Prisma client extension mutation guard.
 *  2. Generic product defaults (E4-ENFORCEMENT-DESIGN.md §4.3): policy OFF (DRAFT) until confirmed,
 *     business's own currency (never hardcoded TTD), anti-splitting on at 7 days with no cap set (0),
 *     self-approval blocked, recusal on.
 *  3. D-383 A policy states: unconfigured, DRAFT, and paused/future CONFIRMED policies evaluate
 *     tiers, anti-splitting windows, and reserved matters as OFF, while ACTIVE confirmed policies enforce them.
 *  4. Three universal fail-closed rules hold in EVERY state (no policy, DRAFT, CONFIRMED, ACTIVE):
 *       - AI identity never approves (step approver, step decision, delegation target)
 *       - AI-filed request is never auto-approved
 *       - Requester cannot approve their own item
 *  5. D-414 / OQ-E4-04 hybrid `authority.grant` auto-default on confirm when >= 2 Owners/Admins exist,
 *     with zero solo-owner deadlock, custom-signer preservation, and explicit opt-out support.
 *  6. Every evaluation persists a durable AuthorityDecision row naming the active policy version
 *     (and writes inside ApprovalRequestService.createRequest's transaction).
 *  7. POST /confirm controller route enforces settings:admin module scope.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { AuthorityMatrixService } from './authority-matrix.service';
import { AuthorityMatrixController } from './authority-matrix.controller';
import {
  createDefaultAuthorityMatrixPolicy,
  type AuthorityMatrixPolicy,
} from './authority-matrix.types';
import { ApprovalRequestService } from '../approvals/approval-request.service';
import { MODULE_SCOPE_KEY } from '../../core/auth/module-scope.guard';

const REPO_ROOT = path.resolve(__dirname, '../../../../..');
const SCHEMA_PATH = path.join(REPO_ROOT, 'packages/db/prisma/schema.prisma');
const CLIENT_PATH = path.join(REPO_ROOT, 'packages/db/src/client.ts');
const MIGRATIONS_DIR = path.join(REPO_ROOT, 'packages/db/prisma/migrations');

interface StoredVersionRow {
  id: string;
  businessId: string;
  versionNumber: number;
  state: string;
  enabled: boolean;
  currency: string;
  policyJson: unknown;
  effectiveFrom: Date | null;
  createdByUserId: string;
  confirmedByUserId: string | null;
  confirmedAt: Date | null;
  approvedBy: unknown;
  createdAt: Date;
}

interface StoredDecisionRow {
  id: string;
  businessId: string;
  policyVersionId: string | null;
  policyVersionNumber: number;
  policyState: string;
  approvalRequestId: string | null;
  requesterId: string;
  requestType: string;
  amount: unknown;
  currency: string;
  allowed: boolean;
  autoApproveAllowed: boolean;
  requiredApprovals: number;
  matchedRules: unknown;
  violations: unknown;
  cumulativeTotals: unknown;
  recusedUserIds: unknown;
  createdAt: Date;
}

function makeStatefulFakePrisma(opts: {
  businessId?: string;
  currency?: string;
  metaData?: Record<string, unknown>;
  memberships?: Array<{ userId: string; role: string }>;
  priorRequests?: Array<Record<string, unknown>>;
} = {}) {
  const businessId = opts.businessId ?? 'biz_generic_1';
  const currency = opts.currency ?? 'USD';
  let savedMeta: Record<string, unknown> = opts.metaData ? { ...opts.metaData } : {};
  const memberships = opts.memberships ?? [
    { userId: 'owner_1', role: 'OWNER' },
    { userId: 'admin_2', role: 'ADMIN' },
    { userId: 'staff_1', role: 'STAFF' },
  ];
  const policyVersions: StoredVersionRow[] = [];
  const decisions: StoredDecisionRow[] = [];
  const requests = new Map<string, Record<string, unknown>>();
  let verSeq = 0;
  let decSeq = 0;
  let reqSeq = 0;

  const forbidMutation = (model: string, op: string) => () => {
    throw new Error(`${model} is immutable and append-only; ${op} is forbidden`);
  };

  const client: Record<string, unknown> = {
    $queryRaw: vi.fn(async () => [{ id: businessId }]),
    $executeRaw: vi.fn(async () => 1),
    business: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === businessId
          ? { id: businessId, currency, metaData: savedMeta }
          : null,
      ),
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === businessId
          ? { id: businessId, currency, metaData: savedMeta }
          : null,
      ),
      update: vi.fn(async ({ data }: { data: { metaData: Record<string, unknown> } }) => {
        savedMeta = data.metaData;
        return { id: businessId, currency, metaData: savedMeta };
      }),
    },
    membership: {
      findMany: vi.fn(async ({ where }: { where?: { userId?: { in?: string[] }; role?: { in?: string[] } } }) => {
        return memberships
          .filter((m) => {
            if (where?.userId?.in && !where.userId.in.includes(m.userId)) return false;
            if (where?.role?.in && !where.role.in.includes(m.role)) return false;
            return true;
          })
          .map((m) => ({ userId: m.userId, role: m.role }));
      }),
    },
    authorityPolicyVersion: {
      findFirst: vi.fn(async ({ where }: { where: { businessId: string } }) => {
        const rows = policyVersions
          .filter((v) => v.businessId === where.businessId)
          .sort((a, b) => b.versionNumber - a.versionNumber);
        return rows[0] ?? null;
      }),
      findMany: vi.fn(async ({ where }: { where: { businessId: string } }) =>
        policyVersions
          .filter((v) => v.businessId === where.businessId)
          .sort((a, b) => b.versionNumber - a.versionNumber),
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row: StoredVersionRow = {
          id: `apv_${++verSeq}`,
          businessId: String(data.businessId),
          versionNumber: Number(data.versionNumber),
          state: String(data.state),
          enabled: Boolean(data.enabled),
          currency: String(data.currency),
          policyJson: data.policyJson,
          effectiveFrom: (data.effectiveFrom as Date | null | undefined) ?? null,
          createdByUserId: String(data.createdByUserId),
          confirmedByUserId: (data.confirmedByUserId as string | null | undefined) ?? null,
          confirmedAt: (data.confirmedAt as Date | null | undefined) ?? null,
          approvedBy: data.approvedBy ?? [],
          createdAt: new Date(),
        };
        policyVersions.push(row);
        return row;
      }),
      update: vi.fn(forbidMutation('AuthorityPolicyVersion', 'update')),
      updateMany: vi.fn(forbidMutation('AuthorityPolicyVersion', 'updateMany')),
      delete: vi.fn(forbidMutation('AuthorityPolicyVersion', 'delete')),
      deleteMany: vi.fn(forbidMutation('AuthorityPolicyVersion', 'deleteMany')),
    },
    authorityDecision: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row: StoredDecisionRow = {
          id: `adec_${++decSeq}`,
          businessId: String(data.businessId),
          policyVersionId: (data.policyVersionId as string | null | undefined) ?? null,
          policyVersionNumber: Number(data.policyVersionNumber ?? 0),
          policyState: String(data.policyState),
          approvalRequestId: (data.approvalRequestId as string | null | undefined) ?? null,
          requesterId: String(data.requesterId),
          requestType: String(data.requestType),
          amount: data.amount ?? null,
          currency: String(data.currency),
          allowed: Boolean(data.allowed),
          autoApproveAllowed: Boolean(data.autoApproveAllowed),
          requiredApprovals: Number(data.requiredApprovals),
          matchedRules: data.matchedRules ?? [],
          violations: data.violations ?? [],
          cumulativeTotals: data.cumulativeTotals ?? {},
          recusedUserIds: data.recusedUserIds ?? [],
          createdAt: new Date(),
        };
        decisions.push(row);
        return row;
      }),
      findMany: vi.fn(async ({ where }: { where: { businessId: string } }) =>
        decisions.filter((d) => d.businessId === where.businessId),
      ),
      update: vi.fn(forbidMutation('AuthorityDecision', 'update')),
      delete: vi.fn(forbidMutation('AuthorityDecision', 'delete')),
    },
    approvalRequest: {
      findMany: vi.fn(async () => opts.priorRequests ?? []),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = `ar_${++reqSeq}`;
        const rawSteps = (data.steps as { create?: Array<Record<string, unknown>> } | undefined)?.create ?? [];
        const steps = rawSteps.map((s: Record<string, unknown>, idx: number) => ({
          id: `as_${reqSeq}_${idx + 1}`,
          approvalRequestId: id,
          ...s,
          delegatedTo: null,
        }));
        const row = { id, ...data, steps, createdAt: new Date() };
        requests.set(id, row);
        return row;
      }),
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) => requests.get(where.id) ?? null),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => requests.get(where.id) ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const cur = requests.get(where.id);
        if (!cur) return null;
        const next = { ...cur, ...data };
        requests.set(where.id, next);
        return next;
      }),
    },
    approvalStep: {
      update: vi.fn(async () => ({})),
    },
    businessEvent: {
      create: vi.fn(async () => ({ id: 'be_1' })),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(client)),
  };

  return {
    prisma: { client } as never,
    client,
    policyVersions,
    decisions,
    requests,
    getSavedMeta: () => savedMeta,
  };
}

describe('V1-E4-POLICY-STATES / H1-E4-POLICY-SCHEMA', () => {
  it('defines immutable AuthorityPolicyVersion & AuthorityDecision models, RLS/trigger migration, and Prisma extension protection', () => {
    const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
    expect(schema).toMatch(/^model AuthorityPolicyVersion \{/m);
    expect(schema).toMatch(/@@map\("authority_policy_versions"\)/);
    expect(schema).toMatch(/^model AuthorityDecision \{/m);
    expect(schema).toMatch(/@@map\("authority_decisions"\)/);
    // Money column in AuthorityDecision must use Decimal, never Float
    const decisionBlock = schema.slice(
      schema.indexOf('model AuthorityDecision {'),
      schema.indexOf('\n}', schema.indexOf('model AuthorityDecision {')),
    );
    expect(decisionBlock).toMatch(/amount\s+Decimal\?\s+@db\.Decimal\(19,\s*4\)/);

    const clientSrc = fs.readFileSync(CLIENT_PATH, 'utf8');
    expect(clientSrc).toContain("'AuthorityPolicyVersion'");
    expect(clientSrc).toContain("'AuthorityDecision'");
    expect(clientSrc).toMatch(/APPEND_ONLY_IMMUTABLE_MODELS/);

    const migDirs = fs
      .readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name.includes('e4_authority_policy_versions'))
      .map((d) => d.name);
    expect(migDirs.length).toBeGreaterThanOrEqual(1);
    const migSql = fs.readFileSync(path.join(MIGRATIONS_DIR, migDirs[0], 'migration.sql'), 'utf8');
    expect(migSql).toMatch(/CREATE TABLE IF NOT EXISTS "authority_policy_versions"/);
    expect(migSql).toMatch(/CREATE TABLE IF NOT EXISTS "authority_decisions"/);
    expect(migSql).toMatch(/FORCE ROW LEVEL SECURITY/);
    expect(migSql).toMatch(/BEFORE UPDATE OR DELETE/);
    expect(migSql).toMatch(/keyflow_forbid_authority_ledger_mutation/);
  });

  it('defaults policy to DRAFT (off), uses Business.currency instead of hardcoded TTD, and applies §4.3 defaults', async () => {
    for (const businessCurrency of ['USD', 'JMD', 'TTD']) {
      const fake = makeStatefulFakePrisma({ businessId: `biz_${businessCurrency}`, currency: businessCurrency });
      const svc = new AuthorityMatrixService(fake.prisma, { emit: vi.fn() } as never);

      const policy = await svc.getPolicy(`biz_${businessCurrency}`);
      expect(policy.state).toBe('DRAFT');
      expect(policy.enabled).toBe(false);
      expect(policy.currency).toBe(businessCurrency);
      expect(policy.spendTiers).toEqual([]);
      expect(policy.antiSplitting.enabled).toBe(true);
      expect(policy.antiSplitting.windowDays).toBe(7);
      expect(policy.antiSplitting.maxCumulativeAmount).toBe(0);
      expect(policy.conflictOfInterest.blockSelfApproval).toBe(true);
      expect(policy.conflictOfInterest.enforceRecusal).toBe(true);
    }

    const factoryDefault = createDefaultAuthorityMatrixPolicy('EUR');
    expect(factoryDefault.currency).toBe('EUR');
    expect(factoryDefault.state).toBe('DRAFT');
    expect(factoryDefault.enabled).toBe(false);
    expect(factoryDefault.antiSplitting.enabled).toBe(true);
    expect(factoryDefault.antiSplitting.windowDays).toBe(7);
    expect(factoryDefault.antiSplitting.maxCumulativeAmount).toBe(0);
  });

  it('D-383 A: evaluates tiers, window, and reserved matters OFF for no policy, DRAFT, and paused CONFIRMED; enforces once ACTIVE', async () => {
    const fake = makeStatefulFakePrisma({ businessId: 'biz_states', currency: 'USD' });
    const emitter = { emit: vi.fn() };
    const svc = new AuthorityMatrixService(fake.prisma, emitter as never);

    // 1. No policy configured -> tiers/window/reserved OFF, decision logged as UNCONFIGURED
    const unconfEval = await svc.evaluateRequest('biz_states', {
      requesterId: 'staff_1',
      requestType: 'expense',
      payload: { amount: 50000 },
      steps: [{ stepOrder: 1, approverId: 'owner_1' }],
    });
    expect(unconfEval.policyEnabled).toBe(false);
    expect(unconfEval.policyState).toBe('UNCONFIGURED');
    expect(unconfEval.allowed).toBe(true);
    expect(unconfEval.decisionId).toBeTruthy();

    // 2. Save DRAFT with a strict single-signer limit (100) and even attempt enabled: true -> DRAFT forces enabled: false!
    const draftPolicy: AuthorityMatrixPolicy = {
      ...createDefaultAuthorityMatrixPolicy('USD'),
      state: 'DRAFT',
      enabled: true,
      defaultSingleSignerLimit: 100,
      spendTiers: [{ id: 't1', label: 'Over 100', minAmount: 100.01, maxAmount: null, requiredApprovals: 2 }],
    };
    const savedDraft = await svc.upsertPolicy('biz_states', 'owner_1', draftPolicy);
    expect(savedDraft.state).toBe('DRAFT');
    expect(savedDraft.enabled).toBe(false);
    expect(savedDraft.policyVersion).toBe(1);
    expect(fake.policyVersions).toHaveLength(1);

    // Evaluate under DRAFT -> 50000 with 1 human approver is NOT blocked by tiers (D-383 A)
    const draftEval = await svc.evaluateRequest('biz_states', {
      requesterId: 'staff_1',
      requestType: 'expense',
      payload: { amount: 50000 },
      steps: [{ stepOrder: 1, approverId: 'owner_1' }],
    });
    expect(draftEval.policyEnabled).toBe(false);
    expect(draftEval.policyState).toBe('DRAFT');
    expect(draftEval.policyVersionNumber).toBe(1);
    expect(draftEval.allowed).toBe(true);

    // 3. Confirm without activating (CONFIRMED, paused) -> still OFF until activated
    const confirmedPaused = await svc.confirmPolicy('biz_states', 'owner_1', { activate: false });
    expect(confirmedPaused.state).toBe('CONFIRMED');
    expect(confirmedPaused.enabled).toBe(false);
    expect(confirmedPaused.confirmedByUserId).toBe('owner_1');
    expect(confirmedPaused.confirmedAt).toBeTruthy();
    expect(confirmedPaused.policyVersion).toBe(2);

    const pausedEval = await svc.evaluateRequest('biz_states', {
      requesterId: 'staff_1',
      requestType: 'expense',
      payload: { amount: 50000 },
      steps: [{ stepOrder: 1, approverId: 'owner_1' }],
    });
    expect(pausedEval.policyEnabled).toBe(false);
    expect(pausedEval.policyState).toBe('CONFIRMED');
    expect(pausedEval.allowed).toBe(true);

    // 4. Confirm & activate -> version 3 ACTIVE, tiers now enforced!
    const active = await svc.confirmPolicy('biz_states', 'owner_1', { activate: true });
    expect(active.state).toBe('ACTIVE');
    expect(active.enabled).toBe(true);
    expect(active.policyVersion).toBe(3);
    expect(fake.policyVersions).toHaveLength(3);

    const activeEval = await svc.evaluateRequest('biz_states', {
      requesterId: 'staff_1',
      requestType: 'expense',
      payload: { amount: 50000 },
      steps: [{ stepOrder: 1, approverId: 'owner_1' }],
    });
    expect(activeEval.policyEnabled).toBe(true);
    expect(activeEval.policyState).toBe('ACTIVE');
    expect(activeEval.policyVersionNumber).toBe(3);
    expect(activeEval.allowed).toBe(false);
    expect(activeEval.violations.some((v) => v.code === 'INSUFFICIENT_DISTINCT_APPROVERS')).toBe(true);
    expect(fake.decisions).toHaveLength(4);
    expect(fake.decisions[3]).toMatchObject({
      policyVersionId: active.policyVersionId,
      policyVersionNumber: 3,
      policyState: 'ACTIVE',
      allowed: false,
    });
  });

  it('enforces ALL THREE universal fail-closed rules (no AI approver, no AI auto-approve, no self-approval) with NO policy, DRAFT policy, and ACTIVE policy', async () => {
    for (const mode of ['UNCONFIGURED', 'DRAFT', 'ACTIVE'] as const) {
      const fake = makeStatefulFakePrisma({ businessId: 'biz_fc', currency: 'USD' });
      const emitter = { emit: vi.fn() } as never;
      const matrix = new AuthorityMatrixService(fake.prisma, emitter);
      const approvals = new ApprovalRequestService(fake.prisma, emitter, undefined, matrix);

      if (mode === 'DRAFT') {
        await matrix.upsertPolicy('biz_fc', 'owner_1', {
          ...createDefaultAuthorityMatrixPolicy('USD'),
          state: 'DRAFT',
          enabled: false,
        });
      } else if (mode === 'ACTIVE') {
        await matrix.upsertPolicy('biz_fc', 'owner_1', {
          ...createDefaultAuthorityMatrixPolicy('USD'),
          state: 'DRAFT',
          enabled: false,
          conflictOfInterest: {
            enforceRecusal: true,
            blockSelfApproval: false, // Even if a caller tried to weaken self-approval, universal rule holds!
            blockRelatedPartyApprovers: true,
          },
        });
        await matrix.confirmPolicy('biz_fc', 'owner_1', { activate: true });
      }

      // Rule 1: AI identity NEVER approves (evaluateRequest, assertStepDecisionAllowed, assertDelegationAllowed, createRequest)
      const aiApproverEval = await matrix.evaluateRequest('biz_fc', {
        requesterId: 'staff_1',
        requestType: 'expense',
        payload: { amount: 10 },
        steps: [{ stepOrder: 1, approverId: 'key_ai' }],
      });
      expect(aiApproverEval.allowed).toBe(false);
      expect(aiApproverEval.violations.some((v) => v.code === 'AI_APPROVER_BLOCKED')).toBe(true);

      await expect(
        matrix.assertStepDecisionAllowed(
          { businessId: 'biz_fc', requesterId: 'staff_1', requestType: 'expense', payload: {} },
          'key_ai',
        ),
      ).rejects.toThrow("KEY can't approve. A person must decide.");

      await expect(
        matrix.assertDelegationAllowed(
          {
            businessId: 'biz_fc',
            requesterId: 'staff_1',
            requestType: 'expense',
            payload: {},
            steps: [{ stepOrder: 1, approverId: 'owner_1', status: 'pending' }],
          },
          1,
          'system',
        ),
      ).rejects.toThrow("KEY can't approve. A person must decide.");

      // Rule 2: AI-filed request is NEVER auto-approved (even when amount <= threshold and allowAutoApprove: true)
      const aiFiledEval = await matrix.evaluateRequest('biz_fc', {
        requesterId: 'key_ai',
        requestType: 'expense',
        payload: { amount: 10 },
        steps: [{ stepOrder: 1, approverId: 'owner_1' }],
      });
      expect(aiFiledEval.autoApproveAllowed).toBe(false);

      const aiFiledFlagEval = await matrix.evaluateRequest('biz_fc', {
        requesterId: 'staff_1',
        requestType: 'expense',
        payload: { amount: 10, filedByAi: true },
        steps: [{ stepOrder: 1, approverId: 'owner_1' }],
      });
      expect(aiFiledFlagEval.autoApproveAllowed).toBe(false);

      const aiReq = await approvals.createRequest({
        businessId: 'biz_fc',
        requesterId: 'key_ai',
        requestType: 'expense',
        title: `AI request (${mode})`,
        payload: { amount: 10 },
        threshold: 5000,
        allowAutoApprove: true,
        steps: [{ stepOrder: 1, approverId: 'owner_1' }],
      });
      expect(aiReq.status).toBe('pending');

      // Rule 3: Requester CANNOT approve their own item (create, evaluate, decideStep, delegateStep)
      const selfEval = await matrix.evaluateRequest('biz_fc', {
        requesterId: 'owner_1',
        requestType: 'expense',
        payload: { amount: 10 },
        steps: [{ stepOrder: 1, approverId: 'owner_1' }],
      });
      expect(selfEval.allowed).toBe(false);
      expect(selfEval.violations.some((v) => v.code === 'SELF_APPROVAL_BLOCKED')).toBe(true);
      expect(selfEval.recusedUserIds).toContain('owner_1');

      await expect(
        approvals.createRequest({
          businessId: 'biz_fc',
          requesterId: 'owner_1',
          requestType: 'expense',
          title: `Self approval (${mode})`,
          payload: { amount: 10 },
          steps: [{ stepOrder: 1, approverId: 'owner_1' }],
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        matrix.assertStepDecisionAllowed(
          { businessId: 'biz_fc', requesterId: 'owner_1', requestType: 'expense', payload: {} },
          'owner_1',
        ),
      ).rejects.toThrow("You can't approve something you asked for.");

      await expect(
        matrix.assertDelegationAllowed(
          {
            businessId: 'biz_fc',
            requesterId: 'staff_1',
            requestType: 'expense',
            payload: {},
            steps: [{ stepOrder: 1, approverId: 'owner_1', status: 'pending' }],
          },
          1,
          'staff_1',
        ),
      ).rejects.toThrow("You can't approve something you asked for.");
    }
  });

  it('D-414 / OQ-E4-04: auto-defaults authority.grant on confirm when >= 2 Owners/Admins exist, preserves custom signers, supports opt-out, and never deadlocks solo owners', async () => {
    // 1. Multi-owner/admin business -> auto-injects authority.grant with quorum 2
    const multiFake = makeStatefulFakePrisma({
      businessId: 'biz_multi',
      currency: 'USD',
      memberships: [
        { userId: 'owner_a', role: 'OWNER' },
        { userId: 'owner_b', role: 'OWNER' },
        { userId: 'admin_c', role: 'ADMIN' },
        { userId: 'staff_d', role: 'STAFF' },
      ],
    });
    const multiSvc = new AuthorityMatrixService(multiFake.prisma, { emit: vi.fn() } as never);
    const confirmedMulti = await multiSvc.confirmPolicy('biz_multi', 'owner_a');
    const grantRule = confirmedMulti.reservedMatters.find((m) => m.code === 'authority.grant');
    expect(grantRule).toBeDefined();
    expect(grantRule?.quorumCount).toBe(2);
    expect(grantRule?.requiredApproverIds).toEqual(['owner_a', 'owner_b', 'admin_c']);

    // 2. Explicit opt-out skips auto-injection
    const optOutFake = makeStatefulFakePrisma({
      businessId: 'biz_optout',
      currency: 'USD',
      memberships: [
        { userId: 'owner_a', role: 'OWNER' },
        { userId: 'owner_b', role: 'OWNER' },
      ],
    });
    const optOutSvc = new AuthorityMatrixService(optOutFake.prisma, { emit: vi.fn() } as never);
    const confirmedOptOut = await optOutSvc.confirmPolicy('biz_optout', 'owner_a', {
      optOutAuthorityGrant: true,
    });
    expect(confirmedOptOut.reservedMatters.some((m) => m.code === 'authority.grant')).toBe(false);

    // 3. Custom authority.grant signers preserved verbatim
    const customFake = makeStatefulFakePrisma({
      businessId: 'biz_custom',
      currency: 'USD',
      memberships: [
        { userId: 'owner_a', role: 'OWNER' },
        { userId: 'owner_b', role: 'OWNER' },
        { userId: 'admin_c', role: 'ADMIN' },
      ],
    });
    const customSvc = new AuthorityMatrixService(customFake.prisma, { emit: vi.fn() } as never);
    await customSvc.upsertPolicy('biz_custom', 'owner_a', {
      ...createDefaultAuthorityMatrixPolicy('USD'),
      state: 'DRAFT',
      enabled: false,
      reservedMatters: [
        {
          code: 'authority.grant',
          label: 'Custom Founder Signers',
          quorumCount: 2,
          requiredApproverIds: ['owner_a', 'owner_b'],
        },
      ],
    });
    const confirmedCustom = await customSvc.confirmPolicy('biz_custom', 'owner_a');
    const customRule = confirmedCustom.reservedMatters.find((m) => m.code === 'authority.grant');
    expect(customRule?.requiredApproverIds).toEqual(['owner_a', 'owner_b']);

    // 4. Solo-owner business -> does NOT inject authority.grant (never deadlocks solo owner)
    const soloFake = makeStatefulFakePrisma({
      businessId: 'biz_solo',
      currency: 'USD',
      memberships: [
        { userId: 'solo_owner', role: 'OWNER' },
        { userId: 'staff_1', role: 'STAFF' },
      ],
    });
    const soloSvc = new AuthorityMatrixService(soloFake.prisma, { emit: vi.fn() } as never);
    const confirmedSolo = await soloSvc.confirmPolicy('biz_solo', 'solo_owner');
    expect(confirmedSolo.reservedMatters.some((m) => m.code === 'authority.grant')).toBe(false);
  });

  it('declares settings:admin module scope on AuthorityMatrixController.confirmPolicy', () => {
    const proto = AuthorityMatrixController.prototype as unknown as Record<string, unknown>;
    expect(typeof proto.confirmPolicy).toBe('function');
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.confirmPolicy as object)).toEqual({
      module: 'settings',
      minLevel: 'admin',
    });
  });

  it('rejects mutations on AuthorityPolicyVersion and AuthorityDecision at the Prisma client guard and blocks standalone ApprovalRequestService self-approval', async () => {
    const dbMod = await import('@keyflow/db');
    expect(dbMod.APPEND_ONLY_IMMUTABLE_MODELS.has('AuthorityPolicyVersion')).toBe(true);
    expect(dbMod.APPEND_ONLY_IMMUTABLE_MODELS.has('AuthorityDecision')).toBe(true);
    for (const model of ['AuthorityPolicyVersion', 'AuthorityDecision']) {
      for (const op of ['update', 'updateMany', 'upsert', 'delete', 'deleteMany']) {
        expect(() => dbMod.assertAuthorityLedgerMutable(model, op)).toThrow(/immutable and append-only/i);
      }
    }
    expect(() => dbMod.assertAuthorityLedgerMutable('ApprovalRequest', 'update')).not.toThrow();

    // Even when ApprovalRequestService is constructed without AuthorityMatrixService,
    // requester self-approval on createRequest / decideStep / delegateStep fails closed.
    const fake = makeStatefulFakePrisma({ businessId: 'biz_standalone', currency: 'USD' });
    const standalone = new ApprovalRequestService(fake.prisma, { emit: vi.fn() } as never);
    await expect(
      standalone.createRequest({
        businessId: 'biz_standalone',
        requesterId: 'user_solo',
        requestType: 'expense',
        title: 'Self approve standalone',
        steps: [{ stepOrder: 1, approverId: 'user_solo' }],
      }),
    ).rejects.toThrow("You can't approve something you asked for.");
  });
});
