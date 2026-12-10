/**
 * LC-D41 Wave 8 (EG-013, EG-014 & LC-D40a / M02): Centralized Metered AI Gateway Facade.
 *
 * Single fail-closed enforcement door for M11 (LLM) invocations:
 *   1. Deterministic-First Gate (LC-D40a): requires `llmJustification` (>= 20 chars)
 *      explaining why zero-AI mechanisms M01-M10 cannot handle the request.
 *   2. Tenant & Purpose Binding: rejects empty `businessId` or `purpose`.
 *   3. Credit Metering Gate (EG-013 / EG-014): verifies `credits.allowed === true`
 *      via `AiCreditMeterPort` BEFORE dispatching to the underlying LLM port so
 *      unbounded token spend cannot bypass TTD 0/99/249 tier caps.
 *
 * Uses dependency-inverted ports (`LlmCompletionPort`, `AiCreditMeterPort`) to
 * avoid adding new direct provider/gateway couplings.
 */
import { BadRequestException, ForbiddenException } from '@nestjs/common';

export const MIN_LLM_JUSTIFICATION_LENGTH = 20;

export interface AiCreditCheckResult {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  isUnlimited: boolean;
}

export interface AiCreditMeterPort {
  checkCredits(businessId: string, creditsNeeded?: number): Promise<AiCreditCheckResult>;
}

export interface LlmCompletionPort<Req, Res> {
  complete(request: Req): Promise<Res>;
}

export interface MeteredLlmInvocation<Req> {
  businessId: string;
  purpose: string;
  /** LC-D40a mandatory justification (>= 20 chars) proving M01-M10 deterministic code is insufficient. */
  llmJustification: string;
  creditsNeeded?: number;
  request: Req;
}

export interface MeteredLlmResult<Res> {
  response: Res;
  metering: {
    businessId: string;
    purpose: string;
    creditsNeeded: number;
    remainingBeforeCall: number;
    isUnlimited: boolean;
  };
}

export class MeteredAiGatewayFacade<Req = Record<string, unknown>, Res = Record<string, unknown>> {
  constructor(
    private readonly llmPort: LlmCompletionPort<Req, Res>,
    private readonly creditMeter: AiCreditMeterPort,
  ) {}

  async invoke(input: MeteredLlmInvocation<Req>): Promise<MeteredLlmResult<Res>> {
    const businessId = typeof input.businessId === 'string' ? input.businessId.trim() : '';
    if (!businessId) {
      throw new BadRequestException('Metered AI invocation requires a non-empty businessId');
    }

    const purpose = typeof input.purpose === 'string' ? input.purpose.trim() : '';
    if (!purpose) {
      throw new BadRequestException('Metered AI invocation requires a non-empty purpose');
    }

    const justification =
      typeof input.llmJustification === 'string' ? input.llmJustification.trim() : '';
    if (justification.length < MIN_LLM_JUSTIFICATION_LENGTH) {
      throw new BadRequestException(
        `LC-D40a: M11 LLM escalation requires llmJustification (>= ${MIN_LLM_JUSTIFICATION_LENGTH} chars) proving M01-M10 deterministic mechanisms are insufficient`,
      );
    }

    const creditsNeeded = input.creditsNeeded ?? 1;
    if (!Number.isFinite(creditsNeeded) || creditsNeeded < 1) {
      throw new BadRequestException('creditsNeeded must be a positive number >= 1');
    }

    const creditCheck = await this.creditMeter.checkCredits(businessId, creditsNeeded);
    if (!creditCheck.allowed) {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'AI_CREDITS_EXHAUSTED',
        message: `AI credit quota exhausted (${creditCheck.used}/${creditCheck.limit} used this period).`,
        used: creditCheck.used,
        limit: creditCheck.limit,
        remaining: creditCheck.remaining,
      });
    }

    const response = await this.llmPort.complete(input.request);
    return {
      response,
      metering: {
        businessId,
        purpose,
        creditsNeeded,
        remainingBeforeCall: creditCheck.remaining,
        isUnlimited: creditCheck.isUnlimited,
      },
    };
  }
}
