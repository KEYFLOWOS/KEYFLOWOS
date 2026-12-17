import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  evaluateGenesisMechanismGate,
  type GenesisBudgetState,
  type MechanismSelectionReceipt,
} from '@keyflow/shared';

export interface GovernedLlmGatewayPort {
  complete(input: {
    operationId: string;
    prompt: string;
    justification: string;
  }): Promise<{ output: string; tokensUsed: number; spendUsdCents: number; model: string }>;
}

export interface RoutedCognitiveExecution<T> {
  readonly resolved: boolean;
  readonly value: T | null;
  readonly receipt: MechanismSelectionReceipt;
  readonly llmModel?: string;
}

/**
 * KEY GENESIS (KG-04) — Deterministic-First Cognitive Mechanism Router (LC-D40a).
 *
 * Enforces:
 *   1. Every cognitive operation executes its deterministic solver FIRST.
 *   2. DETERMINISTIC_ONLY operations NEVER invoke an external LLM (403 fail-closed).
 *   3. DETERMINISTIC_FIRST_LLM_FALLBACK operations escalate to the governed
 *      ModelGateway port ONLY when deterministic resolution fails, justification
 *      passes assertMechanismSelection, and mission budget ceilings hold.
 *   4. Zero direct OpenAI/Anthropic/Gemini SDK calls (direct-provider-census clean).
 */
@Injectable()
export class GenesisCognitiveRouterService {
  async execute<T>(params: {
    operationId: string;
    deterministicSolve: () => Promise<{ resolved: boolean; value: T | null }>;
    llmFallback?: {
      gateway: GovernedLlmGatewayPort;
      prompt: string;
      justification: string;
      parseOutput: (raw: string) => T;
      budget: GenesisBudgetState;
    };
  }): Promise<RoutedCognitiveExecution<T>> {
    const detResult = await params.deterministicSolve();

    if (detResult.resolved) {
      const gate = evaluateGenesisMechanismGate({
        operationId: params.operationId,
        deterministicAttempted: true,
        deterministicResolved: true,
        requestLlmEscalation: false,
      });
      if (!gate.allowed) {
        throw new ForbiddenException({
          code: gate.receipt.deniedCode,
          receipt: gate.receipt,
        });
      }
      return {
        resolved: true,
        value: detResult.value,
        receipt: gate.receipt,
      };
    }

    // Deterministic pass did not resolve — check if LLM fallback was requested
    if (!params.llmFallback) {
      const gate = evaluateGenesisMechanismGate({
        operationId: params.operationId,
        deterministicAttempted: true,
        deterministicResolved: false,
        requestLlmEscalation: false,
      });
      return {
        resolved: false,
        value: null,
        receipt: gate.receipt,
      };
    }

    const escalationGate = evaluateGenesisMechanismGate({
      operationId: params.operationId,
      deterministicAttempted: true,
      deterministicResolved: false,
      requestLlmEscalation: true,
      llmJustification: params.llmFallback.justification,
      budget: params.llmFallback.budget,
    });

    if (!escalationGate.allowed) {
      throw new ForbiddenException({
        code: escalationGate.receipt.deniedCode,
        message: `LC-D40a: LLM escalation denied for "${params.operationId}" (${escalationGate.receipt.deniedCode})`,
        receipt: escalationGate.receipt,
      });
    }

    const response = await params.llmFallback.gateway.complete({
      operationId: params.operationId,
      prompt: params.llmFallback.prompt,
      justification: params.llmFallback.justification,
    });

    return {
      resolved: true,
      value: params.llmFallback.parseOutput(response.output),
      receipt: escalationGate.receipt,
      llmModel: response.model,
    };
  }
}
