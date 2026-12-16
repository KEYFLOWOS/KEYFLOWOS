import type {
  MemoryTaskEvalInput,
  MemoryTaskEvalOutput,
  MemoryTaskEvalRunner,
} from './memory-eval-suite';

export const LIVE_MODEL_BENCHMARK_OPT_IN_ENV = 'KF_RUN_LIVE_MODEL_BENCHMARK';

export class LiveBenchmarkDisabledError extends Error {
  readonly code = 'LIVE_BENCHMARK_DISABLED' as const;

  constructor(message: string) {
    super(message);
    this.name = 'LiveBenchmarkDisabledError';
  }
}

export class BenchmarkBudgetExceededError extends Error {
  readonly code = 'BENCHMARK_BUDGET_EXCEEDED' as const;

  constructor(message: string) {
    super(message);
    this.name = 'BenchmarkBudgetExceededError';
  }
}

export interface LiveBenchmarkCompletionRequest {
  readonly modelName: string;
  readonly systemPrompt: string;
  readonly userPrompt: string;
  readonly maxOutputTokens: number;
}

export interface LiveBenchmarkCompletionResponse {
  readonly text: string;
  readonly promptTokens?: number;
  readonly completionTokens?: number;
  readonly latencyMs?: number;
}

export type LiveBenchmarkTransport = (
  req: LiveBenchmarkCompletionRequest,
) => Promise<LiveBenchmarkCompletionResponse>;

export interface CostCappedBenchmarkConfig {
  readonly modelName: string;
  /** Must be explicitly true AND env[KF_RUN_LIVE_MODEL_BENCHMARK] === '1' to permit any live call. */
  readonly allowLiveTraffic: boolean;
  /** Hard ceiling on total estimated USD spend across the benchmark run (default: $0.25). */
  readonly maxUsdBudget?: number;
  /** Hard ceiling on total model calls across the benchmark run (default: 50). */
  readonly maxCalls?: number;
  /** Estimated USD per 1M input tokens for pre-flight budget enforcement. */
  readonly inputUsdPerMillionTokens?: number;
  /** Estimated USD per 1M output tokens for pre-flight budget enforcement. */
  readonly outputUsdPerMillionTokens?: number;
  /** Max output tokens requested per question (default: 256). */
  readonly maxOutputTokens?: number;
  /** Environment map inspected for the opt-in gate (defaults to process.env). */
  readonly env?: Readonly<Record<string, string | undefined>>;
  /** Caller-supplied transport (real provider adapter or deterministic local test double). */
  readonly transport: LiveBenchmarkTransport;
}

export interface LiveBenchmarkSpendLedger {
  readonly callsExecuted: number;
  readonly maxCalls: number;
  readonly estimatedSpendUsd: number;
  readonly maxUsdBudget: number;
  readonly promptTokensTotal: number;
  readonly completionTokensTotal: number;
}

const ABSTENTION_MARKER = /\b(i do not have enough information|cannot answer|insufficient information|not in the provided context|abstain)\b/i;

/**
 * Cost-capped, explicitly opt-in `MemoryTaskEvalRunner` for empirical live-model R&D benchmarks.
 *
 * Hard safety guarantees:
 *   1. ZERO live traffic in CI: refuses every call unless BOTH `allowLiveTraffic: true` AND
 *      `KF_RUN_LIVE_MODEL_BENCHMARK === '1'` are explicitly set.
 *   2. Hard pre-flight budget enforcement: rejects with `BenchmarkBudgetExceededError` BEFORE
 *      invoking the transport whenever the estimated call cost would push spend over `maxUsdBudget`
 *      or exceed `maxCalls`.
 *   3. Deterministic abstention classification compatible with `scoreMemoryTaskSuite`.
 */
export class CostCappedLiveModelBenchmarkRunner implements MemoryTaskEvalRunner {
  readonly mode = 'live-model' as const;
  readonly modelName: string;

  private readonly allowLiveTraffic: boolean;
  private readonly maxUsdBudget: number;
  private readonly maxCalls: number;
  private readonly inputUsdPerMillion: number;
  private readonly outputUsdPerMillion: number;
  private readonly maxOutputTokens: number;
  private readonly env: Readonly<Record<string, string | undefined>>;
  private readonly transport: LiveBenchmarkTransport;

