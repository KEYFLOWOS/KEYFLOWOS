import { describe, it, expect, vi } from 'vitest';
import {
  EveningSweepService,
  diagnoseOperationalBottleneck,
} from './evening-sweep.service';
import { CONNECTOR_SYNC_MODES, ConnectorSyncMode } from '../../core/connectors/connector-sync-modes';

describe('B03: Native Deterministic Evening Sweep, Bottleneck Diagnostics & Gmail Pull Sync', () => {
  it('diagnoseOperationalBottleneck suppresses automated outreach on DNC contacts (negative control)', () => {
    const diag = diagnoseOperationalBottleneck({
      id: 'bn_1',
      entityType: 'invoice',
      entityId: 'inv_dnc',
      title: 'Overdue INV-100',
      commercialImpactCents: 120_000,
      ageHours: 72,
      doNotContact: true,
      defaultCause: 'UNPAID_OVERDUE_INVOICE',
    });
    expect(diag.rootCause).toBe('DNC_SUPPRESSED_CONTACT');
    expect(diag.dncEligible).toBe(false);
    expect(diag.requiresApproval).toBe(true);
    expect(diag.recommendedAction).toContain('Do NOT send automated outreach');
  });

  it('runEveningSweep computes exact integer-cent overdue totals, DNC suppression, next-day bookings, and Friday weekly rollup with 0 LLM calls', async () => {
    // Friday 2026-12-18T21:00:00Z
    const fridayEvening = new Date('2026-12-18T21:00:00Z');
    const overdueDue = new Date('2026-12-15T12:00:00Z');
    const staleMsgAt = new Date('2026-12-18T14:00:00Z');
    const tomorrowSlot = new Date('2026-12-19T14:00:00Z');

    let invoiceCall = 0;
    let bookingCall = 0;

    const prismaStub = {
      client: {
        invoice: {
          findMany: vi.fn().mockImplementation(() => {
            invoiceCall++;
            if (invoiceCall === 1) {
              return Promise.resolve([
                {
                  id: 'inv_1',
                  invoiceNumber: 'INV-1001',
                  total: 1250.5,
                  dueDate: overdueDue,
                  status: 'OVERDUE',
                  contact: { id: 'c_1', doNotContact: false },
                },
                {
                  id: 'inv_2',
                  invoiceNumber: 'INV-1002',
                  total: 400.25,
                  dueDate: overdueDue,
                  status: 'SENT',
                  contact: { id: 'c_dnc', doNotContact: true },
                },
              ]);
            }
            return Promise.resolve([
              { id: 'inv_paid', status: 'PAID', total: 3500 },
              { id: 'inv_1', status: 'OVERDUE', total: 1250.5 },
            ]);
          }),
        },
        keyInboxThread: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'thr_chs_1',
              subject: 'Hearing aid ITE enquiry',
              lastMessageAt: staleMsgAt,
              contact: { id: 'c_new', doNotContact: false },
            },
          ]),
        },
        reviewTask: {
          findMany: vi.fn().mockResolvedValue([
            { id: 'rev_ite_1', title: 'Approve ITE Order Form', createdAt: staleMsgAt },
          ]),
        },
        booking: {
          findMany: vi.fn().mockImplementation(() => {
            bookingCall++;
            if (bookingCall === 1) {
              return Promise.resolve([
                {
                  id: 'bk_tmrw',
                  status: 'PENDING',
                  startTime: tomorrowSlot,
                  service: { name: 'Audiology Assessment', price: 350 },
                  contact: { id: 'c_1', doNotContact: false },
                },
              ]);
            }
            return Promise.resolve([
              { id: 'bk_a', status: 'COMPLETED', startTime: overdueDue },
              { id: 'bk_b', status: 'COMPLETED', startTime: overdueDue },
              { id: 'bk_c', status: 'COMPLETED', startTime: overdueDue },
              { id: 'bk_d', status: 'NO_SHOW', startTime: overdueDue },
            ]);
          }),
        },
      },
    } as unknown as ConstructorParameters<typeof EveningSweepService>[0];

    const svc = new EveningSweepService(prismaStub);
    const report = await svc.runEveningSweep('biz_chs', { asOf: fridayEvening });

    expect(report.llmCalls).toBe(0);
    expect(report.summary.overdueInvoicesCount).toBe(2);
    expect(report.summary.overdueTotalCents).toBe(165_075);
    expect(report.summary.dncSuppressedOverdueCount).toBe(1);
    expect(report.summary.unansweredEnquiriesCount).toBe(1);
    expect(report.summary.pendingApprovalsCount).toBe(1);
    expect(report.summary.unconfirmedTomorrowBookingsCount).toBe(1);
    // 5 total items, 1 DNC-suppressed -> 4 actionable
    expect(report.summary.totalActionableBottlenecks).toBe(4);
    expect(report.bottlenecks[0].entityId).toBe('inv_1');
    expect(report.bottlenecks[0].requiresApproval).toBe(true);
    expect(report.carryOverForMorningBrief.length).toBeGreaterThan(0);

    expect(report.weeklyRollup).not.toBeNull();
    expect(report.weeklyRollup?.completedBookings).toBe(3);
    expect(report.weeklyRollup?.cancelledOrNoShowBookings).toBe(1);
    expect(report.weeklyRollup?.bookingCompletionRatePct).toBe(75);
    expect(report.weeklyRollup?.paidRevenueCents).toBe(350_000);
  });

  it('classifies Gmail connector as incremental PULL_SYNC matching gmail-ingestion.service.syncInbox', () => {
    expect(CONNECTOR_SYNC_MODES.gmail.modes).toContain(ConnectorSyncMode.PULL_SYNC);
  });
});
