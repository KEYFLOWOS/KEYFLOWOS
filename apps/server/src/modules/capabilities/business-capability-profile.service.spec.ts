/**
 * ATLAS-E6 T2, T3, T4, T9 (packet Claude-RSCH-20261217-E6-r2): the per-business
 * capability profile service and CapabilityGuard, over a stateful mocked Prisma
 * whose $transaction rolls back on a throw.
 *
 * AC1 (server half), AC3, AC4, AC5 (server), AC6, AC15 (pending version 409), AC16, AC17.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  type ExecutionContext,
  type HttpException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  CAPABILITY_PARTS,
  INDUSTRY_ARCHETYPE_PACKS,
  REUSABLE_CAPABILITY_IDS,
  isCapabilityOn,
  resolveCapabilityProfile,
  snapshotOfProfile,
} from '@keyflow/shared';
import {
  BusinessCapabilityProfileService,
  CAPABILITY_ADJUSTED,
  CAPABILITY_PACK_ACTIVATED,
  CAPABILITY_PROFILE_CHANGED_EVENT,
} from './business-capability-profile.service';
import { CapabilityGuard, RequireCapability } from './capability.guard';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';

const BUSINESS_ID = 'biz_1';
const BUSINESS_NAME = 'Harbour Practice';
const OWNER = { id: 'owner_1', role: 'USER' };
const STAFF = { id: 'staff_1', role: 'USER' };

interface EventRow {
  id: string;
  eventType: string;
  actorId: string;
  before: unknown;
  after: unknown;
  metadata: unknown;
  createdAt: Date;
}

function makeDb(init: { complianceData?: Record<string, unknown>; archetype?: string | null; failEventInsert?: boolean; missing?: boolean } = {}) {
  const state: {
    business: { id: string; name: string; archetype: string | null; complianceData: Record<string, unknown> } | null;
    events: EventRow[];
  } = {
    business: init.missing
      ? null
      : { id: BUSINESS_ID, name: BUSINESS_NAME, archetype: init.archetype ?? null, complianceData: structuredClone(init.complianceData ?? {}) },
    events: [],
  };
  const locks: string[] = [];
  const client = {
    $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
      locks.push(strings.join('?'));
      return [];
    }),
    business: {
      findUnique: vi.fn(async () => (state.business ? structuredClone(state.business) : null)),
      update: vi.fn(async (args: { data: Record<string, unknown> }) => {
        if (!state.business) throw new Error('no row');
        state.business = { ...state.business, ...(structuredClone(args.data) as object) };
        return state.business;
      }),
    },
    businessEvent: {
      create: vi.fn(async (args: { data: Omit<EventRow, 'id' | 'createdAt'> }) => {
        if (init.failEventInsert) throw new Error('history insert failed');
        const row: EventRow = { ...args.data, id: `ev_${state.events.length + 1}`, createdAt: new Date() };
        state.events.push(row);
        return { id: row.id };
      }),
      findMany: vi.fn(async () => [...state.events].reverse()),
    },
    membership: {
      findUnique: vi.fn(async (args: { where: { userId_businessId: { userId: string } } }) =>
        args.where.userId_businessId.userId === OWNER.id ? { role: 'OWNER' } : { role: 'STAFF' },
      ),
    },
  };
  const withTx = Object.assign(client, {
    $transaction: vi.fn(async <T>(fn: (tx: typeof client) => Promise<T>): Promise<T> => {
      const snapshot = structuredClone({ business: state.business, events: state.events });
      try {
        return await fn(client);
      } catch (err) {
        state.business = snapshot.business;
        state.events = snapshot.events;
        throw err;
      }
    }),
  });
  return { prisma: { client: withTx }, state, locks };
}

/** The `code` of the HttpException a promise rejects with (undefined when it resolves). */
async function codeOf(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
  } catch (err) {
    const body = (err as HttpException).getResponse?.();
    return body && typeof body === 'object' ? (body as { code?: string }).code : undefined;
  }
  return undefined;
}

