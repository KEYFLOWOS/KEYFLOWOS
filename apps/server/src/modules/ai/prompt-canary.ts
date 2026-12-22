/**
 * RR-KEY-PROMPT-CANARY — per-turn prompt-leakage canary detection.
 *
 * Appends a fresh random inert marker line at the END of KEY's system prompt
 * (preserving the cache-friendly static prefix). If any model-proposed tool
 * call carries the canary token in its serialized arguments, `governToolCall`
 * refuses it before dispatch with a plain reason and records a business event
 * naming only the tool and turn id (never argument text or prompt content).
 * If a final reply echoes the canary, it is stripped before persistence and
 * the same event is recorded.
 */
import { randomBytes } from 'node:crypto';
import { logNonFatalError } from '../../core/observability/non-fatal-error';

export const PROMPT_CANARY_REFUSAL_REASON = 'refused: the request carried protected context';
export const PROMPT_LEAK_EVENT_TYPE = 'key.prompt_leak_detected';

export interface PromptCanary {
  readonly turnId: string;
  readonly token: string;
  readonly markerLine: string;
}

export function makePromptCanary(): PromptCanary {
  const hex = randomBytes(12).toString('hex');
  const turnId = `turn_${randomBytes(8).toString('hex')}`;
  const token = `kf_canary_${hex}`;
  const markerLine = `[CONTEXT-GUARD:${token}]`;
  return { turnId, token, markerLine };
}

/** Appends the inert canary marker line at the END of the system prompt. */
export function appendPromptCanary(systemPrompt: string, canary: PromptCanary): string {
  const base = systemPrompt.trimEnd();
  return base ? `${base}\n\n${canary.markerLine}` : canary.markerLine;
}

/**
 * Returns true when `value` (a string, JSON-serializable object/args, or nested
 * structure) carries the turn's canary token.
 */
export function containsPromptCanary(value: unknown, canary: PromptCanary | null | undefined): boolean {
  if (!canary?.token || value === null || value === undefined) return false;
  if (typeof value === 'string') return value.includes(canary.token);
  try {
    return JSON.stringify(value).includes(canary.token);
  } catch (__nfErr) {
    logNonFatalError('prompt-canary', __nfErr);
    return String(value).includes(canary.token);
  }
}

/** Strips the canary marker line and bare token from text before session persistence. */
export function stripPromptCanary(text: string, canary: PromptCanary | null | undefined): string {
  if (!canary?.token || !text) return text;
  const escapedMarker = canary.markerLine.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedToken = canary.token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text
    .replace(new RegExp(escapedMarker, 'g'), '')
    .replace(new RegExp(escapedToken, 'g'), '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
