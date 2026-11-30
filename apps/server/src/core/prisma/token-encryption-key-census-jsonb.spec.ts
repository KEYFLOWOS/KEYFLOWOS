import { describe, expect, it, vi } from 'vitest';
import { resolveEncryptedTargets, runTokenEncryptionKeyCensus } from '../../../scripts/token-encryption-key-census';
import { proveKey } from '../../../scripts/encrypt-bank-connection-tokens';

describe('SEC-CONNECTOR-TOKEN-ENCRYPTION: token-encryption-key-census & bank key-proof JSONB support', () => {
  it('resolves IntegrationConnection.authData with isJson=true and emits JSONB-safe SQL (never comparing jsonb <> empty string)', async () => {
    const targets = resolveEncryptedTargets({ IntegrationConnection: ['authData'] });
    expect(targets).toHaveLength(1);
    expect(targets[0]).toMatchObject({
      model: 'IntegrationConnection',
      field: 'authData',
      table: 'integration_connections',
      dbColumn: 'auth_data',
      isJson: true,
    });

    const queries: string[] = [];
    const tx = {
      $executeRawUnsafe: vi.fn(async () => 0),
      $queryRawUnsafe: vi.fn(async (sql: string) => {
        queries.push(sql);
        return [{ id: 'ic_plain', val: '{"apiKey":"sk_legacy"}' }];
      }),
    };
    const prisma = {
      $queryRawUnsafe: tx.$queryRawUnsafe,
      $executeRawUnsafe: tx.$executeRawUnsafe,
      $transaction: async <T>(fn: (client: typeof tx) => Promise<T>) => fn(tx),
    };

    const report = await runTokenEncryptionKeyCensus(
      prisma as unknown as Parameters<typeof runTokenEncryptionKeyCensus>[0],
      {
        encryptedFields: { IntegrationConnection: ['authData'] },
      },
    );

    expect(queries).toHaveLength(1);
    expect(queries[0]).not.toContain(`"auth_data" <> ''`);
    expect(queries[0]).toContain(`jsonb_typeof("auth_data")`);
    expect(queries[0]).toContain(`'null'::jsonb`);
    expect(report.columns[0].counts.plaintext).toBe(1);
    expect(report.columns[0].nonCurrentIds.plaintext).toEqual(['ic_plain']);
  });

  it('SEC-S1A-1: proveKey queries IntegrationConnection.authData with string_starts_with (not startsWith) and accepts decrypted JSON objects', async () => {
    const findMany = vi.fn(async () => [{ id: 'ic_enc_1' }]);
    const findUnique = vi.fn(async () => ({ id: 'ic_enc_1', authData: { apiKey: 'sk_live_decrypted' } }));
    const fakeDb = {
      $queryRawUnsafe: vi.fn(),
      bankConnection: { update: vi.fn(), findUnique: vi.fn() },
      integrationConnection: { findMany, findUnique },
    };

    const proof = await proveKey(fakeDb as never, { IntegrationConnection: ['authData'] });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { authData: { string_starts_with: 'enc:v1:' } },
            { authData: { string_starts_with: 'enc:v2:' } },
          ],
        },
      }),
    );
    expect(proof).toEqual({ provenBy: 'IntegrationConnection', decrypted: 1, failed: 0 });
  });
});
