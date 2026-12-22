import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import type { LLMProviderCost } from '@prisma/client';

export interface RecordCostInput {
  businessId: string;
  sessionId?: string | null;
  provider: string;
  model: string;
  taskCategory: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  inputCost: number;
  outputCost: number;
  totalCost: number;
  latencyMs: number;
  fallbackUsed?: boolean;
  metadata?: Record<string, unknown> | null;
}

/**
 * USD per 1,000 tokens. The ONE price table (RR-UNKNOWN-COST-NOT-ZERO): the
 * gateway imports it, filterCandidatesByBudget, getBudgetStatus and the admin
 * spend view read it, and every routing judgement is made against it. Every
 * model this product can actually reach is listed.
 *
 * LAST VERIFIED AGAINST PROVIDER PRICING: 2026-08-04 (the chat rows, in the
 * gateway's table of that date; the embedding and audio rows measured on
 * production 2026-08-10). Re-verification against the providers' pricing pages
 * was not possible from the 2026-11-23 build environment (network allowlist);
 * the owner re-checks these at the next pricing review. A wrong price here is
 * a one-line edit; the safety property below (no $0 for an unknown model)
 * does not depend on which price is current.
 *
 * MEASURED ON PRODUCTION 2026-08-10: of 465 recorded AI calls, **374 reported a
 * cost of exactly $0.00** because `text-embedding-3-small` and
 * `gpt-4o-mini-tts` were absent from this table and the lookup fell through
 * to `|| { input: 0, output: 0 }`. Four fifths of the product's inference was
 * invisible to its own meter. A zero here is not a missing datum, it is a
 * wrong one: `AI_OVERAGE_RATE_TTD` bills customers for usage beyond their
 * plan, and gross margin per plan is computed from these numbers. So priceFor
 * never answers zero: an unpriced model is billed at the gpt-4o rate (the
 * deliberate overstatement, so a budget cannot be bypassed by an unknown
 * model) and every row written for it is marked `costStatus 'unpriced_estimate'`.
 *
 * Non-token-priced models (audio, embeddings) are still listed. Their per-token
 * rate is tiny but real, and listing them is what stops them silently
 * rejoining the zero bucket. Input-only models have output 0 by nature.
 */
export const TOKEN_COST_PER_1K: Record<string, { input: number; output: number }> = {
  // Chat / reasoning: 2026 frontier + legacy routing table models.
  'gpt-4.1': { input: 0.002, output: 0.008 },
  'gpt-4.1-mini': { input: 0.0004, output: 0.0016 },
  'gpt-4.1-nano': { input: 0.0001, output: 0.0004 },
  'gpt-4o': { input: 0.0025, output: 0.010 },
  'gpt-4o-mini': { input: 0.00015, output: 0.0006 },
  'claude-sonnet-4-6': { input: 0.003, output: 0.015 },
  'claude-haiku-4-5': { input: 0.0008, output: 0.004 },
  'claude-3-5-sonnet-20241022': { input: 0.003, output: 0.015 },
  'claude-3-5-haiku-20241022': { input: 0.0008, output: 0.004 },
  'gemini-2.5-flash': { input: 0.00015, output: 0.0006 },
  'gemini-2.0-flash': { input: 0.0001, output: 0.0004 },
  'gemini-2.5-pro': { input: 0.00125, output: 0.010 },
  'grok-3': { input: 0.003, output: 0.015 },
  'grok-3-mini': { input: 0.0003, output: 0.0005 },
  'grok-2': { input: 0.005, output: 0.015 },
  'grok-2-mini': { input: 0.001, output: 0.005 },
  'moonshot-v1-8k': { input: 0.003, output: 0.003 },
  'moonshot-v1-32k': { input: 0.006, output: 0.006 },
  'moonshot-v1-128k': { input: 0.012, output: 0.012 },

  // Embeddings. 374 of the 465 calls above, and every one of them recorded $0.
  // Input-only: there are no completion tokens, so output is 0 by nature rather
  // than by omission, which is exactly why the old fallback was undetectable.
  'text-embedding-3-small': { input: 0.00002, output: 0 },
  'text-embedding-3-large': { input: 0.00013, output: 0 },

  // Audio. Billed per minute upstream, not per token; these are the
  // token-equivalent rates the gateway records against so the model appears in
  // cost reporting at all. Approximate on purpose, and better than zero.
  'gpt-4o-mini-tts': { input: 0.0006, output: 0.012 },
  'gpt-realtime': { input: 0.005, output: 0.020 },
  'tts-1': { input: 0.015, output: 0 },
  'whisper-1': { input: 0.006, output: 0 },
};

