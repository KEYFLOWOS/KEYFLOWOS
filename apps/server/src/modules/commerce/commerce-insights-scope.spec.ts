import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { describe, it, expect } from 'vitest';
import { MODULE_SCOPE_KEY, ModuleScopeGuard } from '../../core/auth/module-scope.guard';
import { CommerceInsightsController } from './commerce-insights.controller';

describe('FU-L-069 (RND-A-ACCESS-SIGHT, D-100, D-234): CommerceInsightsController read scope enforcement', () => {
  const revenueReadHandlers: ReadonlyArray<keyof CommerceInsightsController> = [
    'getLandedCosts',
    'getProductLandedCost',
    'getMarginAnalysis',
    'getProductMargin',
    'getInsightsOverview',
    'getMarginHistory',
  ];

  const storefrontReadHandlers: ReadonlyArray<keyof CommerceInsightsController> = [
    'getSourceRisk',
    'getProductSourceRisk',
    'getInventoryRisk',
    'getProductInventoryRisk',
  ];

  it.each(revenueReadHandlers)('%s enforces ModuleScopeGuard + revenue:read', (handler) => {
    const fn = CommerceInsightsController.prototype[handler];
    const guards = Reflect.getMetadata(GUARDS_METADATA, fn) ?? [];
    const scope = Reflect.getMetadata(MODULE_SCOPE_KEY, fn);
    expect(guards).toContain(ModuleScopeGuard);
    expect(scope).toEqual({ module: 'revenue', minLevel: 'read' });
  });

  it.each(storefrontReadHandlers)('%s enforces ModuleScopeGuard + storefront:read', (handler) => {
    const fn = CommerceInsightsController.prototype[handler];
    const guards = Reflect.getMetadata(GUARDS_METADATA, fn) ?? [];
    const scope = Reflect.getMetadata(MODULE_SCOPE_KEY, fn);
    expect(guards).toContain(ModuleScopeGuard);
    expect(scope).toEqual({ module: 'storefront', minLevel: 'read' });
  });
});
