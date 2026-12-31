import { describe, it, expect, vi } from 'vitest';
import { ForbiddenException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { SeoAdminGuard } from './seo-admin.guard';
import type { FeatureFlagsService } from '../feature-flags/feature-flags.service';

function makeContext(req: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as unknown as ExecutionContext;
}

describe('SeoAdminGuard (D-291)', () => {
  it('throws UnauthorizedException when request has no authenticated user', async () => {
    const flags = { hasBypass: vi.fn() } as unknown as FeatureFlagsService;
    const guard = new SeoAdminGuard(flags);
    await expect(guard.canActivate(makeContext({}))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('allows SUPER_ADMIN only when signed in with admin authKind', async () => {
    const hasBypass = vi.fn().mockResolvedValue({ exists: true, comingSoon: true, bypass: false });
    const guard = new SeoAdminGuard({ hasBypass } as unknown as FeatureFlagsService);

    const ok = await guard.canActivate(
      makeContext({ user: { id: 'u1', role: 'SUPER_ADMIN', email: 'owner@example.com' }, authKind: 'admin' }),
    );
    expect(ok).toBe(true);
    expect(hasBypass).not.toHaveBeenCalled();

    await expect(
      guard.canActivate(
        makeContext({ user: { id: 'u1', role: 'SUPER_ADMIN', email: 'owner@example.com' }, authKind: 'supabase' }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows non-admin users when comingSoon is false or email is in bypass list', async () => {
    const guardOpen = new SeoAdminGuard({
      hasBypass: vi.fn().mockResolvedValue({ exists: true, comingSoon: false, bypass: false }),
    } as unknown as FeatureFlagsService);
    expect(await guardOpen.canActivate(makeContext({ user: { id: 'u2', role: 'USER' } }))).toBe(true);

    const guardBypass = new SeoAdminGuard({
      hasBypass: vi.fn().mockResolvedValue({ exists: true, comingSoon: true, bypass: true }),
    } as unknown as FeatureFlagsService);
    expect(await guardBypass.canActivate(makeContext({ user: { id: 'u3', email: 'vip@example.com' } }))).toBe(true);
  });
});
