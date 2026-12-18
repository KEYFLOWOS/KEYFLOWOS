import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { describe, it, expect, vi } from 'vitest';
import { MODULE_SCOPE_KEY, ModuleScopeGuard } from '../../core/auth/module-scope.guard';
import { MarketplaceController } from './marketplace.controller';

describe('FU-L-042 (FU-PURCHASE-ORDER-SCOPE, D-146, D-46): purchase-order read and create enforcement', () => {
  it('enforces expenses:read + ModuleScopeGuard on getPurchaseOrders', () => {
    const scope = Reflect.getMetadata(MODULE_SCOPE_KEY, MarketplaceController.prototype.getPurchaseOrders);
    const guards = Reflect.getMetadata(GUARDS_METADATA, MarketplaceController.prototype.getPurchaseOrders) ?? [];
    expect(scope).toEqual({ module: 'expenses', minLevel: 'read' });
    expect(guards).toContain(ModuleScopeGuard);
  });

  it('enforces expenses:write + ModuleScopeGuard on createPurchaseOrder', () => {
    const scope = Reflect.getMetadata(MODULE_SCOPE_KEY, MarketplaceController.prototype.createPurchaseOrder);
    const guards = Reflect.getMetadata(GUARDS_METADATA, MarketplaceController.prototype.createPurchaseOrder) ?? [];
    expect(scope).toEqual({ module: 'expenses', minLevel: 'write' });
    expect(guards).toContain(ModuleScopeGuard);
  });

  it('refuses a non-member caller (including a non-member SUPER_ADMIN, D-46) on createPurchaseOrder before reaching MarketplaceService', async () => {
    const createPurchaseOrder = vi.fn().mockResolvedValue({ id: 'po_1' });
    const findUnique = vi.fn().mockResolvedValue(null);
    const controller = Object.create(MarketplaceController.prototype) as MarketplaceController;
    (controller as unknown as { marketplaceService: unknown }).marketplaceService = { createPurchaseOrder };
    (controller as unknown as { prisma: unknown }).prisma = { client: { membership: { findUnique } } };

    await expect(
      controller.createPurchaseOrder('biz_1', { supplierName: 'Acme' }, { user: { id: 'user_superadmin_nonmember' } }),
    ).rejects.toThrow(ForbiddenException);
    expect(createPurchaseOrder).not.toHaveBeenCalled();
  });

  it('allows an authorized business member on createPurchaseOrder', async () => {
    const createPurchaseOrder = vi.fn().mockResolvedValue({ id: 'po_1' });
    const findUnique = vi.fn().mockResolvedValue({ id: 'mem_1' });
    const controller = Object.create(MarketplaceController.prototype) as MarketplaceController;
    (controller as unknown as { marketplaceService: unknown }).marketplaceService = { createPurchaseOrder };
    (controller as unknown as { prisma: unknown }).prisma = { client: { membership: { findUnique } } };

    const res = await controller.createPurchaseOrder('biz_1', { supplierName: 'Acme' }, { user: { id: 'user_member' } });
    expect(res).toEqual({ id: 'po_1' });
    expect(createPurchaseOrder).toHaveBeenCalledWith('biz_1', { supplierName: 'Acme' });
  });
});
