/**
 * V1-FU-QUICK-SALE-MONEY-IN (journey L5: "the sale appears in Sales > Orders and in Money > Money in"): which payment
 * rows Money in lists as a quick sale's. The quick-sale door (QuickSaleService.create, through
 * StoreOrderService.completeCheckout) writes one SUCCESSFUL Payment per sale whose providerPaymentId it builds itself,
 * quick_sale_<orderNumber>_<24 hex>, with orderNumber QS-<base36 epoch>-<6 HEX>, provider and method "cash" or
 * "bank_transfer", on the invoice INV-<orderNumber>. Fail closed: a row is the quick sale's only when all of that holds
 * (never a client-chosen reference, another provider, a refund row or a pending one), and it is listed, never offered
 * a refund here (isManualPayment stays false for it; the refund of a quick sale is FU-QUICK-SALE-REFUND).
 *
 * RED cases fail at origin/main 5976d5ad (the module does not exist).
 */
import { describe, it, expect } from "vitest";
import { isQuickSalePayment, quickSaleOrderNumber } from "../quick-sale-payment";
import { isManualPayment } from "../manual-refund";

const ORDER = "QS-MIAB3K9Z-A1B2C3";
const HEX24 = "0123456789abcdef01234567";

function row(over: Partial<{ provider: string; status: string; amount: number; providerPaymentId: string; invoiceNumber: string | null; noInvoice: boolean }> = {}) {
  const { noInvoice, invoiceNumber, ...rest } = over;
  return {
    provider: "cash",
    status: "SUCCESSFUL",
    amount: 22,
    invoiceId: "cminv0001",
    providerPaymentId: `quick_sale_${ORDER}_${HEX24}`,
    ...rest,
    ...(noInvoice ? {} : { invoice: { invoiceNumber: invoiceNumber === undefined ? `INV-${ORDER}` : invoiceNumber } }),
  };
}

describe("isQuickSalePayment: the quick-sale door's rows only (fail closed)", () => {
  it("RED: a cash or bank-transfer quick sale's payment is one, and names its order", () => {
    expect(isQuickSalePayment(row())).toBe(true);
    expect(isQuickSalePayment(row({ provider: "bank_transfer" }))).toBe(true);
    expect(quickSaleOrderNumber(row())).toBe(ORDER);
  });

  it("RED: it is never a hand-recorded payment, so Money in offers it no refund", () => {
    expect(isManualPayment(row())).toBe(false);
  });

  it("RED: any other provider, casing, status, amount or reference is not one", () => {
    expect(isQuickSalePayment(row({ provider: "Cash" }))).toBe(false);
    expect(isQuickSalePayment(row({ provider: "stripe" }))).toBe(false);
    expect(isQuickSalePayment(row({ provider: "manual" }))).toBe(false);
    expect(isQuickSalePayment(row({ status: "PENDING" }))).toBe(false);
    expect(isQuickSalePayment(row({ status: "REFUNDED", amount: -22 }))).toBe(false);
    expect(isQuickSalePayment(row({ amount: 0 }))).toBe(false);
    expect(isQuickSalePayment(row({ providerPaymentId: `quick_sale_${ORDER}_${HEX24}x` }))).toBe(false);
    expect(isQuickSalePayment(row({ providerPaymentId: `quick_sale_${ORDER}_${HEX24.toUpperCase()}` }))).toBe(false);
    expect(isQuickSalePayment(row({ providerPaymentId: `quick_sale_qs-miab3k9z-a1b2c3_${HEX24}`, invoiceNumber: "INV-qs-miab3k9z-a1b2c3" }))).toBe(false);
    expect(isQuickSalePayment(row({ providerPaymentId: `manual_cminv0001_key_${HEX24}00000000` }))).toBe(false);
    expect(quickSaleOrderNumber(row({ provider: "stripe" }))).toBeNull();
  });

  it("RED: its invoice must be the sale's own (INV-<orderNumber>); none, or another, is not one", () => {
    expect(isQuickSalePayment(row({ noInvoice: true }))).toBe(false);
    expect(isQuickSalePayment(row({ invoiceNumber: null }))).toBe(false);
    expect(isQuickSalePayment(row({ invoiceNumber: "INV-QS-OTHER1-FFFFFF" }))).toBe(false);
  });
});
