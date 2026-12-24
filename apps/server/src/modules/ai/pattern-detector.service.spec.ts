import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PatternDetectorService } from './pattern-detector.service';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { AiMemoryService } from './ai-memory.service';
import type { AiUsageService } from './ai-usage.service';

describe('PatternDetectorService revenue_drop detection', () => {
  const invoiceFindMany = vi.fn();
  const supportTicketFindMany = vi.fn();
  const bookingFindMany = vi.fn();
  const contactEventFindMany = vi.fn();
  const emit = vi.fn();
  const upsert = vi.fn();

  const prismaMock = {
    client: {
      supportTicket: { findMany: supportTicketFindMany },
      booking: { findMany: bookingFindMany },
      contactEvent: { findMany: contactEventFindMany },
      invoice: { findMany: invoiceFindMany },
    },
  } as unknown as PrismaService;

  const eventsMock = { emit } as unknown as EventEmitter2;
  const memoryMock = { upsert } as unknown as AiMemoryService;
  const aiUsageMock = { trackAndComplete: vi.fn() } as unknown as AiUsageService;

  let service: PatternDetectorService;

  beforeEach(() => {
    vi.clearAllMocks();
    supportTicketFindMany.mockResolvedValue([]);
    bookingFindMany.mockResolvedValue([]);
    contactEventFindMany.mockResolvedValue([]);
    upsert.mockResolvedValue(undefined);
    service = new PatternDetectorService(prismaMock, eventsMock, memoryMock, aiUsageMock);
  });

  it('selects createdAt on invoices and detects >20% week-over-week revenue drop', async () => {
    const now = Date.now();
    const twoDaysAgo = new Date(now - 2 * 24 * 60 * 60 * 1000);
    const tenDaysAgo = new Date(now - 10 * 24 * 60 * 60 * 1000);

    invoiceFindMany.mockResolvedValueOnce([
      { id: 'inv-this', total: 200, status: 'PAID', dueDate: null, contactId: 'c1', createdAt: twoDaysAgo },
      { id: 'inv-last', total: 1000, status: 'PAID', dueDate: null, contactId: 'c1', createdAt: tenDaysAgo },
    ]);

    const result = await service.scanBusiness('biz-1');

    expect(invoiceFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({ createdAt: true }),
      }),
    );

    const dropPattern = result.patterns.find((p) => p.category === 'revenue_drop');
    expect(dropPattern).toBeDefined();
    expect(dropPattern?.severity).toBe('critical');
    expect(dropPattern?.title).toBe('Revenue dropped 80% vs last week');
    expect(emit).toHaveBeenCalledWith(
      'pattern.detected',
      expect.objectContaining({ businessId: 'biz-1', pattern: dropPattern }),
    );
  });
});
