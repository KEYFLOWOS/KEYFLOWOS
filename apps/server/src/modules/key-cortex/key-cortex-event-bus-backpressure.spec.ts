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
