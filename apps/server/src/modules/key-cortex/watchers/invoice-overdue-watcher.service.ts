/**
 * Invoice Overdue Watcher — Phase D.1
 *
 * Scans a business for invoices that are past their due date and still
 * unpaid, then emits normalized proactive events on the KEY Cortex event
 * bus. The FlowSignalBridge converts these events into canonical FlowSignal
 * rows so every KEY role can subscribe.
 */

import { Inject, Injectable, Logger, ServiceUnavailableException, forwardRef } from '@nestjs/common';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { KeyCortexEventBusService } from '../key-cortex-event-bus.service';
import { ActionNotClearedError, KeyActionBoundaryService } from '../../key-autonomy/action-boundary/key-action-boundary.service';

@Injectable()
export class InvoiceOverdueWatcherService {
  private readonly logger = new Logger(InvoiceOverdueWatcherService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: KeyCortexEventBusService,
    @Inject(forwardRef(() => KeyActionBoundaryService))
    private readonly actionBoundary: KeyActionBoundaryService,
  ) {}

  /**
   * Scan a single business for overdue invoices and emit one event per invoice.
   * Returns the number of events emitted.
   */
  async scan(businessId: string): Promise<number> {
    const now = new Date();

    const invoices = await (this.prisma.client as any).invoice.findMany({
      where: {
        businessId,
        status: { in: ['SENT', 'OVERDUE', 'PENDING'] },
        dueDate: { lt: now },
      },
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
      orderBy: { dueDate: 'asc' },
    });

    let emitted = 0;
    for (const invoice of invoices) {
      const daysOverdue = invoice.dueDate
        ? Math.floor((now.getTime() - new Date(invoice.dueDate).getTime()) / (1000 * 60 * 60 * 24))
        : 0;

      try {
        await this.actionBoundary.admitGovernedEffect(
          businessId,
          'proactive_watcher_emit',
          {
            watcher: 'invoice_overdue',
            eventType: 'proactive.invoice_overdue',
            entityId: invoice.id,
          },
          { surface: 'PRO_AUTO_MONITOR', principalUserId: null },
          async () => {
            await this.eventBus.publish({
              source: 'proactive_watcher',
              type: 'proactive.invoice_overdue',
              businessId,
              payload: {
                invoiceId: invoice.id,
                invoiceNumber: invoice.invoiceNumber,
                dueDate: invoice.dueDate,
                total: invoice.total,
                currency: invoice.currency,
                daysOverdue,
                contact: invoice.contact,
              },
              metadata: {
                entityType: 'Invoice',
                entityId: invoice.id,
                importance: daysOverdue > 30 ? 'critical' : 'high',
              },
            });
          },
        );
        emitted++;
      } catch (err: unknown) {
        if (err instanceof ActionNotClearedError || err instanceof ServiceUnavailableException) {
          this.logger.debug(`[scan] ${businessId}: invoice overdue emit refused by boundary: ${err.message}`);
          break;
        }
        throw err;
      }
    }

    this.logger.debug(
      `[scan] ${businessId}: emitted ${emitted} overdue invoice event(s)`,
    );
    return emitted;
  }

  /**
   * Scan all active businesses and return the total number of events emitted.
   */
  async scanAll(): Promise<number> {
    const businessIds = await this.getActiveBusinesses();
    let total = 0;

    for (const businessId of businessIds) {
      try {
        total += await this.scan(businessId);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`[scanAll] failed for ${businessId}: ${msg}`);
      }
    }

    return total;
  }

  private async getActiveBusinesses(): Promise<string[]> {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    try {
      const businesses = await (this.prisma.client as any).business.findMany({
        where: {
          autopilotEnabled: true,
          OR: [
            {
              subscriptions: {
                some: {
                  status: { in: ['ACTIVE', 'TRIALING'] },
                },
              },
            },
            {
              cortexSessions: {
                some: {
                  updatedAt: { gte: sevenDaysAgo },
                },
              },
            },
            {
              aiUsageLogs: {
                some: {
                  createdAt: { gte: sevenDaysAgo },
                },
              },
            },
          ],
        },
        select: { id: true },
        take: 500,
        distinct: ['id'],
      });

      return businesses.map((b: { id: string }) => b.id);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(`[getActiveBusinesses] Failed: ${msg}`);
      return [];
    }
  }
}
