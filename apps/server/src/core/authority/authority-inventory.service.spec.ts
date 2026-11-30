import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AuthorityInventoryService,
  type AuthorityInventoryClient,
} from './authority-inventory.service';

const INTEGRATION_SPEC_PATH = path.resolve(
  __dirname,
  '../../../test/authority-inventory.integration.test.ts',
);

interface FakeMembershipRow {
  id: string;
  businessId: string;
  role: string;
  permissionScopes: Record<string, string> | null;
}

describe('P438 AuthorityInventoryService pagination & shared-DB isolation', () => {
  it('pages cleanly past page boundaries without duplicates or cursor drift while a sibling tenant mutates memberships concurrently', async () => {
    const ownRows: FakeMembershipRow[] = Array.from({ length: 5 }, (_, i) => ({
      id: `ainv_m_${String(i).padStart(3, '0')}`,
      businessId: 'ainv_biz',
      role: i === 0 ? 'OWNER' : 'STAFF',
      permissionScopes: i === 0 ? null : { crm: 'write' },
    }));

    // Simulate a sibling parallel integration suite inserting and deleting rows
    // in the same shared database between two consecutive classifyStaleCopies sweeps.
    let siblingRows: FakeMembershipRow[] = [
      { id: 'sib_m_001', businessId: 'sib_biz', role: 'OWNER', permissionScopes: null },
      { id: 'sib_m_002', businessId: 'sib_biz', role: 'STAFF', permissionScopes: { revenue: 'read' } },
    ];

    const client: AuthorityInventoryClient = {
      authorityGrant: {
        findMany: async () => [],
      },
      membership: {
        findMany: async (args: unknown) => {
          const query = args as { cursor?: { id: string }; skip?: number; take?: number };
          const all = [...ownRows, ...siblingRows].sort((a, b) => a.id.localeCompare(b.id));
          let start = 0;
          if (query.cursor?.id) {
            const idx = all.findIndex((r) => r.id === query.cursor?.id);
            start = idx >= 0 ? idx + (query.skip ?? 0) : all.length;
          }
          // Force multi-page traversal (page size 2) even with small fixtures.
          const pageCap = Math.min(query.take ?? 500, 2);
          return all.slice(start, start + pageCap);
        },
      },
      orgAssignment: {
        findMany: async () => [],
      },
    };

    const service = new AuthorityInventoryService(client);
    const first = await service.classifyStaleCopies();
    const firstOwn = first.filter((f) => f.businessId === 'ainv_biz');
    expect(firstOwn).toHaveLength(5);

    // Sibling suite inserts a new membership and drops another between sweeps.
    siblingRows = [
      { id: 'sib_m_003', businessId: 'sib_biz', role: 'OWNER', permissionScopes: null },
    ];

    const second = await service.classifyStaleCopies();
    const secondOwn = second.filter((f) => f.businessId === 'ainv_biz');

    // Global DB count changed (7 -> 6) due to sibling suite, while own-tenant rows are 100% stable.
    expect(second.length).not.toBe(first.length);
    expect(secondOwn.map((f) => f.membershipId)).toEqual(firstOwn.map((f) => f.membershipId));
    expect(new Set(second.map((f) => f.membershipId)).size).toBe(second.length);
  });

  it('authority-inventory.integration.test.ts scopes stability assertions to its own ainv_ businessId and uses escaped sqlLikePrefix teardown', () => {
    const src = fs.readFileSync(INTEGRATION_SPEC_PATH, 'utf8');

    // Unscoped global DB length comparison flakes whenever sibling suites mutate memberships concurrently.
    expect(src).not.toMatch(/expect\s*\(\s*again\.length\s*\)\s*\.toBe\s*\(\s*before\s*\)/);
    // Raw unescaped LIKE '${P}%' treats '_' as a SQL single-char wildcard; must use sqlLikePrefix.
    expect(src).toContain('sqlLikePrefix');
    expect(src).not.toMatch(/LIKE\s+'\$\{P\}%'/);
  });
});
