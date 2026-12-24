import { Injectable, Inject } from '@nestjs/common';
import type { SopDocument } from '@keyflow/db';
import { PrismaService } from '../../core/prisma/prisma.service';

export interface SopDto {
  id: string;
  title: string;
  department: string;
  body: string;
  status: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class SopService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async list(businessId: string): Promise<SopDto[]> {
    const sops = await this.prisma.client.sopDocument.findMany({
      where: { businessId, status: 'ACTIVE' },
      orderBy: { updatedAt: 'desc' },
    });
    return sops.map((s) => this.toDto(s));
  }

  async create(businessId: string, data: { title: string; department?: string; body: string }): Promise<SopDto> {
    const sop = await this.prisma.client.sopDocument.create({
      data: {
        businessId,
        title: data.title,
        department: data.department || 'General',
        body: data.body,
        status: 'ACTIVE',
        version: 1,
      },
    });
    return this.toDto(sop);
  }

  async get(businessId: string, id: string): Promise<SopDto | null> {
    const sop = await this.prisma.client.sopDocument.findFirst({ where: { id, businessId } });
    if (!sop) return null;
    return this.toDto(sop);
  }

  async update(businessId: string, id: string, data: Partial<{ title: string; department: string; body: string; status: string }>): Promise<SopDto> {
    const existing = await this.prisma.client.sopDocument.findFirst({ where: { id, businessId }, select: { id: true } });
    if (!existing) throw new Error('Not found');
    const sop = await this.prisma.client.sopDocument.update({
      where: { id },
      data: {
        ...(data.title !== undefined && { title: data.title }),
        ...(data.department !== undefined && { department: data.department }),
        ...(data.body !== undefined && { body: data.body }),
        ...(data.status !== undefined && { status: data.status }),
        ...(data.body !== undefined && { version: { increment: 1 } }),
      },
    });
    return this.toDto(sop);
  }

  async delete(businessId: string, id: string): Promise<void> {
    const existing = await this.prisma.client.sopDocument.findFirst({ where: { id, businessId }, select: { id: true } });
    if (!existing) throw new Error('Not found');
    await this.prisma.client.sopDocument.update({
      where: { id },
      data: { status: 'ARCHIVED' },
    });
  }

  private toDto(s: SopDocument): SopDto {
    return {
      id: s.id,
      title: s.title,
      department: s.department,
      body: s.body,
      status: s.status,
      version: s.version,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    };
  }
}
