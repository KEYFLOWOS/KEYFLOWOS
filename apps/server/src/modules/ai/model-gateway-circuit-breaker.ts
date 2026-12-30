import { createHash } from 'crypto';
import type { Logger } from '@nestjs/common';
import {
  classifyProviderFailure,
  failureCountsTowardCircuit,
  failureIsRetryable,
  type ProviderFailureClass,
} from './provider-failure-class';
import {
  ALL_PROVIDERS,
  type AiPreferences,
  type AiProvider,
  type CircuitBreakerState,
  type ProviderHealth,
  type ProviderMetrics,
} from './model-gateway.types';
import { byokKeyForProvider } from './model-gateway-budget.helper';

/**
 * Encapsulated provider health, platform circuit breaker, and BYOK credential-scoped
 * circuit breaker collaborator extracted from `ModelGatewayService` (Wave 12).
 */
export class GatewayCircuitBreaker {
  static readonly FAILURE_THRESHOLD = 3;
  static readonly COOLDOWN_MS = 5 * 60 * 1000;
  static readonly MAX_BYOK_CIRCUITS = 10_000;

  readonly providerMetrics = new Map<AiProvider, ProviderMetrics>();
  readonly circuitBreakers = new Map<AiProvider, CircuitBreakerState>();
  readonly byokCircuitBreakers = new Map<string, CircuitBreakerState>();

  constructor(
    private readonly logger: Logger,
    private readonly resolveCanonicalProvider: (provider: AiProvider, context: string) => AiProvider,
  ) {
    for (const provider of ALL_PROVIDERS) {
      this.providerMetrics.set(provider, {
        totalCalls: 0,
        totalErrors: 0,
        latencies: [],
        lastErrorAt: null,
        lastFailureClass: null,
      });
      this.circuitBreakers.set(provider, {
        failures: 0,
        lastFailureAt: null,
        openUntil: null,
      });
    }
  }

  byokCircuitId(provider: AiProvider, preferences?: AiPreferences): string | null {
    const key = preferences ? byokKeyForProvider(provider, preferences) : undefined;
    return key ? `${provider}:${createHash('sha256').update(key).digest('hex')}` : null;
  }

  isCircuitOpen(provider: AiProvider, preferences?: AiPreferences): boolean {
    const canonical = this.resolveCanonicalProvider(provider, 'circuit');
    const byokId = this.byokCircuitId(canonical, preferences);
    const state = byokId ? this.byokCircuitBreakers.get(byokId) : this.circuitBreakers.get(canonical);
    if (!state) return false;

    if (state.openUntil && state.openUntil.getTime() > Date.now()) {
      return true;
    }

    if (state.openUntil && state.openUntil.getTime() <= Date.now()) {
      if (byokId) {
        this.byokCircuitBreakers.delete(byokId);
      } else {
        state.openUntil = null;
        state.failures = 0;
      }
    }

    return false;
  }

  recordSuccess(provider: AiProvider, latencyMs: number, preferences?: AiPreferences): void {
    const canonical = this.resolveCanonicalProvider(provider, 'metrics');
    const metrics = this.providerMetrics.get(canonical);
    if (metrics) {
      metrics.totalCalls++;
      metrics.latencies.push(latencyMs);
      if (metrics.latencies.length > 500) {
        metrics.latencies = metrics.latencies.slice(-250);
      }
    }

    const byokId = this.byokCircuitId(canonical, preferences);
    if (byokId) {
      this.byokCircuitBreakers.delete(byokId);
      return;
    }
    const circuit = this.circuitBreakers.get(canonical);
    if (circuit) {
      circuit.failures = 0;
      circuit.openUntil = null;
    }
  }

  recordContractViolation(provider: AiProvider, preferences?: AiPreferences): void {
    const canonical = this.resolveCanonicalProvider(provider, 'metrics');
    const metrics = this.providerMetrics.get(canonical);
    if (!metrics) return;
    metrics.totalErrors++;
    metrics.lastErrorAt = new Date();
    if (!this.byokCircuitId(provider, preferences)) {
      metrics.lastFailureClass = 'contract_violation';
    }
  }

  recordError(
    provider: AiProvider,
    preferences?: AiPreferences,
    failureClass: ProviderFailureClass = 'unknown',
  ): void {
    const canonical = this.resolveCanonicalProvider(provider, 'metrics');
    const metrics = this.providerMetrics.get(canonical);
    const byokId = this.byokCircuitId(canonical, preferences);
    if (metrics) {
      metrics.totalCalls++;
      metrics.totalErrors++;
      metrics.lastErrorAt = new Date();
      if (!byokId) metrics.lastFailureClass = failureClass;
    }

    if (!failureCountsTowardCircuit(failureClass)) return;

    let circuit: CircuitBreakerState | undefined;
    if (byokId) {
      circuit = this.byokCircuitBreakers.get(byokId);
      if (!circuit) {
        if (this.byokCircuitBreakers.size >= GatewayCircuitBreaker.MAX_BYOK_CIRCUITS) {
          const oldest = this.byokCircuitBreakers.keys().next().value;
          if (oldest !== undefined) this.byokCircuitBreakers.delete(oldest);
        }
        circuit = { failures: 0, lastFailureAt: null, openUntil: null };
        this.byokCircuitBreakers.set(byokId, circuit);
      }
    } else {
      circuit = this.circuitBreakers.get(canonical);
    }

    if (circuit) {
      circuit.failures++;
      circuit.lastFailureAt = new Date();

      if (circuit.failures >= GatewayCircuitBreaker.FAILURE_THRESHOLD) {
        circuit.openUntil = new Date(Date.now() + GatewayCircuitBreaker.COOLDOWN_MS);
        this.logger.warn(
          `Circuit breaker opened for ${canonical}${byokId ? " (a business's own key)" : ''} after ${failureClass} until ${circuit.openUntil.toISOString()}`,
        );
      }
    }
  }

  getProviderHealth(providerClients: Map<AiProvider, { configured: boolean }>): ProviderHealth[] {
    const results: ProviderHealth[] = [];

    for (const provider of ALL_PROVIDERS) {
      const config = providerClients.get(provider);
      const metrics = this.providerMetrics.get(provider)!;
      const circuitOpen = this.isCircuitOpen(provider);

      const recentLatencies = metrics.latencies.slice(-100);
      const avgLatency =
        recentLatencies.length > 0
          ? recentLatencies.reduce((a, b) => a + b, 0) / recentLatencies.length
          : 0;
      const errorRate = metrics.totalCalls > 0 ? metrics.totalErrors / metrics.totalCalls : 0;

      results.push({
        provider,
        available: !!config?.configured && !circuitOpen,
        configured: !!config?.configured,
        circuitOpen,
        avgLatencyMs: Math.round(avgLatency),
        errorRate: Math.round(errorRate * 10000) / 10000,
        lastErrorAt: metrics.lastErrorAt,
        totalCalls: metrics.totalCalls,
        totalErrors: metrics.totalErrors,
        lastFailureClass: metrics.lastFailureClass,
      });
    }

    return results;
  }

  isRetryable(error: unknown): boolean {
    return failureIsRetryable(classifyProviderFailure(error));
  }
}
