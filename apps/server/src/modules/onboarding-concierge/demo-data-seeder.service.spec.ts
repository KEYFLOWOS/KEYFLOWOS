import { describe, expect, it, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { DemoDataSeederService } from './demo-data-seeder.service';
import { PrismaService } from '../../core/prisma/prisma.service';

describe('DemoDataSeederService (FU-L-030 DEMO-SEED-DOOR-REMOVE, D-157)', () => {
  it('refuses seedDemoData with NotFoundException and performs zero database writes', async () => {
    const tx = {
      contact: { create: vi.fn(), findFirst: vi.fn() },
      invoice: { create: vi.fn(), findFirst: vi.fn() },
    };
    const prisma = {
      client: {
        $transaction: vi.fn(),
        contact: { create: vi.fn() },
        invoice: { create: vi.fn() },
      },
    } as unknown as PrismaService;

    const service = new DemoDataSeederService(prisma);

    await expect(service.seedDemoData('biz_1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.seedDemoData('biz_1', tx as never)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.client.$transaction).not.toHaveBeenCalled();
    expect(tx.contact.create).not.toHaveBeenCalled();
    expect(tx.invoice.create).not.toHaveBeenCalled();
  });
});
