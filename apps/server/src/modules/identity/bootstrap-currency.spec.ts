import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { BootstrapDto } from './dto/bootstrap.dto';
import { IdentityController } from './identity.controller';
import { IdentityService } from './identity.service';
import type { BlueprintService } from '../blueprint/blueprint.service';
import type { PrismaService } from '../../core/prisma/prisma.service';

describe('P372 FG-BOOTSTRAP-CURRENCY (server, D-242): BootstrapDto, controller forwarding, and service defense-in-depth', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: false,
    transform: true,
  });

  it('P372-U01: BootstrapDto accepts USD and TTD (trimmed/case-normalized) and maps empty/omitted to undefined', async () => {
    const usd = await pipe.transform({ currency: 'USD' }, { type: 'body', metatype: BootstrapDto });
    expect(usd.currency).toBe('USD');

    const ttd = await pipe.transform({ currency: 'TTD' }, { type: 'body', metatype: BootstrapDto });
    expect(ttd.currency).toBe('TTD');

    const lowerTrimmed = await pipe.transform({ currency: ' usd ' }, { type: 'body', metatype: BootstrapDto });
    expect(lowerTrimmed.currency).toBe('USD');

    const lowerTtd = await pipe.transform({ currency: '\tttd\n' }, { type: 'body', metatype: BootstrapDto });
    expect(lowerTtd.currency).toBe('TTD');

    const blank = await pipe.transform({ currency: '   ' }, { type: 'body', metatype: BootstrapDto });
    expect(blank.currency).toBeUndefined();

    const omitted = await pipe.transform({}, { type: 'body', metatype: BootstrapDto });
    expect(omitted.currency).toBeUndefined();
  });

  it('P372-U02: BootstrapDto rejects unsupported currency codes and non-string values with 400', async () => {
    for (const invalid of ['EUR', 'GBP', 'JMD', 'USDTTD', 'US$', 123, true, {}, ['USD']]) {
      await expect(
        pipe.transform({ currency: invalid }, { type: 'body', metatype: BootstrapDto }),
      ).rejects.toThrow(BadRequestException);
    }
  });

  it('P372-U03: IdentityController.bootstrap forwards currency to IdentityService.bootstrapUser', async () => {
    const bootstrapUser = vi.fn().mockResolvedValue({
      user: { id: 'usr_1', email: 'u@example.com' },
      business: { id: 'biz_1', currency: 'USD' },
      isNewBusiness: true,
    });
    const controller = new IdentityController(
      { bootstrapUser } as unknown as IdentityService,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    const body = Object.assign(new BootstrapDto(), {
      company: 'Acme Studio',
      currency: 'USD',
    });

    await controller.bootstrap(body, { id: 'usr_1', email: 'u@example.com', role: 'USER' });

    expect(bootstrapUser).toHaveBeenCalledTimes(1);
    expect(bootstrapUser.mock.calls[0][0]).toMatchObject({
      userId: 'usr_1',
      email: 'u@example.com',
      company: 'Acme Studio',
      currency: 'USD',
    });
  });

  it('P372-U04: IdentityService.bootstrapUser rejects invalid currency directly (defense-in-depth) before any DB write', async () => {
    const userCreate = vi.fn();
    const businessCreate = vi.fn();
    const prisma = {
      client: {
        user: {
          findUnique: vi.fn().mockResolvedValue(null),
          findFirst: vi.fn().mockResolvedValue(null),
          create: userCreate,
        },
        business: {
          findFirst: vi.fn().mockResolvedValue(null),
          create: businessCreate,
        },
        $transaction: vi.fn(),
      },
    } as unknown as PrismaService;

    const service = new IdentityService(prisma, { inferFromOnboarding: async () => ({}) } as unknown as BlueprintService, undefined as never);

    await expect(
      service.bootstrapUser({
        userId: 'usr_invalid_curr',
        email: 'invalid-curr@example.com',
        currency: 'EUR' as unknown as 'TTD' | 'USD',
      }),
    ).rejects.toThrow(BadRequestException);

    expect(userCreate).not.toHaveBeenCalled();
    expect(businessCreate).not.toHaveBeenCalled();
  });
});
