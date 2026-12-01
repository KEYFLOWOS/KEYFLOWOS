/**
 * V1-AR-ACCESS-2 (C-9): the document catalogue.
 *   - GET /documents/categories is the public catalogue: it takes no business
 *     id and carries no per-business counts.
 *   - The per-business instance counts are served by
 *     GET /documents/businesses/:businessId/categories, behind AuthGuard,
 *     BusinessGuard and ModuleScopeGuard with `operations:read`, counting the
 *     business's own instances.
 */
import { describe, it, expect, vi } from 'vitest';
import { GUARDS_METADATA, ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, MODULE_SCOPE_KEY } from '../../core/auth/module-scope.guard';

function serviceWith() {
  const findMany = vi.fn(async (_args: unknown) => [] as unknown[]);
  const prisma = { client: { documentCategory: { findMany } } };
  const svc = Object.create(DocumentsService.prototype) as DocumentsService;
  (svc as unknown as { prisma: unknown }).prisma = prisma;
  return { svc, findMany };
}

describe('C-9: per-business document counts are not public', () => {
  it('ARB-26 RED-BEFORE: the public catalogue handler takes no business id and its read carries no per-business count', async () => {
    const handler = DocumentsController.prototype.getCategories;
    const args = Reflect.getMetadata(ROUTE_ARGS_METADATA, DocumentsController, 'getCategories') ?? {};
    expect(Object.keys(args), 'no @Query / @Param on the public catalogue').toHaveLength(0);
    expect(handler.length).toBe(0);

    const { svc, findMany } = serviceWith();
    await (svc.getCategories as (...a: unknown[]) => Promise<unknown>)('biz_any');
    expect(JSON.stringify(findMany.mock.calls[0][0])).not.toContain('_count');
  });

  it('ARB-27 RED-BEFORE: the per-business counts route is member-guarded with operations:read and counts only the instances of that business', async () => {
    const proto = DocumentsController.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    expect(typeof proto.getBusinessCategories).toBe('function');
    const guards: unknown[] = Reflect.getMetadata(GUARDS_METADATA, proto.getBusinessCategories) ?? [];
    expect(guards).toEqual(expect.arrayContaining([AuthGuard, BusinessGuard, ModuleScopeGuard]));
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.getBusinessCategories)).toEqual({ module: 'operations', minLevel: 'read' });

    const { svc, findMany } = serviceWith();
    await (svc as unknown as { getCategoriesForBusiness: (b: string) => Promise<unknown> }).getCategoriesForBusiness('biz_a');
    const { include } = findMany.mock.calls[0][0] as { include: { documentTypes: { include: { _count: unknown } } } };
    expect(include.documentTypes.include._count).toEqual({
      select: { instances: { where: { businessId: 'biz_a' } } },
    });
  });
});
