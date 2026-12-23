import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ModelGatewayService } from './model-gateway.service';
import { priceFor, costStatusFor, TOKEN_COST_PER_1K } from './llm-cost.service';
import { getModelLifecycleEntry } from './model-lifecycle-catalog';

describe('Sovereign Local-First Native AI Routing & Cost Floor', () => {
  const savedEnv: Record<string, string | undefined> = {};
  const envKeys = [
    'KEYFLOW_NATIVE_AI_FIRST',
    'KEYFLOW_NATIVE_AI_URL',
    'NATIVE_AI_BASE_URL',
    'KEYFLOW_NATIVE_AI_MODEL',
    'NATIVE_AI_API_KEY',
    'AI_INTEGRATIONS_OPENAI_API_KEY',
  ];

  beforeEach(() => {
    for (const k of envKeys) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
  });

  const makeGateway = () =>
    new ModelGatewayService({} as any, {} as any, {} as any);

  it('prices all registered sovereign local models without falling back to gpt-4o rates', () => {
    const localModels = [
      'key-mesh-auto',
      'qwen3-8b-q4',
      'qwen2.5-14b-q4',
      'qwen2.5-coder-14b-q4',
    ];
    for (const model of localModels) {
      expect(costStatusFor(model)).toBe('priced');
      const rate = priceFor(model);
      expect(rate.input).toBeGreaterThan(0);
      expect(rate.output).toBeGreaterThan(0);
      expect(rate.input).toBeLessThan(TOKEN_COST_PER_1K['gpt-4o-mini'].input);
      expect(getModelLifecycleEntry('native', model)).toBeDefined();
    }
    expect(costStatusFor('native-llm')).toBe('unpriced_estimate');
  });

  it('keeps default cloud routing unchanged when KEYFLOW_NATIVE_AI_FIRST is unset', () => {
    process.env.KEYFLOW_NATIVE_AI_URL = 'http://127.0.0.1:4747/v1';
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY = 'sk-test';
    const gw = makeGateway();
    const strategy = (gw as any).resolveStrategy(
      { businessId: 'b1', taskCategory: 'general', messages: [], operationId: 'key_chat_completion' },
      'balanced',
      { aiMode: 'balanced' },
    );
    expect(strategy.primary.provider).toBe('openai');
  });

  it('promotes native to primary with cloud fallbacks when KEYFLOW_NATIVE_AI_FIRST=true and URL is set', () => {
    process.env.KEYFLOW_NATIVE_AI_FIRST = 'true';
    process.env.KEYFLOW_NATIVE_AI_URL = 'http://127.0.0.1:4747/v1';
    process.env.KEYFLOW_NATIVE_AI_MODEL = 'qwen2.5-coder-14b-q4';
    const gw = makeGateway();
    const strategy = (gw as any).resolveStrategy(
      { businessId: 'b1', taskCategory: 'code', messages: [], operationId: 'key_chat_completion' },
      'balanced',
      { aiMode: 'balanced' },
    );
    expect(strategy.primary).toEqual({ provider: 'native', model: 'qwen2.5-coder-14b-q4' });
    expect(strategy.fallbacks.length).toBeGreaterThan(0);
    expect(strategy.fallbacks.some((f: any) => f.provider === 'openai' || f.provider === 'anthropic')).toBe(true);
  });

  it('recognizes NATIVE_AI_BASE_URL and falls back cleanly to cloud when no native URL is set', () => {
    process.env.KEYFLOW_NATIVE_AI_FIRST = 'true';
    const gwUnconfigured = makeGateway();
    const cloudStrategy = (gwUnconfigured as any).resolveStrategy(
      { businessId: 'b1', taskCategory: 'general', messages: [], operationId: 'key_chat_completion' },
      'balanced',
      { aiMode: 'balanced' },
    );
    expect(cloudStrategy.primary.provider).toBe('openai');

    process.env.NATIVE_AI_BASE_URL = 'http://127.0.0.1:1234/v1';
    const gwConfigured = makeGateway();
    const localStrategy = (gwConfigured as any).resolveStrategy(
      { businessId: 'b1', taskCategory: 'general', messages: [], operationId: 'key_chat_completion' },
      'balanced',
      { aiMode: 'balanced' },
    );
    expect(localStrategy.primary).toEqual({ provider: 'native', model: 'key-mesh-auto' });
  });

  it('respects explicit per-request providerOverride and modelOverride over KEYFLOW_NATIVE_AI_FIRST', () => {
    process.env.KEYFLOW_NATIVE_AI_FIRST = 'true';
    process.env.KEYFLOW_NATIVE_AI_URL = 'http://127.0.0.1:4747/v1';
    const gw = makeGateway();
    const strategy = (gw as any).resolveStrategy(
      {
        businessId: 'b1',
        taskCategory: 'reasoning',
        messages: [],
        operationId: 'key_chat_completion',
        providerOverride: 'anthropic',
        modelOverride: 'claude-3-5-sonnet-20241022',
      },
      'balanced',
      { aiMode: 'balanced' },
    );
    expect(strategy.primary).toEqual({ provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' });
  });
});
