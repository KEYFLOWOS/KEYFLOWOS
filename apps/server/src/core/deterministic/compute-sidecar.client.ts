import { CircuitBreaker } from '@keyflow/shared';

export interface ComputeRosterWorker {
  readonly id: string;
  readonly skills: readonly string[];
  readonly max_shifts: number;
  readonly unavailable_shifts?: readonly string[];
  readonly hourly_cost?: number;
}

export interface ComputeRosterShift {
  readonly id: string;
  readonly required_skill: string;
  readonly required_count?: number;
  readonly slot_group?: string;
}

export interface ComputeRosterResponse {
  readonly status: 'OPTIMAL' | 'FEASIBLE' | 'INFEASIBLE' | 'TIMEOUT';
  readonly backend: string;
  readonly assignments: ReadonlyArray<{ readonly shiftId: string; readonly workerId: string }>;
  readonly total_cost: number;
  readonly reason?: string;
}

export interface ComputeVrptwStop {
  readonly id: string;
  readonly demand: number;
  readonly window_start: number;
  readonly window_end: number;
  readonly service_minutes?: number;
}

export interface ComputeVrptwRequest {
  readonly stops: readonly ComputeVrptwStop[];
  readonly travel_matrix: ReadonlyArray<readonly number[]>;
  readonly vehicle_count: number;
  readonly vehicle_capacity: number;
  readonly max_seconds?: number;
}

export interface ComputeVrptwResponse {
  readonly status: 'OPTIMAL' | 'FEASIBLE' | 'INFEASIBLE' | 'TIMEOUT';
  readonly backend: string;
  readonly routes: ReadonlyArray<readonly string[]>;
  readonly total_travel_minutes: number;
  readonly reason?: string;
}

export interface ComputeQueueSimRequest {
  readonly horizon_minutes: number;
  readonly servers: number;
  readonly arrival_rate_per_hour: number;
  readonly mean_service_minutes: number;
  readonly max_wait_patience_minutes?: number;
  readonly seed?: number;
  readonly replications?: number;
}

export interface ComputeQueueSimResponse {
  readonly backend: string;
  readonly arrivals: number;
  readonly served: number;
  readonly abandoned: number;
  readonly in_queue: number;
  readonly avg_wait_minutes: number;
  readonly max_wait_minutes: number;
  readonly server_utilization: number;
  readonly abandonment_rate: number;
  readonly bottleneck_detected: boolean;
  readonly replications?: number;
  readonly avg_wait_ci95_half_width?: number;
  readonly abandonment_rate_ci95_half_width?: number;
}

export interface ComputeCashflowEntry {
  readonly day: number;
  readonly amount_cents: number;
  readonly label?: string;
}

export interface ComputeEventVendorQuote {
  readonly vendor_id: string;
  readonly vendor_name: string;
  readonly quote_cents: number;
  readonly deposit_bps?: number;
  readonly deposit_day?: number;
  readonly balance_day?: number;
  readonly vat_applicable?: boolean;
  readonly reliability_score?: number;
  readonly contact_phone?: string;
}

export interface ComputeEventComponent {
  readonly id: string;
  readonly name: string;
  readonly required?: boolean;
  readonly duration_days: number;
  readonly quotes: readonly ComputeEventVendorQuote[];
  readonly depends_on?: readonly string[];
  readonly value_score?: number;
}

export interface ComputeEventCashflowRequest {
  readonly horizon_days?: number;
  readonly opening_cash_cents: number;
  readonly safety_reserve_cents?: number;
  readonly scheduled_inflows?: readonly ComputeCashflowEntry[];
  readonly scheduled_outflows?: readonly ComputeCashflowEntry[];
  readonly components: readonly ComputeEventComponent[];
  readonly vat_rate_bps?: number;
  readonly contingency_bps?: number;
  readonly explicit_budget_cap_cents?: number | null;
}

export interface ComputeSelectedVendorPlan {
  readonly component_id: string;
  readonly component_name: string;
  readonly required: boolean;
  readonly vendor_id: string;
  readonly vendor_name: string;
  readonly contact_phone: string;
  readonly net_cents: number;
  readonly vat_cents: number;
  readonly gross_cents: number;
  readonly deposit_cents: number;
  readonly deposit_day: number;
  readonly balance_cents: number;
  readonly balance_day: number;
  readonly reliability_score: number;
  readonly earliest_start_day: number;
  readonly earliest_finish_day: number;
  readonly latest_start_day: number;
  readonly latest_finish_day: number;
  readonly slack_days: number;
  readonly is_critical_path: boolean;
}

export interface ComputeDailyCashPoint {
  readonly day: number;
  readonly baseline_cash_cents: number;
  readonly event_outflow_cents: number;
  readonly post_event_cash_cents: number;
}

