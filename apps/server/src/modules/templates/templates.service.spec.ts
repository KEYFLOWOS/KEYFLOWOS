import { describe, it, expect, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import { BUSINESS_PROFILE_OWNER_ONLY, TemplatesService } from './templates.service';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { CatalogService } from '../catalog/catalog.service';

describe('TemplatesService.assertProfileOwner (R0-09d / D-11)', () => {
  it('fails closed with 403 BUSINESS_PROFILE_OWNER_ONLY for missing actor or non-owner member', async () => {
    const membershipFindUnique = vi.fn().mockResolvedValue(null);
    const prisma = {
      client: { membership: { findUnique: membershipFindUnique } },
    } as unknown as PrismaService;

    const svc = new TemplatesService(
      prisma,
      {} as unknown as CatalogService,
      {} as unknown as EventEmitter2,
    );

    await expect(svc.assertProfileOwner('biz_1', undefined)).rejects.toBeInstanceOf(ForbiddenException);

    try {
      await svc.assertProfileOwner('biz_1', { id: 'staff_1', role: 'USER' });
      expect.fail('Expected ForbiddenException');
    } catch (err) {
      expect(err).toBeInstanceOf(ForbiddenException);
      expect((err as ForbiddenException).getResponse()).toMatchObject({
        code: BUSINESS_PROFILE_OWNER_ONLY,
      });
    }
  });

  it('allows SUPER_ADMIN and verified OWNER memberships', async () => {
    const membershipFindUnique = vi.fn().mockResolvedValue({ id: 'mem_owner', role: 'OWNER' });
    const prisma = {
      client: { membership: { findUnique: membershipFindUnique } },
    } as unknown as PrismaService;

    const svc = new TemplatesService(
      prisma,
      {} as unknown as CatalogService,
      {} as unknown as EventEmitter2,
    );

    await expect(svc.assertProfileOwner('biz_1', { id: 'sa_1', role: 'SUPER_ADMIN' })).resolves.toBeUndefined();
    await expect(svc.assertProfileOwner('biz_1', { id: 'owner_1', role: 'USER' })).resolves.toBeUndefined();
  });
});
