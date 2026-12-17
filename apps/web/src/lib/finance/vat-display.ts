/**
 * V1-66 (VAT-BASICS, D-165): a business's VAT registration number prints on an
 * invoice, receipt, quote and PDF ONLY when tax is actually charged
 * (`taxAmount > 0`) and the business has a non-empty `vatNumber`.
 */
export function visibleVatNumber(
  vatNumber: string | null | undefined,
  taxAmount: number | string | null | undefined,
): string | null {
  if (!(Number(taxAmount ?? 0) > 0)) return null;
  if (typeof vatNumber !== "string") return null;
  const trimmed = vatNumber.trim();
  return trimmed.length > 0 ? trimmed : null;
}
