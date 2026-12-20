import { Prisma } from '@prisma/client';
import { balanceOfStoredRows, readStoredPayments } from './invoice-workflow.service';

/** D-13: money compared and subtracted in integer cents on the Float columns. */
export const toCents = (amount: number | null | undefined) => Math.round(Number(amount ?? 0) * 100);

/**
 * V1-28: the invoice columns a booking's settlement is read from: the status,
 * the total, its payment rows (refunds included) and its APPLIED credit notes
 * (CreditNoteService.apply counts exactly those).
 */
export const SETTLEMENT_INVOICE_SHAPE = {
  id: true,
  invoiceNumber: true,
  status: true,
  total: true,
  currency: true,
  payments: { select: { amount: true, status: true } },
  creditNotes: { where: { status: 'APPLIED' }, select: { amount: true } },
} as const satisfies Prisma.InvoiceSelect;

export type SettlementInvoice = Prisma.InvoiceGetPayload<{ select: typeof SETTLEMENT_INVOICE_SHAPE }>;

/**
 * The settlement select for an invoice read under `businessId` (trial-N
 * N1-SEC): its payment rows of that business only.
 */
export function settlementInvoiceSelect(businessId: string) {
  return {
    ...SETTLEMENT_INVOICE_SHAPE,
    payments: {
      where: { businessId },
      select: SETTLEMENT_INVOICE_SHAPE.payments.select,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    },
  } satisfies Prisma.InvoiceSelect;
}

/** Invoice statuses with nothing left to collect on the invoice itself. */
export const NOTHING_LEFT_TO_COLLECT: ReadonlySet<string> = new Set(['PAID', 'FULLY_CREDITED']);

function paidInFullSinceReopened(rows: SettlementInvoice['payments'], billedCents: number): boolean {
  let netCents = 0;
  let paidInFull = false;
  for (const row of readStoredPayments(rows)) {
    if (row.status === 'SUCCESSFUL') netCents += toCents(Number(row.amount));
    else if (row.status === 'REFUNDED') netCents -= Math.abs(toCents(Number(row.amount)));
    else continue;
    if (netCents <= 0) paidInFull = false;
    else if (netCents >= billedCents) paidInFull = true;
  }
  return paidInFull;
}

/**
 * What a booking's live deposit invoice (not VOID, not deleted) stands for, in
 * integer cents (V1-28 review: SEC-V28-3, CR-V28-2).
 */
export function depositPosition(deposit: SettlementInvoice): { billedCents: number; heldCents: number; coversCents: number } {
  const totalCents = toCents(Number(deposit.total));
  const appliedCents = deposit.creditNotes.reduce((sum, cn) => sum + toCents(Number(String(cn.amount))), 0);
  const creditedCents = deposit.status === 'FULLY_CREDITED' ? totalCents : Math.min(totalCents, appliedCents);
  const billedCents = Math.max(0, totalCents - creditedCents);
  const balance = balanceOfStoredRows(Number(deposit.total), deposit.payments, deposit.currency);
  const netHeldCents = Math.min(billedCents, Math.max(0, toCents(balance.net)));
  const refunded = toCents(balance.refunded) > 0;
  const settled = deposit.status === 'PAID' || paidInFullSinceReopened(deposit.payments, billedCents);
  const heldCents = !settled ? 0 : refunded ? netHeldCents : billedCents;
  return { billedCents, heldCents, coversCents: NOTHING_LEFT_TO_COLLECT.has(deposit.status) ? heldCents : billedCents };
}
