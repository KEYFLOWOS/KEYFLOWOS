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
