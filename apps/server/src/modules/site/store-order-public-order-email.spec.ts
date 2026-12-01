import 'reflect-metadata';
import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { StoreOrderService } from './store-order.service';

/**
 * V1-AR-ACCESS-1 (D-373): the unauthenticated public order read
 * (GET /site/storefront/public/order/:orderId) is keyed by the order id and
 * the customer's email together. A missing, empty or non-string email answers
 * the same 404 an unknown order does, before any read.
 *
 *   SPO-01 RED-BEFORE  no email: 404 and no database read
 *   SPO-02 RED-BEFORE  an empty or blank email: 404 and no database read
 *   SPO-03 RED-BEFORE  a non-string email (an array from ?email=a&email=b): 404 and no database read
 *   SPO-04             a matching email still reads the order by id AND email (no behaviour change)
 */

function serviceWith(findFirst: ReturnType<typeof vi.fn>) {
  const service = Object.create(StoreOrderService.prototype) as StoreOrderService;
  (service as unknown as { prisma: unknown }).prisma = { client: { marketplaceOrder: { findFirst } } };
  return service;
}

describe('V1-AR-ACCESS-1: the public order read needs the customer email (C-1)', () => {
  it('SPO-01 RED-BEFORE: no email answers 404 without reading the database', async () => {
    const findFirst = vi.fn().mockResolvedValue({ id: 'o1', items: [] });
    await expect(serviceWith(findFirst).getPublicOrder('o1', undefined as unknown as string)).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it.each(['', '   '])('SPO-02 RED-BEFORE: email %j answers 404 without reading the database', async (email) => {
    const findFirst = vi.fn().mockResolvedValue({ id: 'o1', items: [] });
    await expect(serviceWith(findFirst).getPublicOrder('o1', email)).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('SPO-03 RED-BEFORE: a non-string email answers 404 without reading the database', async () => {
    const findFirst = vi.fn().mockResolvedValue({ id: 'o1', items: [] });
    await expect(
      serviceWith(findFirst).getPublicOrder('o1', ['a@x.test', 'b@x.test'] as unknown as string),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('SPO-04: a given email reads the order by id and email together', async () => {
    const findFirst = vi.fn().mockResolvedValue({
      id: 'o1', orderNumber: 'N1', status: 'PENDING', paymentStatus: 'UNPAID', subtotal: 1, shippingFee: 0,
      taxAmount: 0, discountAmount: 0, total: 1, currency: 'TTD', items: [], createdAt: new Date(0),
    });
    const order = await serviceWith(findFirst).getPublicOrder('o1', 'buyer@x.test');
    expect(order.id).toBe('o1');
    expect(findFirst).toHaveBeenCalledTimes(1);
    expect(findFirst.mock.calls[0][0].where).toEqual({ id: 'o1', customerEmail: 'buyer@x.test' });
  });
});
