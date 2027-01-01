import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { db } from '@keyflow/db';

export interface ExternalObjectMapping {
  id: string;
  businessId: string;
  providerKey: string;
  externalType: string;
  externalId: string;
  internalType: string;
  internalId: string;
  lastSyncedAt: Date | null;
  dataHash: string | null;
}

export function computeMappingDataHash(payload: Readonly<Record<string, unknown>>): string {
  const keys = Object.keys(payload).sort();
  const canonical = JSON.stringify(
    keys.reduce<Record<string, unknown>>((acc, key) => {
      acc[key] = payload[key];
      return acc;
    }, {}),
  );
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/**
 * Tenant-scoped persistence layer over `external_object_maps` (`ExternalObjectMap`).
 * Stores durable cross-system identity mappings and content hashes for UH-02
 * bidirectional connector sync (Google Calendar, Google Contacts, Stripe, Shopify).
 */
@Injectable()
export class ExternalObjectMapRepository {
  async findByExternalId(input: {
    businessId: string;
    providerKey: string;
    externalType: string;
    externalId: string;
  }): Promise<ExternalObjectMapping | null> {
    return db.externalObjectMap.findUnique({
      where: {
        businessId_providerKey_externalType_externalId: {
          businessId: input.businessId,
          providerKey: input.providerKey,
          externalType: input.externalType,
          externalId: input.externalId,
        },
      },
    });
  }

  async upsertMapping(input: {
    businessId: string;
    providerKey: string;
    externalType: string;
    externalId: string;
    internalType: string;
    internalId: string;
    dataHash?: string | null;
    syncedAt?: Date;
  }): Promise<ExternalObjectMapping> {
    const now = input.syncedAt ?? new Date();
    return db.externalObjectMap.upsert({
      where: {
        businessId_providerKey_externalType_externalId: {
          businessId: input.businessId,
          providerKey: input.providerKey,
          externalType: input.externalType,
          externalId: input.externalId,
        },
      },
      create: {
        businessId: input.businessId,
        providerKey: input.providerKey,
        externalType: input.externalType,
        externalId: input.externalId,
        internalType: input.internalType,
        internalId: input.internalId,
        lastSyncedAt: now,
        dataHash: input.dataHash ?? null,
      },
      update: {
        internalType: input.internalType,
        internalId: input.internalId,
        lastSyncedAt: now,
        dataHash: input.dataHash ?? null,
      },
    });
  }

  async listByProvider(
    businessId: string,
    providerKey: string,
    externalType?: string,
    take = 200,
  ): Promise<ExternalObjectMapping[]> {
    return db.externalObjectMap.findMany({
      where: {
        businessId,
        providerKey,
        ...(externalType ? { externalType } : {}),
      },
      take: Math.min(Math.max(1, take), 1000),
      orderBy: { lastSyncedAt: 'desc' },
    });
  }

  async deleteMapping(input: {
    businessId: string;
    providerKey: string;
    externalType: string;
    externalId: string;
  }): Promise<void> {
    await db.externalObjectMap.deleteMany({
      where: {
        businessId: input.businessId,
        providerKey: input.providerKey,
        externalType: input.externalType,
        externalId: input.externalId,
      },
    });
  }
}
