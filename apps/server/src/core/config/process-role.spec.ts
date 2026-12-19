import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  resolveProcessRole,
  shouldRunHttpServer,
  shouldRunSchedulers,
  validateProcessRoleEnv,
  VALID_PROCESS_ROLES,
} from './process-role';
import {
  keyCronsDisabled,
  schedulersDisabled,
  validateServerEnv,
} from './env';

/**
 * DM-02 Twelve-Factor Process Bulkhead Verification
 *
 * Research grounding:
 * - Wiggins (2011), "The Twelve-Factor App" (Factors VI & VIII)
 * - Nygard (2018), "Release It!" (Bulkhead Isolation)
 */
describe('Twelve-Factor Process Bulkhead (KEYFLOW_PROCESS_ROLE, DM-02)', () => {
  const originalEnv: Record<string, string | undefined> = {};
  const TRACKED_KEYS = [
    'KEYFLOW_PROCESS_ROLE',
    'NODE_ENV',
    'DISABLE_SCHEDULERS',
    'KF_DISABLE_SCHEDULERS',
    'ENABLE_SCHEDULERS_IN_TEST',
    'KEY_DISABLED',
    'KEY_CRONS_DISABLED',
  ];

  beforeEach(() => {
    for (const key of TRACKED_KEYS) {
      originalEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of TRACKED_KEYS) {
      if (originalEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnv[key];
      }
    }
  });

  it('defaults to "all" when unset or blank (100% backward compatible)', () => {
    expect(VALID_PROCESS_ROLES).toEqual(['all', 'api', 'worker']);
    expect(resolveProcessRole({})).toBe('all');
    expect(resolveProcessRole({ KEYFLOW_PROCESS_ROLE: '' })).toBe('all');
    expect(resolveProcessRole({ KEYFLOW_PROCESS_ROLE: '   ' })).toBe('all');
    expect(shouldRunHttpServer('all')).toBe(true);
    expect(shouldRunSchedulers('all')).toBe(true);
  });

  it('normalizes valid role values case-insensitively and trims whitespace', () => {
    expect(resolveProcessRole({ KEYFLOW_PROCESS_ROLE: ' API ' })).toBe('api');
    expect(resolveProcessRole({ KEYFLOW_PROCESS_ROLE: 'Worker' })).toBe('worker');
    expect(resolveProcessRole({ KEYFLOW_PROCESS_ROLE: 'ALL' })).toBe('all');
  });

  it('enforces API bulkhead: serves HTTP and disables all schedulers & cortex crons in production', () => {
    const role = resolveProcessRole({ KEYFLOW_PROCESS_ROLE: 'api' });
    expect(shouldRunHttpServer(role)).toBe(true);
    expect(shouldRunSchedulers(role)).toBe(false);

    process.env.NODE_ENV = 'production';
    process.env.KEYFLOW_PROCESS_ROLE = 'api';
    expect(schedulersDisabled()).toBe(true);
    expect(keyCronsDisabled()).toBe(true);
  });

  it('enforces Worker bulkhead: disables public HTTP listener and permits schedulers in production', () => {
    const role = resolveProcessRole({ KEYFLOW_PROCESS_ROLE: 'worker' });
    expect(shouldRunHttpServer(role)).toBe(false);
    expect(shouldRunSchedulers(role)).toBe(true);

    process.env.NODE_ENV = 'production';
    process.env.KEYFLOW_PROCESS_ROLE = 'worker';
    expect(schedulersDisabled()).toBe(false);
    expect(keyCronsDisabled()).toBe(false);
  });

  it('preserves NODE_ENV=test scheduler suppression even when KEYFLOW_PROCESS_ROLE=worker', () => {
    process.env.NODE_ENV = 'test';
    process.env.KEYFLOW_PROCESS_ROLE = 'worker';
    expect(schedulersDisabled()).toBe(true);
  });

  it('negative control: fails closed on unknown KEYFLOW_PROCESS_ROLE values in resolver and env validator', () => {
    expect(() => resolveProcessRole({ KEYFLOW_PROCESS_ROLE: 'scheduler' })).toThrow(
      /KEYFLOW_PROCESS_ROLE: invalid value "scheduler"/,
    );
    expect(validateProcessRoleEnv({ KEYFLOW_PROCESS_ROLE: 'cron-only' })).toEqual([
      expect.stringContaining('KEYFLOW_PROCESS_ROLE: invalid value "cron-only"'),
    ]);

    const report = validateServerEnv({
      NODE_ENV: 'production',
      PORT: '3001',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/keyflow',
      KEYFLOW_PROCESS_ROLE: 'bogus',
    });
    expect(report.ok).toBe(false);
    expect(report.missingRequired.some((msg) => msg.includes('KEYFLOW_PROCESS_ROLE'))).toBe(true);
  });
});
