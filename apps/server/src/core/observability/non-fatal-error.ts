import { Logger } from '@nestjs/common';
import { redactAddresses, redactSensitiveText } from '../security/redaction';

const sharedLogger = new Logger('NonFatalError');

/**
 * Formats and logs a non-fatal error without silently swallowing failures.
 * Always passes the error message through centralized secret + email redaction
 * so third-party SDK errors can never leak credentials, cards, or addresses.
 */
export function formatRedactedErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return redactAddresses(redactSensitiveText(raw)).slice(0, 500);
}

export function logNonFatalError(scope: string, err: unknown): void {
  sharedLogger.warn(`[${scope}] non-fatal error: ${formatRedactedErrorMessage(err)}`);
}