/**
 * USD per 1,000 cached prompt input tokens (cache hit & cache write), per
 * provider prompt-caching schedules (RR-PROMPT-CACHE-PREFIX):
 *   OpenAI: 50% of input on cache read, no write surcharge.
 *   Anthropic: 10% of input on cache read, 125% of input on 5m ephemeral cache write.
 *   Gemini: 25% of input on cache read.
 */
export const CACHED_TOKEN_COST_PER_1K: Record<string, { cachedInput: number; cacheWrite: number }> = {
  'gpt-4.1': { cachedInput: 0.0005, cacheWrite: 0.002 },
  'gpt-4.1-mini': { cachedInput: 0.0001, cacheWrite: 0.0004 },
  'gpt-4.1-nano': { cachedInput: 0.000025, cacheWrite: 0.0001 },
  'gpt-4o': { cachedInput: 0.00125, cacheWrite: 0.0025 },
  'gpt-4o-mini': { cachedInput: 0.000075, cacheWrite: 0.00015 },
  'claude-sonnet-4-6': { cachedInput: 0.0003, cacheWrite: 0.00375 },
  'claude-haiku-4-5': { cachedInput: 0.00008, cacheWrite: 0.001 },
  'claude-3-5-sonnet-20241022': { cachedInput: 0.0003, cacheWrite: 0.00375 },
  'claude-3-5-haiku-20241022': { cachedInput: 0.00008, cacheWrite: 0.001 },
  'gemini-2.5-flash': { cachedInput: 0.0000375, cacheWrite: 0.00015 },
  'gemini-2.0-flash': { cachedInput: 0.000025, cacheWrite: 0.0001 },
  'gemini-2.5-pro': { cachedInput: 0.0003125, cacheWrite: 0.00125 },
};

/** The model an unpriced call is billed as: the most expensive common chat model, so the estimate overstates. */
export const UNPRICED_FALLBACK_MODEL = 'gpt-4o';

/** How a cost row was priced: 'priced' from the table; 'unpriced_estimate' when the model is not in it and the figure is the gpt-4o-rate estimate priceFor answers. */
export type CostStatus = 'priced' | 'unpriced_estimate';

/**
 * Models seen with no price, so the gap is reported once rather than per call.
 * Module-level and unbounded is fine: it holds model names, of which there are
 * a dozen, not a per-request value.
 */
const unpricedModelsWarned = new Set<string>();
const logger = new Logger('ModelPricing');

/**
 * Price for a model, never zero. The single lookup: a model in the table is
 * `priced`; any other is billed at UNPRICED_FALLBACK_MODEL's rate with
 * `priced: false`, and the gap is logged once per model.
 */
export function cachePriceFor(model: string): { cachedInput: number; cacheWrite: number } {
  const known = Object.hasOwn(TOKEN_COST_PER_1K, model) ? TOKEN_COST_PER_1K[model] : undefined;
  return cachedRatesFor(model, known?.input ?? TOKEN_COST_PER_1K[UNPRICED_FALLBACK_MODEL].input, Boolean(known));
}

function cachedRatesFor(model: string, baseInput: number, priced: boolean) {
  if (!priced) return CACHED_TOKEN_COST_PER_1K[UNPRICED_FALLBACK_MODEL];
  const c = Object.hasOwn(CACHED_TOKEN_COST_PER_1K, model) ? CACHED_TOKEN_COST_PER_1K[model] : undefined;
  return { cachedInput: c?.cachedInput ?? baseInput, cacheWrite: c?.cacheWrite ?? baseInput };
}

export function priceFor(model: string): { input: number; output: number; priced: boolean } {
  // Own keys only: a model named like an Object.prototype member is not a price.
  const known = Object.hasOwn(TOKEN_COST_PER_1K, model) ? TOKEN_COST_PER_1K[model] : undefined;
  if (known) return { ...known, priced: true };
  if (!unpricedModelsWarned.has(model)) {
    unpricedModelsWarned.add(model);
    logger.warn(
      `No token price for model "${model}": billing it at the ${UNPRICED_FALLBACK_MODEL} rate and marking its rows ` +
        `costStatus 'unpriced_estimate'. Add it to TOKEN_COST_PER_1K in llm-cost.service.ts.`,
    );
  }
  return { ...TOKEN_COST_PER_1K['gpt-4o'], priced: false };
}

/**
 * Computes exact USD input/output/total cost accounting for cached input tokens
 * (cache hits) and cache-creation tokens (cache writes). `promptTokens` is the
 * total prompt tokens (including cached + cacheWrite).
 */
