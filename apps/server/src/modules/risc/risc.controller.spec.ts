import 'reflect-metadata';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { GUARDS_METADATA, HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { RiscController } from './risc.controller';
import { RiscService } from './risc.service';
import { PublicRateLimitGuard } from '../../core/guards/public-rate-limit.guard';
import { REDIS_CLIENT } from '../../core/redis/redis.constants';

describe('RiscController', () => {
  let controller: RiscController;
  let service: { receiveEvent: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = { receiveEvent: vi.fn() };
    const module = await Test.createTestingModule({
      controllers: [RiscController],
      providers: [
        { provide: RiscService, useValue: service },
        { provide: REDIS_CLIENT, useValue: null },
      ],
    }).compile();

    controller = module.get(RiscController);
  });

  it('declares HTTP 202 Accepted and PublicRateLimitGuard per Google RISC spec (Wave 3C)', () => {
    const httpCode = Reflect.getMetadata(HTTP_CODE_METADATA, RiscController.prototype.receiveEvent);
    expect(httpCode).toBe(202);
    const guards = Reflect.getMetadata(GUARDS_METADATA, RiscController) ?? [];
    expect(guards).toContain(PublicRateLimitGuard);
  });

  it('returns received=true for a valid event', async () => {
    service.receiveEvent.mockResolvedValue({ status: 202 as const, processed: true });

    const req = { rawBody: Buffer.from('valid-token') } as any;
    const result = await controller.receiveEvent(req);

    expect(result).toEqual({ received: true });
    expect(service.receiveEvent).toHaveBeenCalledWith('valid-token');
  });

  it('throws BadRequestException when validation fails', async () => {
    service.receiveEvent.mockResolvedValue({ status: 400 as const, processed: false });

    const req = { rawBody: Buffer.from('bad-token') } as any;
    await expect(controller.receiveEvent(req)).rejects.toThrow(BadRequestException);
  });

  it('throws BadRequestException when body is missing', async () => {
    const req = { rawBody: Buffer.from('') } as any;
    await expect(controller.receiveEvent(req)).rejects.toThrow(BadRequestException);
  });
});
