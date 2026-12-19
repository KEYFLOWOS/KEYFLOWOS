import { describe, expect, it } from 'vitest';
import { CircuitOpenError } from '@keyflow/shared';
import { ComputeSidecarClient } from './compute-sidecar.client';

describe('Computational Capability Atlas — Phase D Compute Sidecar Client (CCA-009 & CCA-010)', () => {
  it('propagates OPTIMAL/INFEASIBLE roster verdicts and validates INV-DES-01 conservation on queue responses', async () => {
    const client = new ComputeSidecarClient({
      baseUrl: 'http://compute-engine:8090',
      fetcher: async (url) => {
        if (url.endsWith('/v1/optimize/roster')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              status: 'INFEASIBLE',
              backend: 'ortools_cpsat',
              assignments: [],
              total_cost: 0,
              reason: 'Insufficient qualified workers',
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            backend: 'simpy',
            arrivals: 40,
            served: 32,
            abandoned: 5,
            in_queue: 3,
            avg_wait_minutes: 8.4,
            max_wait_minutes: 24.1,
            server_utilization: 0.78,
            abandonment_rate: 0.125,
            bottleneck_detected: true,
          }),
        };
      },
    });

    const roster = await client.optimizeRoster({ workers: [], shifts: [] });
    expect(roster.status).toBe('INFEASIBLE');
    expect(roster.assignments).toEqual([]);

    const sim = await client.simulateQueue({
      horizon_minutes: 480,
      servers: 2,
      arrival_rate_per_hour: 5,
      mean_service_minutes: 15,
    });
    expect(sim.arrivals).toBe(sim.served + sim.abandoned + sim.in_queue);
  });

  it('rejects conservation-violating sidecar responses and trips E09 circuit breaker on consecutive 503s (negative controls)', async () => {
    const badConservation = new ComputeSidecarClient({
      fetcher: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          backend: 'corrupted',
          arrivals: 100,
          served: 10,
          abandoned: 10,
          in_queue: 10, // violates 100 != 30
          avg_wait_minutes: 0,
          max_wait_minutes: 0,
          server_utilization: 0,
          abandonment_rate: 0,
          bottleneck_detected: false,
        }),
      }),
    });

    await expect(
      badConservation.simulateQueue({
        horizon_minutes: 60,
        servers: 1,
        arrival_rate_per_hour: 5,
        mean_service_minutes: 10,
      }),
    ).rejects.toThrow(/INV-DES-01/);

    let calls = 0;
    const failing = new ComputeSidecarClient({
      failureThreshold: 2,
      cooldownMs: 30_000,
      fetcher: async () => {
        calls += 1;
        return { ok: false, status: 503, json: async () => ({}) };
      },
    });

    await expect(failing.optimizeRoster({ workers: [], shifts: [] })).rejects.toThrow(/HTTP 503/);
    await expect(failing.optimizeRoster({ workers: [], shifts: [] })).rejects.toThrow(/HTTP 503/);
    await expect(failing.optimizeRoster({ workers: [], shifts: [] })).rejects.toThrow(
      CircuitOpenError,
    );
    expect(calls).toBe(2);
  });

  it('sends X-Internal-Secret, attaches AbortSignal timeout, and calls /v1/optimize/vrptw', async () => {
    let seenHeaders: Record<string, string> = {};
    let hasSignal = false;
    const client = new ComputeSidecarClient({
      baseUrl: 'http://compute-engine:8090',
      internalSecret: 'shared-internal-token',
      timeoutMs: 3000,
      fetcher: async (url, init) => {
        seenHeaders = init.headers;
        hasSignal = Boolean(init.signal);
        expect(url).toBe('http://compute-engine:8090/v1/optimize/vrptw');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: 'OPTIMAL',
            backend: 'exact_vrptw_bnb',
            routes: [['B', 'A']],
            total_travel_minutes: 20,
          }),
        };
      },
    });

    const vrp = await client.optimizeVrptw({
      stops: [
        { id: 'A', demand: 1, window_start: 0, window_end: 60 },
        { id: 'B', demand: 1, window_start: 0, window_end: 100 },
      ],
      travel_matrix: [
        [0, 40, 5],
        [10, 0, 40],
        [5, 5, 0],
      ],
      vehicle_count: 1,
      vehicle_capacity: 5,
    });
    expect(vrp.status).toBe('OPTIMAL');
    expect(vrp.routes).toEqual([['B', 'A']]);
    expect(seenHeaders['x-internal-secret']).toBe('shared-internal-token');
    expect(hasSignal).toBe(true);
  });
});
