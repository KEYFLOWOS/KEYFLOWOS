import { describe, expect, it, vi } from 'vitest';
import { resolveEncryptedTargets, runTokenEncryptionKeyCensus } from '../../../scripts/token-encryption-key-census';

describe('SEC-CONNECTOR-TOKEN-ENCRYPTION: token-encryption-key-census JSONB support', () => {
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

    const report = await runTokenEncryptionKeyCensus(prisma, {
      encryptedFields: { IntegrationConnection: ['authData'] },
    });

    expect(queries).toHaveLength(1);
    expect(queries[0]).not.toContain(`"auth_data" <> ''`);
    expect(queries[0]).toContain(`jsonb_typeof("auth_data")`);
    expect(queries[0]).toContain(`'null'::jsonb`);
    expect(report.columns[0].counts.plaintext).toBe(1);
    expect(report.columns[0].nonCurrentIds.plaintext).toEqual(['ic_plain']);
  });
});
