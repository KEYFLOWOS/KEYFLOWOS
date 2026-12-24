import { Injectable, Inject } from '@nestjs/common';
import type { CashReserveBucket } from '@keyflow/db';
import { PrismaService } from '../../core/prisma/prisma.service';

export interface ReserveBucketDto {
  id: string;
  name: string;
  purpose: string;
  targetAmount: number | null;
  currentAmount: number;
  currency: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class CashReserveService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async list(businessId: string): Promise<ReserveBucketDto[]> {
    const buckets = await this.prisma.client.cashReserveBucket.findMany({
      where: { businessId, status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
    });
    return buckets.map((b) => this.toDto(b));
  }

  async create(businessId: string, data: { name: string; purpose: string; targetAmount?: number; currentAmount?: number; currency?: string }): Promise<ReserveBucketDto> {
    const bucket = await this.prisma.client.cashReserveBucket.create({
      data: {
        businessId,
        name: data.name,
        purpose: data.purpose,
        targetAmount: data.targetAmount ?? null,
        currentAmount: data.currentAmount ?? 0,
        currency: data.currency ?? 'TTD',
        status: 'ACTIVE',
      },
    });
    return this.toDto(bucket);
  }

  async update(businessId: string, id: string, data: Partial<{ name: string; purpose: string; targetAmount: number; currentAmount: number; status: string }>): Promise<ReserveBucketDto> {
    const existing = await this.prisma.client.cashReserveBucket.findFirst({
      where: { id, businessId },
      select: { id: true },
    });
    if (!existing) throw new Error('Unauthorized');

    const bucket = await this.prisma.client.cashReserveBucket.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.purpose !== undefined && { purpose: data.purpose }),
        ...(data.targetAmount !== undefined && { targetAmount: data.targetAmount }),
        ...(data.currentAmount !== undefined && { currentAmount: data.currentAmount }),
        ...(data.status !== undefined && { status: data.status }),
      },
    });
    return this.toDto(bucket);
  }

  async delete(businessId: string, id: string): Promise<void> {
    const bucket = await this.prisma.client.cashReserveBucket.findFirst({
      where: { id, businessId },
      select: { id: true },
    });
    if (!bucket) throw new Error('Not found');
    await this.prisma.client.cashReserveBucket.update({
      where: { id },
      data: { status: 'ARCHIVED' },
    });
  }

  async getTotalReserved(businessId: string): Promise<{ total: number; currency: string }> {
    const buckets = await this.prisma.client.cashReserveBucket.findMany({
      where: { businessId, status: 'ACTIVE' },
      select: { currentAmount: true, currency: true },
    });
    const total = buckets.reduce((s, b) => s + Number(b.currentAmount ?? 0), 0);
    const currency = buckets[0]?.currency ?? 'TTD';
    return { total, currency };
  }

  private toDto(b: CashReserveBucket): ReserveBucketDto {
    return {
      id: b.id,
      name: b.name,
      purpose: b.purpose,
      targetAmount: b.targetAmount ? Number(b.targetAmount) : null,
      currentAmount: Number(b.currentAmount ?? 0),
      currency: b.currency ?? 'TTD',
      status: b.status,
      createdAt: b.createdAt,
      updatedAt: b.updatedAt,
    };
  }
}
