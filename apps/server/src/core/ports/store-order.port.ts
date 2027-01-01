import type { Prisma } from '@prisma/client';

/**
 * Hexagonal port decoupling PaymentsModule from SiteModule (Wave 5B ARCH-DAG-02).
 */
export const STORE_ORDER_PORT = Symbol.for('KEYFLOWOS.PORT.STORE_ORDER');

export interface QuickSaleInvoiceSummary {
  id: string;
  invoiceNumber: string;
  status: string;
  subtotal: number;
  taxAmount: number;
  total: number;
  currency: string;
  contactId: string;
}

export interface QuickSalePaymentSummary {
  id: string;
  amount: number;
  currency: string;
  method: string;
  status: string;
  providerPaymentId: string | null;
}

export interface QuickSaleCommittedResult {
  order: any;
  invoice: QuickSaleInvoiceSummary;
  payment: QuickSalePaymentSummary;
  receiptToken: string;
}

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

  assertMemberMayRecordPayments(
    businessId: string,
    actorId: string | null | undefined,
  ): Promise<void>;

  completeCheckout(input: any): Promise<any>;

  refundOrder(
    orderId: string,
    businessId: string,
    input?: any,
  ): Promise<any>;

  hasCheckoutInvoice(businessId: string, orderNumber: string): Promise<boolean>;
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
