import { Logger, ForbiddenException } from '@nestjs/common';
import { AI_CREDIT_COSTS } from '../../subscriptions/plans';
import { OutputCategory, ResolvedTemplate, injectQualityDirectives, validateAiOutput, buildQualityDirectiveSuffix } from '../ai-quality';
import { OutputTemplateService } from '../output-template.service';
import { costStatusFor } from '../llm-cost.service';
import type { TaskCategory, GatewayMessage, GatewayRequest, GatewayResponse } from '../model-gateway.service';
import { authorizeModelInvocation, bindTrustedOperation, isConstitutionalPolicyDenial, rebindVerifiedEscalationEvidence, resolveEscalationEvidenceForDoor } from '../llm-mechanism-registry';
import { FEATURE_TASK_MAP, type AiCallOptions, type AiCallResult } from './ai-usage.types';

export interface AiUsageGatewayCallHost {
  readonly logger: Logger;
  readonly outputTemplateService: OutputTemplateService;
  completeViaGateway(request: GatewayRequest): Promise<GatewayResponse>;
  checkRateLimit(businessId: string): void;
  assertCreditsFor(businessId: string, feature: string, creditCost: number): Promise<void>;
  persistUsageLog(data: Record<string, unknown>, businessId: string, creditsUsed: number): Promise<void>;
}

export class AiUsageGatewayCallDelegate {
  constructor(private readonly host: AiUsageGatewayCallHost) {}

  injectDirectivesIntoMessages(
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    template: ResolvedTemplate,
  ): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
    const modified = [...messages];
    const systemIdx = modified.findIndex(m => m.role === 'system');

    if (systemIdx >= 0) {
      modified[systemIdx] = {
        ...modified[systemIdx],
        content: injectQualityDirectives(modified[systemIdx].content, template),
      };
    } else {
      modified.unshift({
        role: 'system',
        content: buildQualityDirectiveSuffix(template),
      });
    }

