/**
 * LC-D41 Wave 8 (EG-013, EG-014 & LC-D40a / M02) + U05-R1 Unified Authorization:
 * Centralized Metered AI Gateway Facade.
 *
 * Single fail-closed enforcement door for metered M11 invocations:
 *   1. Mandatory Canonical Operation Identity (U05-R1 Steps 3-6): requires a
 *      registered `operationId: CanonicalOperationId` and rejects missing,
 *      unregistered, or DETERMINISTIC_ONLY operations BEFORE touching credits.
 *   2. Deterministic-First Gate (LC-D40a): requires `llmJustification` (>= 20 chars)
 *      and machine-verifiable `EscalationEvidence` bound to the input digest.
 *   3. Credit Metering Gate (EG-013 / EG-014): verifies `credits.allowed === true`
 *      via `AiCreditMeterPort` and binds budget status into the SAME unified
 *      `authorizeModelInvocation` grant (credits NEVER authorize ineligible ops).
 *
 * Uses dependency-inverted ports (`LlmCompletionPort`, `AiCreditMeterPort`) to
 * remain cleanly decoupled from gateway concrete classes.
 */
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { ActorAuthorityLevel, CanonicalOperationId } from '../../core/ai/llm-mechanism-registry';
import {
  authorizeModelInvocation,
  bindTrustedOperation,
  resolveEscalationEvidenceForDoor,
  type EscalationEvidence,
  type ModelAuthorizationGrant,
} from '../../core/ai/model-authorization-policy';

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
  complete(request: Req, authorizationGrant?: ModelAuthorizationGrant): Promise<Res>;
}

export interface MeteredLlmInvocation<Req> {
  businessId: string;
  /** Mandatory canonical operation identifier registered in MODEL_OPERATION_REGISTRY. */
  operationId: CanonicalOperationId;
  purpose: string;
  /** LC-D40a mandatory justification (>= 20 chars) proving M01-M10 deterministic mechanisms are insufficient. */
  llmJustification: string;
  /** Optional explicit machine-verifiable escalation evidence; built from trusted registry + justification if omitted. */
  escalationEvidence?: EscalationEvidence;
  actorId?: string;
  actorAuthority?: ActorAuthorityLevel;
  creditsNeeded?: number;
  request: Req;
}

export interface MeteredLlmResult<Res> {
  response: Res;
  authorizationGrant: ModelAuthorizationGrant;
  metering: {
    businessId: string;
    operationId: CanonicalOperationId;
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

    // U05-R1: Check operation identity, registry eligibility, DETERMINISTIC_ONLY ban,
    // and escalation evidence BEFORE checking credits so credits can NEVER substitute
    // for mechanism authorization (Prohibited Shortcut #4).
    const requestRecord =
      input.request && typeof input.request === 'object'
        ? (input.request as Record<string, unknown>)
        : null;
    const callerSuppliedOp =
      requestRecord && typeof requestRecord.operationId === 'string'
        ? requestRecord.operationId
        : undefined;
    const requestBusinessId =
      requestRecord && typeof requestRecord.businessId === 'string'
        ? requestRecord.businessId
        : undefined;

    const trustedBinding = bindTrustedOperation(input.operationId);
    const inputPayload = requestRecord?.messages ?? input.request;
    const escalationEvidence = resolveEscalationEvidenceForDoor(
      input.operationId,
      inputPayload,
      input.escalationEvidence,
      justification,
    );

    // Pre-credit constitutional eligibility decision (default-deny + DETERMINISTIC_ONLY ban)
    authorizeModelInvocation({
      operationId: input.operationId,
      callerSuppliedOperationId: callerSuppliedOp,
      trustedBinding,
      entryPoint: 'gateway.completeMetered',
      expectedModality: 'llm',
      businessId,
      requestBusinessId,
      actorId: input.actorId,
      actorAuthority: input.actorAuthority ?? 'tenant_member',
      inputPayload,
      escalationEvidence,
      llmJustification: justification,
    });

    const creditCheck = await this.creditMeter.checkCredits(businessId, creditsNeeded);
    if (!creditCheck.allowed) {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'AI_CREDITS_EXHAUSTED',
        isConstitutionalDenial: true,
        message: `AI credit quota exhausted (${creditCheck.used}/${creditCheck.limit} used this period).`,
        used: creditCheck.used,
        limit: creditCheck.limit,
        remaining: creditCheck.remaining,
      });
    }

    // Bind tenant + actor + operation + inputDigest + verified credit check into ONE grant.
    const authorizationGrant = authorizeModelInvocation({
      operationId: input.operationId,
      callerSuppliedOperationId: callerSuppliedOp,
      trustedBinding,
      entryPoint: 'gateway.completeMetered',
      expectedModality: 'llm',
      businessId,
      requestBusinessId,
      actorId: input.actorId,
      actorAuthority: input.actorAuthority ?? 'tenant_member',
      inputPayload,
      escalationEvidence,
      llmJustification: justification,
      budget: {
        creditsAllowed: creditCheck.allowed,
        creditsUsed: creditCheck.used,
        creditsLimit: creditCheck.limit,
        creditsNeeded,
      },
    });

    // U05-R1-AUD-02: Forward the sealed budgetBound=true authorizationGrant into the LLM port
    // so downstream execution verifies this exact grant rather than re-minting an unbudgeted one.
    const response = await this.llmPort.complete(input.request, authorizationGrant);
    return {
      response,
      authorizationGrant,
      metering: {
        businessId,
        operationId: input.operationId,
        purpose,
        creditsNeeded,
        remainingBeforeCall: creditCheck.remaining,
        isUnlimited: creditCheck.isUnlimited,
      },
    };
  }
}
