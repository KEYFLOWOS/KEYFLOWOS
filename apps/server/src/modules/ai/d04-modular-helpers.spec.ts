import { describe, expect, it } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { describeFlowToolCall, formatFlowToolSuccess } from './flow-tool-presentation.helpers';
import {
  parseAccountingBasis,
  parsePortalSettingsArgs,
  parseReportDateRange,
  redactPortalAccessRow,
  requireEnumArg,
  requireIsoDateArg,
  requireStringArrayArg,
  validateFlowToolObjectSchema,
} from './flow-tool-validation.helpers';
import {
  assembleInvoiceTimelineEntries,
  assertCommerceInvoiceAmounts,
  normalizeCommerceOptionalEmail,
  validateCommerceTaxAndDiscount,
} from '../commerce/commerce-validation-and-timeline.helpers';

describe('D04 — Extracted God-Service Modular Helpers (Flow & Commerce)', () => {
  it('Flow presentation helpers format tool descriptions and success messages deterministically', () => {
    expect(describeFlowToolCall('helpdesk_create_ticket', { title: 'AC repair' })).toBe('Create support ticket: AC repair');
    expect(describeFlowToolCall('unknown_custom_op', {})).toBe('Execute unknown custom op');
    expect(formatFlowToolSuccess('commerce_create_invoice', { invoiceNumber: 'INV-1001' })).toBe(
      'Invoice INV-1001 created.',
    );
    expect(formatFlowToolSuccess('finance_list_action_items', { total: 4 })).toBe('Found 4 finance action item(s).');
  });

  it('Flow validation helpers enforce strict schema boundaries, allowlist redaction, and date/enum invariants', () => {
    const redacted = redactPortalAccessRow({
      id: 'pa_1',
      contactId: 'c_1',
      enabled: true,
      settings: { invoices: true },
      expiresAt: new Date(Date.now() + 60_000),
      secretToken: 'MUST_NOT_LEAK',
    });
    expect((redacted as Record<string, unknown>).secretToken).toBeUndefined();
    expect(redacted.hasLiveLink).toBe(true);

    expect(parsePortalSettingsArgs({ invoices: true, unknownKey: 'ignored' })).toEqual({ invoices: true });
    expect(() => parsePortalSettingsArgs({ invoices: 'yes' })).toThrow(/must be true or false/);
    expect(() => requireIsoDateArg('not-a-date', 'startDate')).toThrow(/is not a date/);
    expect(() => requireEnumArg('BOGUS', ['A', 'B'], 'status')).toThrow(/must be one of/);
    expect(() => requireStringArrayArg(['ok', 42], 'tags')).toThrow(/must be an array of strings/);
    expect(() => parseReportDateRange('2026-06-01', '2026-01-01')).toThrow(/runs backwards/);
    expect(parseAccountingBasis('CASH')).toBe('cash');

    const payload: Record<string, unknown> = { count: '3', extra: 'drop' };
    validateFlowToolObjectSchema(
      'test_tool',
      payload,
      { properties: { count: { type: 'integer' } }, required: ['count'] },
      '',
      new Set(['extra']),
    );
    expect(payload).toEqual({ count: 3 });

    expect(() =>
      validateFlowToolObjectSchema(
        'test_tool',
        { count: 1, rogue: true },
        { properties: { count: { type: 'integer' } }, required: ['count'] },
        '',
        null,
      ),
    ).toThrow(BadRequestException);
  });

  it('Commerce helpers enforce tax/discount/amount bounds, reject CRLF email injection, and sort invoice timelines chronologically', () => {
    expect(() => validateCommerceTaxAndDiscount(120)).toThrow(BadRequestException);
    expect(() => validateCommerceTaxAndDiscount(15, 110, 'PERCENT')).toThrow(BadRequestException);
    expect(() =>
      assertCommerceInvoiceAmounts({ subtotal: 100, total: 0, discountType: 'FIXED', discountValue: 150 }),
    ).toThrow(BadRequestException);

    expect(normalizeCommerceOptionalEmail('  owner@example.com  ')).toBe('owner@example.com');
    expect(() => normalizeCommerceOptionalEmail('owner@example.com\r\nBcc:evil@x.com')).toThrow(BadRequestException);

    const t1 = new Date('2026-12-01T10:00:00Z');
    const t2 = new Date('2026-12-02T10:00:00Z');
    const t3 = new Date('2026-12-03T10:00:00Z');
    const entries = assembleInvoiceTimelineEntries({
      invoice: {
        id: 'inv_1',
        total: 500,
        currency: 'TTD',
        createdAt: t1,
        paidAt: t3,
        payments: [{ id: 'p_1', amount: 500, currency: 'TTD', status: 'SUCCESSFUL', method: 'card', createdAt: t2 }],
      },
      contactEvents: [
        { id: 'e_1', type: 'invoice.viewed', createdAt: t2, data: { invoiceId: 'inv_1' } },
        { id: 'e_other', type: 'invoice.viewed', createdAt: t2, data: { invoiceId: 'inv_other' } },
      ],
    });
    expect(entries.map((e) => e.type)).toEqual([
      'invoice.created',
      'invoice.payment_recorded',
      'invoice.viewed',
      'invoice.paid',
    ]);
  });
});