    return modified;
  }

  resolveTaskCategory(feature: string, explicit?: TaskCategory): TaskCategory {
    if (explicit) return explicit;
    return FEATURE_TASK_MAP[feature] || 'general';
  }

  async callAi(options: AiCallOptions): Promise<AiCallResult> {
    const { businessId, userId, feature, maxTokens = 500, temperature = 0.7 } = options;
    const outputCategory: OutputCategory = options.outputCategory || 'general';

    const isStructuredJson =
      options.responseMode === 'structured_json' ||
      options.skipQualityDirectives === true;

    // U05-R1 Steps 4-11 + U05-R1-AUD-01: Evaluate operation eligibility, anti-override binding,
    // DETERMINISTIC_ONLY ban, kill switches, and escalation evidence BEFORE touching rate limits
    // or credits. Never auto-fabricate evidence for DETERMINISTIC_FIRST_LLM_FALLBACK and never
    // silently replace tampered caller evidence.
    const initialEvidence = resolveEscalationEvidenceForDoor(
      feature,
      options.messages,
      options.escalationEvidence,
    );
    const initialGrant = authorizeModelInvocation({
      operationId: feature,
      callerSuppliedOperationId: options.operationId,
      trustedBinding: bindTrustedOperation(feature),
      entryPoint: 'aiUsage.callAi',
      expectedModality: 'llm',
      businessId,
      actorId: userId,
      actorAuthority: options.actorAuthority ?? 'tenant_member',
      inputPayload: options.messages,
      escalationEvidence: initialEvidence,
    });

    this.host.checkRateLimit(businessId);

    const creditCost = AI_CREDIT_COSTS[feature] || 1;

    await this.host.assertCreditsFor(businessId, feature, creditCost);

    let messages = options.messages;
    let resolvedTemplate: ResolvedTemplate | null = null;

    if (!isStructuredJson) {
      try {
        resolvedTemplate = await this.host.outputTemplateService.resolveTemplate(businessId, outputCategory);
        messages = this.injectDirectivesIntoMessages(messages, resolvedTemplate);
      } catch (err: any) {
        this.host.logger.warn(`Quality directive injection failed for ${feature}: ${(err as Error).message}`);
      }
    }

    const taskCategory = this.resolveTaskCategory(feature, options.taskCategory);

    const executeCall = async (msgs: typeof messages) => {
      const gatewayMessages: GatewayMessage[] = msgs.map(m => ({
        role: m.role,
        content: m.content,
      }));

      const trustedBinding = bindTrustedOperation(feature);
      const callEvidence = initialEvidence
        ? rebindVerifiedEscalationEvidence(initialGrant, initialEvidence, gatewayMessages)
        : undefined;
      const authorizationGrant = authorizeModelInvocation({
        operationId: feature,
        callerSuppliedOperationId: options.operationId,
        trustedBinding,
        entryPoint: 'aiUsage.callAi',
        expectedModality: 'llm',
        businessId,
        actorId: userId,
        actorAuthority: options.actorAuthority ?? 'tenant_member',
        inputPayload: gatewayMessages,
        escalationEvidence: callEvidence,
        budget: { creditsAllowed: true, creditsNeeded: creditCost },
      });

      const response = await this.host.completeViaGateway({
        businessId,
        operationId: feature,
        trustedBinding,
        escalationEvidence: callEvidence,
        authorizationGrant,
        actorId: userId,
        actorAuthority: options.actorAuthority ?? 'tenant_member',
        taskCategory,
        messages: gatewayMessages,
        maxTokens,
        temperature,
        modelOverride: options.model || undefined,
        providerOverride: options.model ? 'openai' : undefined,
      });

      return {
        content: response.content ?? '',
        provider: response.provider,
        model: response.model,
        promptTokens: response.usage.promptTokens,
        completionTokens: response.usage.completionTokens,
        totalTokens: response.usage.totalTokens,
        estimatedCost: response.usage.estimatedCost,
        costStatus: response.usage.costStatus ?? costStatusFor(response.model),
        latencyMs: response.latencyMs,
        fallbackUsed: response.fallbackUsed,
        fallbackProvider: response.fallbackProvider,
      };
    };

    try {
      let result = await executeCall(messages);

      if (!isStructuredJson) {
        const requiredSections = resolvedTemplate?.requiredSections ?? [];
        const validation = validateAiOutput(result.content, outputCategory, requiredSections);
        if (!validation.passed) {
          this.host.logger.warn(`[Quality] ${feature} failed validation: ${validation.issues.join('; ')}. Retrying...`);
          const retryMessages = [
            ...messages,
            { role: 'assistant' as const, content: result.content },
            {
              role: 'user' as const,
              content: `The previous response did not meet quality standards. Issues: ${validation.issues.join('; ')}. Please provide a complete, specific, high-quality response that addresses all the quality requirements.`,
            },
          ];
          try {
            const retry = await executeCall(retryMessages);
            result = {
              ...retry,
              promptTokens: result.promptTokens + retry.promptTokens,
              completionTokens: result.completionTokens + retry.completionTokens,
              totalTokens: result.totalTokens + retry.totalTokens,
              estimatedCost: result.estimatedCost + retry.estimatedCost,
            };
          } catch (retryErr) {
            if (isConstitutionalPolicyDenial(retryErr)) throw retryErr;
            this.host.logger.warn(`Quality retry failed for ${feature}: ${(retryErr as Error).message}`);
          }
        }
      }

      this.host.persistUsageLog(
        {
          businessId,
          userId: userId || undefined,
          feature,
          model: result.model,
          provider: result.provider,
          promptTokens: result.promptTokens,
          completionTokens: result.completionTokens,
          totalTokens: result.totalTokens,
          estimatedCost: Math.round(result.estimatedCost * 10000) / 10000,
          creditsUsed: creditCost,
          latencyMs: result.latencyMs,
          fallbackUsed: result.fallbackUsed,
          fallbackProvider: result.fallbackProvider,
          taskCategory,
          metadata: {
            maxTokens,
            temperature,
            outputCategory,
            // RR-UNKNOWN-COST-NOT-ZERO: how estimatedCost was priced; 'unpriced_estimate' when the model has no price.
            costStatus: result.costStatus,
          },
        },
        businessId,
        creditCost,
      ).catch((err) => this.host.logger.error(`Background usage log failed: ${(err as Error).message}`));

      return {
        content: result.content,
        provider: result.provider,
        model: result.model,
        usage: {
          promptTokens: result.promptTokens,
          completionTokens: result.completionTokens,
          totalTokens: result.totalTokens,
          creditsUsed: creditCost,
          estimatedCost: Math.round(result.estimatedCost * 10000) / 10000,
        },
      };
    } catch (error: any) {
      if (error instanceof ForbiddenException) throw error;
      this.host.logger.error(`AI call failed for ${feature}: ${(error as Error).message}`);
      throw error;
    }
  }
}
