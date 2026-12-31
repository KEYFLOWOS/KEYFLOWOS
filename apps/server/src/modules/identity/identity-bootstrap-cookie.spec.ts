import { describe, it, expect, vi } from 'vitest';
import type { Request, Response } from 'express';
import { IdentityController } from './identity.controller';

function makeRes() {
  const headers = new Map<string, string | string[]>();
  return {
    headers,
    getHeader: (k: string) => headers.get(k.toLowerCase()),
    setHeader: (k: string, v: string | string[]) => {
      headers.set(k.toLowerCase(), v);
    },
  } as unknown as Response & { headers: Map<string, string | string[]> };
}

describe('IdentityController.bootstrap HttpOnly session cookie sync', () => {
  it('syncs the HttpOnly kf_token cookie from the verified bearer token after bootstrap succeeds', async () => {
    const bootstrapUser = vi.fn().mockResolvedValue({
      user: { id: 'u-1', email: 'founder@keyflowos.test' },
      business: { id: 'b-1', name: 'Founder Co' },
      isNewBusiness: false,
    });
    const controller = new IdentityController(
      { bootstrapUser } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { isConfigured: () => false } as any,
      {} as any,
    );

    const req = {
      headers: {
        authorization: 'Bearer fresh.access.jwt',
        'x-forwarded-proto': 'https',
      },
      protocol: 'https',
      secure: true,
    } as unknown as Request;
    const res = makeRes();

    await controller.bootstrap(
      {},
      { id: 'u-1', email: 'founder@keyflowos.test', role: 'USER' },
      req,
      res,
    );

    const cookies = res.headers.get('set-cookie') as string[] | undefined;
    expect(cookies).toBeDefined();
    expect(cookies?.some((c) => c.startsWith('kf_token=fresh.access.jwt;') && c.includes('HttpOnly') && c.includes('Secure'))).toBe(true);
  });
});
