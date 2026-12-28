import { LangfuseService } from './langfuse.service';

export type GatewayTraceOutcome = 'ok' | 'error' | 'contract_violation';

export interface GatewayTraceMeta {
  traceId?: string;
  attemptIndex?: number;
  outcome?: GatewayTraceOutcome;
}

export interface GatewayTraceRequestContext {
  businessId: string;
  sessionId?: string | null;
  correlationId?: string | null;
  taskCategory: string;
  expectedContract?: string | null;
}

export interface GatewayTraceErrorParams {
  request: GatewayTraceRequestContext;
  provider: string;
  model: string;
  source: 'complete' | 'stream';
  fallbackUsed: boolean;
  latencyMs: number;
  errorCode: string;
  errorMessage?: string;
  traceId?: string;
  attemptIndex?: number;
  outcome?: GatewayTraceOutcome;
}

export interface GatewayTraceUsageParams {
  request: GatewayTraceRequestContext;
  provider: string;
  model: string;
  source: 'complete' | 'stream';
  fallbackUsed: boolean;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  totalCost: number;
  traceId?: string;
  attemptIndex?: number;
  outcome: GatewayTraceOutcome;
  outputStrategy?: string | null;
}

export function traceGatewayAttemptError(
  langfuse: LangfuseService | undefined,
  params: GatewayTraceErrorParams,
): void {
  langfuse?.traceLlmCall({
    businessId: params.request.businessId,
    sessionId: params.request.sessionId ?? null,
    correlationId: params.request.correlationId ?? null,
    traceId: params.traceId,
    attemptIndex: params.attemptIndex,
    outcome: params.outcome ?? 'error',
    provider: params.provider,
    model: params.model,
    taskCategory: params.request.taskCategory,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    totalCost: 0,
    latencyMs: params.latencyMs,
    fallbackUsed: params.fallbackUsed,
    contractType: params.request.expectedContract ?? null,
    source: params.source,
    errorCode: params.errorCode,
    ...(params.errorMessage !== undefined ? { errorMessage: params.errorMessage } : {}),
  });
}

export function traceGatewayAttemptUsage(
  langfuse: LangfuseService | undefined,
  params: GatewayTraceUsageParams,
): void {
  langfuse?.traceLlmCall({
    businessId: params.request.businessId,
    sessionId: params.request.sessionId ?? null,
    correlationId: params.request.correlationId ?? null,
    traceId: params.traceId,
    attemptIndex: params.attemptIndex,
    outcome: params.outcome,
    provider: params.provider,
    model: params.model,
    taskCategory: params.request.taskCategory,
    promptTokens: params.promptTokens,
    completionTokens: params.completionTokens,
    totalTokens: params.totalTokens,
    totalCost: params.totalCost,
    latencyMs: params.latencyMs,
    fallbackUsed: params.fallbackUsed,
    contractType: params.request.expectedContract ?? null,
    ...(params.outputStrategy !== undefined ? { outputStrategy: params.outputStrategy } : {}),
    source: params.source,
  });
}
