import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { assertMechanismSelection, assertNoProhibitedSynonym } from '@keyflow/shared';
import { PrismaService } from '../prisma/prisma.service';
import { runWithTenant } from '../tenant/tenant-context';
import { ModelGatewayService, type GatewayRequest, type GatewayResponse } from '../../modules/ai/model-gateway.service';

describe('P0 Real Enforcement Hardening — Live RLS, LC-D40a & Metered AI Gateway Wiring', () => {
  describe('EG-011: PrismaService.withTenantRls & withCurrentTenantRls', () => {
    it('binds transaction-local app.current_business_id via withTenantRlsContext and fails closed on invalid/missing tenant', async () => {
      const executed: Array<{ sql: string; args: unknown[] }> = [];
      const fakeTx = {
        $queryRawUnsafe: vi.fn(async (sql: string, ...args: unknown[]) => {
          executed.push({ sql, args });
          return [];
        }),
      };
      const fakeClient = {
        $transaction: vi.fn(async (cb: (tx: typeof fakeTx) => Promise<unknown>) => cb(fakeTx)),
      };

      const prisma = Object.assign(Object.create(PrismaService.prototype), {
        client: fakeClient,
      }) as PrismaService;

      const out = await prisma.withTenantRls('biz_rls_live_01', async () => 'tenant_scoped_ok');
      expect(out).toBe('tenant_scoped_ok');
      expect(executed).toEqual([
        { sql: "SELECT set_config('app.current_business_id', $1, true)", args: ['biz_rls_live_01'] },
      ]);

      // Ambient AsyncLocalStorage TenantContext resolution (uses strict fail-closed RLS)
      const ambientOut = await runWithTenant('biz_ambient_99', 'user_1', () =>
        prisma.withCurrentTenantRls(async () => 'ambient_ok'),
      );
      expect(ambientOut).toBe('ambient_ok');
      expect(executed.slice(1)).toEqual([
        { sql: "SELECT set_config('app.rls_strict', 'on', true)", args: [] },
        { sql: "SELECT set_config('app.current_business_id', $1, true)", args: ['biz_ambient_99'] },
      ]);

      // Negative control 1: no active TenantContext MUST fail closed
      await expect(prisma.withCurrentTenantRls(async () => 'bad')).rejects.toThrow(
        /active TenantContext businessId/,
      );

      // Negative control 2: SQL-injection / whitespace businessId MUST fail closed before transaction
      await expect(prisma.withTenantRls("biz'; DROP TABLE users;--", async () => 'bad')).rejects.toThrow(
        /Invalid businessId format/,
      );
    });
  });

  describe('LC-D40a & EG-013/014: ModelGatewayService.completeMetered + constitution.ts runtime guards', () => {
    it('enforces assertMechanismSelection and credit metering before provider dispatch', async () => {
      const fakeResponse: GatewayResponse = {
        content: 'Narrative explanation of deterministic forecast',
        toolCalls: [],
        provider: 'openai',
        model: 'gpt-4o-mini',
        usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30, estimatedCost: 0.0001 },
        latencyMs: 50,
        fallbackUsed: false,
      };
      const completeSpy = vi.fn(async () => fakeResponse);
      const gateway = Object.assign(Object.create(ModelGatewayService.prototype), {
        complete: completeSpy,
      }) as ModelGatewayService;

      const baseReq: GatewayRequest = {
        businessId: 'biz_1',
        operationId: 'chat',
        taskCategory: 'summarization',
        messages: [{ role: 'user', content: 'Summarize this forecast' }],
      };

      // Negative control 1: short/missing llmJustification rejected BEFORE credit check or LLM call
      const checkCredits = vi.fn(async () => ({
        allowed: true,
        used: 1,
        limit: 100,
        remaining: 99,
        isUnlimited: false,
      }));
      await expect(
        gateway.completeMetered(
          {
            businessId: 'biz_1',
            operationId: 'chat',
            purpose: 'cashflow_summary',
            llmJustification: 'too short',
            request: baseReq,
          },
          { checkCredits },
        ),
      ).rejects.toThrow(/UNJUSTIFIED_LLM_ESCALATION/);
      expect(checkCredits).not.toHaveBeenCalled();
      expect(completeSpy).not.toHaveBeenCalled();

      // Negative control 2: exhausted credits throw 403 AI_CREDITS_EXHAUSTED before LLM call
      await expect(
        gateway.completeMetered(
          {
            businessId: 'biz_1',
            operationId: 'chat',
            purpose: 'cashflow_summary',
            llmJustification: 'Free-form narrative synthesis of deterministic E06a Monte Carlo quantiles',
            request: baseReq,
          },
          {
            checkCredits: async () => ({
              allowed: false,
              used: 100,
              limit: 100,
              remaining: 0,
              isUnlimited: false,
            }),
          },
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(completeSpy).not.toHaveBeenCalled();

      // Positive control: valid justification + available credits dispatches cleanly
      const ok = await gateway.completeMetered(
        {
          businessId: 'biz_1',
          operationId: 'chat',
          purpose: 'cashflow_summary',
          llmJustification: 'Free-form narrative synthesis of deterministic E06a Monte Carlo quantiles',
          request: baseReq,
        },
        { checkCredits },
      );
      expect(ok.response.content).toBe(fakeResponse.content);
      expect(ok.metering.remainingBeforeCall).toBe(99);
      expect(completeSpy).toHaveBeenCalledTimes(1);
    });

    it('assertMechanismSelection & assertNoProhibitedSynonym enforce LC-D40a & LIB-01907 §6', () => {
      expect(() => assertMechanismSelection('MECH:M01')).not.toThrow();
      expect(() => assertMechanismSelection('MECH:M11', 'short')).toThrow(/UNJUSTIFIED_LLM_ESCALATION/);
      expect(() => assertNoProhibitedSynonym('BeliefVersion')).toThrow(/PROHIBITED_SYNONYM/);
      expect(() => assertNoProhibitedSynonym('GenomeFact')).not.toThrow();
    });
  });
});
