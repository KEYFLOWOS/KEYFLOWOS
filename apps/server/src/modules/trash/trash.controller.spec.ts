import { describe, it, expect, vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { TrashController } from './trash.controller';

describe('SEC-SWEEP-1 TrashController: model allowlist & fail-closed membership scope', () => {
  function makeController(membershipRow: unknown = null) {
    const prisma = {
      client: {
        membership: {
          findUnique: vi.fn().mockResolvedValue(membershipRow),
          findFirst: vi.fn().mockResolvedValue(membershipRow),
        },
      },
    };
    const catalog = {};
    return new TrashController(prisma as never, catalog as never);
  }

  it('rejects non-trashable or arbitrary Prisma model names with BadRequestException', async () => {
    const ctrl = makeController();
    await expect(
      ctrl.listTrashed('biz_1', 50, 0, 'user', { user: { id: 'u_1', role: 'MEMBER' } }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      ctrl.listTrashed('biz_1', 50, 0, 'apiKey', { user: { id: 'u_1', role: 'MEMBER' } }),
    ).rejects.toThrow(BadRequestException);
  });

  it('fails closed with ForbiddenException when caller is not a member of the business', async () => {
    const ctrl = makeController(null);
    await expect(
      ctrl.listTrashed('biz_1', 50, 0, 'invoice', { user: { id: 'u_outsider', role: 'MEMBER' } }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('fails closed with ForbiddenException when member lacks module read scope for revenue trash', async () => {
    const ctrl = makeController({
      role: 'STAFF',
      permissionScopes: { revenue: 'none', crm: 'read' },
    });
    await expect(
      ctrl.listTrashed('biz_1', 50, 0, 'invoice', { user: { id: 'u_staff', role: 'STAFF' } }),
    ).rejects.toThrow(ForbiddenException);
  });
});