export function computeTokenCost(
  model: string,
  tokens: {
    promptTokens: number;
    completionTokens: number;
    cachedPromptTokens?: number;
    cacheWriteTokens?: number;
  },
): { inputCost: number; outputCost: number; totalCost: number; priced: boolean } {
  const costs = priceFor(model);
  const cacheRates = cachedRatesFor(model, costs.input, costs.priced);
  const totalPrompt = Math.max(0, tokens.promptTokens);
  const cached = Math.min(totalPrompt, Math.max(0, tokens.cachedPromptTokens ?? 0));
  const cacheWrite = Math.min(Math.max(0, totalPrompt - cached), Math.max(0, tokens.cacheWriteTokens ?? 0));
  const uncached = Math.max(0, totalPrompt - cached - cacheWrite);

  const rawInput =
    (uncached / 1000) * costs.input +
    (cached / 1000) * cacheRates.cachedInput +
    (cacheWrite / 1000) * cacheRates.cacheWrite;
  const rawOutput = (Math.max(0, tokens.completionTokens) / 1000) * costs.output;

  return {
    inputCost: Math.round(rawInput * 10000) / 10000,
    outputCost: Math.round(rawOutput * 10000) / 10000,
    totalCost: Math.round((rawInput + rawOutput) * 10000) / 10000,
    priced: costs.priced,
  };
}

/** The costStatus a row for `model` carries. */
export function costStatusFor(model: string): CostStatus {
  return Object.hasOwn(TOKEN_COST_PER_1K, model) ? 'priced' : 'unpriced_estimate';
}

@Injectable()
export class LLMCostService {
  private readonly logger = new Logger(LLMCostService.name);

  constructor(private readonly prisma: PrismaService) {}

  computeCost(
    model: string,
    promptTokens: number,
    completionTokens: number,
    cache?: { cachedPromptTokens?: number; cacheWriteTokens?: number },
  ): { inputCost: number; outputCost: number; totalCost: number; priced: boolean } {
    // Never a silent zero: an unknown model is billed at the fallback rate
    // (overstated on purpose) and flagged, so the figure cannot pass for a
    // real one (RR-UNKNOWN-COST-NOT-ZERO). A pricing gap still never breaks an
    // AI response the user is waiting on, and llm-cost-coverage.spec.ts fails
    // the build for any model the routing table can reach that is missing.
    return computeTokenCost(model, {
      promptTokens,
      completionTokens,
      cachedPromptTokens: cache?.cachedPromptTokens,
      cacheWriteTokens: cache?.cacheWriteTokens,
    });
  }

  async recordCost(input: RecordCostInput): Promise<LLMProviderCost> {
    const metaCached = typeof input.metadata?.cachedPromptTokens === 'number' ? input.metadata.cachedPromptTokens : undefined;
    const metaWrite = typeof input.metadata?.cacheWriteTokens === 'number' ? input.metadata.cacheWriteTokens : undefined;
    const costs = this.computeCost(input.model, input.promptTokens, input.completionTokens, {
      cachedPromptTokens: metaCached,
      cacheWriteTokens: metaWrite,
    });
    return this.prisma.client.lLMProviderCost.create({
      data: {
        businessId: input.businessId,
        sessionId: input.sessionId ?? null,
        provider: input.provider,
        model: input.model,
        taskCategory: input.taskCategory,
        promptTokens: input.promptTokens,
        completionTokens: input.completionTokens,
        totalTokens: input.totalTokens,
        inputCost: input.inputCost || costs.inputCost,
        outputCost: input.outputCost || costs.outputCost,
        totalCost: input.totalCost || costs.totalCost,
        latencyMs: input.latencyMs,
        fallbackUsed: input.fallbackUsed ?? false,
        // Every row says how it was priced (RR-UNKNOWN-COST-NOT-ZERO).
        metadata: { ...(input.metadata ?? {}), costStatus: costStatusFor(input.model) },
      },
    });
  }

  async getCurrentMonthSpend(
    businessId: string,
  ): Promise<{ total: number; byProvider: Record<string, number> }> {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const [totalAgg, byProviderRaw] = await Promise.all([
      this.prisma.client.lLMProviderCost.aggregate({
        where: { businessId, createdAt: { gte: startOfMonth } },
        _sum: { totalCost: true },
      }),
      (this.prisma.client.lLMProviderCost.groupBy as any)({
        by: ['provider'],
        where: { businessId, createdAt: { gte: startOfMonth } },
        _sum: { totalCost: true },
      }),
    ]);

    const byProvider: Record<string, number> = {};
    for (const row of byProviderRaw as any[]) {
      byProvider[row.provider] = Number(row._sum?.totalCost ?? 0);
    }

    return {
      total: Number(totalAgg._sum.totalCost ?? 0),
      byProvider,
    };
  }
}
