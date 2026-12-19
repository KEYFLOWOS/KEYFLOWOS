import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as emails from './email-templates';
import { SerialWarrantyService } from '../continental-ops/serial-warranty.service';
import { ImportSlaDelegate } from '../continental-ops/import-sla.delegate';

/**
 * DM-06 Characterization & Bounded-Context Modularity Proof
 *
 * Research grounding:
 * - Parnas (1972) & Evans (2003): bounded-context decomposition for email templates and import SLA workflows.
 * - Fowler (2018): Extract Class (`ImportSlaDelegate`) behind unchanged `SerialWarrantyService` facade.
 * - Feathers (2004): SHA-256 characterization locks bit-for-bit HTML/text output parity.
 */
describe('DM-06 Email Templates & Serial Warranty Modularity', () => {
  const PRE_SPLIT_EMAIL_SHA256 =
    '427d3e7293dbb77d9e9c981044ca3f5d3b67b40cba7ed12ae06292ae8030fafc';

  it('preserves all 31 email template exports and bit-for-bit HTML/text output parity', () => {
    expect(Object.keys(emails).length).toBe(31);
    const baseCtx = {
      businessName: 'KeyFlow Studio',
      primaryColor: '#F97316',
      businessEmail: 'hi@keyflow.test',
    };
    const samples = {
      booking: emails.bookingConfirmedTemplate({
        ...baseCtx,
        bookingId: 'bk_12345678',
        customerName: 'Ana',
        serviceName: 'Consult',
        startTime: '2026-12-20T14:00:00Z',
        endTime: '2026-12-20T15:00:00Z',
      }),
      invoice: emails.invoiceSentTemplate({
        ...baseCtx,
        customerName: 'Ana',
        invoiceNumber: 'INV-1',
        total: 100,
        currency: 'USD',
        dueDate: '2026-12-30T00:00:00Z',
        payUrl: 'https://pay.test/1',
      }),
      order: emails.orderShippedTemplate({
        ...baseCtx,
        customerName: 'Ana',
        orderNumber: 'ORD-1',
        carrier: 'DHL',
        trackingNumber: 'TRK-99',
      }),
      verify: emails.verificationEmailTemplate({
        recipientName: 'Ana',
        recipientEmail: 'ana@keyflow.test',
        confirmationUrl: 'https://app.test/v/1',
      }),
      alert: emails.ownerAlertTemplate({
        businessName: 'KeyFlow Studio',
        primaryColor: '#F97316',
        subject: 'Alert',
        headline: 'Check',
        summary: 'Details',
        details: [{ label: 'Item', value: 'OK' }],
      }),
    };
    const sha = createHash('sha256').update(JSON.stringify(samples)).digest('hex');
    expect(sha).toBe(PRE_SPLIT_EMAIL_SHA256);
  });

  it('exposes all Import SLA and Warranty facade methods backed by ImportSlaDelegate', () => {
    expect(typeof ImportSlaDelegate.prototype.createImportSlaOrder).toBe('function');
    expect(typeof ImportSlaDelegate.prototype.advanceImportOrderStage).toBe('function');
    expect(typeof ImportSlaDelegate.prototype.evaluateImportSlaBoard).toBe('function');
    for (const method of [
      'createImportSlaOrder',
      'advanceImportOrderStage',
      'evaluateImportSlaBoard',
      'listWarranties',
      'registerSerializedWarranty',
      'fileWarrantyClaim',
      'completeAftercareCheckup',
      'voidWarranty',
      'getAftercareDueQueue',
    ] as const) {
      expect(typeof SerialWarrantyService.prototype[method]).toBe('function');
    }
  });

  it('keeps every decomposed server module under 700 lines', () => {
    const serverSrc = path.resolve(__dirname, '../..');
    const checked = [
      'modules/notifications/email-templates.ts',
      'modules/notifications/templates/layout.ts',
      'modules/notifications/templates/booking.templates.ts',
      'modules/notifications/templates/billing-and-quotes.templates.ts',
      'modules/notifications/templates/commerce-and-orders.templates.ts',
      'modules/notifications/templates/account-and-alerts.templates.ts',
      'modules/continental-ops/serial-warranty.service.ts',
      'modules/continental-ops/serial-warranty.domain.ts',
      'modules/continental-ops/import-sla.delegate.ts',
    ];
    for (const rel of checked) {
      const lines = fs.readFileSync(path.join(serverSrc, rel), 'utf8').split('\n').length;
      expect(lines, `${rel} exceeded 700-line ceiling`).toBeLessThan(700);
    }
  });
});
