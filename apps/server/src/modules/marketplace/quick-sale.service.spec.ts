import { ConflictException } from '@nestjs/common';
import type { ModuleRef } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type {
  QuickSaleCheckoutInput,
  QuickSaleCommittedResult,
} from '../site/store-order.service';
import { QuickSaleService } from './quick-sale.service';

interface MockDeps {
  service: QuickSaleService;
  completeCheckout: ReturnType<typeof vi.fn>;
  idempotencyFindUnique: ReturnType<typeof vi.fn>;
}

function createMocks(options?: {
  savedIdempotencyRow?: { requestHash: string; response: unknown } | null;
  onCompleteCheckout?: (input: { quickSale?: QuickSaleCheckoutInput }) => void;
}): MockDeps {
  const idempotencyFindUnique = vi
    .fn()
    .mockResolvedValue(options?.savedIdempotencyRow ?? null);

  const completeCheckout = vi.fn(async (input: { quickSale?: QuickSaleCheckoutInput }) => {
    options?.onCompleteCheckout?.(input);
  });

  const prisma = {
    client: {
      idempotencyKey: {
        findUnique: idempotencyFindUnique,
      },
      business: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'biz_l3',
          currency: 'TTD',
          defaultTaxRate: 0,
        }),
      },
      product: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'prod_l3',
            name: 'Counter Coffee',
            sku: 'COF-1',
            price: 15,
            currency: 'TTD',
          },
        ]),
      },
    },
  } as unknown as PrismaService;

  const moduleRef = {
    get: vi.fn().mockReturnValue({
      assertMemberMayRecordPayments: vi.fn().mockResolvedValue(undefined),
      completeCheckout,
    }),
  } as unknown as ModuleRef;

  return {
    service: new QuickSaleService(prisma, moduleRef),
    completeCheckout,
    idempotencyFindUnique,
  };
}

function makeBareCommittedResult(overrides?: {
  orderId?: string;
  invoiceId?: string;
  paymentId?: string;
  receiptToken?: string;
}): QuickSaleCommittedResult {
  return {
    // Mirrors StoreOrderService.serializeOrder(updatedOrder): a bare MarketplaceOrder
    // row with no `invoiceId` property on the Prisma model.
    order: {
      id: overrides?.orderId ?? 'ord_qs_101',
      orderNumber: 'QS-TEST-001',
      type: 'QUICK_SALE',
      status: 'COMPLETED',
      paymentStatus: 'PAID',
      paymentMethod: 'CASH',
      total: 45,
      currency: 'TTD',
    },
    invoice: {
      id: overrides?.invoiceId ?? 'inv_qs_101',
      invoiceNumber: 'INV-QS-001',
      status: 'PAID',
      subtotal: 45,
      taxAmount: 0,
      total: 45,
      currency: 'TTD',
      contactId: 'contact_walkin_1',
    },
    payment: {
      id: overrides?.paymentId ?? 'pay_qs_101',
      amount: 45,
      currency: 'TTD',
      method: 'cash',
      status: 'SUCCESSFUL',
      providerPaymentId: 'quick_sale_ref_1',
    },
    receiptToken: overrides?.receiptToken ?? 'tok_receipt_1234567890abcdef',
  };
}

