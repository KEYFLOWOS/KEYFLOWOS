import { describe, it, expect, vi } from 'vitest';
import { DocumentIntelligenceService } from './document-intelligence.service';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { AiExecutionLogService } from './ai-execution-log.service';
import type { AiOversightService } from './ai-oversight.service';
import type { AiUsageService } from './ai-usage.service';
import type { ModuleRef } from '@nestjs/core';

function buildService() {
  const trackAndComplete = vi.fn().mockResolvedValue({
    content: JSON.stringify({
      documentType: 'contract',
      confidence: 0.91,
      contractData: { contractType: 'NDA', currency: 'TTD', confidence: 0.91 },
      rawText: 'NDA summary',
      suggestedActions: [],
    }),
  });
  const log = vi.fn().mockResolvedValue(undefined);
  const emit = vi.fn();

  const prisma = { client: {} } as unknown as PrismaService;
  const events = { emit } as unknown as EventEmitter2;
  const executionLog = { log } as unknown as AiExecutionLogService;
  const governance = {} as unknown as AiOversightService;
  const aiUsage = { trackAndComplete } as unknown as AiUsageService;
  const moduleRef = { get: vi.fn() } as unknown as ModuleRef;

  const service = new DocumentIntelligenceService(
    prisma,
    events,
    executionLog,
    governance,
    aiUsage,
    moduleRef,
  );

  return { service, trackAndComplete, log, emit };
}

describe('DocumentIntelligenceService — Engine E08 Deterministic-First Wiring (LC-D40a / CCA-012)', () => {
  it('extracts a structured receipt deterministically via E08 with ZERO LLM calls', async () => {
    const { service, trackAndComplete, emit, log } = buildService();
    const receiptText = [
      'CARIBBEAN HARDWARE LTD',
      'RECEIPT #REC-2026-8841',
      'Date: 2026-12-17',
      'Subtotal: TTD 200.00',
      'VAT 12.5%: TTD 25.00',
      'GRAND TOTAL: TTD 225.00',
    ].join('\n');

    const res = await service.extractFromDocument({
      businessId: 'biz-e08-1',
      source: 'expense_receipt_upload',
      mimeType: 'text/plain',
      filename: 'receipt-8841.txt',
      base64Content: Buffer.from(receiptText, 'utf8').toString('base64'),
    });

    expect(trackAndComplete).toHaveBeenCalledTimes(0);
    expect(res.documentType).toBe('receipt');
    expect(res.confidence).toBeGreaterThanOrEqual(0.6);
    expect(res.invoiceData?.total).toBe(225);
    expect(res.invoiceData?.taxAmount).toBe(25);
    expect(res.invoiceData?.subtotal).toBe(200);
    expect(res.invoiceData?.currency).toBe('TTD');
    expect(res.invoiceData?.invoiceNumber).toBe('REC-2026-8841');
    expect(res.invoiceData?.issueDate).toBe('2026-12-17');
    expect(emit).toHaveBeenCalledWith(
      'document.extracted',
      expect.objectContaining({ businessId: 'biz-e08-1', filename: 'receipt-8841.txt' }),
    );
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'document:extract:deterministic_e08',
        actor: 'deterministic_e08',
      }),
    );
  });

  it('extracts a structured bank-transfer slip deterministically via E08 with ZERO LLM calls', async () => {
    const { service, trackAndComplete } = buildService();
    const slipText = [
      'REPUBLIC BANK ONLINE TRANSFER',
      'Date: 2026-12-16',
      'REFERENCE: RBL-991042',
      'TRANSFER AMOUNT: TTD 1,450.50',
    ].join('\n');

    const res = await service.extractFromDocument({
      businessId: 'biz-e08-1',
      source: 'payment_proof',
      mimeType: 'text/plain',
      filename: 'bank-slip.txt',
      base64Content: Buffer.from(slipText, 'utf8').toString('base64'),
    });

    expect(trackAndComplete).toHaveBeenCalledTimes(0);
    expect(res.documentType).toBe('receipt');
    expect(res.confidence).toBeGreaterThanOrEqual(0.7);
    expect(res.invoiceData?.total).toBe(1450.5);
    expect(res.invoiceData?.invoiceNumber).toBe('RBL-991042');
    expect(res.invoiceData?.currency).toBe('TTD');
  });

  it('negative control: escalates legal contracts with governing law clauses to LLM instead of E08 receipt shortcut', async () => {
    const { service, trackAndComplete } = buildService();
    const contractText = [
      'SERVICE AGREEMENT',
      'WHEREAS the parties agree to terms under governing law of Trinidad and Tobago.',
      'TOTAL: TTD 5,000.00',
      'RECEIPT: CTR-001',
    ].join('\n');

    const res = await service.extractFromDocument({
      businessId: 'biz-e08-1',
      source: 'contract_upload',
      mimeType: 'text/plain',
      filename: 'service-agreement.txt',
      base64Content: Buffer.from(contractText, 'utf8').toString('base64'),
    });

    expect(trackAndComplete).toHaveBeenCalledTimes(1);
    expect(res.documentType).toBe('contract');
  });

  it('negative control: escalates ambiguous unparseable receipt text without a total to LLM', async () => {
    const { service, trackAndComplete } = buildService();
    const messyText = 'Thank you for visiting our shop today! Come back soon.';

    await service.extractFromDocument({
      businessId: 'biz-e08-1',
      source: 'expense_receipt_upload',
      mimeType: 'text/plain',
      filename: 'blurry-note.txt',
      base64Content: Buffer.from(messyText, 'utf8').toString('base64'),
    });

    expect(trackAndComplete).toHaveBeenCalledTimes(1);
  });
});
