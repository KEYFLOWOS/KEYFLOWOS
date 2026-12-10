import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { ActionsController } from './actions.controller';

function makeController(overrides?: {
  invoice?: Record<string, unknown> | null;
  contact?: Record<string, unknown> | null;
  booking?: Record<string, unknown> | null;
}) {
  const invoiceFindFirst = vi.fn().mockResolvedValue(overrides?.invoice ?? null);
  const contactFindFirst = vi.fn().mockResolvedValue(overrides?.contact ?? null);
  const bookingFindFirst = vi.fn().mockResolvedValue(overrides?.booking ?? null);
  const prisma = {
    client: {
      invoice: { findFirst: invoiceFindFirst },
      contact: { findFirst: contactFindFirst },
      booking: { findFirst: bookingFindFirst },
    },
  };
  return {
    controller: new ActionsController(prisma as never),
    spies: { invoiceFindFirst, contactFindFirst, bookingFindFirst },
  };
}

describe('ActionsController tenant isolation & honest preview semantics (LC-D41)', () => {
  it('scopes sendReceipt strictly to tenantId and never includes business row', async () => {
    const { controller, spies } = makeController({
      invoice: {
        id: 'inv_1',
        businessId: 'biz_a',
        invoiceNumber: 'INV-100',
        total: 250,
        currency: 'TTD',
        contact: { email: 'alice@example.com' },
      },
    });

    const out = await controller.sendReceipt(
      { businessId: 'biz_a', invoiceId: 'inv_1' },
      { businessId: 'biz_a' },
    );

    expect(spies.invoiceFindFirst).toHaveBeenCalledWith({
      where: { id: 'inv_1', businessId: 'biz_a' },
      include: { contact: true, items: true },
    });
    expect(out.status).toBe('PREVIEW_ONLY');
    expect(out.executed).toBe(false);
    expect(out.contactEmail).toBe('alice@example.com');
  });

  it('rejects cross-tenant businessId mismatch with ForbiddenException', async () => {
    const { controller, spies } = makeController();
    await expect(
      controller.sendReceipt(
        { businessId: 'biz_b', invoiceId: 'inv_1' },
        { businessId: 'biz_a' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(spies.invoiceFindFirst).not.toHaveBeenCalled();
  });

  it('rejects foreign-owned contact returned by mock/legacy client with ForbiddenException', async () => {
    const { controller } = makeController({
      contact: { id: 'c_1', businessId: 'biz_other', email: 'bob@example.com' },
    });
    await expect(
      controller.remindContact({ businessId: 'biz_a', contactId: 'c_1' }, { businessId: 'biz_a' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('requires businessId and fails closed when missing', async () => {
    const { controller } = makeController();
    await expect(
      controller.bookingFollowup({ bookingId: 'bk_1' }, {}),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('throws NotFoundException when scoped booking does not exist in tenant', async () => {
    const { controller, spies } = makeController({ booking: null });
    await expect(
      controller.bookingFollowup({ businessId: 'biz_a', bookingId: 'bk_missing' }, { businessId: 'biz_a' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(spies.bookingFindFirst).toHaveBeenCalledWith({
      where: { id: 'bk_missing', businessId: 'biz_a' },
      include: { contact: true, service: true },
    });
  });
});
