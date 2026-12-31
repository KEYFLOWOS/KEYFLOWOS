import { describe, it, expect, vi } from 'vitest';
import { TemporalOverviewService } from './temporal-overview.service';
import { TemporalController } from './temporal.controller';

function makeMockPrisma(overrides?: {
  bookingCounts?: number[];
  taskCounts?: number[];
  eventCount?: number;
  projectCount?: number;
  staffCount?: number;
  weekBookings?: Array<{ startTime: Date | null; endTime: Date | null }>;
}) {
  const bookingCounts = [...(overrides?.bookingCounts ?? [2, 3, 5])];
  const taskCounts = [...(overrides?.taskCounts ?? [4, 1, 2])];

  return {
    client: {
      booking: {
        count: vi.fn().mockImplementation(async () => bookingCounts.shift() ?? 0),
        findMany: vi.fn().mockResolvedValue(overrides?.weekBookings ?? []),
      },
      projectTask: {
        count: vi.fn().mockImplementation(async () => taskCounts.shift() ?? 0),
      },
      calendarEvent: {
        count: vi.fn().mockResolvedValue(overrides?.eventCount ?? 3),
      },
      project: {
        count: vi.fn().mockResolvedValue(overrides?.projectCount ?? 6),
      },
      staffMember: {
        count: vi.fn().mockResolvedValue(overrides?.staffCount ?? 2),
      },
    },
  };
}

describe('W03 TemporalOverviewService & TemporalController', () => {
  it('scopes every Prisma query to businessId and computes capacity utilization accurately', async () => {
    const t0 = new Date('2026-12-24T09:00:00.000Z');
    const t1 = new Date('2026-12-24T13:00:00.000Z'); // 4h
    const t2 = new Date('2026-12-25T10:00:00.000Z');
    const t3 = new Date('2026-12-25T16:00:00.000Z'); // 6h

    const prisma = makeMockPrisma({
      bookingCounts: [2, 3, 5],
      taskCounts: [4, 1, 2],
      eventCount: 3,
      projectCount: 6,
      staffCount: 1, // 40h/week capacity -> 10h scheduled = 25%
      weekBookings: [
        { startTime: t0, endTime: t1 },
        { startTime: t2, endTime: t3 },
        { startTime: null, endTime: t3 }, // malformed row safely ignored
      ],
    });

    const service = new TemporalOverviewService(prisma as never);
    const result = await service.getOverview('biz_temporal_1');

    expect(result).toEqual({
      today: { bookings: 2, tasksDue: 4, tasksOverdue: 1, events: 3 },
      upcoming: { pendingBookings: 3, confirmedBookings: 5, activeProjects: 6, blockedTasks: 2 },
      capacity: {
        staffCount: 1,
        totalScheduledHours: 10,
        utilizationPct: 25,
        overloadedDays: 0,
        underutilizedDays: 0,
      },
    });

    // Verify strict tenant scoping on every query
    for (const call of prisma.client.booking.count.mock.calls) {
      expect(call[0].where.businessId).toBe('biz_temporal_1');
    }
    for (const call of prisma.client.projectTask.count.mock.calls) {
      expect(call[0].where.businessId).toBe('biz_temporal_1');
    }
    expect(prisma.client.calendarEvent.count).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ businessId: 'biz_temporal_1' }) }),
    );
    expect(prisma.client.project.count).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ businessId: 'biz_temporal_1' }) }),
    );
    expect(prisma.client.staffMember.count).toHaveBeenCalledWith({
      where: { businessId: 'biz_temporal_1' },
    });
  });

  it('returns 0% utilization when staffCount is 0 and clamps overload at 100%', async () => {
    const t0 = new Date('2026-12-24T00:00:00.000Z');
    const t1 = new Date('2026-12-26T12:00:00.000Z'); // 60h

    const zeroStaff = new TemporalOverviewService(
      makeMockPrisma({ staffCount: 0, weekBookings: [{ startTime: t0, endTime: t1 }] }) as never,
    );
    const r0 = await zeroStaff.getOverview('biz_zero');
    expect(r0.capacity.utilizationPct).toBe(0);
    expect(r0.capacity.totalScheduledHours).toBe(60);

    const overloaded = new TemporalOverviewService(
      makeMockPrisma({ staffCount: 1, weekBookings: [{ startTime: t0, endTime: t1 }] }) as never,
    );
    const r1 = await overloaded.getOverview('biz_over');
    expect(r1.capacity.utilizationPct).toBe(100);
  });

  it('delegates TemporalController.getOverview directly to TemporalOverviewService', async () => {
    const mockService = { getOverview: vi.fn().mockResolvedValue({ ok: true }) };
    const controller = new TemporalController(mockService as never);
    const out = await controller.getOverview('biz_ctrl');
    expect(mockService.getOverview).toHaveBeenCalledWith('biz_ctrl');
    expect(out).toEqual({ ok: true });
  });
});
