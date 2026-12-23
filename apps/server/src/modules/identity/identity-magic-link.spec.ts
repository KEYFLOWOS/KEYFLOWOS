import { describe, it, expect, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { IdentityPasswordService } from './identity-password.service';

describe('IdentityPasswordService.requestMagicLink', () => {
  function makeService(sendMagicLinkEmail = vi.fn().mockResolvedValue(undefined)) {
    const admin = { sendMagicLinkEmail } as any;
    const auth = {} as any;
    const policy = {} as any;
    const prisma = {} as any;
    const redis = {} as any;
    return {
      svc: new IdentityPasswordService(admin, auth, policy, prisma, redis),
      sendMagicLinkEmail,
    };
  }

  it('normalises the address and forwards redirectTo to SupabaseAdminService', async () => {
    const { svc, sendMagicLinkEmail } = makeService();
    await svc.requestMagicLink('  Founder@KeyFlowOS.test ', 'https://app.keyflowos.com/auth/callback');
    expect(sendMagicLinkEmail).toHaveBeenCalledWith(
      'founder@keyflowos.test',
      'https://app.keyflowos.com/auth/callback',
    );
  });

  it('swallows provider errors to prevent email enumeration', async () => {
    const sendMagicLinkEmail = vi.fn().mockRejectedValue(new Error('user not found'));
    const { svc } = makeService(sendMagicLinkEmail);
    await expect(
      svc.requestMagicLink('unknown@example.com', 'https://app.keyflowos.com/auth/callback'),
    ).resolves.toBeUndefined();
  });

  it('reuses assertSafeRedirect to reject foreign redirect targets', () => {
    const { svc } = makeService();
    expect(() =>
      svc.assertSafeRedirect('https://evil.example/auth/callback', ['https://app.keyflowos.com']),
    ).toThrow(BadRequestException);
    expect(() =>
      svc.assertSafeRedirect('https://app.keyflowos.com/auth/callback', ['https://app.keyflowos.com']),
    ).not.toThrow();
  });
});
