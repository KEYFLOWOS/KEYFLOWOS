import { fromCents, lineAmount, toCents } from './money';
import { escapeHtml, safeCssColor, safeHttpUrl } from '../../core/security/html-escape';

/**
 * FOLLOW3-B5-EMAIL-LINE-TOTALS (VL-09; owner ruling D-13: cents at every
 * boundary): one line of a customer document as the emails print it.
 *
 * `total` is the line total the document stores (InvoiceItem.total,
 * QuoteItem.total): V1-22 writes it as lineAmount(quantity, unitPrice), the
 * exact decimal product rounded half away from zero to cents, and the
 * subtotal is the sum of those stored lines. The templates print it, so the
 * printed lines add up to the printed Subtotal and agree with the public
 * invoice page. They used to print the binary float product toFixed(2)
 * (7 x 0.145 read TT$1.01 and 3 x 1.115 read TT$3.34 above a Subtotal of
 * TT$4.37). A line without a stored total is printed as lineAmount(quantity,
 * unitPrice).
 */
export interface DocumentEmailItem {
  description: string;
  quantity: number;
  unitPrice: number;
  /** The stored line total; absent, the line is lineAmount(quantity, unitPrice). */
  total?: number | null;
}

/** A stored document line as the loaders return it (Prisma Float columns, or a slim projection). */
export interface StoredDocumentLine {
  description: string;
  quantity: number | string;
  unitPrice: number | string | { toNumber(): number };
  total?: number | string | { toNumber(): number } | null;
}

/**
 * The lines handed to an email template: every builder (the invoice, reminder
 * and resend-receipt emails, the invoice.paid receipt, the quote email) maps
 * the stored rows through here, so each line carries its stored total.
 */
export function emailLineItems(items: ReadonlyArray<StoredDocumentLine> | null | undefined): DocumentEmailItem[] {
  return (items ?? []).map((it) => ({
    description: it.description,
    quantity: Number(it.quantity),
    unitPrice: Number(it.unitPrice),
    ...(it.total != null ? { total: Number(it.total) } : {}),
  }));
}

/** The line total an email prints: the stored total, or lineAmount(quantity, unitPrice) when there is none. */
export function emailLineTotal(item: DocumentEmailItem): number {
  if (item.total != null && Number.isFinite(item.total)) return item.total;
  return lineAmount(item.quantity, item.unitPrice);
}

/**
 * An amount's digits as the emails print them: its decimal value rounded half
 * away from zero to cents (toCents / fromCents, money.ts), the rule the public
 * invoice page's Intl formatting matches. A unit price of 0.145 reads 0.15 and
 * a legacy stored total of 1.015 reads 1.02 (toFixed(2) on the binary value
 * read 0.14 and 1.01). An absent or non-finite amount reads 0.00, as before.
 */
export function emailMoneyDigits(amount: number | null | undefined): string {
  const cents = toCents(Number(amount) || 0);
  return fromCents(Number.isFinite(cents) ? cents : 0).toFixed(2);
}

export interface InvoiceEmailData {
  businessName: string;
  businessLogo?: string | null;
  businessEmail?: string | null;
  businessPhone?: string | null;
  primaryColor?: string;
  contactName: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate?: string | null;
  items: DocumentEmailItem[];
  subtotal: number;
  taxRate?: number | null;
  taxAmount?: number | null;
  discountType?: string | null;
  discountValue?: number | null;
  discountAmount?: number | null;
  total: number;
  amountPaid?: number;
  amountRemaining?: number;
  currency: string;
  notes?: string | null;
  invoiceUrl?: string | null;
  paymentUrl?: string | null;
  customMessage?: string | null;
  variant?: 'invoice' | 'reminder' | 'receipt';
}

function fmt(amount: number, currency: string) {
  const sym = currency === 'TTD' ? 'TT$' : currency === 'USD' ? '$' : `${currency} `;
  return `${sym}${emailMoneyDigits(amount)}`;
}

