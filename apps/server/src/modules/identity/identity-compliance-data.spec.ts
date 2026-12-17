/**
 * ATLAS-E6 T2 (packet Claude-RSCH-20261217-E6-r2, spec.server.identityPatch and
 * identityRead): the owner's profile PATCH takes complianceData as checklist
 * booleans only and merges them under the row lock (AC7); the identity read
 * answers no PACK_RESERVED_KEYS key (AC8). Mocked Prisma; the D-11 owner check
 * sits on the controller and is unchanged.
 */
import { describe, it, expect, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { PACK_RESERVED_KEYS } from '@keyflow/shared';
import { IdentityService } from './identity.service';

const BUSINESS_ID = 'biz_1';

function makeIdentity(complianceData: Record<string, unknown>) {
  const row: Record<string, unknown> = {
    id: BUSINESS_ID,
    name: 'Harbour Practice',
    slug: 'harbour-practice',
    archetype: 'grocery_retail',
    metaData: {},
    complianceData: structuredClone(complianceData),
  };
  const locks: string[] = [];
  const tx = {
    $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
      locks.push(strings.join('?'));
      return [];
    }),
    business: {
      findUnique: vi.fn(async () => structuredClone(row)),
      update: vi.fn(async (args: { data: Record<string, unknown> }) => {
        Object.assign(row, structuredClone(args.data));
        return structuredClone(row);
      }),
    },
    sitePageDraft: { findUnique: vi.fn(async () => null), update: vi.fn() },
  };
  const prisma = {
    client: {
      ...tx,
      business: { ...tx.business, findFirst: vi.fn(async () => null) },
      $transaction: vi.fn(async <T>(fn: (t: typeof tx) => Promise<T>) => fn(tx)),
    },
  };
  const service = new IdentityService(
    prisma as never,
    { inferFromOnboarding: vi.fn(async () => null) } as never,
    {} as never,
  );
  return { service, row, tx, locks };
}

const STORED = {
  consentSigned: false,
  archetypePackId: 'grocery_retail',
  complianceMode: 'STANDARD',
  enabledCapabilities: ['CAP-LOT-EXPIRY-UOM'],
  packVersion: 1,
  capabilityState: { inventoryLots: [{ lotId: 'l1' }] },
  forgeBlueprints: [{ blueprintId: 'forge-x' }],
};

describe('ATLAS-E6 AC7: PATCH /identity/businesses/:id complianceData is merged, never replaced', () => {
  it('merges a checklist boolean under the row lock and keeps the pack keys, capabilityState and forgeBlueprints', async () => {
    const { service, row, locks } = makeIdentity(STORED);
    await service.updateBusiness(BUSINESS_ID, { complianceData: { checklistItem: true } });
    expect(locks.some((q) => q.includes('FOR NO KEY UPDATE'))).toBe(true);
    const bag = row.complianceData as Record<string, unknown>;
    expect(bag.checklistItem).toBe(true);
    for (const key of ['archetypePackId', 'complianceMode', 'enabledCapabilities', 'packVersion', 'capabilityState', 'forgeBlueprints'] as const) {
      expect(JSON.stringify(bag[key]), key).toBe(JSON.stringify(STORED[key]));
    }
  });

  it('a reserved key or a non-boolean value answers 400 BUSINESS_SETTING_INVALID and writes nothing', async () => {
    for (const body of [
      { archetypePackId: 'salon_studio' } as Record<string, unknown>,
      { enabledCapabilities: true } as Record<string, unknown>,
      { checklistItem: 'yes' } as Record<string, unknown>,
    ]) {
      const { service, row, tx } = makeIdentity(STORED);
      const err = await service.updateBusiness(BUSINESS_ID, { complianceData: body as Record<string, boolean> }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(BadRequestException);
      expect(((err as BadRequestException).getResponse() as { code?: string }).code).toBe('BUSINESS_SETTING_INVALID');
      expect(tx.business.update).not.toHaveBeenCalled();
      expect(row.complianceData).toEqual(STORED);
    }
  });
});

describe('ATLAS-E6 AC8: GET /identity/businesses/:id answers checklist booleans only', () => {
  it('withholds every PACK_RESERVED_KEYS key (engine data and the activation record)', async () => {
    const { service } = makeIdentity({ ...STORED, consentSigned: true, activatedBy: 'owner_1', adjustments: [] });
    const answer = (await service.getBusiness(BUSINESS_ID)) as Record<string, unknown>;
    const bag = answer.complianceData as Record<string, unknown>;
    expect(bag).toEqual({ consentSigned: true });
    for (const key of PACK_RESERVED_KEYS) expect(Object.prototype.hasOwnProperty.call(bag, key), key).toBe(false);
  });
});
