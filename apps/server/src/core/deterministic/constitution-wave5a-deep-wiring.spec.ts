import { describe, it, expect, vi } from 'vitest';
import {
  AutonomyExpansionDeniedError,
  McpDisabledInProductionError,
  PrincipalLineageError,
} from '@keyflow/shared';
import { DeterministicModule } from './deterministic.module';
import { DeterministicRuntimeService } from './phase-b-runtime.service';
import { AgentStateMachineService } from '../../modules/ai/agent-state-machine.service';
import { AgentTriggerService } from '../../modules/ai/agent-trigger.service';
import { WebhookDispatcherService } from '../../modules/webhooks/webhook-dispatcher.service';

describe('Constitution Wave 5a — Deep Caller Wiring Across NestJS Services', () => {
  const runtime = new DeterministicRuntimeService();

  describe('1. DeterministicModule.onModuleInit (RULE-D-352 Production MCP Boot Guard)', () => {
    it('throws McpDisabledInProductionError at NestJS bootstrap if MCP_ENABLED=true in production', () => {
      const mod = new DeterministicModule();
      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('MCP_ENABLED', 'true');
      try {
        expect(() => mod.onModuleInit()).toThrow(McpDisabledInProductionError);
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it('boots cleanly in production when MCP is off', () => {
      const mod = new DeterministicModule();
      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('MCP_ENABLED', 'false');
      try {
        expect(() => mod.onModuleInit()).not.toThrow();
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });

  describe('2. AgentStateMachineService (RULE-C01-LC-020, C01-LC-014, C01-LC-016, C01-LC-019)', () => {
    const asm = new AgentStateMachineService({} as never, { emit: vi.fn() } as never);

    it('enforces Hierarchical Plan Clearance, 6-field PrincipalLineage, ordered 7-gate Action Law, and KEY Loop FSM', () => {
      const envelope = runtime.signPlanClearance({
        planId: 'plan_5a',
        businessId: 'biz_tt',
        approvedByUserId: 'owner_1',
        issuedAt: '2026-12-14T00:00:00Z',
        expiresAt: '2026-12-15T00:00:00Z',
        steps: [
          {
            stepId: 's1',
            capability: 'crm_send_followup',
            capabilityVersion: '1.0.0',
            materialParams: { contactId: 'c_1', template: 'reminder' },
            maxCalls: 1,
          },
        ],
      });

      const validLineage = {
        requestedBy: 'user_staff_1',
        proposedBy: 'key_planner',
        approvedBy: 'owner_1',
        executedBy: 'key_executor',
        executedFor: 'biz_tt',
        delegatedBy: null,
      };
      const allGatesTrue = {
        tenant_binding: true,
        capability_contract: true,
        principal_authority: true,
        key_autonomy: true,
        ethics_gate: true,
        control_clearance: true,
        atomic_claim: true,
      };

      const ok = asm.verifyStepDispatchEnvelope({
        envelope,
        child: {
          businessId: 'biz_tt',
          capability: 'crm_send_followup',
          capabilityVersion: '1.0.0',
          materialParams: { template: 'reminder', contactId: 'c_1' },
          nowIso: '2026-12-14T12:00:00Z',
        },
        lineage: validLineage,
        gateChecks: allGatesTrue,
        requiresApproval: true,
      });
      expect(ok.admitted).toBe(true);

      // Negative control 1: collapsed/incomplete PrincipalLineage throws PrincipalLineageError
      expect(() =>
        asm.verifyStepDispatchEnvelope({
          envelope,
          child: {
            businessId: 'biz_tt',
            capability: 'crm_send_followup',
            capabilityVersion: '1.0.0',
            materialParams: { contactId: 'c_1', template: 'reminder' },
            nowIso: '2026-12-14T12:00:00Z',
          },
          lineage: { requestedBy: 'user_1' },
          gateChecks: allGatesTrue,
        }),
      ).toThrow(PrincipalLineageError);

      // Negative control 2: Action Law fails closed at FIRST failing gate in strict order
      const failedEthics = asm.verifyStepDispatchEnvelope({
        envelope,
        child: {
          businessId: 'biz_tt',
          capability: 'crm_send_followup',
          capabilityVersion: '1.0.0',
          materialParams: { contactId: 'c_1', template: 'reminder' },
          nowIso: '2026-12-14T12:00:00Z',
        },
        lineage: validLineage,
        gateChecks: { ...allGatesTrue, ethics_gate: false, atomic_claim: false },
      });
      expect(failedEthics.admitted).toBe(false);
      if (!failedEthics.admitted && failedEthics.stage === 'action_law') {
        expect(failedEthics.denial.failedGate).toBe('ethics_gate');
      }

      // Negative control 3: KEY loop FSM forbids skipping GOVERNANCE
      const skipGov = asm.advanceKeyLoopStage('REASONING', 'ADMIT_ACTION', { governanceCleared: true });
      expect(skipGov.allowed).toBe(false);
    });
  });

  describe('3. AgentTriggerService (RULE-D-380 Settings Drift & RULE-D-385 Approver-Departure Preservation)', () => {
    const triggerSvc = new AgentTriggerService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    it('preserves approval when approver leaves business (D-385) and invalidates immediately on settings drift (D-380)', () => {
      const trigger = {
        businessId: 'biz_tt',
        id: 'trg_1',
        eventPattern: 'invoice.overdue',
        objective: 'Send WhatsApp payment reminder',
        maxRiskTier: 2,
        schedule: '0 9 * * *',
        condition: { minDaysOverdue: 7 },
      };
      const hash = triggerSvc.computeTriggerSettingsHash(trigger);
      const approval = {
        businessId: 'biz_tt',
        loopId: 'trg_1',
        approvedByUserId: 'former_admin_1',
        settingsHash: hash,
        approvedAt: '2026-12-01T00:00:00Z',
        revokedAt: null,
        approverStillMember: false,
      };

      // D-385: Approver left business, settings unchanged -> STAYS VALID
      const preserved = triggerSvc.verifyTriggerScheduleApproval(trigger, approval);
      expect(preserved.valid).toBe(true);
      if (preserved.valid) expect(preserved.preservedAcrossApproverDeparture).toBe(true);

      // D-380: Any setting changes -> INVALIDATED immediately
      const drifted = triggerSvc.verifyTriggerScheduleApproval(
        { ...trigger, maxRiskTier: 3 },
        approval,
      );
      expect(drifted.valid).toBe(false);
      if (!drifted.valid) expect(drifted.code).toBe('APPROVAL_INVALIDATED_SETTINGS_DRIFT');
    });
  });

  describe('4. WebhookDispatcherService (RULE-D-83 Host-Only Sanitized Logs)', () => {
    it('projects sanitized delivery logs with host + webhookId only (zero raw URL or query token leak)', () => {
      const dispatcher = new WebhookDispatcherService({} as never);
      const internalLogs = (dispatcher as unknown as { deliveryLogs: Array<Record<string, unknown>> }).deliveryLogs;
      internalLogs.push({
        id: 'del_1',
        webhookId: 'wh_1',
        businessId: 'biz_tt',
        event: 'invoice.paid',
        url: 'https://hooks.partner.tt/secret/tok_999?token=do_not_leak',
        status: 'success',
        statusCode: 200,
        attempts: 1,
        duration: 42,
        error: null,
        timestamp: '2026-12-14T00:00:00Z',
      });

      const sanitized = dispatcher.getSanitizedDeliveryLogs('biz_tt', 'wh_1');
      expect(sanitized).toHaveLength(1);
      expect(sanitized[0].host).toBe('hooks.partner.tt');
      expect(sanitized[0].webhookId).toBe('wh_1');
      expect(JSON.stringify(sanitized)).not.toContain('tok_999');
      expect(JSON.stringify(sanitized)).not.toContain('do_not_leak');
    });
  });

  describe('5. Durable Postgres ConflictLedger (RULE-C01-LC-025) & Intelligence-Before-Autonomy (RULE-C01-LC-011)', () => {
    it('persists OPEN conflict durably via IdempotencyKey across restarts', async () => {
      interface StoredIdemRow {
        businessId?: string;
        idempotencyKey?: string;
        status?: string;
        response?: unknown;
        error?: string | null;
      }
      interface IdemWhere {
        where: { businessId_idempotencyKey: { businessId: string; idempotencyKey: string } };
      }
      const rows = new Map<string, StoredIdemRow>();
      const client = {
        idempotencyKey: {
          findUnique: vi.fn().mockImplementation(async ({ where }: IdemWhere) => {
            const k = `${where.businessId_idempotencyKey.businessId}:${where.businessId_idempotencyKey.idempotencyKey}`;
            return rows.get(k) ?? null;
          }),
          create: vi.fn().mockImplementation(async ({ data }: { data: StoredIdemRow }) => {
            const k = `${data.businessId}:${data.idempotencyKey}`;
            rows.set(k, { ...data, response: null, error: null });
            return data;
          }),
          update: vi.fn().mockImplementation(async ({ where, data }: IdemWhere & { data: StoredIdemRow }) => {
            const k = `${where.businessId_idempotencyKey.businessId}:${where.businessId_idempotencyKey.idempotencyKey}`;
            const prev = rows.get(k) ?? {};
            rows.set(k, { ...prev, ...data });
            return rows.get(k);
          }),
        },
      };

      const first = await runtime.recordDurableFactOrConflict(client, {
        businessId: 'biz_tt',
        subjectKey: 'billing.currency',
        value: 'TTD',
        sourceId: 'onboarding',
      });
      expect(first.status).toBe('ACCEPTED');

      // Conflicting write from a fresh runtime instance persists OPEN conflict durably
      const freshRuntime = new DeterministicRuntimeService();
      const second = await freshRuntime.recordDurableFactOrConflict(client, {
        businessId: 'biz_tt',
        subjectKey: 'billing.currency',
        value: 'USD',
        sourceId: 'chat_inference',
      });
      expect(second.status).toBe('CONFLICT_RECORDED');
      const storedRow = rows.get('biz_tt:conflict-ledger:billing.currency');
      expect(storedRow?.status).toBe('pending');
      expect(storedRow?.error).toMatch(/^OPEN_CONFLICT:/);
    });

    it('blocks autonomy tier expansion without independent verification evidence and human approval (RULE-C01-LC-011)', () => {
      expect(() =>
        runtime.assertAutonomyExpansion({
          currentTier: 1,
          requestedTier: 2,
          independentVerifiedRuns: 5,
          evalPassRate: 0.99,
          criticalFailureCount: 0,
          approvedByHumanUserId: 'owner_1',
        }),
      ).toThrow(AutonomyExpansionDeniedError);

      expect(() =>
        runtime.assertAutonomyExpansion({
          currentTier: 1,
          requestedTier: 2,
          independentVerifiedRuns: 30,
          evalPassRate: 0.98,
          criticalFailureCount: 0,
          approvedByHumanUserId: null,
        }),
      ).toThrow(AutonomyExpansionDeniedError);

      expect(() =>
        runtime.assertAutonomyExpansion({
          currentTier: 1,
          requestedTier: 2,
          independentVerifiedRuns: 30,
          evalPassRate: 0.98,
          criticalFailureCount: 0,
          approvedByHumanUserId: 'owner_1',
        }),
      ).not.toThrow();
    });
  });
});