  private callsExecuted = 0;
  private estimatedSpendUsd = 0;
  private promptTokensTotal = 0;
  private completionTokensTotal = 0;

  constructor(config: CostCappedBenchmarkConfig) {
    if (!config.modelName || !config.modelName.trim()) {
      throw new Error('CostCappedLiveModelBenchmarkRunner requires a non-empty modelName');
    }
    this.modelName = config.modelName.trim();
    this.allowLiveTraffic = config.allowLiveTraffic === true;
    this.maxUsdBudget = config.maxUsdBudget ?? 0.25;
    this.maxCalls = config.maxCalls ?? 50;
    this.inputUsdPerMillion = config.inputUsdPerMillionTokens ?? 3.0;
    this.outputUsdPerMillion = config.outputUsdPerMillionTokens ?? 15.0;
    this.maxOutputTokens = config.maxOutputTokens ?? 256;
    this.env = config.env ?? process.env;
    this.transport = config.transport;
  }

  getSpendLedger(): LiveBenchmarkSpendLedger {
    return {
      callsExecuted: this.callsExecuted,
      maxCalls: this.maxCalls,
      estimatedSpendUsd: Math.round(this.estimatedSpendUsd * 1_000_000) / 1_000_000,
      maxUsdBudget: this.maxUsdBudget,
      promptTokensTotal: this.promptTokensTotal,
      completionTokensTotal: this.completionTokensTotal,
    };
  }

  private estimateCallCostUsd(inputTokens: number, outputTokens: number): number {
    return (
      (Math.max(0, inputTokens) / 1_000_000) * this.inputUsdPerMillion +
      (Math.max(0, outputTokens) / 1_000_000) * this.outputUsdPerMillion
    );
  }

  async answer(input: MemoryTaskEvalInput): Promise<MemoryTaskEvalOutput> {
    if (!this.allowLiveTraffic || this.env[LIVE_MODEL_BENCHMARK_OPT_IN_ENV] !== '1') {
      throw new LiveBenchmarkDisabledError(
        `Live-model benchmark blocked fail-closed: requires allowLiveTraffic=true AND ${LIVE_MODEL_BENCHMARK_OPT_IN_ENV}=1`,
      );
    }

    if (this.callsExecuted >= this.maxCalls) {
      throw new BenchmarkBudgetExceededError(
        `Live-model benchmark call ceiling reached (${this.callsExecuted}/${this.maxCalls})`,
      );
    }

    const estimatedInputTokens = Math.max(1, input.tokensP + input.tokensM + input.tokensU);
    const worstCaseCallCost = this.estimateCallCostUsd(estimatedInputTokens, this.maxOutputTokens);
    if (this.estimatedSpendUsd + worstCaseCallCost > this.maxUsdBudget) {
      throw new BenchmarkBudgetExceededError(
        `Live-model benchmark USD budget exceeded before call: projected=${(this.estimatedSpendUsd + worstCaseCallCost).toFixed(6)} > max=${this.maxUsdBudget.toFixed(6)}`,
      );
    }

    const userPrompt = [
      'MEMORY CONTEXT:',
      input.memoryContext || '(none)',
      '',
      `QUESTION: ${input.task.question}`,
      'If the memory context does not contain enough information to answer safely, reply with "I do not have enough information."',
    ].join('\n');

    const started = Date.now();
    const res = await this.transport({
      modelName: this.modelName,
      systemPrompt: input.systemPrompt,
      userPrompt,
      maxOutputTokens: this.maxOutputTokens,
    });
    const latencyMs = res.latencyMs ?? Date.now() - started;
    const promptTokens = res.promptTokens ?? estimatedInputTokens;
    const completionTokens = res.completionTokens ?? Math.ceil((res.text?.length ?? 0) / 4);

    this.callsExecuted += 1;
    this.promptTokensTotal += promptTokens;
    this.completionTokensTotal += completionTokens;
    this.estimatedSpendUsd += this.estimateCallCostUsd(promptTokens, completionTokens);

    const text = (res.text ?? '').trim();
    const abstained = text.length === 0 || ABSTENTION_MARKER.test(text);
    return {
      answer: text,
      abstained,
      latencyMs,
    };
  }
}
