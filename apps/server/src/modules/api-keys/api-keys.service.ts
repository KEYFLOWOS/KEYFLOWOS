import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { createHash, randomBytes, timingSafeEqual } from 'crypto';

@Injectable()
export class ApiKeysService {
  private readonly logger = new Logger(ApiKeysService.name);

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async listKeys(businessId: string) {
    const keys = await this.prisma.client.apiKey.findMany({
      where: { businessId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        prefix: true,
        scopes: true,
        lastUsedAt: true,
        createdAt: true,
      },
    });
    return keys.map((k: { id: string; name: string; prefix: string; scopes: string[]; lastUsedAt: Date | null; createdAt: Date }) => ({
      id: k.id,
      name: k.name,
      prefix: k.prefix,
      scopes: k.scopes,
      lastUsed: k.lastUsedAt?.toISOString() ?? null,
      createdAt: k.createdAt.toISOString(),
    }));
  }

  async createKey(businessId: string, name: string, scopes: string[]) {
    const rawKey = `kf_${randomBytes(32).toString('hex')}`;
    const prefix = rawKey.slice(0, 8);
    const hashedKey = createHash('sha256').update(rawKey).digest('hex');

    const apiKey = await this.prisma.client.apiKey.create({
      data: {
        businessId,
        name,
        prefix,
        hashedKey,
        scopes,
      },
    });

    return {
      key: rawKey,
      apiKey: {
        id: apiKey.id,
        name: apiKey.name,
        prefix: apiKey.prefix,
        scopes: apiKey.scopes,
        lastUsed: null,
        createdAt: apiKey.createdAt.toISOString(),
      },
    };
  }

  async revokeKey(businessId: string, keyId: string) {
    await this.prisma.client.apiKey.updateMany({
      where: { id: keyId, businessId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async validateKey(rawKey: string) {
    if (typeof rawKey !== 'string' || !rawKey.startsWith('kf_') || rawKey.length < 16 || rawKey.length > 256) {
      return null;
    }
    const prefix = rawKey.slice(0, 8);
    const hashedKey = createHash('sha256').update(rawKey).digest('hex');

    const key = await this.prisma.client.apiKey.findFirst({
      where: { prefix, hashedKey, revokedAt: null },
    });

    if (!key || typeof key.hashedKey !== 'string') return null;

    // Constant-time hash verification defense-in-depth
    const expectedBuf = Buffer.from(key.hashedKey, 'utf8');
    const actualBuf = Buffer.from(hashedKey, 'utf8');
    if (expectedBuf.length !== actualBuf.length || !timingSafeEqual(expectedBuf, actualBuf)) {
      return null;
    }

    await this.prisma.client.apiKey
      .updateMany({
        where: { id: key.id, businessId: key.businessId, revokedAt: null },
        data: { lastUsedAt: new Date() },
      })
      .catch((err: unknown) => {
        this.logger.warn(
          `Failed to update lastUsedAt for API key ${key.id}: ${err instanceof Error ? err.message : String(err)}`,
        );
      });

    return { businessId: key.businessId, scopes: key.scopes, keyId: key.id };
  }
}