describe('QuickSaleService — V1-QUICK-SALE-SERVER L3 order.invoiceId contract (FU-QUICK-SALE-L3-LEDGER)', () => {
  it('[L3-01] first createQuickSale response carries order.invoiceId equal to invoice.id', async () => {
    const committed = makeBareCommittedResult();
    const { service } = createMocks({
      onCompleteCheckout: (input) => {
        input.quickSale?.onCommitted(committed, false);
      },
    });

    const res = await service.createQuickSale(
      'biz_l3',
      {
        items: [{ productId: 'prod_l3', quantity: 3 }],
        paymentMethod: 'cash',
      },
      'owner_l3',
    );

    expect(res.replayed).toBe(false);
    expect(res.invoice.id).toBe('inv_qs_101');
    expect(res.order.id).toBe('ord_qs_101');
    expect(res.order.invoiceId).toBe('inv_qs_101');
    expect(res.receiptPath).toBe(`/commerce/public/invoice-link/${committed.receiptToken}/receipt`);
  });

  it('[L3-02] idempotent replay (readReplay) carries order.invoiceId even for legacy saved rows without order.invoiceId', async () => {
    const committed = makeBareCommittedResult({
      orderId: 'ord_qs_202',
      invoiceId: 'inv_qs_202',
      paymentId: 'pay_qs_202',
    });

    let capturedHash = '';
    const savedBeforeFix = {
      order: committed.order, // deliberately lacks invoiceId
      invoice: committed.invoice,
      payment: committed.payment,
      receiptToken: committed.receiptToken,
      receiptPath: `/commerce/public/invoice-link/${committed.receiptToken}/receipt`,
    };

    const { service, idempotencyFindUnique } = createMocks({
      onCompleteCheckout: (input) => {
        capturedHash = input.quickSale?.idempotency?.requestHash ?? '';
        input.quickSale?.onCommitted(committed, false);
      },
    });

    const first = await service.createQuickSale(
      'biz_l3',
      {
        items: [{ productId: 'prod_l3', quantity: 3 }],
        paymentMethod: 'cash',
      },
      'owner_l3',
      'idem-l3-replay-key',
    );
    expect(first.replayed).toBe(false);
    expect(first.order.invoiceId).toBe('inv_qs_202');

    // Simulate subsequent idempotent replay hitting readReplay with a saved row
    // whose stored order object has no invoiceId.
    idempotencyFindUnique.mockResolvedValueOnce({
      requestHash: capturedHash,
      response: savedBeforeFix,
    });

    const replay = await service.createQuickSale(
      'biz_l3',
      {
        items: [{ productId: 'prod_l3', quantity: 3 }],
        paymentMethod: 'cash',
      },
      'owner_l3',
      'idem-l3-replay-key',
    );

    expect(replay.replayed).toBe(true);
    expect(replay.order.id).toBe('ord_qs_202');
    expect(replay.invoice.id).toBe('inv_qs_202');
    expect(replay.order.invoiceId).toBe('inv_qs_202');
  });

  it('[L3-03] concurrent in-transaction replay carries order.invoiceId equal to invoice.id', async () => {
    const committed = makeBareCommittedResult({
      orderId: 'ord_qs_303',
      invoiceId: 'inv_qs_303',
    });
    const { service } = createMocks({
      onCompleteCheckout: (input) => {
        input.quickSale?.onCommitted(committed, true);
      },
    });

    const res = await service.createQuickSale(
      'biz_l3',
      {
        items: [{ productId: 'prod_l3', quantity: 3 }],
        paymentMethod: 'cash',
      },
      'owner_l3',
      'idem-l3-concurrent-key',
    );

    expect(res.replayed).toBe(true);
    expect(res.order.invoiceId).toBe('inv_qs_303');
  });

  it('[L3-04] mismatched payload under an existing Idempotency-Key still refuses with 409 Conflict', async () => {
    const committed = makeBareCommittedResult();
    const { service } = createMocks({
      savedIdempotencyRow: {
        requestHash: 'different_hash_from_prior_request',
        response: {
          order: committed.order,
          invoice: committed.invoice,
          payment: committed.payment,
          receiptToken: committed.receiptToken,
          receiptPath: `/commerce/public/invoice-link/${committed.receiptToken}/receipt`,
        },
      },
    });

    await expect(
      service.createQuickSale(
        'biz_l3',
        {
          items: [{ productId: 'prod_l3', quantity: 3 }],
          paymentMethod: 'cash',
        },
        'owner_l3',
        'idem-l3-conflict-key',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
