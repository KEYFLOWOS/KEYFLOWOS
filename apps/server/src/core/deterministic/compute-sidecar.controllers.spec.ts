import 'reflect-metadata';
import { describe, it, expect } from 'vitest';
import {
  BadRequestException,
  GatewayTimeoutException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ComputeSidecarClient, type ComputeFetchFn } from './compute-sidecar.client';
import { ComputeSidecarService } from './compute-sidecar.service';
import { BookingsComputeController } from '../../modules/bookings/bookings-compute.controller';
import { FinanceComputeController } from '../../modules/finance/finance-compute.controller';
import {
  OptimizeRosterDto,
  OptimizeVrptwDto,
  SimulateQueueDto,
} from '../../modules/bookings/dto/bookings-compute.dto';
import { PlanEventCashflowDto } from '../../modules/finance/dto/finance-compute.dto';

describe('Wave 7C — Live NestJS ComputeSidecarService & Bookings/Finance Compute Controllers', () => {
  it('routes roster, VRPTW, queue simulation (with 95% CI), and event-cashflow through ComputeSidecarService', async () => {
    const called: string[] = [];
    const fetcher: ComputeFetchFn = async (url, init) => {
      called.push(url);
      expect(init.headers['x-internal-secret']).toBe('live-secret');
      if (url.endsWith('/v1/optimize/roster')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: 'OPTIMAL',
            backend: 'ortools_cpsat',
            assignments: [{ shiftId: 's1', workerId: 'w1' }],
            total_cost: 60,
          }),
        };
      }
      if (url.endsWith('/v1/optimize/vrptw')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: 'OPTIMAL',
            backend: 'exact_vrptw_bnb',
            routes: [['stop_1']],
            total_travel_minutes: 20,
          }),
        };
      }
      if (url.endsWith('/v1/simulate/queue')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            backend: 'simpy',
            arrivals: 100,
            served: 92,
            abandoned: 5,
            in_queue: 3,
            avg_wait_minutes: 4.5,
            max_wait_minutes: 18.0,
            server_utilization: 0.72,
            abandonment_rate: 0.05,
            bottleneck_detected: false,
            replications: 10,
            avg_wait_ci95_half_width: 0.62,
            abandonment_rate_ci95_half_width: 0.011,
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'OPTIMAL',
          engine: 'exact_cpm_cashflow_optimizer',
          llm_calls: 0,
          baseline_min_cash_cents: 500_000,
          baseline_closing_cash_cents: 600_000,
          max_affordable_budget_cents: 400_000,
          subtotal_net_cents: 100_000,
          total_vat_input_credit_cents: 12_500,
          total_gross_cents: 112_500,
          contingency_reserve_cents: 11_250,
          total_committed_cents: 123_750,
          post_event_min_cash_cents: 387_500,
          post_event_min_cash_day: 5,
          post_event_closing_cash_cents: 487_500,
          shortfall_cents: 0,
          project_duration_days: 10,
          critical_path: ['c1'],
          selected_components: [],
          dropped_optional_components: [],
          call_plan: [],
          daily_cashflow: [],
          conservation_verified: true,
        }),
      };
    };

    const client = new ComputeSidecarClient({
      baseUrl: 'http://compute-engine:8090',
      internalSecret: 'live-secret',
      fetcher,
    });
    const service = new ComputeSidecarService(client);
    const bookingsCtrl = new BookingsComputeController(service);
    const financeCtrl = new FinanceComputeController(service);

    const roster = await bookingsCtrl.optimizeRoster('biz_1', {
      workers: [{ id: 'w1', skills: ['ops'], max_shifts: 2 }],
      shifts: [{ id: 's1', required_skill: 'ops' }],
      max_seconds: 3,
    });
    expect(roster.status).toBe('OPTIMAL');

    const vrp = await bookingsCtrl.optimizeVrptw('biz_1', {
      stops: [{ id: 'stop_1', demand: 1, window_start: 0, window_end: 30 }],
      travel_matrix: [
        [0, 10],
        [10, 0],
      ],
      vehicle_count: 1,
      vehicle_capacity: 5,
    });
    expect(vrp.total_travel_minutes).toBe(20);

    const sim = await bookingsCtrl.simulateQueue('biz_1', {
      horizon_minutes: 240,
      servers: 2,
      arrival_rate_per_hour: 10,
      mean_service_minutes: 10,
      replications: 10,
    });
    expect(sim.replications).toBe(10);
    expect(sim.avg_wait_ci95_half_width).toBe(0.62);

    const plan = await financeCtrl.planEventCashflow('biz_1', {
      opening_cash_cents: 500_000,
      safety_reserve_cents: 100_000,
      components: [
        {
          id: 'c1',
          name: 'Venue',
          duration_days: 5,
          quotes: [{ vendor_id: 'v1', vendor_name: 'Hall', quote_cents: 100_000 }],
        },
      ],
    });
    expect(plan.conservation_verified).toBe(true);
    expect(called).toEqual([
      'http://compute-engine:8090/v1/optimize/roster',
      'http://compute-engine:8090/v1/optimize/vrptw',
      'http://compute-engine:8090/v1/simulate/queue',
      'http://compute-engine:8090/v1/plan/event-cashflow',
    ]);
  });

  it('maps HTTP 400, HTTP 504 timeout, and CircuitOpenError to clean NestJS HTTP exceptions', async () => {
    const svc400 = new ComputeSidecarService(
      new ComputeSidecarClient({
        baseUrl: 'http://compute-engine:8090',
        fetcher: async () => ({ ok: false, status: 400, json: async () => ({ detail: 'bad' }) }),
      }),
    );
    await expect(
      svc400.optimizeRoster('biz_1', { workers: [], shifts: [] }),
    ).rejects.toThrow(BadRequestException);

    const svc504 = new ComputeSidecarService(
      new ComputeSidecarClient({
        baseUrl: 'http://compute-engine:8090',
        fetcher: async () => ({ ok: false, status: 504, json: async () => ({ detail: 'timeout' }) }),
      }),
    );
    await expect(
      svc504.optimizeRoster('biz_1', { workers: [], shifts: [] }),
    ).rejects.toThrow(GatewayTimeoutException);

    const svcCircuit = new ComputeSidecarService(
      new ComputeSidecarClient({
        baseUrl: 'http://compute-engine:8090',
        failureThreshold: 1,
        fetcher: async () => ({ ok: false, status: 500, json: async () => ({}) }),
      }),
    );
    await expect(
      svcCircuit.optimizeRoster('biz_1', { workers: [], shifts: [] }),
    ).rejects.toThrow(ServiceUnavailableException);
    // Second call hits open circuit immediately -> 503
    await expect(
      svcCircuit.optimizeRoster('biz_1', { workers: [], shifts: [] }),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('strict class-validator DTOs reject out-of-range DoS inputs (zero BAN-006 bypass)', async () => {
    const badSim = plainToInstance(SimulateQueueDto, {
      horizon_minutes: 999_999,
      servers: 5_000,
      arrival_rate_per_hour: 10,
      mean_service_minutes: 5,
      replications: 999,
    });
    const simErrors = await validate(badSim);
    expect(simErrors.length).toBeGreaterThanOrEqual(3);

    const badRoster = plainToInstance(OptimizeRosterDto, {
      workers: [{ id: '', skills: 'not-array', max_shifts: -1 }],
      shifts: [],
      max_seconds: 999,
    });
    const rosterErrors = await validate(badRoster);
    expect(rosterErrors.length).toBeGreaterThanOrEqual(2);

    const badVrp = plainToInstance(OptimizeVrptwDto, {
      stops: [],
      travel_matrix: [],
      vehicle_count: 0,
      vehicle_capacity: 0,
    });
    expect((await validate(badVrp)).length).toBeGreaterThanOrEqual(2);

    const badPlan = plainToInstance(PlanEventCashflowDto, {
      opening_cash_cents: 1000,
      components: [],
    });
    expect((await validate(badPlan)).length).toBeGreaterThanOrEqual(1);
  });
});
