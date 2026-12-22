/**
 * Zero-bypass invariant census of non-test server source files that invoke
 * `ModelGatewayService.complete()` or `ModelGatewayService.streamComplete()`
 * directly outside `AiUsageService` (`ai-usage.service.ts`).
 *
 * Packet: FU-KEY-DIRECT-GATEWAY-METERING-A (RND-P-KEY-DIRECT-GATEWAY-METERING).
 *
 * Every production LLM dispatch must pass through `AiUsageService`
 * (`trackAndComplete`, `trackAndStream`, `callAi`) so credit checks, rate
 * limits, spend caps, and usage logs cannot be bypassed.
 *
 * Enforced by `gateway-direct-caller-census.spec.ts`. Adding a direct caller
 * fails CI; leaving a removed entry in this registry also fails CI.
 */
export type GatewayDispatchMethod = 'complete' | 'streamComplete';

export interface GatewayDirectCallerEntry {
  readonly file: string;
  readonly method: GatewayDispatchMethod;
  readonly count: number;
}

export const GATEWAY_DIRECT_CALLER_CENSUS: readonly GatewayDirectCallerEntry[] = [];
