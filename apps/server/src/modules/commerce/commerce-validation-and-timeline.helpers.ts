/**
 * D04 — Extracted Commerce Validation & Invoice Timeline Helpers (from CommerceService).
 *
 * Pure deterministic document amount/tax/discount validators, CRLF-safe email
 * normalization, and chronological invoice timeline assembly. Zero DB writes.
 */
import { BadRequestException } from '@nestjs/common';
import { MAX_DOCUMENT_AMOUNT } from './dto/document-line-item.dto';

// Disallows whitespace, control/CRLF characters, quotes, angle brackets, and empty/degenerate domain labels.
const REMINDER_EMAIL_PATTERN =
  /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"'.]+(?:\.[^\s@<>()[\]\\,;:"'.]+)+$/;

export function validateCommerceTaxAndDiscount(
  taxRate?: number,
  discountValue?: number,
  discountType?: string,
): void {
  if (taxRate !== undefined && taxRate !== null) {
    if (taxRate < 0 || taxRate > 100) {
      throw new BadRequestException('Tax rate must be between 0 and 100');
    }
  }
  if (discountValue !== undefined && discountValue !== null) {
    if (discountValue < 0) {
      throw new BadRequestException('Discount value must be non-negative');
    }
    if (discountType === 'PERCENT' && discountValue > 100) {
      throw new BadRequestException('Percentage discount cannot exceed 100%');
    }
  }
}

export function assertCommerceInvoiceAmounts(amounts: {
  subtotal: number;
  total: number;
  discountType?: string | null;
  discountValue?: number | null;
}): void {
  for (const amount of [amounts.subtotal, amounts.total]) {
    if (!Number.isFinite(amount) || amount > MAX_DOCUMENT_AMOUNT) {
      throw new BadRequestException(`Invoice amount cannot exceed ${MAX_DOCUMENT_AMOUNT}`);
    }
  }
  if (amounts.discountType === 'FIXED' && amounts.discountValue != null && amounts.discountValue > amounts.subtotal) {
    throw new BadRequestException('Fixed discount cannot exceed the subtotal');
  }
}

export function normalizeCommerceOptionalEmail(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw new BadRequestException('recipientEmail must be a valid email address');
  }
  // Reject CR/LF, C0 controls (except horizontal tab), DEL, and C1 controls (incl. U+0085 NEL) BEFORE trimming.
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if ((code <= 0x1f && code !== 0x09) || (code >= 0x7f && code <= 0x9f)) {
      throw new BadRequestException('recipientEmail must be a valid email address');
    }
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 320 || !REMINDER_EMAIL_PATTERN.test(trimmed)) {
    throw new BadRequestException('recipientEmail must be a valid email address');
  }
  return trimmed;
}

export interface InvoiceTimelineEntry {
  id: string;
  type: string;
  label: string;
  at: Date;
  data?: Record<string, unknown>;
}

export function assembleInvoiceTimelineEntries(input: {
  invoice: {
    id: string;
    total: unknown;
    currency: string;
    createdAt: Date;
    sentAt?: Date | null;
    paidAt?: Date | null;
    payments: ReadonlyArray<{
      id: string;
      amount: unknown;
      currency: string;
      status: string;
      method?: string | null;
      provider?: string | null;
      reference?: string | null;
      createdAt: Date;
    }>;
  };
  contactEvents?: ReadonlyArray<{
    id: string;
    type: string;
    createdAt: Date;
    data: unknown;
  }>;
}): InvoiceTimelineEntry[] {
  const { invoice, contactEvents = [] } = input;
  const entries: InvoiceTimelineEntry[] = [];

  entries.push({
    id: `created-${invoice.id}`,
    type: 'invoice.created',
    label: 'Invoice created',
    at: invoice.createdAt,
    data: { total: Number(invoice.total), currency: invoice.currency },
  });

  if (invoice.sentAt) {
    entries.push({
      id: `sent-${invoice.id}`,
      type: 'invoice.sent',
      label: 'Invoice sent',
      at: invoice.sentAt,
    });
  }

  for (const p of invoice.payments) {
    const pAmount = Number(p.amount);
    if (p.status === 'SUCCESSFUL') {
      entries.push({
        id: `pay-${p.id}`,
        type: 'invoice.payment_recorded',
        label: `Payment of ${pAmount} ${p.currency} via ${p.method ?? p.provider ?? 'manual'}`,
        at: p.createdAt,
        data: { amount: pAmount, method: p.method, reference: p.reference },
      });
    } else if (p.status === 'REFUNDED') {
      entries.push({
        id: `refund-${p.id}`,
        type: 'invoice.refund',
        label: `Refund of ${Math.abs(pAmount)} ${p.currency}`,
        at: p.createdAt,
      });
    } else if (p.status === 'FAILED') {
      entries.push({
        id: `fail-${p.id}`,
        type: 'invoice.payment_failed',
        label: 'Payment attempt failed',
        at: p.createdAt,
      });
    }
  }

  if (invoice.paidAt) {
    entries.push({
      id: `paid-${invoice.id}`,
      type: 'invoice.paid',
      label: 'Invoice fully paid',
      at: invoice.paidAt,
    });
  }

  for (const e of contactEvents) {
    const data = (e.data as Record<string, unknown>) ?? {};
    if (data.invoiceId !== invoice.id) continue;
    const labels: Record<string, string> = {
      'invoice.viewed': 'Invoice viewed by client',
      'invoice.payment_reminder_sent': `Reminder sent${data.channel ? ` (${String(data.channel)})` : ''}`,
      'invoice.receipt_sent': `Receipt sent${data.channel ? ` (${String(data.channel)})` : ''}`,
      'invoice.overdue': 'Invoice marked overdue',
      'invoice.void': 'Invoice voided',
    };
    entries.push({
      id: `evt-${e.id}`,
      type: e.type,
      label: labels[e.type] ?? e.type,
      at: e.createdAt,
      data,
    });
  }

  entries.sort((a, b) => a.at.getTime() - b.at.getTime());
  return entries;
}
