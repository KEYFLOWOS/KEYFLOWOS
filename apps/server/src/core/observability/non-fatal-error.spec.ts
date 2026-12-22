import { describe, expect, it, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import { formatRedactedErrorMessage, logNonFatalError } from './non-fatal-error';

describe('logNonFatalError / formatRedactedErrorMessage', () => {
  it('redacts provider secrets, card numbers, and email addresses before logging', () => {
    const msg = formatRedactedErrorMessage(
      new Error('Failed for alice@example.com with AKIAIOSFODNN7EXAMPLE and card 4242 4242 4242 4242'),
    );
    expect(msg).not.toContain('alice@example.com');
    expect(msg).not.toContain('AKIAIOSFODNN7EXAMPLE');
    expect(msg).not.toContain('4242 4242 4242 4242');
    expect(msg).toContain('<address>');
    expect(msg).toContain('<secret>');
    expect(msg).toContain('<card>');
  });

  it('truncates oversized error strings to 500 chars and emits structured Logger.warn', () => {
    const spy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    try {
      const huge = 'x'.repeat(1000);
      logNonFatalError('test-scope', new Error(huge));
      expect(spy).toHaveBeenCalledTimes(1);
      const logged = String(spy.mock.calls[0][0]);
      expect(logged.startsWith('[test-scope] non-fatal error: ')).toBe(true);
      expect(logged.length).toBeLessThanOrEqual(540);
    } finally {
      spy.mockRestore();
    }
  });
});
