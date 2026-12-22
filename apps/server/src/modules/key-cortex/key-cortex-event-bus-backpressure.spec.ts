import { describe, it, expect, vi } from 'vitest';
import { KeyCortexEventBusService } from './key-cortex-event-bus.service';

describe('LC-D56 Wave 2C (CORTEX-BUS-BACKPRESSURE): bounded event-bus persistence pool & priority shedding', () => {
  it('bounds concurrent in-flight DB persists and sheds low-importance bursts while preserving critical events', async () => {
    const resolvers: Array<() => void> = [];
    let maxConcurrent = 0;
    let currentConcurrent = 0;
    const writtenEventTypes: string[] = [];

    const prisma = {
      client: {
        contact: { findMany: vi.fn(async () => []) },
        businessEvent: {
          create: vi.fn(async (arg: { data?: { eventType?: string } }) => {
            currentConcurrent++;
            if (currentConcurrent > maxConcurrent) maxConcurrent = currentConcurrent;
            await new Promise<void>((resolve) => {
              resolvers.push(() => {
                writtenEventTypes.push(arg?.data?.eventType ?? 'unknown');
                currentConcurrent--;
                resolve();
              });
            });
            return { id: 'evt_1' };
          }),
        },
      },
    };

    const bus = new KeyCortexEventBusService(prisma as never);
    bus.configureBackpressure({ maxInFlightPersists: 2, maxQueuedPersists: 2 });

    // Publish 4 low-importance events (each schedules 2 persist tasks: audit + cognitive).
    // With maxInFlight=2 & maxQueued=2, low-importance tasks beyond capacity must shed cleanly.
    for (let i = 0; i < 4; i++) {
      await bus.publish({
        source: 'test_organ',
        type: `low.burst.${i}`,
        businessId: 'biz_bp_1',
        payload: { i },
        metadata: { importance: 'low' },
      });
    }

    const saturatedStats = bus.getBackpressureStats();
    expect(saturatedStats.inFlightPersists).toBeLessThanOrEqual(2);
    expect(saturatedStats.queuedPersists).toBeLessThanOrEqual(2);
    expect(saturatedStats.droppedPersists).toBeGreaterThan(0);

    // Publish a critical event while saturated — it must preempt a queued low-importance task.
    await bus.publish({
      source: 'test_organ',
      type: 'critical.payment.alert',
      businessId: 'biz_bp_1',
      payload: { amount: 999 },
      metadata: { importance: 'critical' },
    });

    // Drain all pending promises until queue & inFlight reach 0.
    for (let spin = 0; spin < 20; spin++) {
      const batch = resolvers.splice(0, resolvers.length);
      for (const r of batch) r();
      await new Promise((r) => setTimeout(r, 5));
      const s = bus.getBackpressureStats();
      if (s.inFlightPersists === 0 && s.queuedPersists === 0) break;
    }

    expect(maxConcurrent).toBeLessThanOrEqual(2);
    expect(writtenEventTypes).toContain('critical.payment.alert');
    expect(bus.getBackpressureStats().inFlightPersists).toBe(0);
    expect(bus.getBackpressureStats().queuedPersists).toBe(0);
  });
});

