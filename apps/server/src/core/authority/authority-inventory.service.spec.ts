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

interface FakeGrantRow {
  id: string;
  businessId: string;
  granteeType: string;
  scope: string;
  grantorId: string;
}

function extractGtId(where: unknown): string | undefined {
  if (!where || typeof where !== 'object') return undefined;
  const w = where as Record<string, unknown>;
  if (w.id && typeof w.id === 'object' && typeof (w.id as Record<string, unknown>).gt === 'string') {
    return (w.id as Record<string, unknown>).gt as string;
  }
  if (Array.isArray(w.AND)) {
    for (const clause of w.AND) {
      const gt = extractGtId(clause);
      if (gt !== undefined) return gt;
    }
  }
  return undefined;
}

function applyFakePagination<T extends { id: string }>(
  rows: T[],
  args: unknown,
  maxPageSize: number,
): T[] {
  const query = args as { where?: unknown; cursor?: { id: string }; skip?: number; take?: number };
  const all = [...rows].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const gt = extractGtId(query.where);
  let filtered = all;
  if (gt !== undefined) {
    filtered = all.filter((r) => r.id > gt);
  } else if (query.cursor?.id) {
    // Models Prisma's cursor/skip semantics: if the cursor row was deleted, returns [].
    const idx = all.findIndex((r) => r.id === query.cursor?.id);
    filtered = idx >= 0 ? all.slice(idx + (query.skip ?? 0)) : [];
  }
  const pageCap = Math.min(query.take ?? 500, maxPageSize);
  return filtered.slice(0, pageCap);
}

describe('P438 & FU-L-006 AuthorityInventoryService keyset pagination & shared-DB isolation', () => {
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

    const seenCursors: unknown[] = [];
    const client: AuthorityInventoryClient = {
      authorityGrant: {
        findMany: async () => [],
      },
      membership: {
        findMany: async (args: unknown) => {
          const query = args as { cursor?: unknown };
          if (query.cursor !== undefined) seenCursors.push(query.cursor);
          return applyFakePagination([...ownRows, ...siblingRows], args, 2);
        },
      },
      orgAssignment: {
        findMany: async (args: unknown) => {
          const query = args as { cursor?: unknown };
          if (query.cursor !== undefined) seenCursors.push(query.cursor);
          return [];
        },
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
    expect(seenCursors).toEqual([]);
  });

  it('FU-L-006: classifyStaleCopies continues past a boundary membership row deleted mid-scan', async () => {
    let memberships: FakeMembershipRow[] = [
      { id: 'm_001', businessId: 'biz_1', role: 'OWNER', permissionScopes: null },
      { id: 'm_002', businessId: 'biz_1', role: 'STAFF', permissionScopes: { crm: 'read' } },
      { id: 'm_003', businessId: 'biz_1', role: 'STAFF', permissionScopes: { crm: 'write' } },
      { id: 'm_004', businessId: 'biz_1', role: 'ADMIN', permissionScopes: null },
      { id: 'm_005', businessId: 'biz_1', role: 'STAFF', permissionScopes: { revenue: 'read' } },
    ];

    let pageCalls = 0;
    const client: AuthorityInventoryClient = {
      authorityGrant: { findMany: async () => [] },
      membership: {
        findMany: async (args: unknown) => {
          pageCalls += 1;
          const query = args as { cursor?: unknown };
          expect(query.cursor).toBeUndefined();
          const page = applyFakePagination(memberships, args, 2);
          // Delete the last row of page 1 ('m_002') immediately after page 1 returns.
          // Under Prisma cursor:{id:'m_002'}, skip:1 this returned [] and dropped m_003..m_005.
          if (pageCalls === 1) {
            memberships = memberships.filter((r) => r.id !== 'm_002');
          }
          return page;
        },
      },
      orgAssignment: { findMany: async () => [] },
    };

    const findings = await new AuthorityInventoryService(client).classifyStaleCopies();
    expect(findings.map((f) => f.membershipId)).toEqual(['m_001', 'm_002', 'm_003', 'm_004', 'm_005']);
  });

  it('FU-L-006: classifyGrantors continues past a boundary grant row and a boundary grantor membership row deleted mid-scan', async () => {
    let grants: FakeGrantRow[] = [
      { id: 'g_001', businessId: 'biz_1', granteeType: 'USER', scope: 'crm:read', grantorId: 'm_001' },
      { id: 'g_002', businessId: 'biz_1', granteeType: 'USER', scope: 'crm:read', grantorId: 'm_002' },
      { id: 'g_003', businessId: 'biz_1', granteeType: 'USER', scope: 'crm:read', grantorId: 'm_003' },
      { id: 'g_004', businessId: 'biz_1', granteeType: 'USER', scope: 'crm:read', grantorId: 'm_004' },
    ];
    let memberships: Array<{ id: string; businessId: string; role: string; permissionScopes: null; maxApprovalTier: number }> = [
      { id: 'm_001', businessId: 'biz_1', role: 'OWNER', permissionScopes: null, maxApprovalTier: 4 },
      { id: 'm_002', businessId: 'biz_1', role: 'OWNER', permissionScopes: null, maxApprovalTier: 4 },
      { id: 'm_003', businessId: 'biz_1', role: 'OWNER', permissionScopes: null, maxApprovalTier: 4 },
      { id: 'm_004', businessId: 'biz_1', role: 'OWNER', permissionScopes: null, maxApprovalTier: 4 },
    ];

    let grantCalls = 0;
    let memberCalls = 0;
    const client: AuthorityInventoryClient = {
      authorityGrant: {
        findMany: async (args: unknown) => {
          grantCalls += 1;
          expect((args as { cursor?: unknown }).cursor).toBeUndefined();
          const page = applyFakePagination(grants, args, 2);
          if (grantCalls === 1) grants = grants.filter((r) => r.id !== 'g_002');
          return page;
        },
      },
      membership: {
        findMany: async (args: unknown) => {
          memberCalls += 1;
          expect((args as { cursor?: unknown }).cursor).toBeUndefined();
          const page = applyFakePagination(memberships, args, 2);
          if (memberCalls === 1) memberships = memberships.filter((r) => r.id !== 'm_002');
          return page;
        },
      },
      orgAssignment: { findMany: async () => [] },
    };

    const findings = await new AuthorityInventoryService(client).classifyGrantors();
    expect(findings.map((f) => f.grantId)).toEqual(['g_001', 'g_002', 'g_003', 'g_004']);
    expect(findings.every((f) => f.classification === 'active_grantor')).toBe(true);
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
