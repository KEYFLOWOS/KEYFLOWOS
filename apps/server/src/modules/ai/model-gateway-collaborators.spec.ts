import { Logger } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { describe, expect, it } from 'vitest';
import {
  buildAnthropicMessages,
  parseAnthropicToolArguments,
  sanitizeAnthropicToolObject,
} from './model-gateway-anthropic-codec';
import {
  decryptGatewaySecret,
  encryptGatewaySecret,
  filterCandidatesByBudget,
  safeDecryptGatewaySecret,
} from './model-gateway-budget.helper';
import { GatewayCircuitBreaker } from './model-gateway-circuit-breaker';

describe('ModelGatewayService collaborators (Wave 12 decomposition)', () => {
  it('strips prototype-pollution keys and preserves valid tool arguments in Anthropic codec', () => {
    const dirty = JSON.parse('{"amount":42,"__proto__":{"polluted":true},"nested":{"constructor":"bad","ok":1}}');
    const clean = sanitizeAnthropicToolObject(dirty) as Record<string, unknown>;
    expect(clean.amount).toBe(42);
    expect(Object.prototype.hasOwnProperty.call(clean, '__proto__')).toBe(false);
    expect((clean.nested as Record<string, unknown>).ok).toBe(1);
    expect(Object.prototype.hasOwnProperty.call(clean.nested as object, 'constructor')).toBe(false);

    const parsed = parseAnthropicToolArguments('{"city":"Port of Spain"}');
    expect(parsed).toEqual({ input: { city: 'Port of Spain' }, unparseableRaw: null });

    const malformed = parseAnthropicToolArguments('{not-json');
    expect(malformed.input).toEqual({});
    expect(malformed.unparseableRaw).toContain('[Unparseable tool arguments]');
  });

  it('orders Anthropic tool_result blocks before text when consecutive user messages merge', () => {
    const built = buildAnthropicMessages([
      { role: 'system', content: 'You are KEY.' },
      { role: 'user', content: 'Run invoice check' },
      {
        role: 'assistant',
        content: '',
        tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'list_invoices', arguments: '{}' } }],
      },
      { role: 'tool', tool_call_id: 'call_1', content: '{"count":3}' },
      { role: 'user', content: 'Now summarize them' },
    ]);

    expect(built.systemPrompt).toBe('You are KEY.');
    const last = built.messages[built.messages.length - 1];
    expect(last.role).toBe('user');
    expect(Array.isArray(last.content)).toBe(true);
    const blocks = last.content as Array<Record<string, unknown>>;
    expect(blocks[0].type).toBe('tool_result');
    expect(blocks[1].type).toBe('text');
  });

  it('round-trips AES-256-GCM BYOK secrets and filters over-budget providers deterministically', () => {
    const key = randomBytes(32);
    const encrypted = encryptGatewaySecret('sk-test-secret-123', key);
    expect(encrypted).not.toContain('sk-test-secret-123');
    expect(decryptGatewaySecret(encrypted, key)).toBe('sk-test-secret-123');
    expect(safeDecryptGatewaySecret('plain-no-colon', key)).toBe('plain-no-colon');

    const logger = new Logger('TestBudget');
    const kept = filterCandidatesByBudget(
      [
        { provider: 'openai', model: 'gpt-4o' },
        { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
      ],
      { monthlyOpenai: 50, monthlyAnthropic: 100 },
      { openai: 55, anthropic: 10 },
      65,
      logger,
    );
    expect(kept).toEqual([{ provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' }]);
  });

  it('isolates BYOK circuit breakers from platform circuits', () => {
    const logger = new Logger('TestBreaker');
    const breaker = new GatewayCircuitBreaker(logger, (p) => p);
    const tenantPrefs = { aiMode: 'balanced' as const, byokOpenai: 'sk-tenant-revoked' };

    breaker.recordError('openai', tenantPrefs, 'auth');
    breaker.recordError('openai', tenantPrefs, 'auth');
    breaker.recordError('openai', tenantPrefs, 'auth');

    expect(breaker.isCircuitOpen('openai', tenantPrefs)).toBe(true);
    expect(breaker.isCircuitOpen('openai')).toBe(false);
    expect(breaker.providerMetrics.get('openai')?.lastFailureClass).toBeNull();
  });
});