function makeService(db: ReturnType<typeof makeDb>) {
  const events = { emit: vi.fn() };
  const service = new BusinessCapabilityProfileService(db.prisma as never, new NonPhiBoundaryService(), events as never);
  return { service, events };
}

function storedFor(packId: string, extra: Record<string, unknown> = {}) {
  const pack = INDUSTRY_ARCHETYPE_PACKS[packId];
  return { ...snapshotOfProfile(resolveCapabilityProfile(pack)), ...extra };
}

describe('ATLAS-E6 T2: BusinessCapabilityProfileService reads (AC1, AC16)', () => {
  it('AC1: isCapabilityEnabled equals isCapabilityOn(resolveCapabilityProfile(pack)) for every pack x capability x part', async () => {
    for (const pack of Object.values(INDUSTRY_ARCHETYPE_PACKS)) {
      const db = makeDb({ complianceData: storedFor(pack.packId), archetype: pack.packId });
      const { service } = makeService(db);
      const expected = resolveCapabilityProfile(pack);
      for (const id of REUSABLE_CAPABILITY_IDS) {
        expect(await service.isCapabilityEnabled(BUSINESS_ID, id), `${pack.packId} ${id}`).toBe(isCapabilityOn(expected, id));
        for (const part of CAPABILITY_PARTS[id]) {
          expect(await service.isCapabilityEnabled(BUSINESS_ID, id, part), `${pack.packId} ${id}.${part}`).toBe(
            isCapabilityOn(expected, id, part),
          );
        }
      }
    }
  });

  it('fail rule: an unreadable or missing business row answers every engine off', async () => {
    const db = makeDb({ complianceData: storedFor('grocery_retail') });
    db.prisma.client.business.findUnique.mockRejectedValueOnce(new Error('db down'));
    const { service } = makeService(db);
    expect(await service.isCapabilityEnabled(BUSINESS_ID, 'CAP-LOT-EXPIRY-UOM')).toBe(false);

    const missing = makeService(makeDb({ missing: true })).service;
    expect(await missing.isCapabilityEnabled(BUSINESS_ID, 'CAP-LOT-EXPIRY-UOM')).toBe(false);
  });

  it('a business with no pack has every engine off (M1b)', async () => {
    const { service } = makeService(makeDb({ complianceData: { consentSigned: true } }));
    for (const id of REUSABLE_CAPABILITY_IDS) expect(await service.isCapabilityEnabled(BUSINESS_ID, id)).toBe(false);
  });

  it('reads complianceData once per request scope', async () => {
    const db = makeDb({ complianceData: storedFor('salon_studio') });
    const { service } = makeService(db);
    const req = {};
    await service.isCapabilityEnabled(BUSINESS_ID, 'CAP-LOT-EXPIRY-UOM', undefined, req);
    await service.isCapabilityEnabled(BUSINESS_ID, 'CAP-RECALL-AND-MAINTENANCE-CADENCE', undefined, req);
    expect(db.prisma.client.business.findUnique).toHaveBeenCalledTimes(1);
  });

  it('AC16: getCapabilityOptions answers the lotExpiry defaults; empty when the engine is off', async () => {
    const { service } = makeService(makeDb({ complianceData: storedFor('grocery_retail') }));
    expect(await service.getCapabilityOptions(BUSINESS_ID, 'CAP-LOT-EXPIRY-UOM')).toMatchObject({
      enabled: true,
      defaultWarningDays: 7,
      defaultCriticalDays: 2,
    });
    const clinic = makeService(makeDb({ complianceData: storedFor('clinic_operations_non_phi') })).service;
    expect(await clinic.getCapabilityOptions(BUSINESS_ID, 'CAP-LOT-EXPIRY-UOM')).toEqual({});
  });

  it('GET profile answers no adjustments, user ids or engine data', async () => {
    const { service } = makeService(
      makeDb({
        complianceData: storedFor('school_academy', {
          activatedBy: 'owner_1',
          adjustments: [{ capabilityId: 'CAP-SPLIT-PAYER-AND-DUES', on: true, packId: 'school_academy', byUserId: 'owner_1', at: 'x' }],
          capabilityState: { associationMembers: [{ memberId: 'member_x1' }] },
          forgeBlueprints: [{ blueprintId: 'blueprint_x1' }],
        }),
      }),
    );
    const profile = await service.getPublicProfile(BUSINESS_ID);
    const text = JSON.stringify(profile);
    for (const leaked of ['owner_1', 'adjustments', 'capabilityState', 'forgeBlueprints', 'member_x1', 'blueprint_x1']) {
      expect(text.includes(leaked), leaked).toBe(false);
    }
    expect(profile.packId).toBe('school_academy');
    expect(profile.codePackVersion).toBe(INDUSTRY_ARCHETYPE_PACKS.school_academy.packVersion);
  });

  it('AC5: assertCapabilityEnabled answers 409 CAPABILITY_OFF for an engine that is off', async () => {
    const { service } = makeService(makeDb({ complianceData: storedFor('clinic_operations_non_phi') }));
    expect(await codeOf(service.assertCapabilityEnabled(BUSINESS_ID, 'CAP-LOT-EXPIRY-UOM'))).toBe('CAPABILITY_OFF');
    await expect(service.assertCapabilityEnabled(BUSINESS_ID, 'CAP-RECALL-AND-MAINTENANCE-CADENCE')).resolves.toBeUndefined();
  });
});

