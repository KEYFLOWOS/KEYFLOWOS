/**
 * Twelve-Factor Process Bulkhead (`KEYFLOW_PROCESS_ROLE`, DM-02).
 *
 * Research grounding:
 * - Wiggins (2011), "The Twelve-Factor App" — Factor VI (Processes) & Factor VIII (Concurrency):
 *   scale out horizontally via the process model by splitting HTTP request handling (`api`)
 *   from background scheduled/queue workers (`worker`).
 * - Nygard (2018), "Release It! Design and Deploy Production-Ready Software" — Bulkhead Pattern:
 *   isolate latency-sensitive customer HTTP replicas from background cron/analytics bursts so a
 *   runaway scheduler cannot exhaust connection pools or event-loop budget for live API traffic.
 *
 * Modes:
 * - `all`    (default when unset/blank): runs both HTTP server and background schedulers.
 *            Preserves 100% backward compatibility for single-process local dev and current deploys.
 * - `api`    HTTP API replica only: serves HTTP traffic, disables all in-process schedulers,
 *            `@Cron` handlers, interval timers, and BullMQ repeatable seeding via `schedulersDisabled()`.
 * - `worker` Background worker replica only: boots a headless Nest `ApplicationContext` (no public
 *            HTTP listener) with graceful shutdown hooks, running schedulers & queue workers.
 */

export type ProcessRole = 'all' | 'api' | 'worker';

export const VALID_PROCESS_ROLES: readonly ProcessRole[] = Object.freeze([
  'all',
  'api',
  'worker',
]);

const VALID_ROLE_SET: ReadonlySet<string> = new Set(VALID_PROCESS_ROLES);

/**
 * Resolves `KEYFLOW_PROCESS_ROLE` fail-closed.
 * Unset or blank defaults to `'all'`. Any unrecognized value throws an explicit Error.
 */
export function resolveProcessRole(env: NodeJS.ProcessEnv = process.env): ProcessRole {
  const raw = env.KEYFLOW_PROCESS_ROLE;
  if (raw === undefined || raw.trim() === '') {
    return 'all';
  }
  const normalized = raw.trim().toLowerCase();
  if (!VALID_ROLE_SET.has(normalized)) {
    throw new Error(
      `KEYFLOW_PROCESS_ROLE: invalid value "${raw.trim()}" — expected one of ${VALID_PROCESS_ROLES.join(', ')}`,
    );
  }
  return normalized as ProcessRole;
}

/**
 * Non-throwing validation helper used by `validateServerEnv()` so invalid role
 * configuration surfaces alongside all other boot env errors before NestFactory boots.
 */
export function validateProcessRoleEnv(env: NodeJS.ProcessEnv = process.env): string[] {
  try {
    resolveProcessRole(env);
    return [];
  } catch (err) {
    return [err instanceof Error ? err.message : String(err)];
  }
}

/** True when this process replica should bind and serve the HTTP API listener. */
export function shouldRunHttpServer(role: ProcessRole): boolean {
  return role === 'all' || role === 'api';
}

/** True when this process replica is permitted to run schedulers, crons, and BullMQ repeatables. */
export function shouldRunSchedulers(role: ProcessRole): boolean {
  return role === 'all' || role === 'worker';
}
