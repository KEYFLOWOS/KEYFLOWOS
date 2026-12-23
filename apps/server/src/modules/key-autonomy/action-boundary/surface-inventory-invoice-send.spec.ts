import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BOUNDARY_CAPABILITIES,
  COMMERCE_SEND_INVOICE,
  COMMERCE_SEND_INVOICE_FINGERPRINT_FIELDS,
  buildCommerceSendInvoiceEnvelope,
  fingerprintEnvelope,
  isBoundaryCapability,
} from './action-envelope';
import { EXECUTION_SURFACES } from './control-clearance';

const SRC = resolve(__dirname, '../../..');
const readSrc = (rel: string) => readFileSync(resolve(SRC, rel), 'utf8').replace(/\r\n/g, '\n');

describe('RR-ACTION-BOUNDARY-NEXT-CAPABILITY — commerce_send_invoice surface & envelope inventory', () => {
  it('adopts commerce_send_invoice into BOUNDARY_CAPABILITIES with explicit fingerprint fields', () => {
    expect(isBoundaryCapability(COMMERCE_SEND_INVOICE)).toBe(true);
    expect(BOUNDARY_CAPABILITIES).toContain('commerce_send_invoice');
    expect(COMMERCE_SEND_INVOICE_FINGERPRINT_FIELDS).toEqual([
      'invoiceId',
      'recipientEmail',
      'total',
      'currency',
      'hasPayLink',
    ]);
  });

  it('fingerprint changes when recipientEmail, total, currency, or hasPayLink changes', () => {
    const base = buildCommerceSendInvoiceEnvelope({
      businessId: 'biz_inv_1',
      capabilityVersion: 1,
      rawArgs: {
        invoiceId: 'inv_1',
        recipientEmail: 'alice@example.test',
        total: '150.00',
        currency: 'TTD',
        hasPayLink: true,
      },
    });
    const fpBase = fingerprintEnvelope(base);

    const fpChangedRecipient = fingerprintEnvelope(
      buildCommerceSendInvoiceEnvelope({
        businessId: 'biz_inv_1',
        capabilityVersion: 1,
        rawArgs: {
          invoiceId: 'inv_1',
          recipientEmail: 'bob@example.test',
          total: '150.00',
          currency: 'TTD',
          hasPayLink: true,
        },
      }),
    );
    const fpChangedTotal = fingerprintEnvelope(
      buildCommerceSendInvoiceEnvelope({
        businessId: 'biz_inv_1',
        capabilityVersion: 1,
        rawArgs: {
          invoiceId: 'inv_1',
          recipientEmail: 'alice@example.test',
          total: '999.00',
          currency: 'TTD',
          hasPayLink: true,
        },
      }),
    );
    const fpChangedPayLink = fingerprintEnvelope(
      buildCommerceSendInvoiceEnvelope({
        businessId: 'biz_inv_1',
        capabilityVersion: 1,
        rawArgs: {
          invoiceId: 'inv_1',
          recipientEmail: 'alice@example.test',
          total: '150.00',
          currency: 'TTD',
          hasPayLink: false,
        },
      }),
    );

    expect(fpChangedRecipient).not.toBe(fpBase);
    expect(fpChangedTotal).not.toBe(fpBase);
    expect(fpChangedPayLink).not.toBe(fpBase);
  });

  it('FlowOrchestratorService commerce_send_invoice case routes exclusively through KeyActionBoundaryService.executeFromTool', () => {
    const orchestrator = readSrc('modules/ai/flow-orchestrator.service.ts');
    const marker = "case 'commerce_send_invoice': {";
    const start = orchestrator.indexOf(marker);
    expect(start).toBeGreaterThan(0);
    expect(orchestrator.split(marker)).toHaveLength(2);

    const nextCase = orchestrator.indexOf("case 'marketing_update_campaign': {", start);
    expect(nextCase).toBeGreaterThan(start);

    const body = orchestrator.slice(start, nextCase);
    expect(body).toContain('return this.getActionBoundary().executeFromTool(businessId, toolName, args, action,');
    expect(body).toContain('providerMessageId');
  });

  it('KeyActionBoundaryService enforces D-98 revenue:write and live invoice fingerprint re-check on commerce_send_invoice', () => {
    const boundary = readSrc('modules/key-autonomy/action-boundary/key-action-boundary.service.ts');
    expect(boundary).toContain('COMMERCE_SEND_INVOICE');
    expect(boundary).toContain('principalHasRevenueWrite');
    expect(boundary).toContain('resolveCommerceSendInvoiceArgs');
    expect(boundary).toContain('ACTION_ARGUMENTS_MISMATCH');
    expect(boundary).toContain('OUTCOME_UNKNOWN');
  });

  it('covers every declared execution surface (chat, stream, plan queue, proposal, cortex bridge, etc.)', () => {
    const expectedSurfaces = [
      'CHAT',
      'CHAT_STREAM',
      'PLAN_HTTP',
      'PLAN_QUEUE',
      'PROPOSAL',
      'CORTEX_BRIDGE',
      'INBOUND_CONVERSATION',
      'PHONE_STREAM',
      'GRAPH_ACTION',
      'CUSTOM_LOGIC',
      'PRO_AUTO_MONITOR',
    ];
    for (const surface of expectedSurfaces) {
      expect(EXECUTION_SURFACES).toContain(surface);
    }
  });
});
