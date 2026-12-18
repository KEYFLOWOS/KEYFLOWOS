/**
 * Hexagonal Architecture Domain Ports (Dependency Inversion Principle).
 *
 * Breaks circular NestJS module cycles without sacrificing strong typing or
 * runtime DI: provider modules export `{ provide: *_PORT, useExisting: ConcreteService }`
 * globally, while consumer modules depend ONLY on these pure `core/ports/` tokens
 * and interfaces (zero cross-module imports).
 */

export const REPUTATION_PORT = Symbol.for('KEYFLOWOS.PORT.REPUTATION');
export interface ReputationPort {
  recalculate(businessId: string): Promise<unknown>;
}

export const CLIENT_MOMENTUM_PORT = Symbol.for('KEYFLOWOS.PORT.CLIENT_MOMENTUM');
export interface ClientMomentumPort {
  runDailySweep(businessId: string): Promise<{
    contactsProcessed: number;
    recommendationsGenerated: number;
  }>;
}

export const TEMPORAL_FLOW_PORT = Symbol.for('KEYFLOWOS.PORT.TEMPORAL_FLOW');
export interface TemporalFlowEmitInput {
  businessId: string;
  source: string;
  type: string;
  module: string;
  entityType?: string;
  entityId?: string;
  title: string;
  summary?: string;
  importance?: 'LOW' | 'NORMAL' | 'HIGH';
  reminderAt?: Date;
  genomeImpactPotential?: boolean;
  payload?: Record<string, unknown>;
}
export interface TemporalFlowPort {
  emit(input: TemporalFlowEmitInput): Promise<unknown>;
}

export const ANALYTICS_ENGINE_PORT = Symbol.for('KEYFLOWOS.PORT.ANALYTICS_ENGINE');
export interface AnalyticsEnginePort {
  getOverview(businessId: string, days?: number): Promise<unknown>;
  getAvailableMetrics(businessId: string): Promise<Array<{ key: string; label: string; type: string }> | string[]>;
  getTrends(businessId: string, metric: string, days?: number): Promise<unknown>;
  getSnapshots?(businessId: string, type: string, days?: number): Promise<unknown>;
}

export const BUSINESS_COMMAND_CENTER_PORT = Symbol.for('KEYFLOWOS.PORT.BUSINESS_COMMAND_CENTER');
export interface BusinessCommandCenterPort {
  snapshot(businessId: string, reader?: { id?: string; role?: string } | null): Promise<unknown>;
}
