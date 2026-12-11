import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { AuthGuard } from './auth.guard';
import { DefaultDenyAuthGuard } from './default-deny-auth.guard';
import { Public, PUBLIC_ROUTE_METADATA_KEY } from './public.decorator';

function makeContext(meta: unknown): { ctx: ExecutionContext; reflector: Reflector } {
  const reflector = {
    getAllAndOverride: vi.fn().mockReturnValue(meta),
  } as unknown as Reflector;
  const ctx = {
    getHandler: () => (() => undefined),
    getClass: () => class DummyController {},
  } as unknown as ExecutionContext;
  return { ctx, reflector };
}

describe('DefaultDenyAuthGuard & @Public(reason) (LC-D41 Wave 7 / EG-012)', () => {
  it('denies unannotated routes by default when AuthGuard rejects', async () => {
    const { ctx, reflector } = makeContext(undefined);
    const authGuard = {
      canActivate: vi.fn().mockResolvedValue(false),
    } as unknown as AuthGuard;
    const guard = new DefaultDenyAuthGuard(reflector, authGuard);

    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(authGuard.canActivate).toHaveBeenCalledTimes(1);
  });

  it('allows unannotated routes when AuthGuard verifies a valid session', async () => {
    const { ctx, reflector } = makeContext(undefined);
    const authGuard = {
      canActivate: vi.fn().mockResolvedValue(true),
    } as unknown as AuthGuard;
    const guard = new DefaultDenyAuthGuard(reflector, authGuard);

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(authGuard.canActivate).toHaveBeenCalledTimes(1);
  });

  it('bypasses AuthGuard ONLY when @Public(reason) carries a valid audit justification', async () => {
    const { ctx, reflector } = makeContext({
      isPublic: true,
      reason: 'Public webhook endpoint verified via HMAC signature',
    });
    const authGuard = {
      canActivate: vi.fn().mockResolvedValue(false),
    } as unknown as AuthGuard;
    const guard = new DefaultDenyAuthGuard(reflector, authGuard);

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(authGuard.canActivate).not.toHaveBeenCalled();
  });

  it('fails closed when @Public metadata has an empty or short reason', async () => {
    const { ctx, reflector } = makeContext({ isPublic: true, reason: 'tmp' });
    const authGuard = {
      canActivate: vi.fn().mockResolvedValue(false),
    } as unknown as AuthGuard;
    const guard = new DefaultDenyAuthGuard(reflector, authGuard);

    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(() => Public('')).toThrow();
    expect(() => Public('short')).toThrow();
    expect(PUBLIC_ROUTE_METADATA_KEY).toBe('keyflow:public_route_metadata');
  });
});
