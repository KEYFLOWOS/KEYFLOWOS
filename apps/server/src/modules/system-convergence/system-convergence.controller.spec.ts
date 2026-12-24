import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AuthGuard } from '../../core/auth/auth.guard';
import { AdminGuard } from '../../core/auth/admin.guard';
import { SystemConvergenceController } from './system-convergence.controller';
import { SystemConvergenceService } from './system-convergence.service';

function makeExecutionContext(req: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as unknown as ExecutionContext;
}

describe('CC-04 — SystemConvergenceController & NC-CONV-10 (D-291 AdminGuard Enforcement)', () => {
  const service = new SystemConvergenceService();
  const controller = new SystemConvergenceController(service);
  const adminGuard = new AdminGuard();

  it('NC-CONV-10: enforces AuthGuard + AdminGuard metadata and rejects Supabase JWT & non-SUPER_ADMIN callers', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, SystemConvergenceController) as unknown[];
    expect(Array.isArray(guards)).toBe(true);
    expect(guards).toContain(AuthGuard);
    expect(guards).toContain(AdminGuard);

    // Rejects ordinary tenant user
    expect(() =>
      adminGuard.canActivate(
        makeExecutionContext({
          user: { id: 'u1', role: 'USER' },
          authKind: 'admin',
        }),
      ),
    ).toThrow(ForbiddenException);

    // Rejects SUPER_ADMIN authenticated via Supabase JWT (D-291 fail-closed)
    expect(() =>
      adminGuard.canActivate(
        makeExecutionContext({
          user: { id: 'u2', role: 'SUPER_ADMIN' },
          authKind: 'supabase',
        }),
      ),
    ).toThrow(ForbiddenException);

    // Permits SUPER_ADMIN authenticated via local HMAC admin sign-in
    expect(
      adminGuard.canActivate(
        makeExecutionContext({
          user: { id: 'u3', role: 'SUPER_ADMIN' },
          authKind: 'admin',
        }),
      ),
    ).toBe(true);
  });

  it('returns live SHA-256 epoch, ratings, delta, streams, and conflicts strictly read-only', () => {
    const epoch = controller.getEpoch();
    expect(epoch.readOnly).toBe(true);
    expect(epoch.epochSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(epoch.constitution.totalClauses).toBeGreaterThanOrEqual(529);
    expect(epoch.ratings.constitutionalAlignmentScorePct).toBe(100);
    expect(epoch.ratings.epochFreshnessIndexPct).toBe(100);

    const upToDateDelta = controller.getDelta(epoch.epochSha256);
    expect(upToDateDelta.upToDate).toBe(true);
    expect(upToDateDelta.toEpochSha256).toBe(epoch.epochSha256);

    const staleDelta = controller.getDelta('0'.repeat(64));
    expect(staleDelta.upToDate).toBe(false);
    expect(staleDelta.fromEpochSha256).toBe('0'.repeat(64));

    const streams = controller.getStreams();
    expect(streams.readOnly).toBe(true);
    expect(Array.isArray(streams.activeLeases)).toBe(true);

    const conflicts = controller.getConflicts();
    expect(conflicts.readOnly).toBe(true);
    expect(Array.isArray(conflicts.holds)).toBe(true);
    expect(Array.isArray(conflicts.rejectedAudit)).toBe(true);
    expect(Array.isArray(conflicts.quarantinedTruth)).toBe(true);
  });
});
