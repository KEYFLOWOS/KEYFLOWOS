import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'crypto';
import { ApiKeysService } from './api-keys.service';

function makePrisma() {
  return {
    client: {
      apiKey: {
        findMany: vi.fn(),
        create: vi.fn(),
        updateMany: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
      },
    },
  };
}

describe('SEC-SWEEP-1 ApiKeysService: SHA-256 hashing & tenant-scoped revocation', () => {
  it('stores only SHA-256 hash and 8-char prefix (never raw plaintext key)', async () => {
    const prisma = makePrisma();
    const now = new Date('2026-12-27T00:00:00.000Z');
    prisma.client.apiKey.create.mockImplementation(async ({ data }) => ({
      id: 'key_1',
      ...data,
      createdAt: now,
    }));

    const service = new ApiKeysService(prisma as never);
    const created = await service.createKey('biz_1', 'CI Deploy Key', ['revenue:read']);

    expect(created.key.startsWith('kf_')).toBe(true);
    const callData = prisma.client.apiKey.create.mock.calls[0][0].data;
    expect(callData.businessId).toBe('biz_1');
    expect(callData.prefix).toBe(created.key.slice(0, 8));
    expect(callData.hashedKey).toBe(createHash('sha256').update(created.key).digest('hex'));
    expect(callData.hashedKey).not.toBe(created.key);
  });

  it('scopes revokeKey strictly by both keyId and businessId and returns null for invalid keys', async () => {
    const prisma = makePrisma();
    prisma.client.apiKey.updateMany.mockResolvedValue({ count: 0 });
    prisma.client.apiKey.findFirst.mockResolvedValue(null);

    const service = new ApiKeysService(prisma as never);
    await service.revokeKey('biz_attacker', 'key_victim');

    expect(prisma.client.apiKey.updateMany).toHaveBeenCalledWith({
      where: { id: 'key_victim', businessId: 'biz_attacker', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });

    const validation = await service.validateKey('kf_invalid_key');
    expect(validation).toBeNull();
    expect(prisma.client.apiKey.update).not.toHaveBeenCalled();
  });
});