export function buildInvoiceEmailHtml(data: InvoiceEmailData): string {
  const variant = data.variant ?? 'invoice';
  const primary = safeCssColor(data.primaryColor, '#F97316');
  const safeBusinessName = escapeHtml(data.businessName);
  const safeContactName = escapeHtml(data.contactName);
  const safeInvoiceNumber = escapeHtml(data.invoiceNumber);
  const safeInvoiceDate = escapeHtml(data.invoiceDate);
  const safeDueDate = data.dueDate ? escapeHtml(data.dueDate) : null;
  const safeLogoUrl = safeHttpUrl(data.businessLogo);
  const safePaymentUrl = safeHttpUrl(data.paymentUrl);
  const safeInvoiceUrl = safeHttpUrl(data.invoiceUrl);

  const heading =
    variant === 'reminder'
      ? `Friendly reminder: Invoice #${safeInvoiceNumber}`
      : variant === 'receipt'
        ? `Payment received — Receipt for Invoice #${safeInvoiceNumber}`
        : `Invoice #${safeInvoiceNumber} from ${safeBusinessName}`;

  const intro =
    variant === 'reminder'
      ? `Hi ${safeContactName}, this is a friendly reminder that invoice <strong>#${safeInvoiceNumber}</strong> for ${escapeHtml(fmt(data.amountRemaining ?? data.total, data.currency))} is awaiting payment${safeDueDate ? ` (due ${safeDueDate})` : ''}.`
      : variant === 'receipt'
        ? `Hi ${safeContactName}, thank you! We've received your payment of ${escapeHtml(fmt(data.amountPaid ?? data.total, data.currency))} for invoice <strong>#${safeInvoiceNumber}</strong>. This email is your receipt.`
        : `Hi ${safeContactName}, please find your invoice <strong>#${safeInvoiceNumber}</strong> for ${escapeHtml(fmt(data.total, data.currency))} below${safeDueDate ? `. Payment due ${safeDueDate}` : ''}.`;

  const items = data.items
    .map(
      (it) => `
    <tr>
      <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb">${escapeHtml(it.description)}</td>
      <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;text-align:center">${escapeHtml(it.quantity)}</td>
      <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;text-align:right">${escapeHtml(fmt(it.unitPrice, data.currency))}</td>
      <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;text-align:right">${escapeHtml(fmt(emailLineTotal(it), data.currency))}</td>
    </tr>`,
    )
    .join('');

  const taxRow =
    data.taxRate && data.taxAmount
      ? `<tr><td colspan="3" style="padding:6px 12px;text-align:right;color:#6b7280">Tax (${escapeHtml(data.taxRate)}%)</td><td style="padding:6px 12px;text-align:right">${escapeHtml(fmt(data.taxAmount, data.currency))}</td></tr>`
      : '';
  const discountRow =
    data.discountAmount && data.discountAmount > 0
      ? `<tr><td colspan="3" style="padding:6px 12px;text-align:right;color:#6b7280">Discount${data.discountType === 'PERCENT' ? ` (${escapeHtml(data.discountValue)}%)` : ''}</td><td style="padding:6px 12px;text-align:right;color:#16a34a">-${escapeHtml(fmt(data.discountAmount, data.currency))}</td></tr>`
      : '';

  const paidLine =
    variant !== 'invoice' && (data.amountPaid ?? 0) > 0
      ? `<tr><td colspan="3" style="padding:6px 12px;text-align:right;color:#16a34a">Paid</td><td style="padding:6px 12px;text-align:right;color:#16a34a">${escapeHtml(fmt(data.amountPaid ?? 0, data.currency))}</td></tr>`
      : '';
  const remainingLine =
    variant === 'reminder' && (data.amountRemaining ?? 0) > 0
      ? `<tr><td colspan="3" style="padding:6px 12px;text-align:right;color:#92400e;font-weight:600">Balance due</td><td style="padding:6px 12px;text-align:right;color:#92400e;font-weight:600">${escapeHtml(fmt(data.amountRemaining ?? 0, data.currency))}</td></tr>`
      : '';

  const cta =
    variant !== 'receipt' && safePaymentUrl
      ? `<div style="text-align:center;margin:24px 0"><a href="${safePaymentUrl}" style="display:inline-block;background:${primary};color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600">${variant === 'reminder' ? 'Pay now' : 'View & pay invoice'}</a></div>`
      : '';

  const footer = data.customMessage
    ? `<p style="color:#374151;font-size:14px;line-height:1.6;margin:16px 0">${escapeHtml(data.customMessage)}</p>`
    : '';

  const contactLine = [data.businessEmail, data.businessPhone].filter(Boolean).map(escapeHtml).join(' · ');

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f9fafb;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;padding:32px 0">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb">
        <tr><td style="padding:24px;border-bottom:3px solid ${primary}">
          ${safeLogoUrl ? `<img src="${safeLogoUrl}" alt="${safeBusinessName}" style="max-height:48px;margin-bottom:8px"/>` : ''}
          <h1 style="margin:0;font-size:18px;color:#111827">${safeBusinessName}</h1>
          ${contactLine ? `<p style="margin:4px 0 0;font-size:12px;color:#6b7280">${contactLine}</p>` : ''}
        </td></tr>
        <tr><td style="padding:24px">
          <h2 style="margin:0 0 8px;font-size:20px;color:#111827">${heading}</h2>
          <p style="margin:0 0 16px;color:#374151;font-size:14px;line-height:1.6">${intro}</p>
          ${cta}
          <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden">
            <thead><tr style="background:#f3f4f6">
              <th style="padding:10px 12px;text-align:left;font-size:11px;color:#6b7280;text-transform:uppercase">Item</th>
              <th style="padding:10px 12px;text-align:center;font-size:11px;color:#6b7280;text-transform:uppercase">Qty</th>
              <th style="padding:10px 12px;text-align:right;font-size:11px;color:#6b7280;text-transform:uppercase">Price</th>
              <th style="padding:10px 12px;text-align:right;font-size:11px;color:#6b7280;text-transform:uppercase">Total</th>
            </tr></thead>
            <tbody>${items}</tbody>
            <tfoot>
              <tr><td colspan="3" style="padding:6px 12px;text-align:right;color:#6b7280">Subtotal</td><td style="padding:6px 12px;text-align:right">${escapeHtml(fmt(data.subtotal, data.currency))}</td></tr>
              ${discountRow}${taxRow}
              <tr><td colspan="3" style="padding:10px 12px;text-align:right;font-weight:700;border-top:1px solid #e5e7eb">Total</td><td style="padding:10px 12px;text-align:right;font-weight:700;border-top:1px solid #e5e7eb;color:${primary}">${escapeHtml(fmt(data.total, data.currency))}</td></tr>
              ${paidLine}${remainingLine}
            </tfoot>
          </table>
          ${data.notes ? `<div style="margin-top:16px;padding:12px;background:#f9fafb;border-radius:8px;color:#374151;font-size:13px;white-space:pre-wrap">${escapeHtml(data.notes)}</div>` : ''}
          ${footer}
        </td></tr>
        <tr><td style="padding:16px 24px;background:#f9fafb;color:#9ca3af;font-size:12px;text-align:center">
          Issued ${safeInvoiceDate}${safeInvoiceUrl ? ` · <a href="${safeInvoiceUrl}" style="color:${primary}">View online</a>` : ''}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}
