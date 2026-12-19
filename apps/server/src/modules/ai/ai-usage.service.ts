import { Inject, Injectable, Logger, ForbiddenException, HttpException, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { AI_CREDIT_COSTS, isBillableAiFeature } from '../subscriptions/plans';
import { ResolvedTemplate } from './ai-quality';
import { OutputTemplateService } from './output-template.service';
import { costStatusFor, priceFor, type CostStatus } from './llm-cost.service';
import { ModelGatewayService, TaskCategory, GatewayRequest, GatewayResponse, StreamChunk, AiUnavailableCode, keyDisabledRefusal, type BudgetStatus } from './model-gateway.service';
import OpenAI from 'openai';
import { safeInterval } from '../../core/scheduling/safe-interval';
import { keyDisabled } from '../../core/config/env';
import { type CanonicalOperationId, authorizeModelInvocation, bindTrustedOperation, computeInputDigest, createTrustedEscalationEvidence, isConstitutionalPolicyDenial, recordModelProviderAttempt, recordModelProviderSuccess, resolveEscalationEvidenceForDoor, verifyAuthorizationGrant } from './llm-mechanism-registry';
import { AiUsageGatewayCallDelegate } from './usage/ai-usage-gateway-call.delegate';
import { AiUsageBillingTrackingDelegate } from './usage/ai-usage-billing-tracking.delegate';
import type { AiUsageGatewayCallHost } from './usage/ai-usage-gateway-call.delegate';
import type { AiUsageBillingTrackingHost } from './usage/ai-usage-billing-tracking.delegate';
import type { AiCallOptions, AiCallResult, UsageSummary } from './usage/ai-usage.types';

export * from './usage/ai-usage.types';

/**
 * R0-07a: the platform OpenAI key for the AI calls that bypass the model
 * gateway (the embedding, vision and audio helpers below, and KEY voice).
 * `.env` sets AI_INTEGRATIONS_OPENAI_API_KEY; the production container gets
 * OPENAI_API_KEY (docker-compose.production.yml maps one to the other), which
 * the OpenAI SDK also falls back to, so either counts. An empty value is not a
 * key.
 */
export function directOpenAiKey(): string | undefined {
  return process.env.AI_INTEGRATIONS_OPENAI_API_KEY || process.env.OPENAI_API_KEY || undefined;
}

/**
 * R0-07a: the answer a direct OpenAI call gives when no OpenAI key is
 * configured - the same 503 the model gateway answers when no AI provider is
 * configured (R0-07), which the global filter renders as
 * { statusCode: 503, code: 'provider_not_configured', message,
 * details: { service: 'ai' } }. It is thrown before a client is built, the
 * provider is called, a rate-limit slot or credit is spent, or an AiUsageLog
 * row is written. The message keeps the gateway's prefix for log readers.
 */
export function directOpenAiNotConfigured(): ServiceUnavailableException {
  const code: AiUnavailableCode = 'provider_not_configured';
  return new ServiceUnavailableException({
    code,
    service: 'ai',
    message: 'No AI providers available: no OpenAI key is configured for this deployment',
    error: 'Service Unavailable',
  });
}

@Injectable()
export class AiUsageService {
  private readonly logger = new Logger(AiUsageService.name);

  // Per-business AI-call ceiling per minute. Chat is the product's main
  // interface and each turn can involve several AI calls (reply, tools,
  // background extraction), so the ceiling needs conversational headroom.
  private readonly RATE_LIMIT_PER_MINUTE = 120;

  private readonly rateLimitMap = new Map<string, number[]>();

  private rateLimitCleanupTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SubscriptionsService) private readonly subscriptionsService: SubscriptionsService,
    @Inject(OutputTemplateService) private readonly outputTemplateService: OutputTemplateService,
    @Inject(ModelGatewayService) private readonly gateway: ModelGatewayService,
  ) {
    const rawDisable = (process.env.DISABLE_SCHEDULERS ?? '').trim().toLowerCase();
    if (rawDisable !== '1' && rawDisable !== 'true') {
      this.rateLimitCleanupTimer = safeInterval('AiUsageService.rateLimitCleanup', 60_000, () => {
        const cutoff = Date.now() - 60_000;
        for (const [key, timestamps] of this.rateLimitMap.entries()) {
          const filtered = timestamps.filter(t => t > cutoff);
          if (filtered.length === 0) {
            this.rateLimitMap.delete(key);
          } else {
            this.rateLimitMap.set(key, filtered);
          }
        }
      }, this.logger);
    }
  }

  private _gatewayCallDelegate?: AiUsageGatewayCallDelegate;
  private get gatewayCallDelegate(): AiUsageGatewayCallDelegate {
    return (this._gatewayCallDelegate ??= new AiUsageGatewayCallDelegate(this as unknown as AiUsageGatewayCallHost));
  }

  private _billingTrackingDelegate?: AiUsageBillingTrackingDelegate;
  private get billingTrackingDelegate(): AiUsageBillingTrackingDelegate {
    return (this._billingTrackingDelegate ??= new AiUsageBillingTrackingDelegate(this as unknown as AiUsageBillingTrackingHost));
  }

  private completeViaGateway(request: GatewayRequest): Promise<GatewayResponse> {
    return this.gateway.complete(request);
  }

  private getGatewayBudgetStatus(businessId: string): Promise<BudgetStatus> {
    return this.gateway.getBudgetStatus(businessId);
  }

  onModuleDestroy() {
    if (this.rateLimitCleanupTimer) {
      clearInterval(this.rateLimitCleanupTimer);
      this.rateLimitCleanupTimer = null;
    }
  }

  /**
   * R0-07a: the key a direct OpenAI helper builds its client with, or the
   * structured 503 when none is configured. Called first, so a refused call
   * spends no rate-limit slot or credit and writes no usage row.
   *
   * V1-24b (SEC-V124-1): with KEY_DISABLED set it answers the gateway's
   * KEY-disabled 503 (reason key_disabled) before it reads any key, so no
   * client is built and no provider is called while KEY is switched off.
   */
  private requireDirectOpenAiKey(): string {
    if (keyDisabled()) throw keyDisabledRefusal();
    const apiKey = directOpenAiKey();
    if (!apiKey) throw directOpenAiNotConfigured();
    return apiKey;
  }

  checkRateLimit(businessId: string): void {
    const now = Date.now();
    const cutoff = now - 60_000;
    const timestamps = this.rateLimitMap.get(businessId) || [];
    const recent = timestamps.filter(t => t > cutoff);

    if (recent.length >= this.RATE_LIMIT_PER_MINUTE) {
      throw new HttpException(
        {
          statusCode: 429,
          message: 'AI rate limit exceeded. Please wait a moment before trying again.',
          code: 'RATE_LIMIT_EXCEEDED',
        },
        429,
      );
    }

    recent.push(now);
    this.rateLimitMap.set(businessId, recent);
  }

  private injectDirectivesIntoMessages(
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    template: ResolvedTemplate,
  ): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
    return this.gatewayCallDelegate.injectDirectivesIntoMessages(messages, template);
  }

  private resolveTaskCategory(feature: string, explicit?: TaskCategory): TaskCategory {
    return this.gatewayCallDelegate.resolveTaskCategory(feature, explicit);
  }

  async callAi(options: AiCallOptions): Promise<AiCallResult> {
    return this.gatewayCallDelegate.callAi(options);
  }

  /**
   * The one place an AI call is allowed or refused.
   *
   * Replaces six identical check-and-throw blocks. They were identical, which
   * is exactly why they were worth collapsing: the system-work exemption below
   * had to be added in six places or none, and "or none" is how a rule becomes
   * true in five of six call paths and nobody notices.
   *
   * SYSTEM WORK IS NOT CHECKED AT ALL, not merely not counted. Excluding
   * indexing from the allowance while still BLOCKING it on that allowance would
   * be the worst of both: the customer is not charged for embeddings, and their
   * search index quietly stops updating the moment they run out of credits —
   * degrading the product for a reason that has nothing to do with what they
   * bought. There is nothing to enforce against a pool the work does not spend.
   *
   * @throws ForbiddenException when a billable feature has no allowance left.
   */
  async assertCreditsFor(businessId: string, feature: string, creditCost: number): Promise<void> {
    if (!isBillableAiFeature(feature)) return;

    const verdict = await this.checkCredits(businessId, creditCost);
    if (verdict.allowed) return;

    throw new ForbiddenException(
      `AI credit limit reached. You've used ${verdict.used}/${verdict.limit} credits this month. ` +
        `Upgrade your plan for more AI credits.`,
    );
  }

  /**
   * L4-P1 (F229/F230): Resolve the active billing entitlement window from the
   * tenant's subscription period when present, falling back to the current
   * calendar month for free / period-less accounts.
   */
  private resolveEntitlementPeriod(sub: {
    subscription?: { currentPeriodStart?: Date | string | null; currentPeriodEnd?: Date | string | null } | null;
  }): { periodStart: Date; periodEnd: Date } {
    return this.billingTrackingDelegate.resolveEntitlementPeriod(sub);
  }

  async checkCredits(businessId: string, creditsNeeded = 1): Promise<{
    allowed: boolean;
    used: number;
    limit: number;
    remaining: number;
    isUnlimited: boolean;
  }> {
    return this.billingTrackingDelegate.checkCredits(businessId, creditsNeeded);
  }

  async getUsageSummary(businessId: string): Promise<UsageSummary> {
    return this.billingTrackingDelegate.getUsageSummary(businessId);
  }

  async getUsageHistory(businessId: string, limit = 50, offset = 0) {
    return this.billingTrackingDelegate.getUsageHistory(businessId, limit, offset);
  }

  async getProviderStats(businessId: string) {
    return this.billingTrackingDelegate.getProviderStats(businessId);
  }

  async getBillingSummary(businessId: string) {
    return this.billingTrackingDelegate.getBillingSummary(businessId);
  }

  // ---------------------------------------------------------------------------
  // Tracked wrapper methods — enforce rate limits, credit checks, and logging
  // for AI modalities that cannot use callAi() (streaming, tool-calling, vision,
  // audio, embeddings).
  // ---------------------------------------------------------------------------

  /**
   * Wraps gateway.complete() with rate limiting, credit enforcement, and usage
   * logging. Use this for any service that needs tool-calling, JSON mode, or
   * other gateway features not available through callAi().
   */
  async trackAndComplete(
    businessId: string,
    userId: string | undefined,
    feature: CanonicalOperationId,
    request: Omit<GatewayRequest, 'businessId' | 'taskCategory' | 'operationId'> & {
      taskCategory?: TaskCategory;
      operationId?: string;
    },
  ): Promise<GatewayResponse> {
    // U05-R1 Steps 4-11: Bind trusted operation from server-side `feature` param,
    // reject any caller-supplied `request.operationId` override mismatch, and
    // authorize BEFORE rate-limit or credit checks.
    const trustedBinding = bindTrustedOperation(feature);
    const escalationEvidence = resolveEscalationEvidenceForDoor(
      feature,
      request.messages,
      request.escalationEvidence,
      request.llmJustification,
    );
    authorizeModelInvocation({
      operationId: feature,
      callerSuppliedOperationId: request.operationId,
      trustedBinding,
      entryPoint: 'aiUsage.trackAndComplete',
      businessId,
      actorId: userId ?? request.actorId,
      actorAuthority: request.actorAuthority ?? 'tenant_member',
      inputPayload: request.messages,
      escalationEvidence,
      llmJustification: request.llmJustification,
    });

    this.checkRateLimit(businessId);

    const creditCost = AI_CREDIT_COSTS[feature] || 1;
    await this.assertCreditsFor(businessId, feature, creditCost);

    const authorizationGrant = authorizeModelInvocation({
      operationId: feature,
      callerSuppliedOperationId: request.operationId,
      trustedBinding,
      entryPoint: 'aiUsage.trackAndComplete',
      businessId,
      actorId: userId ?? request.actorId,
      actorAuthority: request.actorAuthority ?? 'tenant_member',
      inputPayload: request.messages,
      escalationEvidence,
      llmJustification: request.llmJustification,
      budget: { creditsAllowed: true, creditsNeeded: creditCost },
    });

    const taskCategory = this.resolveTaskCategory(feature, request.taskCategory);
    const startTime = Date.now();

    try {
      const response = await this.gateway.complete({
        ...request,
        operationId: feature,
        trustedBinding,
        escalationEvidence,
        authorizationGrant,
        actorId: userId ?? request.actorId,
        actorAuthority: request.actorAuthority ?? 'tenant_member',
        businessId,
        taskCategory,
      });

      const latencyMs = Date.now() - startTime;

      this.persistUsageLog(
        {
          businessId,
          userId: userId || undefined,
          feature,
          model: response.model,
          provider: response.provider,
          promptTokens: response.usage.promptTokens,
          completionTokens: response.usage.completionTokens,
          totalTokens: response.usage.totalTokens,
          estimatedCost: Math.round(response.usage.estimatedCost * 10000) / 10000,
          creditsUsed: creditCost,
          latencyMs,
          fallbackUsed: response.fallbackUsed,
          fallbackProvider: response.fallbackProvider,
          taskCategory,
          metadata: {
            maxTokens: request.maxTokens,
            temperature: request.temperature,
            toolCount: request.tools?.length,
            costStatus: response.usage.costStatus ?? costStatusFor(response.model),
          },
        },
        businessId,
        creditCost,
      ).catch((err) => this.logger.error(`Background usage log failed: ${(err as Error).message}`));
      return response;
    } catch (error: any) {
      if (isConstitutionalPolicyDenial(error) || error instanceof ForbiddenException) throw error;
      this.logger.error(`trackAndComplete failed for ${feature}: ${(error as Error).message}`);
      throw error;
    }
  }

  /**
   * Wraps gateway.streamComplete() with unified U05-R1 authorization, rate
   * limiting, credit enforcement, and usage logging.
   *
   * V1-24b (SEC-V124-2): a stream the gateway refused before calling any
   * provider (a coded error chunk: KEY_DISABLED's reason key_disabled, or
   * R0-07's provider_not_configured / provider_unavailable) that carried no
   * usage chunk is not billed: no aiUsageLog row, no credit spent.
   */
  async *trackAndStream(
    businessId: string,
    userId: string | undefined,
    feature: CanonicalOperationId,
    request: Omit<GatewayRequest, 'businessId' | 'taskCategory' | 'operationId'> & {
      taskCategory?: TaskCategory;
      operationId?: string;
    },
  ): AsyncGenerator<StreamChunk> {
    // Preserve V1-24b KEY_DISABLED coded stream error chunk before credit/DB access.
    // Delegate refusal through gateway.streamComplete (whose first line refuses KEY_DISABLED
    // with zero provider egress), while fail-closing if any non-error chunk were ever yielded.
    if (keyDisabled()) {
      const taskCategory = this.resolveTaskCategory(feature, request.taskCategory);
      const refusalStream = this.gateway.streamComplete({
        ...request,
        operationId: feature,
        businessId,
        taskCategory,
      });
      let yieldedRefusal = false;
      for await (const chunk of refusalStream) {
        if (chunk.type === 'error') {
          yield chunk;
          yieldedRefusal = true;
          break;
        }
      }
      if (!yieldedRefusal) {
        const refusal = keyDisabledRefusal();
        const body = refusal.getResponse() as { code: AiUnavailableCode; reason: 'key_disabled' };
        yield { type: 'error', error: refusal.message, code: body.code, reason: body.reason };
      }
      return;
    }

    const trustedBinding = bindTrustedOperation(feature);
    const escalationEvidence = resolveEscalationEvidenceForDoor(
      feature,
      request.messages,
      request.escalationEvidence,
      request.llmJustification,
    );
    authorizeModelInvocation({
      operationId: feature,
      callerSuppliedOperationId: request.operationId,
      trustedBinding,
      entryPoint: 'aiUsage.trackAndStream',
      expectedModality: 'llm',
      businessId,
      actorId: userId ?? request.actorId,
      actorAuthority: request.actorAuthority ?? 'tenant_member',
      inputPayload: request.messages,
      escalationEvidence,
      llmJustification: request.llmJustification,
    });

    this.checkRateLimit(businessId);

    const creditCost = AI_CREDIT_COSTS[feature] || 1;
    await this.assertCreditsFor(businessId, feature, creditCost);

    const authorizationGrant = authorizeModelInvocation({
      operationId: feature,
      callerSuppliedOperationId: request.operationId,
      trustedBinding,
      entryPoint: 'aiUsage.trackAndStream',
      expectedModality: 'llm',
      businessId,
      actorId: userId ?? request.actorId,
      actorAuthority: request.actorAuthority ?? 'tenant_member',
      inputPayload: request.messages,
      escalationEvidence,
      llmJustification: request.llmJustification,
      budget: { creditsAllowed: true, creditsNeeded: creditCost },
    });

    const taskCategory = this.resolveTaskCategory(feature, request.taskCategory);
    const startTime = Date.now();

    let lastUsage: { promptTokens: number; completionTokens: number; totalTokens: number; estimatedCost: number; costStatus?: CostStatus } | undefined;
    let provider: string | undefined;
    let model: string | undefined;
    let fallbackUsed = false;
    let refusedBeforeDispatch = false;

    try {
      const stream = this.gateway.streamComplete({
        ...request,
        operationId: feature,
        trustedBinding,
        escalationEvidence,
        authorizationGrant,
        actorId: userId ?? request.actorId,
        actorAuthority: request.actorAuthority ?? 'tenant_member',
        businessId,
        taskCategory,
      });

      for await (const chunk of stream) {
        if (chunk.type === 'usage' && chunk.usage) {
          lastUsage = chunk.usage;
          if (chunk.provider) provider = chunk.provider;
          if (chunk.model) model = chunk.model;
        }
        if (chunk.type === 'error') {
          fallbackUsed = true;
          // Only the gateway's own refusals carry a code; a provider that was
          // called and failed yields an uncoded error chunk.
          if (chunk.code) refusedBeforeDispatch = true;
        }
        yield chunk;
      }

      // V1-24b (SEC-V124-2): nothing was dispatched, so nothing is billed.
      if (refusedBeforeDispatch && !lastUsage) return;

      const latencyMs = Date.now() - startTime;

      this.persistUsageLog(
        {
          businessId,
          userId: userId || undefined,
          feature,
          model: model || 'gpt-4o',
          provider: provider || 'openai',
          promptTokens: lastUsage?.promptTokens ?? 0,
          completionTokens: lastUsage?.completionTokens ?? 0,
          totalTokens: lastUsage?.totalTokens ?? 0,
          estimatedCost: Math.round((lastUsage?.estimatedCost ?? 0) * 10000) / 10000,
          creditsUsed: creditCost,
          latencyMs,
          fallbackUsed,
          fallbackProvider: undefined,
          taskCategory,
          metadata: {
            maxTokens: request.maxTokens,
            temperature: request.temperature,
            streamed: true,
            costStatus: lastUsage?.costStatus ?? costStatusFor(model || 'gpt-4o'),
          },
        },
        businessId,
        creditCost,
      ).catch((err) => this.logger.error(`Background usage log failed: ${(err as Error).message}`));
    } catch (error: any) {
      if (isConstitutionalPolicyDenial(error) || error instanceof ForbiddenException) throw error;
      this.logger.error(`trackAndStream failed for ${feature}: ${(error as Error).message}`);
      throw error;
    }
  }

  /**
   * Wraps OpenAI embeddings API under the distinct `embeddings` modality policy
   * with rate limiting, credit enforcement, and usage logging.
   */
  async trackEmbedding(
    businessId: string,
    userId: string | undefined,
    feature: CanonicalOperationId,
    texts: string[],
    model = 'text-embedding-3-small',
  ): Promise<number[][]> {
    const trustedBinding = bindTrustedOperation(feature);
    const inputPayload = { model, texts };
    authorizeModelInvocation({
      operationId: feature,
      trustedBinding,
      entryPoint: 'aiUsage.trackEmbedding',
      expectedModality: 'embeddings',
      businessId,
      actorId: userId,
      actorAuthority: 'tenant_member',
      inputPayload,
    });

    const apiKey = this.requireDirectOpenAiKey();
    this.checkRateLimit(businessId);

    const creditCost = AI_CREDIT_COSTS[feature] || 1;
    await this.assertCreditsFor(businessId, feature, creditCost);

    const grant = authorizeModelInvocation({
      operationId: feature,
      trustedBinding,
      entryPoint: 'aiUsage.trackEmbedding',
      expectedModality: 'embeddings',
      businessId,
      actorId: userId,
      actorAuthority: 'tenant_member',
      inputPayload,
      budget: { creditsAllowed: true, creditsNeeded: creditCost },
    });
    const inputDigest = computeInputDigest(inputPayload);

    const startTime = Date.now();
    const client = new OpenAI({
      apiKey,
      baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
    });

    try {
      verifyAuthorizationGrant(grant, {
        operationId: feature,
        businessId,
        inputDigest,
        modality: 'embeddings',
      });
      recordModelProviderAttempt(grant, 'openai');
      const response = await client.embeddings.create({ model, input: texts });
      recordModelProviderSuccess(grant, 'openai');
      const latencyMs = Date.now() - startTime;

      // Estimate tokens: ~1 token per 4 characters (rough heuristic)
      const totalChars = texts.reduce((sum, t) => sum + t.length, 0);
      const estimatedTokens = Math.ceil(totalChars / 4);
      // text-embedding-3-small: $0.00002 per 1k tokens
      const estimatedCost = (estimatedTokens / 1000) * 0.00002;

      const embeddings = response.data.map(d => d.embedding);

      this.persistUsageLog(
        {
          businessId,
          userId: userId || undefined,
          feature,
          model,
          provider: 'openai',
          promptTokens: estimatedTokens,
          completionTokens: 0,
          totalTokens: estimatedTokens,
          estimatedCost: Math.round(estimatedCost * 10000) / 10000,
          creditsUsed: creditCost,
          latencyMs,
          taskCategory: 'extraction',
          metadata: { batchSize: texts.length },
        },
        businessId,
        creditCost,
      ).catch((err) => this.logger.error(`Background usage log failed: ${(err as Error).message}`));
      return embeddings;
    } catch (error: any) {
      if (isConstitutionalPolicyDenial(error) || error instanceof ForbiddenException) throw error;
      this.logger.error(`trackEmbedding failed for ${feature}: ${(error as Error).message}`);
      throw error;
    }
  }

  /**
   * Wraps OpenAI vision-capable chat completion under the distinct `vision`
   * modality policy with rate limiting, credit enforcement, and usage logging.
   */
  async trackVision(
    businessId: string,
    userId: string | undefined,
    feature: CanonicalOperationId,
    messages: Array<{ role: string; content: any }>,
    maxTokens = 1200,
    temperature = 0.2,
    model = 'gpt-4o',
  ): Promise<{ content: string | null; usage: { promptTokens: number; completionTokens: number; totalTokens: number; estimatedCost: number } }> {
    const trustedBinding = bindTrustedOperation(feature);
    const escalationEvidence = createTrustedEscalationEvidence(feature, messages);
    authorizeModelInvocation({
      operationId: feature,
      trustedBinding,
      entryPoint: 'aiUsage.trackVision',
      expectedModality: 'vision',
      businessId,
      actorId: userId,
      actorAuthority: 'tenant_member',
      inputPayload: messages,
      escalationEvidence,
    });

    const apiKey = this.requireDirectOpenAiKey();
    this.checkRateLimit(businessId);

    const creditCost = AI_CREDIT_COSTS[feature] || 1;
    await this.assertCreditsFor(businessId, feature, creditCost);

    const grant = authorizeModelInvocation({
      operationId: feature,
      trustedBinding,
      entryPoint: 'aiUsage.trackVision',
      expectedModality: 'vision',
      businessId,
      actorId: userId,
      actorAuthority: 'tenant_member',
      inputPayload: messages,
      escalationEvidence,
      budget: { creditsAllowed: true, creditsNeeded: creditCost },
    });
    const inputDigest = computeInputDigest(messages);

    const startTime = Date.now();
    const client = new OpenAI({
      apiKey,
      baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
    });

    try {
      verifyAuthorizationGrant(grant, {
        operationId: feature,
        businessId,
        inputDigest,
        modality: 'vision',
      });
      recordModelProviderAttempt(grant, 'openai');
      const response = await client.chat.completions.create({
        model,
        messages: messages as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
        max_tokens: maxTokens,
        temperature,
      });
      recordModelProviderSuccess(grant, 'openai');

      const latencyMs = Date.now() - startTime;
      const choice = response.choices[0];
      const content = choice?.message?.content ?? null;
      const usage = response.usage;

      const promptTokens = usage?.prompt_tokens ?? 0;
      const completionTokens = usage?.completion_tokens ?? 0;
      const totalTokens = usage?.total_tokens ?? promptTokens + completionTokens;

      // Vision model pricing: the one table (RR-UNKNOWN-COST-NOT-ZERO), never a local copy.
      const costRates = priceFor(model);
      const estimatedCost = (promptTokens / 1000) * costRates.input + (completionTokens / 1000) * costRates.output;

      this.persistUsageLog(
        {
          businessId,
          userId: userId || undefined,
          feature,
          model,
          provider: 'openai',
          promptTokens,
          completionTokens,
          totalTokens,
          estimatedCost: Math.round(estimatedCost * 10000) / 10000,
          creditsUsed: creditCost,
          latencyMs,
          taskCategory: 'extraction',
          metadata: { maxTokens, temperature, vision: true, costStatus: costStatusFor(model) },
        },
        businessId,
        creditCost,
      ).catch((err) => this.logger.error(`Background usage log failed: ${(err as Error).message}`));
      return { content, usage: { promptTokens, completionTokens, totalTokens, estimatedCost } };
    } catch (error: any) {
      if (isConstitutionalPolicyDenial(error) || error instanceof ForbiddenException) throw error;
      this.logger.error(`trackVision failed for ${feature}: ${(error as Error).message}`);
      throw error;
    }
  }

  /**
   * Wraps OpenAI audio APIs (TTS and STT) under the distinct `speech_tts` /
   * `speech_stt` modality policies with rate limiting, credit enforcement, and usage logging.
   */
  async trackAudio(
    businessId: string,
    userId: string | undefined,
    feature: CanonicalOperationId,
    mode: 'tts' | 'stt',
    params: {
      text?: string;
      voice?: 'alloy' | 'echo' | 'fable' | 'onyx' | 'nova' | 'shimmer' | 'ash' | 'coral' | 'sage';
      audioFile?: Buffer;
      fileName?: string;
      model?: string;
    },
  ): Promise<Buffer | string> {
    const expectedModality = mode === 'tts' ? 'speech_tts' : 'speech_stt';
    const trustedBinding = bindTrustedOperation(feature);
    const inputPayload = { mode, text: params.text, voice: params.voice, audioFile: params.audioFile, model: params.model };
    authorizeModelInvocation({
      operationId: feature,
      trustedBinding,
      entryPoint: 'aiUsage.trackAudio',
      expectedModality,
      businessId,
      actorId: userId,
      actorAuthority: 'tenant_member',
      inputPayload,
    });

    const apiKey = this.requireDirectOpenAiKey();
    this.checkRateLimit(businessId);

    const creditCost = AI_CREDIT_COSTS[feature] || 1;
    await this.assertCreditsFor(businessId, feature, creditCost);

    const grant = authorizeModelInvocation({
      operationId: feature,
      trustedBinding,
      entryPoint: 'aiUsage.trackAudio',
      expectedModality,
      businessId,
      actorId: userId,
      actorAuthority: 'tenant_member',
      inputPayload,
      budget: { creditsAllowed: true, creditsNeeded: creditCost },
    });
    const inputDigest = computeInputDigest(inputPayload);

    const startTime = Date.now();
    const client = new OpenAI({
      apiKey,
      baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
    });

    try {
      verifyAuthorizationGrant(grant, {
        operationId: feature,
        businessId,
        inputDigest,
        modality: expectedModality,
      });
      recordModelProviderAttempt(grant, 'openai');

      let result: Buffer | string;
      let model = params.model || 'gpt-4o-mini-tts';
      let estimatedCost = 0;

      if (mode === 'tts') {
        const response = await client.audio.speech.create({
          model,
          voice: params.voice || 'alloy',
          input: params.text || '',
        });
        result = Buffer.from(await response.arrayBuffer());
        // TTS: $0.015 per 1k characters (approx)
        estimatedCost = ((params.text?.length || 0) / 1000) * 0.015;
      } else {
        const response = await client.audio.transcriptions.create({
          model: params.model || 'whisper-1',
          file: new File([params.audioFile! as unknown as BlobPart], params.fileName || 'audio.mp3', { type: 'audio/mp3' }),
        });
        result = response.text;
        model = params.model || 'whisper-1';
        // STT: $0.006 per minute (approx $0.0001 per second)
        estimatedCost = 0.0001;
      }
      recordModelProviderSuccess(grant, 'openai');

      const latencyMs = Date.now() - startTime;

      this.persistUsageLog(
        {
          businessId,
          userId: userId || undefined,
          feature,
          model,
          provider: 'openai',
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          estimatedCost: Math.round(estimatedCost * 10000) / 10000,
          creditsUsed: creditCost,
          latencyMs,
          taskCategory: mode === 'tts' ? 'content-generation' : 'extraction',
          metadata: { mode, voice: params.voice },
        },
        businessId,
        creditCost,
      ).catch((err) => this.logger.error(`Background usage log failed: ${(err as Error).message}`));
      return result;
    } catch (error: any) {
      if (isConstitutionalPolicyDenial(error) || error instanceof ForbiddenException) throw error;
      this.logger.error(`trackAudio failed for ${feature}: ${(error as Error).message}`);
      throw error;
    }
  }

  // ---------------------------------------------------------------------------
  // Usage persistence — fire-and-forget with retry so AI responses are never
  // blocked by logging hiccups.
  // ---------------------------------------------------------------------------

  private async persistUsageLog(
    data: {
      businessId: string;
      userId?: string;
      feature: string;
      model?: string;
      provider?: string;
      promptTokens: number;
      completionTokens: number;
      totalTokens: number;
      estimatedCost: number;
      creditsUsed: number;
      latencyMs?: number;
      fallbackUsed?: boolean;
      fallbackProvider?: string;
      taskCategory: string;
      metadata?: unknown;
    },
    businessId: string,
    creditCost: number,
  ): Promise<void> {
    return this.billingTrackingDelegate.persistUsageLog(data, businessId, creditCost);
  }

  /**
   * Fire-and-forget audio usage logger for services that already perform the
   * OpenAI audio call themselves.
   */
  trackAudioUsage(opts: {
    businessId: string;
    userId?: string;
    type: 'audio_tts' | 'audio_stt';
    model?: string;
    inputLength?: number;
    outputLength?: number;
    metadata?: Record<string, unknown>;
  }): void {
    return this.billingTrackingDelegate.trackAudioUsage(opts);
  }

  // ---------------------------------------------------------------------------
  // Legacy / alias tracking methods used by KEY Cortex services
  // ---------------------------------------------------------------------------

  async track(opts: {
    businessId: string;
    userId?: string;
    feature?: string;
    model?: string;
    tokensUsed?: number;
    promptTokens?: number;
    completionTokens?: number;
    durationMs?: number;
    cost?: number;
  }): Promise<void> {
    return this.billingTrackingDelegate.track(opts);
  }

  async log(opts: {
    businessId: string;
    userId?: string;
    feature?: string;
    model?: string;
    tokensUsed?: number;
    costUsd?: number;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    return this.billingTrackingDelegate.log(opts);
  }

  async trackText(opts: {
    businessId: string;
    userId?: string;
    type?: string;
    model?: string;
    inputTokens?: number;
    outputTokens?: number;
    estimatedCost?: number;
  }): Promise<void> {
    return this.billingTrackingDelegate.trackText(opts);
  }

  // ---------------------------------------------------------------------------
  // Alert thresholds
  // ---------------------------------------------------------------------------

  private async checkAlertThresholds(businessId: string, _creditCost: number): Promise<void> {
    return this.billingTrackingDelegate.checkAlertThresholds(businessId, _creditCost);
  }
}
