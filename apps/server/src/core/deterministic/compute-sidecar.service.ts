import {
  BadRequestException,
  GatewayTimeoutException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { CircuitOpenError } from '@keyflow/shared';
import {
  ComputeSidecarClient,
  type ComputeEventCashflowRequest,
  type ComputeEventCashflowResponse,
  type ComputeQueueSimRequest,
  type ComputeQueueSimResponse,
  type ComputeRosterResponse,
  type ComputeRosterShift,
  type ComputeRosterWorker,
  type ComputeVrptwRequest,
  type ComputeVrptwResponse,
} from './compute-sidecar.client';

/**
 * NestJS DI wrapper around `ComputeSidecarClient` for live deterministic OR-Tools
 * CP-SAT/VRPTW, SimPy discrete-event queue simulation, and exact CPM event-cashflow
 * planning. Translates sidecar transport/timeout/circuit-breaker failures into safe
 * HTTP exceptions without leaking internal URLs or secrets.
 */
@Injectable()
export class ComputeSidecarService {
  private readonly logger = new Logger(ComputeSidecarService.name);
  private readonly client: ComputeSidecarClient;

  constructor(client?: ComputeSidecarClient) {
    this.client = client ?? new ComputeSidecarClient();
  }

  async optimizeRoster(
    businessId: string,
    payload: {
      readonly workers: readonly ComputeRosterWorker[];
      readonly shifts: readonly ComputeRosterShift[];
      readonly max_seconds?: number;
    },
  ): Promise<ComputeRosterResponse> {
    this.assertBusinessId(businessId);
    return this.runGuarded('optimizeRoster', () => this.client.optimizeRoster(payload));
  }

  async optimizeVrptw(
    businessId: string,
    payload: ComputeVrptwRequest,
  ): Promise<ComputeVrptwResponse> {
    this.assertBusinessId(businessId);
    return this.runGuarded('optimizeVrptw', () => this.client.optimizeVrptw(payload));
  }

  async simulateQueue(
    businessId: string,
    payload: ComputeQueueSimRequest,
  ): Promise<ComputeQueueSimResponse> {
    this.assertBusinessId(businessId);
    return this.runGuarded('simulateQueue', () => this.client.simulateQueue(payload));
  }

  async planEventCashflow(
    businessId: string,
    payload: ComputeEventCashflowRequest,
  ): Promise<ComputeEventCashflowResponse> {
    this.assertBusinessId(businessId);
    return this.runGuarded('planEventCashflow', () => this.client.planEventCashflow(payload));
  }

  private assertBusinessId(businessId: string): void {
    if (!businessId || !businessId.trim()) {
      throw new BadRequestException('businessId is required for deterministic compute execution');
    }
  }

  private async runGuarded<T>(op: string, fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof CircuitOpenError) {
        this.logger.warn(`[${op}] compute sidecar circuit open`);
        throw new ServiceUnavailableException('Deterministic compute engine temporarily unavailable');
      }
      const msg = err instanceof Error ? err.message : String(err);
      if (/HTTP 400|HTTP 422/.test(msg)) {
        throw new BadRequestException('Invalid deterministic optimization input parameters');
      }
      if (/HTTP 504|TimeoutError|aborted due to timeout/i.test(msg)) {
        this.logger.warn(`[${op}] compute sidecar timed out`);
        throw new GatewayTimeoutException('Deterministic compute optimization timed out');
      }
      this.logger.error(`[${op}] compute sidecar call failed: ${msg}`);
      throw new ServiceUnavailableException('Deterministic compute engine request failed');
    }
  }
}
