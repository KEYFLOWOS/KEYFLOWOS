import type { Prisma } from '@prisma/client';

/**
 * Hexagonal port decoupling PaymentsModule from SiteModule (Wave 5B ARCH-DAG-02).
 */
export const STORE_ORDER_PORT = Symbol.for('KEYFLOWOS.PORT.STORE_ORDER');

export interface StoreOrderPort {
  updatePaymentStatus(
    orderId: string,
    paymentStatus: string,
    paymentRef?: string,
    provider?: string,
    providerReference?: string,
  ): Promise<unknown>;

  recordProviderRefundOnOrder(
    tx: Prisma.TransactionClient,
    input: {
      orderId: string;
      businessId: string;
      invoiceId: string;
      provider: string;
      providerRefundId: string;
      amount: number;
    },
  ): Promise<{ flipped: boolean }>;

  announceProviderRefund(orderId: string, businessId: string, invoiceId: string): Promise<void>;
}

/**
 * Pure storefront order terminal-state predicate shared by PaymentsService and StoreOrderService.
 */
export function isClosedStorefrontOrder(order: {
  status?: string | null;
  paymentStatus?: string | null;
}): boolean {
  const status = (order.status ?? '').trim().toUpperCase();
  return (
    status === 'CANCELLED' ||
    status === 'REFUNDED' ||
    (order.paymentStatus ?? '').trim().toUpperCase() === 'REFUNDED'
  );
}