describe('ATLAS-E6 T2/T9: pack activation (AC3, AC4, AC15)', () => {
  it('AC3: activating pack Y over X writes the snapshot under the row lock, one history row, one event, and nothing else in complianceData', async () => {
    const capabilityState = { inventoryLots: [{ lotId: 'l1', quantityAvailable: 3 }], updatedAt: '2026-12-01T00:00:00.000Z' };
    const forgeBlueprints = [{ blueprintId: 'forge-x', sha256: 'abc' }];
    const db = makeDb({
      complianceData: storedFor('grocery_retail', { consentSigned: true, capabilityState, forgeBlueprints }),
      archetype: 'grocery_retail',
    });
    const { service, events } = makeService(db);
    const salon = INDUSTRY_ARCHETYPE_PACKS.salon_studio;

    const res = await service.activatePack(BUSINESS_ID, OWNER, { packId: 'salon_studio', expectedPackVersion: salon.packVersion });

    expect(db.locks.some((q) => q.includes('FOR NO KEY UPDATE'))).toBe(true);
    const bag = db.state.business!.complianceData;
    expect(bag.archetypePackId).toBe('salon_studio');
    expect(bag.packVersion).toBe(salon.packVersion);
    expect(bag.enabledCapabilities).toEqual(snapshotOfProfile(resolveCapabilityProfile(salon)).enabledCapabilities);
    expect(bag.activatedBy).toBe(OWNER.id);
    expect(JSON.stringify(bag.capabilityState)).toBe(JSON.stringify(capabilityState));
    expect(JSON.stringify(bag.forgeBlueprints)).toBe(JSON.stringify(forgeBlueprints));
    expect(bag.consentSigned).toBe(true);
    expect(db.state.business!.archetype).toBe('salon_studio');

    expect(db.state.events).toHaveLength(1);
    expect(db.state.events[0].eventType).toBe(CAPABILITY_PACK_ACTIVATED);
    expect(db.state.events[0].actorId).toBe(OWNER.id);
    expect((db.state.events[0].before as { archetypePackId: string }).archetypePackId).toBe('grocery_retail');
    expect((db.state.events[0].after as { archetypePackId: string }).archetypePackId).toBe('salon_studio');

    expect(events.emit).toHaveBeenCalledTimes(1);
    const [name, payload] = events.emit.mock.calls[0];
    expect(name).toBe(CAPABILITY_PROFILE_CHANGED_EVENT);
    expect(payload).toMatchObject({
      businessId: BUSINESS_ID,
      eventId: 'ev_1',
      fromPackId: 'grocery_retail',
      toPackId: 'salon_studio',
      via: 'pack',
      byUserId: OWNER.id,
    });
    expect(payload.turnedOn).toEqual(['CAP-RECALL-AND-MAINTENANCE-CADENCE', 'CAP-CREDENTIALS-RESOURCES-COMMISSIONS']);
    expect(JSON.stringify(payload)).not.toContain('inventoryLots');
    expect(res.profile.packId).toBe('salon_studio');
  });

  it('AC3/T9: a failed history insert rolls the snapshot back and emits nothing', async () => {
    const before = storedFor('grocery_retail');
    const db = makeDb({ complianceData: before, archetype: 'grocery_retail', failEventInsert: true });
    const { service, events } = makeService(db);
    await expect(
      service.activatePack(BUSINESS_ID, OWNER, { packId: 'salon_studio', expectedPackVersion: INDUSTRY_ARCHETYPE_PACKS.salon_studio.packVersion }),
    ).rejects.toThrow('history insert failed');
    expect(db.state.business!.complianceData).toEqual(before);
    expect(db.state.business!.archetype).toBe('grocery_retail');
    expect(events.emit).not.toHaveBeenCalled();
  });

  it('D-11: a non-owner gets 403 and nothing is read under lock or written; no actor is 401', async () => {
    const db = makeDb({ complianceData: storedFor('grocery_retail') });
    const { service } = makeService(db);
    await expect(service.activatePack(BUSINESS_ID, STAFF, { packId: 'salon_studio', expectedPackVersion: 1 })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.activatePack(BUSINESS_ID, null, { packId: 'salon_studio', expectedPackVersion: 1 })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(db.prisma.client.$transaction).not.toHaveBeenCalled();
    expect(db.state.events).toHaveLength(0);
  });

  it('unknown pack is 400; a stale expectedPackVersion is 409 PACK_VERSION_CHANGED and writes nothing (AC15)', async () => {
    const db = makeDb({ complianceData: storedFor('grocery_retail') });
    const { service } = makeService(db);
    await expect(service.activatePack(BUSINESS_ID, OWNER, { packId: 'nonexistent_pack', expectedPackVersion: 1 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(
      await codeOf(
        service.activatePack(BUSINESS_ID, OWNER, {
          packId: 'salon_studio',
          expectedPackVersion: INDUSTRY_ARCHETYPE_PACKS.salon_studio.packVersion + 1,
        }),
      ),
    ).toBe('PACK_VERSION_CHANGED');
    expect(db.prisma.client.business.update).not.toHaveBeenCalled();
  });

  it('AC4 (E1 Q3=A): leaving NON_PHI_PRACTICE without the business name is refused and writes nothing; with it the mode changes and is recorded', async () => {
    const db = makeDb({ complianceData: storedFor('clinic_operations_non_phi'), archetype: 'clinic_operations_non_phi' });
    const { service, events } = makeService(db);
    const salon = { packId: 'salon_studio', expectedPackVersion: INDUSTRY_ARCHETYPE_PACKS.salon_studio.packVersion };

    await expect(service.activatePack(BUSINESS_ID, OWNER, salon)).rejects.toBeInstanceOf(ConflictException);
    expect(await codeOf(service.activatePack(BUSINESS_ID, OWNER, { ...salon, confirmText: 'wrong name' }))).toBe(
      'MODE_CHANGE_CONFIRMATION_REQUIRED',
    );
    expect(db.state.business!.complianceData.complianceMode).toBe('NON_PHI_PRACTICE');
    expect(db.state.events).toHaveLength(0);

    const ok = await service.activatePack(BUSINESS_ID, OWNER, { ...salon, confirmText: BUSINESS_NAME });
    expect(ok.complianceMode).toBe('STANDARD');
    expect(db.state.business!.complianceData.complianceMode).toBe('STANDARD');
    expect(db.state.business!.complianceData.modeChangedBy).toBe(OWNER.id);
    expect(events.emit.mock.calls[0][1]).toMatchObject({ modeFrom: 'NON_PHI_PRACTICE', modeTo: 'STANDARD' });
  });

  it('AC4 (PR 700 review): Business.archetype CLINIC with no pack reads as NON_PHI_PRACTICE through the resolver; a STANDARD pack needs the business name', async () => {
    const db = makeDb({ archetype: 'CLINIC' });
    const { service, events } = makeService(db);
    const salon = { packId: 'salon_studio', expectedPackVersion: INDUSTRY_ARCHETYPE_PACKS.salon_studio.packVersion };

    expect(await codeOf(service.activatePack(BUSINESS_ID, OWNER, salon))).toBe('MODE_CHANGE_CONFIRMATION_REQUIRED');
    expect(db.prisma.client.business.update).not.toHaveBeenCalled();
    expect(db.state.business!.archetype).toBe('CLINIC');
    expect(db.state.business!.complianceData).toEqual({});
    expect(db.state.events).toHaveLength(0);
    expect(events.emit).not.toHaveBeenCalled();
    // The resolver reads on the transaction after the row lock: the lock's own read and the resolver's both follow it.
    const lockAt = db.prisma.client.$queryRaw.mock.invocationCallOrder[0];
    expect(lockAt).toBeDefined();
    expect(db.prisma.client.business.findUnique.mock.invocationCallOrder.filter((o) => o > lockAt).length).toBeGreaterThanOrEqual(2);

    const preview = await service.preview(BUSINESS_ID, OWNER, { packId: 'salon_studio' });
    expect(preview.modeChangeNeedsConfirmation).toBe(true);
    expect(preview.diff.modeFrom).toBe('NON_PHI_PRACTICE');

    const ok = await service.activatePack(BUSINESS_ID, OWNER, { ...salon, confirmText: BUSINESS_NAME });
    expect(ok.complianceMode).toBe('STANDARD');
    expect(ok.diff.modeFrom).toBe('NON_PHI_PRACTICE');
    expect(db.state.business!.complianceData.modeChangedBy).toBe(OWNER.id);
    expect(db.state.events[0].before).toMatchObject({ complianceMode: 'NON_PHI_PRACTICE' });
    expect(events.emit.mock.calls[0][1]).toMatchObject({ modeFrom: 'NON_PHI_PRACTICE', modeTo: 'STANDARD' });
  });

  it('AC4: a NON_PHI pack over a CLINIC archetype needs no confirmation (the boundary is not lowered)', async () => {
    const db = makeDb({ archetype: 'clinic' });
    const { service } = makeService(db);
    const res = await service.activatePack(BUSINESS_ID, OWNER, {
      packId: 'clinic_operations_non_phi',
      expectedPackVersion: INDUSTRY_ARCHETYPE_PACKS.clinic_operations_non_phi.packVersion,
    });
    expect(res.complianceMode).toBe('NON_PHI_PRACTICE');
    expect(res.diff.modeFrom).toBe('NON_PHI_PRACTICE');
    expect(db.state.business!.complianceData.modeChangedAt).toBeUndefined();
  });

  it('a NON_PHI pack over a STANDARD one needs no confirmation (raising the boundary)', async () => {
    const db = makeDb({ complianceData: storedFor('salon_studio') });
    const { service } = makeService(db);
    const res = await service.activatePack(BUSINESS_ID, OWNER, {
      packId: 'audiology_practice_non_phi',
      expectedPackVersion: INDUSTRY_ARCHETYPE_PACKS.audiology_practice_non_phi.packVersion,
    });
    expect(res.complianceMode).toBe('NON_PHI_PRACTICE');
  });
});

describe('ATLAS-E6 T4: owner adjustments (AC6, OQ3=B)', () => {
  it('turns E4 membership on for a school, survives re-activating the same pack, and is in history with user and time', async () => {
    const db = makeDb({ complianceData: storedFor('school_academy'), archetype: 'school_academy' });
    const { service, events } = makeService(db);
    expect(await service.isCapabilityEnabled(BUSINESS_ID, 'CAP-SPLIT-PAYER-AND-DUES', 'membership')).toBe(false);

    await service.adjustCapability(BUSINESS_ID, OWNER, 'CAP-SPLIT-PAYER-AND-DUES', { on: true, parts: { membership: true } });
    expect(await service.isCapabilityEnabled(BUSINESS_ID, 'CAP-SPLIT-PAYER-AND-DUES', 'membership')).toBe(true);
    expect(events.emit.mock.calls[0][1]).toMatchObject({ via: 'adjustment' });

    await service.activatePack(BUSINESS_ID, OWNER, {
      packId: 'school_academy',
      expectedPackVersion: INDUSTRY_ARCHETYPE_PACKS.school_academy.packVersion,
    });
    expect(await service.isCapabilityEnabled(BUSINESS_ID, 'CAP-SPLIT-PAYER-AND-DUES', 'membership')).toBe(true);

    const history = await service.history(BUSINESS_ID, OWNER);
    const adjusted = history.items.filter((r) => r.eventType === CAPABILITY_ADJUSTED);
    expect(adjusted).toHaveLength(1);
    expect(adjusted[0].actorId).toBe(OWNER.id);
    expect(adjusted[0].createdAt).toBeInstanceOf(Date);

    // Another pack drops adjustments made under the school pack.
    await service.activatePack(BUSINESS_ID, OWNER, {
      packId: 'hardware_retail',
      expectedPackVersion: INDUSTRY_ARCHETYPE_PACKS.hardware_retail.packVersion,
    });
    expect(await service.isCapabilityEnabled(BUSINESS_ID, 'CAP-SPLIT-PAYER-AND-DUES', 'membership')).toBe(false);
  });

  it('a non-owner gets 403 and nothing changes; CAP-NON-PHI-GUARD and unknown parts are refused 400', async () => {
    const db = makeDb({ complianceData: storedFor('school_academy') });
    const { service } = makeService(db);
    const before = structuredClone(db.state.business!.complianceData);
    await expect(service.adjustCapability(BUSINESS_ID, STAFF, 'CAP-SPLIT-PAYER-AND-DUES', { on: true })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.adjustCapability(BUSINESS_ID, OWNER, 'CAP-NON-PHI-GUARD', { on: false })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      service.adjustCapability(BUSINESS_ID, OWNER, 'CAP-SPLIT-PAYER-AND-DUES', { on: true, parts: { bogus: true } }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.state.business!.complianceData).toEqual(before);
    expect(db.state.events).toHaveLength(0);
  });

  it('AC16: lot options adjust with integers only, and critical may not exceed warning', async () => {
    const db = makeDb({ complianceData: storedFor('grocery_retail') });
    const { service } = makeService(db);
    await expect(
      service.adjustCapability(BUSINESS_ID, OWNER, 'CAP-LOT-EXPIRY-UOM', { on: true, options: { defaultWarningDays: 7.5 } }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.adjustCapability(BUSINESS_ID, OWNER, 'CAP-LOT-EXPIRY-UOM', { on: true, options: { defaultCriticalDays: 30 } }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await service.adjustCapability(BUSINESS_ID, OWNER, 'CAP-LOT-EXPIRY-UOM', { on: true, options: { defaultWarningDays: 10 } });
    expect(await service.getCapabilityOptions(BUSINESS_ID, 'CAP-LOT-EXPIRY-UOM')).toMatchObject({ defaultWarningDays: 10, defaultCriticalDays: 2 });
  });
});

describe('ATLAS-E6 T9: preview and history access (AC17)', () => {
  it('preview and history refuse a non-owner 403; the owner gets the diff and row counts', async () => {
    const db = makeDb({
      complianceData: storedFor('grocery_retail', { capabilityState: { inventoryLots: [{ lotId: 'l1' }, { lotId: 'l2' }] } }),
    });
    const { service } = makeService(db);
    await expect(service.preview(BUSINESS_ID, STAFF, { packId: 'clinic_operations_non_phi' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.history(BUSINESS_ID, STAFF)).rejects.toBeInstanceOf(ForbiddenException);

    const preview = await service.preview(BUSINESS_ID, OWNER, { packId: 'clinic_operations_non_phi' });
    expect(preview.diff.turnedOff).toEqual(['CAP-LOT-EXPIRY-UOM']);
    expect(preview.rowsTurningOff).toEqual([{ capabilityId: 'CAP-LOT-EXPIRY-UOM', rows: 2 }]);
    expect(preview.modeChangeNeedsConfirmation).toBe(false);
    expect(db.prisma.client.business.update).not.toHaveBeenCalled();
  });
});

describe('ATLAS-E6 T3: CapabilityGuard matrix (AC5, OQ4=A)', () => {
  class Probe {
    @RequireCapability('CAP-SPLIT-PAYER-AND-DUES', 'membership')
    membership() {}

    @RequireCapability('CAP-LOT-EXPIRY-UOM')
    lots() {}

    open() {}
  }

  const ctx = (handler: keyof Probe, method: string, req: Record<string, unknown> = {}) => {
    const request = { method, params: { businessId: BUSINESS_ID }, ...req };
    return {
      context: {
        getHandler: () => Probe.prototype[handler],
        getClass: () => Probe,
        switchToHttp: () => ({ getRequest: () => request }),
      } as unknown as ExecutionContext,
      request,
    };
  };

  const guardFor = (complianceData: Record<string, unknown>) => {
    const { service } = makeService(makeDb({ complianceData }));
    return new CapabilityGuard(new Reflector(), service);
  };

  it('on: reads and writes pass; a route without @RequireCapability always passes', async () => {
    const guard = guardFor(storedFor('grocery_retail'));
    expect(await guard.canActivate(ctx('lots', 'GET').context)).toBe(true);
    expect(await guard.canActivate(ctx('lots', 'POST').context)).toBe(true);
    const off = guardFor({});
    expect(await off.canActivate(ctx('open', 'POST').context)).toBe(true);
  });

  it('off, no rows: reads and writes answer 404 CAPABILITY_NOT_ENABLED', async () => {
    const guard = guardFor(storedFor('clinic_operations_non_phi'));
    for (const method of ['GET', 'POST', 'PUT', 'DELETE']) {
      await expect(guard.canActivate(ctx('lots', method).context)).rejects.toBeInstanceOf(NotFoundException);
      expect(await codeOf(guard.canActivate(ctx('lots', method).context))).toBe('CAPABILITY_NOT_ENABLED');
    }
  });

  it('off, with rows: a read passes read-only (flag set); a write still answers 404', async () => {
    const guard = guardFor(storedFor('clinic_operations_non_phi', { capabilityState: { inventoryLots: [{ lotId: 'l1' }] } }));
    const read = ctx('lots', 'GET');
    expect(await guard.canActivate(read.context)).toBe(true);
    expect(read.request).toMatchObject({ capabilityReadOnly: true });
    expect(await codeOf(guard.canActivate(ctx('lots', 'POST').context))).toBe('CAPABILITY_NOT_ENABLED');
  });

  it('part off (school: payerSplit on, membership off): 404 without rows, read-only with member rows', async () => {
    const guard = guardFor(storedFor('school_academy'));
    await expect(guard.canActivate(ctx('membership', 'GET').context)).rejects.toBeInstanceOf(NotFoundException);
    const withRows = guardFor(storedFor('school_academy', { capabilityState: { associationMembers: [{ memberId: 'm1' }] } }));
    expect(await withRows.canActivate(ctx('membership', 'GET').context)).toBe(true);
    await expect(withRows.canActivate(ctx('membership', 'PUT').context)).rejects.toBeInstanceOf(NotFoundException);
    const assoc = guardFor(storedFor('professional_association'));
    expect(await assoc.canActivate(ctx('membership', 'POST').context)).toBe(true);
  });

  it('negative control: a STANDARD business with no recall engine cannot reach an E2 write route', async () => {
    class E2Probe {
      @RequireCapability('CAP-RECALL-AND-MAINTENANCE-CADENCE')
      save() {}
    }
    const { service } = makeService(makeDb({ complianceData: storedFor('grocery_retail') }));
    const guard = new CapabilityGuard(new Reflector(), service);
    const context = {
      getHandler: () => E2Probe.prototype.save,
      getClass: () => E2Probe,
      switchToHttp: () => ({ getRequest: () => ({ method: 'POST', params: { businessId: BUSINESS_ID } }) }),
    } as unknown as ExecutionContext;
    expect(await codeOf(guard.canActivate(context))).toBe('CAPABILITY_NOT_ENABLED');
  });
});