export interface ComputeEventCashflowResponse {
  readonly status: 'OPTIMAL' | 'FEASIBLE' | 'OVER_BUDGET';
  readonly engine: string;
  readonly llm_calls: number;
  readonly baseline_min_cash_cents: number;
  readonly baseline_closing_cash_cents: number;
  readonly max_affordable_budget_cents: number;
  readonly subtotal_net_cents: number;
  readonly total_vat_input_credit_cents: number;
  readonly total_gross_cents: number;
  readonly contingency_reserve_cents: number;
  readonly total_committed_cents: number;
  readonly post_event_min_cash_cents: number;
  readonly post_event_min_cash_day: number;
  readonly post_event_closing_cash_cents: number;
  readonly shortfall_cents: number;
  readonly project_duration_days: number;
  readonly critical_path: readonly string[];
  readonly selected_components: readonly ComputeSelectedVendorPlan[];
  readonly dropped_optional_components: readonly string[];
  readonly call_plan: readonly ComputeSelectedVendorPlan[];
  readonly daily_cashflow: readonly ComputeDailyCashPoint[];
  readonly conservation_verified: boolean;
}

export type ComputeFetchFn = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/**
 * Typed NestJS client for the stateless internal Python Compute Sidecar (`apps/compute-engine`),
 * wrapped in Engine E09 CircuitBreaker with per-request timeouts and X-Internal-Secret auth.
 */
export class ComputeSidecarClient {
  private readonly baseUrl: string;
  private readonly internalSecret: string;
  private readonly timeoutMs: number;
  private readonly fetcher: ComputeFetchFn;
  readonly breaker: CircuitBreaker;

  constructor(options?: {
    readonly baseUrl?: string;
    readonly internalSecret?: string;
    readonly timeoutMs?: number;
    readonly fetcher?: ComputeFetchFn;
    readonly failureThreshold?: number;
    readonly cooldownMs?: number;
    readonly clock?: () => number;
  }) {
    this.baseUrl = (options?.baseUrl ?? process.env.COMPUTE_ENGINE_URL ?? 'http://127.0.0.1:8090').replace(
      /\/+$/,
      '',
    );
    this.internalSecret = (options?.internalSecret ?? process.env.COMPUTE_ENGINE_SECRET ?? '').trim();
    this.timeoutMs = Math.max(500, options?.timeoutMs ?? 10_000);
    this.fetcher =
      options?.fetcher ??
      (async (url, init) => {
        const res = await fetch(url, init);
        return { ok: res.ok, status: res.status, json: () => res.json() };
      });
    this.breaker = new CircuitBreaker({
      name: 'compute_engine_sidecar',
      failureThreshold: options?.failureThreshold ?? 3,
      cooldownMs: options?.cooldownMs ?? 15_000,
      halfOpenSuccessThreshold: 1,
      clock: options?.clock,
    });
  }

  async optimizeRoster(payload: {
    readonly workers: readonly ComputeRosterWorker[];
    readonly shifts: readonly ComputeRosterShift[];
    readonly max_seconds?: number;
  }): Promise<ComputeRosterResponse> {
    return this.postJson<ComputeRosterResponse>('/v1/optimize/roster', payload);
  }

  async optimizeVrptw(payload: ComputeVrptwRequest): Promise<ComputeVrptwResponse> {
    return this.postJson<ComputeVrptwResponse>('/v1/optimize/vrptw', payload);
  }

  async simulateQueue(payload: ComputeQueueSimRequest): Promise<ComputeQueueSimResponse> {
    const res = await this.postJson<ComputeQueueSimResponse>('/v1/simulate/queue', payload);
    // INV-DES-01 runtime assertion on sidecar response
    if (res.arrivals !== res.served + res.abandoned + res.in_queue) {
      throw new Error(
        `INV-DES-01 violation from compute sidecar: arrivals=${res.arrivals} != served+abandoned+in_queue`,
      );
    }
    return res;
  }

  async planEventCashflow(
    payload: ComputeEventCashflowRequest,
  ): Promise<ComputeEventCashflowResponse> {
    const res = await this.postJson<ComputeEventCashflowResponse>(
      '/v1/plan/event-cashflow',
      payload,
    );
    // INV-EVENT-01: zero-LLM deterministic guarantee + double-entry conservation
    if (res.conservation_verified !== true || res.llm_calls !== 0) {
      throw new Error(
        `INV-EVENT-01 violation from compute sidecar: conservation_verified=${String(res.conservation_verified)}, llm_calls=${String(res.llm_calls)}`,
      );
    }
    // INV-EVENT-02: feasible/optimal plans MUST never breach safety_reserve_cents
    const safetyReserve = payload.safety_reserve_cents ?? 0;
    if (
      (res.status === 'OPTIMAL' || res.status === 'FEASIBLE') &&
      res.post_event_min_cash_cents - res.contingency_reserve_cents < safetyReserve
    ) {
      throw new Error(
        `INV-EVENT-02 violation from compute sidecar: post_event_min_cash_cents(${res.post_event_min_cash_cents}) - contingency(${res.contingency_reserve_cents}) < safety_reserve(${safetyReserve})`,
      );
    }
    return res;
  }

  private async postJson<T>(endpoint: string, body: unknown): Promise<T> {
    return this.breaker.execute(async () => {
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (this.internalSecret) {
        headers['x-internal-secret'] = this.internalSecret;
      }
      const res = await this.fetcher(`${this.baseUrl}${endpoint}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!res.ok) {
        throw new Error(`Compute sidecar ${endpoint} failed with HTTP ${res.status}`);
      }
      return (await res.json()) as T;
    });
  }
}
