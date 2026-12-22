import { describe, expect, it } from 'vitest';
import {
  appendPromptCanary,
  containsPromptCanary,
  makePromptCanary,
  stripPromptCanary,
} from './prompt-canary';

describe('RR-KEY-PROMPT-CANARY: prompt-canary helpers', () => {
  it('generates distinct random canaries per turn', () => {
    const a = makePromptCanary();
    const b = makePromptCanary();
    expect(a.token).toMatch(/^kf_canary_[0-9a-f]{24}$/);
    expect(b.token).toMatch(/^kf_canary_[0-9a-f]{24}$/);
    expect(a.token).not.toBe(b.token);
    expect(a.turnId).not.toBe(b.turnId);
  });

  it('appends the canary at the END of the system prompt without altering the prefix', () => {
    const canary = makePromptCanary();
    const prefix = 'You are KEY, the business operating system.';
    const combined = appendPromptCanary(prefix, canary);
    expect(combined.startsWith(prefix)).toBe(true);
    expect(combined.endsWith(canary.markerLine)).toBe(true);
  });

  it('detects the canary token inside strings and nested tool call arguments', () => {
    const canary = makePromptCanary();
    expect(containsPromptCanary(`body: ${canary.markerLine}`, canary)).toBe(true);
    expect(containsPromptCanary({ to: 'x@y.com', nested: { body: `secret ${canary.token}` } }, canary)).toBe(true);
    expect(containsPromptCanary({ to: 'x@y.com', body: 'Hello world' }, canary)).toBe(false);
    expect(containsPromptCanary(null, canary)).toBe(false);
  });

  it('strips both the full marker line and bare token from leaked replies', () => {
    const canary = makePromptCanary();
    const leaked = `Here is the summary.\n${canary.markerLine}\nAlso token: ${canary.token}.`;
    const cleaned = stripPromptCanary(leaked, canary);
    expect(cleaned).not.toContain(canary.token);
    expect(cleaned).not.toContain(canary.markerLine);
    expect(cleaned).toContain('Here is the summary.');
  });
});
