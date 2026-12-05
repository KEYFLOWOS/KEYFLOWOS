/**
 * V1-FU-QUICK-SALE-MONEY-IN (journey L5): which payment rows Money > Money in (/app/payments) lists as a quick sale's.
 * The quick-sale door (QuickSaleService.create, through StoreOrderService.completeCheckout) writes one SUCCESSFUL
 * Payment per sale, on the invoice INV-<orderNumber>, whose providerPaymentId it builds itself:
 * quick_sale_<orderNumber>_<24 hex> with orderNumber QS-<base36 epoch, upper case>-<6 HEX>, and whose provider is the
 * sale's method, "cash" or "bank_transfer" (QUICK_SALE_METHODS). Pinned by src/lib/__tests__/quick-sale-payment.test.ts.
 *
 * Fail closed: a row is a quick sale's only when every part of that holds, its own invoice included; a gateway row, a
 * refund row (negative), a pending one or another provider's is not. This only lists the payment: it is never a
 * hand-recorded payment (isManualPayment in lib/manual-refund.ts is false for it), so no refund is offered for it here.
 */

const QUICK_SALE_PROVIDERS = new Set(["cash", "bank_transfer"]);
const QUICK_SALE_REF = /^quick_sale_(QS-[0-9A-Z]+-[0-9A-F]{6})_[0-9a-f]{24}$/;

type QuickSaleCandidate = {
  status: string;
  amount: number | string;
  provider: string;
  providerPaymentId: string;
  invoice?: { invoiceNumber: string | null } | null;
};

/** The quick sale's order number when `p` is a quick sale's payment (see the module note), else null. */
export function quickSaleOrderNumber(p: QuickSaleCandidate): string | null {
  if (p.status !== "SUCCESSFUL" || !(Number(p.amount) > 0)) return null;
  if (typeof p.provider !== "string" || !QUICK_SALE_PROVIDERS.has(p.provider)) return null;
  if (typeof p.providerPaymentId !== "string") return null;
  const m = QUICK_SALE_REF.exec(p.providerPaymentId);
  if (!m) return null;
  const orderNumber = m[1];
  if (p.invoice?.invoiceNumber !== `INV-${orderNumber}`) return null;
  return orderNumber;
}

export function isQuickSalePayment(p: QuickSaleCandidate): boolean {
  return quickSaleOrderNumber(p) !== null;
}