describe('RR-CORTEX-BUS-BACKPRESSURE: bounded K=8 FIFO ledger writer with zero drops and throttled bus.saturated warning', () => {
  it('bounds 200 published events (400 ledger writes) to <= 8 concurrent writes, drops none, keeps per-business FIFO order, and leaves subscriber semantics unchanged', async () => {
    const resolvers: Array<() => void> = [];
    let currentInFlight = 0;
    let maxInFlight = 0;
    const auditOrderByBiz: Record<string, number[]> = { biz_1: [], biz_2: [] };
    const cognitiveOrderByBiz: Record<string, number[]> = { biz_1: [], biz_2: [] };
    let totalWrites = 0;

    const prisma = {
      client: {
        contact: { findMany: vi.fn(async () => []) },
        businessEvent: {
          create: vi.fn(async (arg: { data?: { businessId?: string; after?: { seq?: number } } }) => {
            currentInFlight++;
            if (currentInFlight > maxInFlight) maxInFlight = currentInFlight;
            const biz = arg?.data?.businessId ?? 'unknown';
            const seq = arg?.data?.after?.seq;
            if (typeof seq === 'number' && auditOrderByBiz[biz]) {
              auditOrderByBiz[biz].push(seq);
            }
            await new Promise<void>((resolve) => {
              resolvers.push(() => {
                totalWrites++;
                currentInFlight--;
                resolve();
              });
            });
            return { id: `evt_${seq}` };
          }),
        },
      },
    };

    const cognitive = {
      emit: vi.fn(async (arg: { businessId: string; payload: { seq?: number } }) => {
        currentInFlight++;
        if (currentInFlight > maxInFlight) maxInFlight = currentInFlight;
        if (typeof arg.payload?.seq === 'number' && cognitiveOrderByBiz[arg.businessId]) {
          cognitiveOrderByBiz[arg.businessId].push(arg.payload.seq);
        }
        await new Promise<void>((resolve) => {
          resolvers.push(() => {
            totalWrites++;
            currentInFlight--;
            resolve();
          });
        });
      }),
    };

    const bus = new KeyCortexEventBusService(prisma as never, cognitive as never);
    const typedSub = vi.fn();
    const wildSub = vi.fn();
    bus.subscribe('contact.created', typedSub);
    bus.subscribeAll(wildSub);

    const expectedBiz1: number[] = [];
    const expectedBiz2: number[] = [];
    for (let i = 0; i < 200; i++) {
      const biz = i % 2 === 0 ? 'biz_1' : 'biz_2';
      if (biz === 'biz_1') expectedBiz1.push(i);
      else expectedBiz2.push(i);
      await bus.publish({
        source: 'crm',
        type: 'contact.created',
        businessId: biz,
        payload: { seq: i },
      });
    }

    // Negative control: subscriber semantics unchanged (called synchronously for every publish).
    expect(typedSub).toHaveBeenCalledTimes(200);
    expect(wildSub).toHaveBeenCalledTimes(200);

    // Bounded in-flight persists <= 8 (anti-vacuous: actively fills the 8 slots) with 0 drops.
    expect(maxInFlight).toBeLessThanOrEqual(8);
    expect(maxInFlight).toBeGreaterThan(0);
    expect(bus.getBackpressureStats().droppedPersists).toBe(0);

    // Drain all queued tasks in FIFO order.
    for (let spin = 0; spin < 200; spin++) {
      const batch = resolvers.splice(0, resolvers.length);
      for (const r of batch) r();
      await new Promise((r) => setTimeout(r, 2));
      const s = bus.getBackpressureStats();
      if (s.inFlightPersists === 0 && s.queuedPersists === 0) break;
    }

    expect(maxInFlight).toBeLessThanOrEqual(8);
    expect(totalWrites).toBe(400);
    expect(bus.getBackpressureStats().droppedPersists).toBe(0);
    expect(bus.getBackpressureStats().inFlightPersists).toBe(0);
    expect(bus.getBackpressureStats().queuedPersists).toBe(0);
    expect(auditOrderByBiz.biz_1).toEqual(expectedBiz1);
    expect(auditOrderByBiz.biz_2).toEqual(expectedBiz2);
    expect(cognitiveOrderByBiz.biz_1).toEqual(expectedBiz1);
    expect(cognitiveOrderByBiz.biz_2).toEqual(expectedBiz2);
  });

  it('logs one bus.saturated warning per business per minute when queue passes the default 1000 high-water mark, without dropping tasks', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-19T16:00:00.000Z'));
    try {
      const resolvers: Array<() => void> = [];
      const prisma = {
        client: {
          contact: { findMany: vi.fn(async () => []) },
          businessEvent: {
            create: vi.fn(
              () =>
                new Promise<{ id: string }>((resolve) => {
                  resolvers.push(() => resolve({ id: 'evt' }));
                }),
            ),
          },
        },
      };
      const cognitive = {
        emit: vi.fn(
          () =>
            new Promise<void>((resolve) => {
              resolvers.push(() => resolve());
            }),
        ),
      };

      const bus = new KeyCortexEventBusService(prisma as never, cognitive as never);
      const warnSpy = vi.spyOn((bus as unknown as { logger: { warn: (msg: string) => void } }).logger, 'warn');

      // 510 events * 2 writes = 1020 tasks -> 8 in-flight + 1012 queued (crosses default highWaterMark 1000).
      for (let i = 0; i < 510; i++) {
        await bus.publish({
          source: 'crm',
          type: 'contact.created',
          businessId: 'biz_hot',
          payload: { i },
        });
      }

      // Second business publishing while saturated gets its own single per-minute warning.
      for (let i = 0; i < 5; i++) {
        await bus.publish({
          source: 'crm',
          type: 'contact.created',
          businessId: 'biz_other',
          payload: { i },
        });
      }

      const saturatedWarnings = warnSpy.mock.calls
        .map((c) => String(c[0]))
        .filter((msg) => msg.includes('bus.saturated'));

      expect(saturatedWarnings.filter((m) => m.includes('businessId=biz_hot'))).toHaveLength(1);
      expect(saturatedWarnings.filter((m) => m.includes('businessId=biz_other'))).toHaveLength(1);
      expect(saturatedWarnings[0]).toContain('queueDepth=');
      expect(bus.getBackpressureStats().saturated).toBe(true);
      expect(bus.getBackpressureStats().droppedPersists).toBe(0);

      // Still within the same minute -> no duplicate warning for biz_hot.
      vi.advanceTimersByTime(30_000);
      await bus.publish({
        source: 'crm',
        type: 'contact.created',
        businessId: 'biz_hot',
        payload: { i: 511 },
      });
      expect(
        warnSpy.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('bus.saturated') && m.includes('businessId=biz_hot')),
      ).toHaveLength(1);

      // After 1 minute -> emits one more bus.saturated warning for biz_hot.
      vi.advanceTimersByTime(30_000);
      await bus.publish({
        source: 'crm',
        type: 'contact.created',
        businessId: 'biz_hot',
        payload: { i: 512 },
      });
      expect(
        warnSpy.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('bus.saturated') && m.includes('businessId=biz_hot')),
      ).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
