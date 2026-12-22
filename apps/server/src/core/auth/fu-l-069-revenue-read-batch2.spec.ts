import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { ModuleScopeGuard, MODULE_SCOPE_KEY, type ModuleScopeRequirement } from './module-scope.guard';
import { RetainerController } from '../../modules/retainers/retainer.controller';
import { ReceiptController } from '../../modules/continental-ops/receipt.controller';
import { SeoController } from '../../modules/seo/seo.controller';
import { CommerceController } from '../../modules/commerce/commerce.controller';
import { AiController } from '../../modules/ai/ai.controller';

type ControllerCtor = abstract new (...args: never[]) => object;

const BATCH2_REVENUE_READ_HANDLERS: ReadonlyArray<{
  controller: ControllerCtor;
  name: string;
  method: string;
}> = [
  { controller: RetainerController, name: 'RetainerController', method: 'list' },
  { controller: RetainerController, name: 'RetainerController', method: 'summary' },
  { controller: RetainerController, name: 'RetainerController', method: 'findById' },
  { controller: ReceiptController, name: 'ReceiptController', method: 'list' },
  { controller: ReceiptController, name: 'ReceiptController', method: 'get' },
  { controller: SeoController, name: 'SeoController', method: 'getRevenueAttribution' },
  { controller: CommerceController, name: 'CommerceController', method: 'getProductCostProfile' },
  { controller: AiController, name: 'AiController', method: 'strategicDashboard' },
  { controller: AiController, name: 'AiController', method: 'revenueForecast' },
  { controller: AiController, name: 'AiController', method: 'profitability' },
  { controller: AiController, name: 'AiController', method: 'pricingAdvisor' },
  { controller: AiController, name: 'AiController', method: 'seasonalPatterns' },
  { controller: AiController, name: 'AiController', method: 'opportunities' },
  { controller: AiController, name: 'AiController', method: 'risks' },
  { controller: AiController, name: 'AiController', method: 'weeklyPlan' },
  { controller: AiController, name: 'AiController', method: 'strategicActions' },
];

function makeContext(
  handler: (...args: unknown[]) => unknown,
  controller: ControllerCtor,
  userId: string,
  businessId: string,
): ExecutionContext {
  const req = {
    user: { id: userId, role: 'USER' },
    params: { businessId },
    query: {},
    body: {},
  };
  return {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as unknown as ExecutionContext;
}

describe('FU-L-069 batch 2: revenue:read enforcement on 16 financial/strategic GET routes', () => {
  it.each(BATCH2_REVENUE_READ_HANDLERS)(
    '$name.$method carries ModuleScopeGuard and RequireModuleScope(revenue, read)',
    ({ controller, method }) => {
      const proto = controller.prototype as Record<string, (...args: unknown[]) => unknown>;
      const handler = proto[method];
      expect(typeof handler).toBe('function');

      const classGuards = (Reflect.getMetadata(GUARDS_METADATA, controller) as unknown[] | undefined) ?? [];
      const methodGuards = (Reflect.getMetadata(GUARDS_METADATA, handler) as unknown[] | undefined) ?? [];
      const combinedGuards = [...classGuards, ...methodGuards];
      expect(combinedGuards).toContain(ModuleScopeGuard);

      const scope = Reflect.getMetadata(MODULE_SCOPE_KEY, handler) as ModuleScopeRequirement | undefined;
      expect(scope).toEqual({ module: 'revenue', minLevel: 'read' });
    },
  );

  it('ModuleScopeGuard refuses a member lacking revenue:read (403) and admits a member with revenue:read across all 16 handlers', async () => {
    const reflector = new Reflector();
    const deniedPrisma = {
      client: {
        membership: {
          findUnique: vi.fn().mockResolvedValue({
            role: 'STAFF',
            permissionScopes: { crm: 'read' },
          }),
        },
      },
    };
    const allowedPrisma = {
      client: {
        membership: {
          findUnique: vi.fn().mockResolvedValue({
            role: 'STAFF',
            permissionScopes: { revenue: 'read' },
          }),
        },
      },
    };
    const deniedGuard = new ModuleScopeGuard(deniedPrisma as never, reflector);
    const allowedGuard = new ModuleScopeGuard(allowedPrisma as never, reflector);

    for (const { controller, method } of BATCH2_REVENUE_READ_HANDLERS) {
      const proto = controller.prototype as Record<string, (...args: unknown[]) => unknown>;
      const handler = proto[method];
      const ctx = makeContext(handler, controller, 'user_staff', 'biz_1');

      await expect(deniedGuard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
      await expect(allowedGuard.canActivate(ctx)).resolves.toBe(true);
    }
  });
});
