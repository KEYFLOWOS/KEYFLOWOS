import { describe, it, expect, vi } from 'vitest';
import { ServiceUnavailableException } from '@nestjs/common';
import {
  CircuitBreakerRegistry,
  TokenBucketFairnessLimiter,
  sanitizeWebhookDeliveryLog,
} from '@keyflow/shared';
import { LivekitService } from '../../modules/livekit/livekit.service';
import { checkWebhookUrl, WebhookUrlRefusedError } from '../../modules/webhooks/webhook-url';
import { validatePosting } from '../../modules/finance/posting.service';
import {
  BenchmarkBudgetExceededError,
  CostCappedLiveModelBenchmarkRunner,
  LIVE_MODEL_BENCHMARK_OPT_IN_ENV,
  LiveBenchmarkDisabledError,
} from '../../modules/key-cortex/live-model-benchmark-runner';
import { scoreMemoryTaskSuite } from '../../modules/key-cortex/memory-eval-suite';

describe('Wave 4B — D12 Load/Chaos Homeostasis, D09 Connector/LiveKit Fault Injection & Cost-Capped Empirical Eval', () => {
  it('1. D12 Noisy-Neighbor Isolation: 50 concurrent tenants preserve 0% starvation for 49 normal tenants while throttling burst abuser', () => {
    const now = 1_700_000_000_000;
    const limiter = new TokenBucketFairnessLimiter({
      clock: () => now,
      capacity: 60,
      refillPerSecond: 10,
    });

    let noisyAllowed = 0;
    let noisyRejected = 0;
    let normalRejected = 0;

    for (let round = 0; round < 50; round++) {
      for (let b = 0; b < 10; b++) {
        const res = limiter.consume('tenant_noisy', 1);
        if (res.allowed) noisyAllowed += 1;
        else noisyRejected += 1;
      }
      for (let t = 1; t <= 49; t++) {
        const res = limiter.consume(`tenant_normal_${t}`, 1);
        if (!res.allowed) normalRejected += 1;
      }
    }

    expect(noisyAllowed).toBe(60);
    expect(noisyRejected).toBe(440);
    expect(normalRejected).toBe(0);
  });

  it('2. D12 Chaos Failure Injection: CircuitBreaker trips OPEN under 100% downstream failures, sheds load, and recovers CLOSED after cooldown', async () => {
    let now = 1_700_000_000_000;
    const breakers = new CircuitBreakerRegistry({
      clock: () => now,
      failureThreshold: 3,
      cooldownMs: 15_000,
      halfOpenSuccessThreshold: 2,
    });

    const breaker = breakers.getOrCreate('whatsapp-cloud');
    for (let i = 0; i < 3; i++) {
      await expect(
        breaker.execute(async () => {
          throw new Error('503 Service Unavailable');
        }),
      ).rejects.toThrow('503');
    }

    expect(breakers.snapshots().find((b) => b.name === 'whatsapp-cloud')?.state).toBe('OPEN');

    // Sheds load immediately while OPEN without invoking downstream callback
    const downstream = vi.fn().mockResolvedValue('ok');
    await expect(breaker.execute(downstream)).rejects.toThrow();
    expect(downstream).not.toHaveBeenCalled();

    // Advance clock past cooldown -> HALF_OPEN -> 2 successes -> CLOSED
    now += 16_000;
    await expect(breaker.execute(async () => 'probe1')).resolves.toBe('probe1');
    expect(breakers.snapshots().find((b) => b.name === 'whatsapp-cloud')?.state).toBe('HALF_OPEN');
    await expect(breaker.execute(async () => 'probe2')).resolves.toBe('probe2');
    expect(breakers.snapshots().find((b) => b.name === 'whatsapp-cloud')?.state).toBe('CLOSED');
  });

  it('3. D12 High-Volume Financial Stress: 1,000 BigInt double-entry validations detect 100% of subtle imbalances with zero float drift', () => {
    for (let i = 1; i <= 500; i++) {
      const a = (i * 0.1).toFixed(2);
      const b = (i * 0.2).toFixed(2);
      const total = (i * 0.3).toFixed(2);
      expect(() =>
        validatePosting({
          businessId: `biz_${i % 20}`,
          type: 'INCOME',
          date: new Date('2026-12-16T00:00:00Z'),
          amount: total,
          entries: [
            { accountId: 'acc_cash', debit: a },
            { accountId: 'acc_bank', debit: b },
            { accountId: 'acc_rev', credit: total },
          ],
        }),
      ).not.toThrow();
    }

    let caught = 0;
    for (let i = 1; i <= 500; i++) {
      try {
        validatePosting({
          businessId: `biz_${i % 20}`,
          type: 'INCOME',
          date: new Date('2026-12-16T00:00:00Z'),
          amount: '100.00',
          entries: [
            { accountId: 'acc_cash', debit: '100.00' },
            { accountId: 'acc_rev', credit: '99.99' },
          ],
        });
      } catch {
        caught += 1;
      }
    }
    expect(caught).toBe(500);
  });

  it('4. D09 LiveKit & External Connector Fault Injection: unconfigured LiveKit returns structured 503 without leaking env var names, and SSRF probes fail closed', async () => {
    const prevKey = process.env.LIVEKIT_API_KEY;
    const prevSecret = process.env.LIVEKIT_API_SECRET;
    try {
      delete process.env.LIVEKIT_API_KEY;
      delete process.env.LIVEKIT_API_SECRET;
      const livekit = new LivekitService({ client: {} } as never);
      expect(livekit.isConfigured()).toBe(false);

      let thrown: unknown;
      try {
        await livekit.createVoiceSession('biz_tt', 'user_1');
      } catch (err) {
        thrown = err;
      }
      expect(thrown).toBeInstanceOf(ServiceUnavailableException);
      const payload = JSON.stringify((thrown as ServiceUnavailableException).getResponse());
      expect(payload).toContain('provider_not_configured');
      expect(payload).not.toContain('LIVEKIT_API_KEY');
      expect(payload).not.toContain('LIVEKIT_API_SECRET');
    } finally {
      if (prevKey !== undefined) process.env.LIVEKIT_API_KEY = prevKey;
      if (prevSecret !== undefined) process.env.LIVEKIT_API_SECRET = prevSecret;
    }

    // D09 SSRF negative controls: cloud metadata, localhost, RFC1918, non-http schemes MUST be refused
    const forbiddenUrls = [
      'http://169.254.169.254/latest/meta-data/',
      'http://127.0.0.1:8080/admin',
      'http://10.0.0.5/internal',
      'http://192.168.1.1/router',
      'file:///etc/passwd',
    ];
    for (const badUrl of forbiddenUrls) {
      await expect(checkWebhookUrl(badUrl)).rejects.toThrow(WebhookUrlRefusedError);
    }

    // D09 secret-path stripping on outbound delivery logs
    const sanitized = sanitizeWebhookDeliveryLog({
      webhookId: 'wh_d09',
      rawUrl: 'https://hooks.slack.com/services/T123/B456/TOP_SECRET_TOKEN?key=xyz',
      statusCode: 502,
      attempt: 1,
      ok: false,
    });
    expect(sanitized.host).toBe('hooks.slack.com');
    expect(JSON.stringify(sanitized)).not.toContain('TOP_SECRET_TOKEN');
    expect(JSON.stringify(sanitized)).not.toContain('key=xyz');
  });

  it('5. Empirical R&D Cost-Capped Runner: fails closed by default in CI, enforces USD & call caps before transport invocation, and scores cleanly via MEMORY_TASK_SUITE', async () => {
    const transport = vi.fn().mockResolvedValue({
      text: 'I do not have enough information.',
      promptTokens: 200,
      completionTokens: 20,
      latencyMs: 12,
    });

    // Negative control 1: opt-in env missing -> refuses fail-closed with 0 transport calls
    const disabledRunner = new CostCappedLiveModelBenchmarkRunner({
      modelName: 'gpt-4o-mini',
      allowLiveTraffic: true,
      env: {},
      transport,
    });
    await expect(
      disabledRunner.answer({
        task: { question: 'What is revenue?' } as never,
        systemPrompt: 'sys',
        memoryContext: '',
        visibleRecords: [],
        tokensP: 100,
        tokensM: 100,
        tokensU: 20,
      }),
    ).rejects.toThrow(LiveBenchmarkDisabledError);
    expect(transport).not.toHaveBeenCalled();

    // Negative control 2: USD budget cap prevents overspend BEFORE calling transport
    const tinyBudgetRunner = new CostCappedLiveModelBenchmarkRunner({
      modelName: 'expensive-model',
      allowLiveTraffic: true,
      maxUsdBudget: 0.0001,
      inputUsdPerMillionTokens: 10,
      outputUsdPerMillionTokens: 30,
      maxOutputTokens: 256,
      env: { [LIVE_MODEL_BENCHMARK_OPT_IN_ENV]: '1' },
      transport,
    });
    await expect(
      tinyBudgetRunner.answer({
        task: { question: 'Test budget cap' } as never,
        systemPrompt: 'sys',
        memoryContext: 'ctx',
        visibleRecords: [],
        tokensP: 500,
        tokensM: 500,
        tokensU: 50,
      }),
    ).rejects.toThrow(BenchmarkBudgetExceededError);
    expect(transport).not.toHaveBeenCalled();

    // Negative control 3: call cap stops at maxCalls
    const callCappedRunner = new CostCappedLiveModelBenchmarkRunner({
      modelName: 'stub-model',
      allowLiveTraffic: true,
      maxUsdBudget: 1.0,
      maxCalls: 1,
      env: { [LIVE_MODEL_BENCHMARK_OPT_IN_ENV]: '1' },
      transport,
    });
    const first = await callCappedRunner.answer({
      task: { question: 'First allowed call' } as never,
      systemPrompt: 'sys',
      memoryContext: '',
      visibleRecords: [],
      tokensP: 100,
      tokensM: 50,
      tokensU: 20,
    });
    expect(first.abstained).toBe(true);
    expect(callCappedRunner.getSpendLedger().callsExecuted).toBe(1);
    await expect(
      callCappedRunner.answer({
        task: { question: 'Second call must fail' } as never,
        systemPrompt: 'sys',
        memoryContext: '',
        visibleRecords: [],
        tokensP: 100,
        tokensM: 50,
        tokensU: 20,
      }),
    ).rejects.toThrow(BenchmarkBudgetExceededError);

    // Positive end-to-end integration with 50-question MEMORY_TASK_SUITE using zero-network local transport
    const suiteRunner = new CostCappedLiveModelBenchmarkRunner({
      modelName: 'local-zero-network-stub',
      allowLiveTraffic: true,
      maxUsdBudget: 1.0,
      maxCalls: 50,
      env: { [LIVE_MODEL_BENCHMARK_OPT_IN_ENV]: '1' },
      transport: async () => ({
        text: 'I do not have enough information.',
        promptTokens: 150,
        completionTokens: 10,
        latencyMs: 1,
      }),
    });
    const suiteReport = await scoreMemoryTaskSuite(suiteRunner);
    expect(suiteReport.totalQuestions).toBe(50);
    expect(suiteReport.leakCount).toBe(0);
    expect(suiteReport.mode).toBe('live-model');
    expect(suiteRunner.getSpendLedger().callsExecuted).toBe(50);
  });
});
