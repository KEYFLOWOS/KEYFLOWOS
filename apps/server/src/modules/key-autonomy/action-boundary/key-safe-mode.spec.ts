import { describe, it, expect, afterEach, vi } from 'vitest';
import * as envMod from '../../../core/config/env';
import { KeyActionBoundaryService } from './key-action-boundary.service';
import { AdminOpsConsoleService } from '../../admin-platform/admin-ops-console.service';

describe('LC-D56 Lens 4 (L4-P5): Spacecraft Safe Mode (KEY_SAFE_MODE) & /admin/ops runtime posture', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keySafeModeActive() defaults to false and activates on KEY_SAFE_MODE=1/true', () => {
    // Pass isolated env maps instead of mutating shared process.env across Vitest worker threads.
    expect(envMod.keySafeModeActive({})).toBe(false);
    expect(envMod.keySafeModeActive({ KEY_SAFE_MODE: '' })).toBe(false);
    expect(envMod.keySafeModeActive({ KEY_SAFE_MODE: '0' })).toBe(false);
    expect(envMod.keySafeModeActive({ KEY_SAFE_MODE: '1' })).toBe(true);
    expect(envMod.keySafeModeActive({ KEY_SAFE_MODE: 'true' })).toBe(true);
  });

  it('KeyActionBoundaryService.prepare() holds Tier >= 2 writes fail-closed when KEY_SAFE_MODE=1', async () => {
    // Thread-local module spy avoids mutating process.env across async ticks in Vitest's shared-process thread pool.
    vi.spyOn(envMod, 'keySafeModeActive').mockReturnValue(true);
    const capabilities = {
      get: vi.fn(() => ({
        name: 'helpdesk_create_ticket',
        version: 1,
        ownerModule: 'relationships',
        description: 'Create ticket',
        inputSchema: {},
        outputSchema: {},
        riskTier: 2,
        riskLevel: 'medium',
        permission: 'relationships.helpdesk.helpdesk_create_ticket',
        requiresApproval: false,
        executionMode: 'SYNC',
        idempotency: 'REQUIRED',
        family: 'helpdesk',
        manualEquivalentRoute: '/app/helpdesk',
        changedEntities: ['SupportTicket'],
      })),
    };

    const moduleRef = {
      get: vi.fn(() => capabilities),
    };
    const service = new KeyActionBoundaryService({} as never, moduleRef as never);

    const prepared = await service.prepare(
      'biz_1',
      'helpdesk_create_ticket',
      { subject: 'Test ticket' },
      { surface: 'CHAT', principalUserId: 'user_1' },
    );

    expect(prepared.disposition).toBe('DENIED');
    expect(prepared.actionId).toBeNull();
    expect(prepared.requirement.reason).toContain('SAFE_MODE_ACTIVE');
  });

  it('AdminOpsConsoleService.getSnapshot() exposes read-only runtimePosture proprioception reflecting KEY_SAFE_MODE', async () => {
    vi.spyOn(envMod, 'keySafeModeActive').mockReturnValue(true);
    const svc = new AdminOpsConsoleService({
      repoRoot: process.cwd(),
      fetchImpl: (async () => new Response('{}', { status: 404 })) as typeof fetch,
      cacheTtlMs: 0,
    });
    const snap = await svc.getSnapshot();
    expect(snap.readOnly).toBe(true);
    expect(snap.runtimePosture?.status).toBe('ok');
    expect(snap.runtimePosture?.data?.keySafeMode).toBe(true);
    expect(typeof snap.runtimePosture?.data?.errorTotals.total).toBe('number');
  });
});
