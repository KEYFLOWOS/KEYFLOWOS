/**
 * ATLAS-E2 (LC-D63d; packet Claude-RSCH-20261217-E2-r2): CadenceService and
 * CadenceController over an in-memory store that behaves like the four new
 * tables (unique keys raise P2002, as Postgres would through Prisma).
 *
 * AC4  seedFromPack: once, idempotent, never over an owner's edit, nothing for a
 *      pack without the capability, a dropped pack rule deactivated.
 * AC5  capability off: every route answers 404 CAPABILITY_NOT_ENABLED.
 * AC6  (completion half) a completion with a sourceRef is recorded once and
 *      rolls nextDueAt forward to computeNextDue.
 * AC11 non-PHI refusals write nothing; no E2 model has a free-text column.
 * AC12 contact visibility on lists, the queue and by-id writes; rule writes
 *      owner-only, daily work by operations:write (Q5 = A).
 * AC13 another business's ids answer 404.
 * AC16 never-serviced enrollments are NO_DATE when asked.
 */
import { describe, it, expect } from 'vitest';
import {
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MODULE_SCOPE_KEY } from '../../core/auth/module-scope.guard';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { computeNextDue, getIndustryArchetypePack } from '@keyflow/shared';
import { CadenceService, slugifyRuleKey, toEngineRule } from './cadence.service';
import { CadenceController } from './cadence.controller';

// ── In-memory store ─────────────────────────────────────────────────────────

type Row = Record<string, any>;

function matches(row: Row | undefined, where: Row | undefined, relations: Record<string, (row: Row) => Row | undefined>): boolean {
  if (!where) return true;
  if (!row) return false;
  for (const [key, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    if (key === 'OR') {
      if (!(cond as Row[]).some((c) => matches(row, c, relations))) return false;
      continue;
    }
    if (key === 'AND') {
      if (!(cond as Row[]).every((c) => matches(row, c, relations))) return false;
      continue;
    }
    if (relations[key]) {
      if (!matches(relations[key](row), cond as Row, relations)) return false;
      continue;
    }
    const value = row[key];
    if (cond === null) {
      if (value !== null && value !== undefined) return false;
      continue;
    }
    if (cond instanceof Date) {
      if (!(value instanceof Date) || value.getTime() !== cond.getTime()) return false;
      continue;
    }
    if (typeof cond === 'object' && !Array.isArray(cond)) {
      const c = cond as Row;
      if ('in' in c && !(c.in as unknown[]).includes(value)) return false;
      if ('notIn' in c && (c.notIn as unknown[]).includes(value)) return false;
      if ('lte' in c && !(value !== null && value !== undefined && value <= c.lte)) return false;
      if ('gte' in c && !(value !== null && value !== undefined && value >= c.gte)) return false;
      if ('some' in c) {
        const list = (value ?? []) as Row[];
        if (!list.some((item) => matches(item, c.some as Row, {}))) return false;
      }
      continue;
    }
    if (value !== cond) return false;
  }
  return true;
}

class Table {
  rows: Row[] = [];
  private seq = 0;
  constructor(
    private readonly name: string,
    private readonly defaults: Row,
    private readonly uniques: string[][],
    private readonly relations: Record<string, (row: Row) => Row | undefined> = {},
    private readonly includes: Record<string, (row: Row) => Row | undefined> = {},
  ) {}

  private violates(candidate: Row, selfId?: string): boolean {
    return this.uniques.some((cols) =>
      cols.every((c) => candidate[c] !== null && candidate[c] !== undefined) &&
      this.rows.some((r) => r.id !== selfId && cols.every((c) => r[c] === candidate[c])),
    );
  }

  private p2002(): Error {
    return Object.assign(new Error(`Unique constraint failed on ${this.name}`), { code: 'P2002' });
  }

  private shape(row: Row, args: Row): Row {
    const out: Row = { ...row };
    if (args.include) for (const k of Object.keys(args.include)) out[k] = this.includes[k]?.(row);
    if (args.select) {
      const picked: Row = {};
      for (const k of Object.keys(args.select)) picked[k] = row[k];
      return picked;
    }
    return out;
  }

  async findFirst(args: Row = {}) {
    const row = this.rows.find((r) => matches(r, args.where, this.relations));
    return row ? this.shape(row, args) : null;
  }

  async findUnique(args: Row = {}) {
    return this.findFirst(args);
  }

  async findMany(args: Row = {}) {
    let rows = this.rows.filter((r) => matches(r, args.where, this.relations));
    const order: Row[] = Array.isArray(args.orderBy) ? args.orderBy : args.orderBy ? [args.orderBy] : [];
    rows = [...rows].sort((a, b) => {
      for (const o of order) {
        const [k, dir] = Object.entries(o)[0] as [string, 'asc' | 'desc'];
        const av = a[k];
        const bv = b[k];
        if (av === bv) continue;
        if (av === null || av === undefined) return 1; // NULLS LAST on ASC, as Postgres
        if (bv === null || bv === undefined) return -1;
        const cmp = av < bv ? -1 : 1;
        return dir === 'desc' ? -cmp : cmp;
      }
      return 0;
    });
    if (args.skip) rows = rows.slice(args.skip);
    if (args.take) rows = rows.slice(0, args.take);
    return rows.map((r) => this.shape(r, args));
  }

  async count(args: Row = {}) {
    return this.rows.filter((r) => matches(r, args.where, this.relations)).length;
  }

  async create(args: Row) {
    const now = new Date();
    const row: Row = { id: `${this.name}_${++this.seq}`, ...this.defaults, createdAt: now, updatedAt: now, ...args.data };
    if (this.violates(row)) throw this.p2002();
    this.rows.push(row);
    return { ...row };
  }

  async update(args: Row) {
    const row = this.rows.find((r) => matches(r, args.where, this.relations));
    if (!row) throw Object.assign(new Error('Record to update not found'), { code: 'P2025' });
    const next = { ...row, ...args.data, updatedAt: new Date() };
    if (this.violates(next, row.id)) throw this.p2002();
    Object.assign(row, next);
    return { ...row };
  }

  async updateMany(args: Row) {
    const hit = this.rows.filter((r) => matches(r, args.where, this.relations));
    for (const r of hit) Object.assign(r, args.data, { updatedAt: new Date() });
    return { count: hit.length };
  }
}

interface World {
  prisma: { client: Row };
  rules: Table;
  equipment: Table;
  enrollments: Table;
  completions: Table;
  contacts: Row[];
  businesses: Row[];
  memberships: Row[];
  users: Row[];
}

function makeWorld(): World {
  const businesses: Row[] = [
    // No activated pack: the capability is on only through active rules.
    { id: 'biz_a', timezone: 'America/Port_of_Spain', archetype: null, complianceData: { complianceMode: 'STANDARD' } },
    { id: 'biz_b', timezone: 'America/Port_of_Spain', archetype: null, complianceData: { complianceMode: 'STANDARD' } },
    { id: 'biz_np', timezone: 'America/Port_of_Spain', archetype: 'audiology_practice_non_phi', complianceData: { archetypePackId: 'audiology_practice_non_phi', complianceMode: 'NON_PHI_PRACTICE' } },
  ];
  const contacts: Row[] = [
    { id: 'c_team', businessId: 'biz_a', displayName: 'Team Client', visibility: 'TEAM', ownerId: 'owner_a', deletedAt: null, shares: [] },
    { id: 'c_private', businessId: 'biz_a', displayName: 'Private Client', visibility: 'PRIVATE', ownerId: 'owner_a', deletedAt: null, shares: [] },
    { id: 'c_b', businessId: 'biz_b', displayName: 'Other Business Client', visibility: 'TEAM', ownerId: 'owner_b', deletedAt: null, shares: [] },
    { id: 'c_np', businessId: 'biz_np', displayName: 'Hearing Client', visibility: 'TEAM', ownerId: 'owner_np', deletedAt: null, shares: [] },
  ];
  const users: Row[] = [
    { id: 'owner_a', role: 'USER' },
    { id: 'staff_a', role: 'USER' },
    { id: 'owner_b', role: 'USER' },
    { id: 'owner_np', role: 'USER' },
  ];
  const memberships: Row[] = [
    { userId: 'owner_a', businessId: 'biz_a', role: 'OWNER', permissionScopes: null },
    { userId: 'staff_a', businessId: 'biz_a', role: 'STAFF', permissionScopes: { operations: 'write', crm: 'read' } },
    { userId: 'owner_b', businessId: 'biz_b', role: 'OWNER', permissionScopes: null },
    { userId: 'owner_np', businessId: 'biz_np', role: 'OWNER', permissionScopes: null },
  ];

  const rules = new Table(
    'rule',
    {
      intervalUnit: 'DAY', intervalCount: 0, leadNoticeDays: 14, overdueGraceDays: 0, anchor: 'LAST_COMPLETED',
      subjectType: 'CONTACT', triggerServiceIds: [], settleOnServiceIds: [], source: 'USER', sourcePackId: null,
      userEdited: false, active: true, deletedAt: null,
    },
    [['businessId', 'key']],
  );
  const equipment = new Table(
    'equipment',
    { modelNumber: null, serialNumber: null, siteLabel: null, installedAt: null, warrantyExpiresAt: null, status: 'ACTIVE', deletedAt: null },
    [['businessId', 'serialNumber']],
  );
  const byRuleId = (row: Row) => rules.rows.find((r) => r.id === row.ruleId);
  const enrollments = new Table(
    'enrollment',
    {
      contactId: null, equipmentId: null, externalRef: null, lastCompletedAt: null, explicitDueAt: null,
      nextDueAt: null, nextDueDate: null, paused: false, pausedReason: null, deletedAt: null,
    },
    [['ruleId', 'subjectKey']],
    { rule: byRuleId },
    { rule: byRuleId },
  );
  const completions = new Table('completion', { sourceRef: null, actorUserId: null }, [['enrollmentId', 'sourceRef']]);

  const contactDelegate = {
    findFirst: async (args: Row) => {
      const row = contacts.find((c) => matches(c, args.where, {}));
      if (!row) return null;
      if (args.select) return Object.fromEntries(Object.keys(args.select).map((k) => [k, row[k] ?? null]));
      return { ...row };
    },
    findMany: async (args: Row) =>
      contacts
        .filter((c) => matches(c, args.where, {}))
        .map((row) => (args.select ? Object.fromEntries(Object.keys(args.select).map((k) => [k, row[k]])) : { ...row })),
  };

  const client: Row = {
    cadenceRule: rules,
    serviceEquipment: equipment,
    cadenceEnrollment: enrollments,
    cadenceCompletion: completions,
    contact: contactDelegate,
    business: {
      findUnique: async (args: Row) => {
        const b = businesses.find((x) => x.id === args.where.id);
        if (!b) return null;
        return args.select ? Object.fromEntries(Object.keys(args.select).map((k) => [k, b[k]])) : { ...b };
      },
    },
    user: { findUnique: async (args: Row) => users.find((u) => u.id === args.where.id) ?? null },
    membership: {
      findUnique: async (args: Row) => {
        const key = args.where.userId_businessId;
        const m = memberships.find((x) => x.userId === key.userId && x.businessId === key.businessId);
        if (!m) return null;
        return args.select ? Object.fromEntries(Object.keys(args.select).map((k) => [k, m[k]])) : { ...m };
      },
    },
  };
  // Interactive transaction: the callback gets the same delegates. A throw
  // after a write would not roll back here, which no test below relies on.
  client.$transaction = async (cb: (tx: Row) => Promise<unknown>) => cb(client);

  return { prisma: { client }, rules, equipment, enrollments, completions, contacts, businesses, memberships, users };
}

function makeService(world: World) {
  return new CadenceService(world.prisma as never, new NonPhiBoundaryService());
}

const AUDIOLOGY = getIndustryArchetypePack('audiology_practice_non_phi')!;
const HVAC = getIndustryArchetypePack('hvac_field_service')!;
const HARDWARE = getIndustryArchetypePack('hardware_retail')!;

async function seedHvac(world: World, businessId = 'biz_a') {
  await makeService(world).seedFromPack(businessId, HVAC);
}

async function expectNotEnabled(p: Promise<unknown>) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(NotFoundException);
  expect((err as NotFoundException).getResponse()).toMatchObject({ code: 'CAPABILITY_NOT_ENABLED' });
}

// ── AC4 ─────────────────────────────────────────────────────────────────────

describe('ATLAS-E2 seedFromPack (AC4)', () => {
  it('creates exactly the pack default rules once; a second activation creates nothing', async () => {
    const world = makeWorld();
    const svc = makeService(world);
    const first = await svc.seedFromPack('biz_np', AUDIOLOGY);
    expect(AUDIOLOGY.defaultCadenceRules.length).toBeGreaterThan(0);
    expect(first.created).toBe(AUDIOLOGY.defaultCadenceRules.length);
    expect(world.rules.rows.map((r) => r.key).sort()).toEqual(AUDIOLOGY.defaultCadenceRules.map((r) => r.ruleId).sort());
    const recall = world.rules.rows.find((r) => r.key === 'device_checkup_6m')!;
    expect(recall).toMatchObject({
      source: 'PACK', sourcePackId: 'audiology_practice_non_phi', kind: 'RECALL', intervalUnit: 'DAY', intervalCount: 180,
      anchor: 'LAST_COMPLETED', subjectType: 'CONTACT', triggerServiceIds: [], userEdited: false, active: true,
    });
    const warranty = world.rules.rows.find((r) => r.key === 'device_warranty_expiry')!;
    expect(warranty).toMatchObject({ anchor: 'EXPLICIT_DATE', subjectType: 'EQUIPMENT', intervalCount: 0 });

    const second = await svc.seedFromPack('biz_np', AUDIOLOGY);
    expect(second.created).toBe(0);
    expect(world.rules.rows).toHaveLength(AUDIOLOGY.defaultCadenceRules.length);
  });

  it('never overwrites a rule the owner edited, and never resurrects one the owner deleted', async () => {
    const world = makeWorld();
    const svc = makeService(world);
    await svc.seedFromPack('biz_a', HVAC);
    const quarterly = world.rules.rows.find((r) => r.key === 'hvac_pm_quarterly')!;
    await svc.updateRule('biz_a', quarterly.id, { label: 'Quarterly PM (our wording)', intervalUnit: 'MONTH', intervalCount: 3 });
    const semi = world.rules.rows.find((r) => r.key === 'hvac_pm_semiannual')!;
    await svc.deleteRule('biz_a', semi.id);

    const again = await svc.seedFromPack('biz_a', HVAC);
    expect(again.created).toBe(0);
    expect(world.rules.rows.find((r) => r.key === 'hvac_pm_quarterly')).toMatchObject({
      label: 'Quarterly PM (our wording)', intervalUnit: 'MONTH', intervalCount: 3, userEdited: true,
    });
    expect(world.rules.rows.find((r) => r.key === 'hvac_pm_semiannual')!.deletedAt).not.toBeNull();
  });

  it('gives a pack without this capability no rules, and deactivates (not deletes) pack rules it no longer carries', async () => {
    const world = makeWorld();
    const svc = makeService(world);
    expect(HARDWARE.enabledCapabilities).not.toContain('CAP-RECALL-AND-MAINTENANCE-CADENCE');
    const none = await svc.seedFromPack('biz_b', HARDWARE);
    expect(none.created).toBe(0);
    expect(world.rules.rows.filter((r) => r.businessId === 'biz_b')).toEqual([]);

    await svc.seedFromPack('biz_a', HVAC);
    const switched = await svc.seedFromPack('biz_a', HARDWARE);
    expect(switched.deactivated).toBe(HVAC.defaultCadenceRules.length);
    const hvacRows = world.rules.rows.filter((r) => r.businessId === 'biz_a');
    expect(hvacRows).toHaveLength(HVAC.defaultCadenceRules.length);
    expect(hvacRows.every((r) => r.active === false && r.deletedAt === null)).toBe(true);
  });
});

// ── AC5 ─────────────────────────────────────────────────────────────────────

describe('ATLAS-E2 capability gate (AC5)', () => {
  it('answers 404 CAPABILITY_NOT_ENABLED on every route while the business has no cadence rules', async () => {
    const world = makeWorld();
    const ctrl = new CadenceController(makeService(world), world.prisma as never);
    const owner = { user: { id: 'owner_a', role: 'USER' } };
    const staff = { user: { id: 'staff_a', role: 'USER' } };
    const calls: Array<() => Promise<unknown>> = [
      () => ctrl.listRules('biz_a'),
      () => ctrl.createRule('biz_a', { kind: 'RECALL', label: 'R', intervalUnit: 'MONTH', intervalCount: 6, leadNoticeDays: 14 }, owner),
      () => ctrl.createRule('biz_a', { kind: 'RECALL', label: 'R', intervalUnit: 'MONTH', intervalCount: 6, leadNoticeDays: 14 }, staff),
      () => ctrl.updateRule('biz_a', 'x', { label: 'R' }, owner),
      () => ctrl.deleteRule('biz_a', 'x', owner),
      () => ctrl.listEquipment('biz_a', {}, staff),
      () => ctrl.createEquipment('biz_a', { contactId: 'c_team', label: 'Unit' }, staff),
      () => ctrl.updateEquipment('biz_a', 'x', { label: 'Unit' }, staff),
      () => ctrl.retireEquipment('biz_a', 'x', staff),
      () => ctrl.listEnrollments('biz_a', {}, staff),
      () => ctrl.createEnrollment('biz_a', { ruleId: 'x', contactId: 'c_team' }, staff),
      () => ctrl.updateEnrollment('biz_a', 'x', { paused: true }, staff),
      () => ctrl.deleteEnrollment('biz_a', 'x', staff),
      () => ctrl.completeEnrollment('biz_a', 'x', {}, staff),
      () => ctrl.queue('biz_a', {}, staff),
    ];
    // Every handler of the controller is in the list above.
    const handlers = Object.getOwnPropertyNames(CadenceController.prototype).filter(
      (n) => n !== 'constructor' && Reflect.getMetadata(MODULE_SCOPE_KEY, (CadenceController.prototype as Row)[n] as object) !== undefined,
    );
    expect(handlers.length).toBeGreaterThan(0);
    expect(calls.length).toBe(handlers.length + 1); // createRule is called twice (owner and staff)
    for (const call of calls) await expectNotEnabled(call());
    expect(world.rules.rows).toEqual([]);
    expect(world.equipment.rows).toEqual([]);
    expect(world.enrollments.rows).toEqual([]);
  });

  it('counts only active, non-deleted rules (PR 707 review)', async () => {
    const world = makeWorld();
    const svc = makeService(world);
    await seedHvac(world);
    const [first, second] = world.rules.rows.filter((r) => r.businessId === 'biz_a');
    await svc.deleteRule('biz_a', first.id);
    expect(await svc.isEnabled('biz_a')).toBe(true);
    await svc.updateRule('biz_a', second.id, { active: false });
    // Only a deleted and an inactive rule remain: off.
    expect(await svc.isEnabled('biz_a')).toBe(false);
    await expectNotEnabled(svc.listRules('biz_a'));
  });

  it('lets the owner create the first rule when the activated pack enables the capability, and again after deleting them all', async () => {
    const world = makeWorld();
    const ctrl = new CadenceController(makeService(world), world.prisma as never);
    const owner = { user: { id: 'owner_a', role: 'USER' } };
    const dto = { kind: 'RECALL' as const, label: 'Annual check', intervalUnit: 'YEAR' as const, intervalCount: 1, leadNoticeDays: 30 };
    world.businesses.find((b) => b.id === 'biz_a')!.complianceData = {
      archetypePackId: 'some_pack', complianceMode: 'STANDARD', enabledCapabilities: ['CAP-LOT-EXPIRY-UOM'],
    };
    await expectNotEnabled(ctrl.createRule('biz_a', dto, owner));

    world.businesses.find((b) => b.id === 'biz_a')!.complianceData = {
      archetypePackId: 'some_pack', complianceMode: 'STANDARD', enabledCapabilities: ['CAP-RECALL-AND-MAINTENANCE-CADENCE'],
    };
    const created = await ctrl.createRule('biz_a', dto, owner);
    await ctrl.deleteRule('biz_a', created.id, owner);
    const again = await ctrl.createRule('biz_a', { ...dto, label: 'Annual check 2' }, owner);
    expect(again.deletedAt).toBeNull();
    // Without stored enabledCapabilities the activated pack itself decides.
    world.businesses.find((b) => b.id === 'biz_b')!.complianceData = { archetypePackId: 'hvac_field_service' };
    expect(await makeService(world).isEnabled('biz_b')).toBe(true);
    world.businesses.find((b) => b.id === 'biz_b')!.complianceData = { archetypePackId: 'hardware_retail' };
    expect(await makeService(world).isEnabled('biz_b')).toBe(false);
  });

  it('is on once the pack seeded rules', async () => {
    const world = makeWorld();
    const svc = makeService(world);
    expect(await svc.isEnabled('biz_a')).toBe(false);
    await seedHvac(world);
    expect(await svc.isEnabled('biz_a')).toBe(true);
    expect(await svc.isEnabled('biz_b')).toBe(false);
  });
});

// ── AC12 (access) ───────────────────────────────────────────────────────────

describe('ATLAS-E2 access (AC12, Q5 = A)', () => {
  it('declares operations:read on every read and operations:write on every write', () => {
    const proto = CadenceController.prototype as Row;
    const scope = (name: string) => Reflect.getMetadata(MODULE_SCOPE_KEY, proto[name] as object);
    for (const name of ['listRules', 'listEquipment', 'listEnrollments', 'queue']) {
      expect(scope(name)).toMatchObject({ module: 'operations', minLevel: 'read' });
    }
    for (const name of [
      'createRule', 'updateRule', 'deleteRule', 'createEquipment', 'updateEquipment', 'retireEquipment',
      'createEnrollment', 'updateEnrollment', 'deleteEnrollment', 'completeEnrollment',
    ]) {
      expect(scope(name)).toMatchObject({ module: 'operations', minLevel: 'write' });
    }
  });

  it('keeps rule writes owner-only and lets an operations:write member do the daily work', async () => {
    const world = makeWorld();
    await seedHvac(world);
    const ctrl = new CadenceController(makeService(world), world.prisma as never);
    const staff = { user: { id: 'staff_a', role: 'USER' } };
    const owner = { user: { id: 'owner_a', role: 'USER' } };
    const before = world.rules.rows.length;

    await expect(
      ctrl.createRule('biz_a', { kind: 'RECALL', label: 'Annual check', intervalUnit: 'YEAR', intervalCount: 1, leadNoticeDays: 30 }, staff),
    ).rejects.toBeInstanceOf(ForbiddenException);
    const quarterly = world.rules.rows.find((r) => r.key === 'hvac_pm_quarterly')!;
    await expect(ctrl.updateRule('biz_a', quarterly.id, { leadNoticeDays: 1 }, staff)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(ctrl.deleteRule('biz_a', quarterly.id, staff)).rejects.toBeInstanceOf(ForbiddenException);
    expect(world.rules.rows).toHaveLength(before);
    expect(quarterly.leadNoticeDays).toBe(14);

    const created = await ctrl.createRule(
      'biz_a', { kind: 'RECALL', label: 'Annual check', intervalUnit: 'YEAR', intervalCount: 1, leadNoticeDays: 30 }, owner,
    );
    expect(created).toMatchObject({ source: 'USER', userEdited: true, anchor: 'LAST_COMPLETED' });

    const unit = await ctrl.createEquipment('biz_a', { contactId: 'c_team', label: 'Rooftop unit', serialNumber: 'SN-1' }, staff);
    const enrol = await ctrl.createEnrollment('biz_a', { ruleId: quarterly.id, equipmentId: unit.id, lastCompletedAt: '2026-10-01' }, staff);
    const done = await ctrl.completeEnrollment('biz_a', enrol.id, { completedAt: '2026-12-01T15:00:00Z' }, staff);
    expect(done.alreadyRecorded).toBe(false);
    expect(done.completion).toMatchObject({ source: 'MANUAL', actorUserId: 'staff_a', sourceRef: null });
  });

  it('hides enrollments, equipment and queue items about a contact the member may not open', async () => {
    const world = makeWorld();
    await seedHvac(world);
    const svc = makeService(world);
    // Staff with crm_view 'own' sees only contacts they own or that are shared with them.
    world.memberships.find((m) => m.userId === 'staff_a')!.permissionScopes = { operations: 'write', crm: 'read', crm_view: 'own' };
    const quarterly = world.rules.rows.find((r) => r.key === 'hvac_pm_quarterly')!;
    const hiddenUnit = await svc.createEquipment('biz_a', { contactId: 'c_private', label: 'Hidden unit' }, 'owner_a');
    const hiddenEnrol = await svc.createEnrollment('biz_a', { ruleId: quarterly.id, equipmentId: hiddenUnit.id, lastCompletedAt: '2026-09-01' }, 'owner_a');
    world.contacts.find((c) => c.id === 'c_team')!.ownerId = 'staff_a';
    const ownUnit = await svc.createEquipment('biz_a', { contactId: 'c_team', label: 'Own unit' }, 'staff_a');
    await svc.createEnrollment('biz_a', { ruleId: quarterly.id, equipmentId: ownUnit.id, lastCompletedAt: '2026-09-01' }, 'staff_a');
    const asOf = new Date('2026-12-14T15:00:00Z');

    expect((await svc.listEquipment('biz_a', {}, 'staff_a')).map((e) => e.id)).toEqual([ownUnit.id]);
    expect((await svc.listEnrollments('biz_a', {}, 'staff_a')).map((e) => e.equipmentId)).toEqual([ownUnit.id]);
    const staffQueue = await svc.queue('biz_a', {}, 'staff_a', asOf);
    expect(staffQueue.items.length).toBeGreaterThan(0);
    expect(staffQueue.items.some((i) => i.contactId === 'c_private')).toBe(false);
    // Visibility is applied before the page and the total: a full page of what the member may see.
    expect(staffQueue.total).toBe(staffQueue.items.length);
    expect((await svc.queue('biz_a', { limit: 1 }, 'staff_a', asOf)).items.map((i) => i.contactId)).toEqual(['c_team']);
    expect((await svc.queue('biz_a', {}, 'owner_a', asOf)).items.some((i) => i.contactId === 'c_private')).toBe(true);

    await expect(svc.completeEnrollment('biz_a', hiddenEnrol.id, {}, 'staff_a')).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.updateEquipment('biz_a', hiddenUnit.id, { label: 'x' }, 'staff_a')).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.createEquipment('biz_a', { contactId: 'c_private', label: 'x' }, 'staff_a')).rejects.toBeInstanceOf(NotFoundException);
    expect(world.completions.rows).toEqual([]);
  });
});

// ── AC13 ────────────────────────────────────────────────────────────────────

describe('ATLAS-E2 tenancy (AC13)', () => {
  it("answers 404 for another business's rule, equipment, enrollment and contact ids", async () => {
    const world = makeWorld();
    await seedHvac(world, 'biz_a');
    await seedHvac(world, 'biz_b');
    const svc = makeService(world);
    const ruleB = world.rules.rows.find((r) => r.businessId === 'biz_b' && r.key === 'hvac_pm_quarterly')!;
    const unitB = await svc.createEquipment('biz_b', { contactId: 'c_b', label: 'B unit' }, 'owner_b');
    const enrolB = await svc.createEnrollment('biz_b', { ruleId: ruleB.id, equipmentId: unitB.id }, 'owner_b');
    const ruleA = world.rules.rows.find((r) => r.businessId === 'biz_a' && r.key === 'hvac_pm_quarterly')!;

    await expect(svc.updateRule('biz_a', ruleB.id, { label: 'x' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.createEnrollment('biz_a', { ruleId: ruleB.id, equipmentId: unitB.id }, 'owner_a')).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.createEnrollment('biz_a', { ruleId: ruleA.id, equipmentId: unitB.id }, 'owner_a')).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.createEquipment('biz_a', { contactId: 'c_b', label: 'x' }, 'owner_a')).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.completeEnrollment('biz_a', enrolB.id, {}, 'owner_a')).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.updateEnrollment('biz_a', enrolB.id, { paused: true }, 'owner_a')).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.retireEquipment('biz_a', unitB.id, 'owner_a')).rejects.toBeInstanceOf(NotFoundException);
    expect((await svc.listEnrollments('biz_a', {}, 'owner_a'))).toEqual([]);
    expect(world.completions.rows).toEqual([]);
    expect(world.enrollments.rows.every((e) => e.paused === false)).toBe(true);
  });
});

// ── AC6 (completion half), roll-forward ─────────────────────────────────────

describe('ATLAS-E2 completion and roll-forward (AC6 completion half, AC10 mechanics)', () => {
  it('records a sourced completion once and moves nextDueAt to computeNextDue in the business time zone', async () => {
    const world = makeWorld();
    await seedHvac(world);
    const svc = makeService(world);
    const quarterly = world.rules.rows.find((r) => r.key === 'hvac_pm_quarterly')!;
    const unit = await svc.createEquipment('biz_a', { contactId: 'c_team', label: 'Unit 1' }, 'owner_a');
    const enrol = await svc.createEnrollment('biz_a', { ruleId: quarterly.id, equipmentId: unit.id }, 'owner_a');
    expect(enrol).toMatchObject({ nextDueAt: null, contactId: 'c_team', subjectKey: `equipment:${unit.id}`, subjectLabel: 'Unit 1' });

    const now = new Date('2026-12-17T20:00:00Z');
    const first = await svc.completeEnrollment('biz_a', enrol.id, { completedAt: '2026-12-17T15:00:00Z', source: 'BOOKING', sourceRef: 'booking:b1' }, undefined, now);
    const again = await svc.completeEnrollment('biz_a', enrol.id, { completedAt: '2026-12-17T15:00:00Z', source: 'BOOKING', sourceRef: 'booking:b1' }, undefined, now);
    expect(first.alreadyRecorded).toBe(false);
    expect(again.alreadyRecorded).toBe(true);
    expect(world.completions.rows).toHaveLength(1);

    const expected = computeNextDue({ lastCompletedAt: new Date('2026-12-17T15:00:00Z') }, toEngineRule(quarterly as never), 'America/Port_of_Spain')!;
    const stored = world.enrollments.rows.find((e) => e.id === enrol.id)!;
    expect(stored.nextDueDate).toBe(expected.dueDate);
    expect(stored.nextDueDate).toBe('2027-03-17'); // 90 days after 2026-12-17 local
    expect((stored.nextDueAt as Date).toISOString()).toBe(expected.dueAt.toISOString());
  });

  it('keeps an older late-recorded completion in the history without moving the schedule back; refuses a future date', async () => {
    const world = makeWorld();
    await seedHvac(world);
    const svc = makeService(world);
    const quarterly = world.rules.rows.find((r) => r.key === 'hvac_pm_quarterly')!;
    const unit = await svc.createEquipment('biz_a', { contactId: 'c_team', label: 'Unit 1' }, 'owner_a');
    const enrol = await svc.createEnrollment('biz_a', { ruleId: quarterly.id, equipmentId: unit.id, lastCompletedAt: '2026-12-01T15:00:00Z' }, 'owner_a');
    const before = world.enrollments.rows.find((e) => e.id === enrol.id)!.nextDueDate;
    const now = new Date('2026-12-17T20:00:00Z');
    await svc.completeEnrollment('biz_a', enrol.id, { completedAt: '2026-11-01T15:00:00Z' }, 'owner_a', now);
    expect(world.completions.rows).toHaveLength(1);
    expect(world.enrollments.rows.find((e) => e.id === enrol.id)!.nextDueDate).toBe(before);
    await expect(svc.completeEnrollment('biz_a', enrol.id, { completedAt: '2026-12-25T15:00:00Z' }, 'owner_a', now)).rejects.toThrow('future');
  });

  it('re-enrolling the same subject on the same rule returns the existing enrollment', async () => {
    const world = makeWorld();
    await seedHvac(world);
    const svc = makeService(world);
    const quarterly = world.rules.rows.find((r) => r.key === 'hvac_pm_quarterly')!;
    const unit = await svc.createEquipment('biz_a', { contactId: 'c_team', label: 'Unit 1' }, 'owner_a');
    const a = await svc.createEnrollment('biz_a', { ruleId: quarterly.id, equipmentId: unit.id }, 'owner_a');
    const b = await svc.createEnrollment('biz_a', { ruleId: quarterly.id, equipmentId: unit.id }, 'owner_a');
    expect(b.id).toBe(a.id);
    expect(b.alreadyEnrolled).toBe(true);
    expect(world.enrollments.rows).toHaveLength(1);
    await expect(svc.createEnrollment('biz_a', { ruleId: quarterly.id, contactId: 'c_team' }, 'owner_a')).rejects.toThrow('equipment');
  });
});

// ── AC16 / queue ────────────────────────────────────────────────────────────

describe('ATLAS-E2 queue (AC16)', () => {
  it('evaluates in the business time zone, skips paused enrollments, and lists never-serviced ones as NO_DATE only when asked', async () => {
    const world = makeWorld();
    await seedHvac(world);
    const svc = makeService(world);
    const quarterly = world.rules.rows.find((r) => r.key === 'hvac_pm_quarterly')!;
    const mk = async (label: string, lastCompletedAt?: string) => {
      const unit = await svc.createEquipment('biz_a', { contactId: 'c_team', label }, 'owner_a');
      return svc.createEnrollment('biz_a', { ruleId: quarterly.id, equipmentId: unit.id, ...(lastCompletedAt ? { lastCompletedAt } : {}) }, 'owner_a');
    };
    await mk('Overdue unit', '2026-08-01');
    await mk('Upcoming unit', '2026-09-20'); // due 2026-12-19
    await mk('Never serviced');
    const paused = await mk('Paused unit', '2026-08-01');
    await svc.updateEnrollment('biz_a', paused.id, { paused: true, pausedReason: 'CLIENT_REQUEST' }, 'owner_a');
    const asOf = new Date('2026-12-14T15:00:00Z');

    const plain = await svc.queue('biz_a', {}, 'owner_a', asOf);
    expect(plain.timeZone).toBe('America/Port_of_Spain');
    expect(plain.items.map((i) => [i.subjectLabel, i.urgency])).toEqual([
      ['Overdue unit', 'OVERDUE'],
      ['Upcoming unit', 'UPCOMING'],
    ]);
    expect(plain.items[1]).toMatchObject({ dueDate: '2026-12-19', daysUntilDue: 5 });

    const withNoDate = await svc.queue('biz_a', { includeNoDate: true }, 'owner_a', asOf);
    expect(withNoDate.items.map((i) => [i.subjectLabel, i.urgency])).toEqual([
      ['Overdue unit', 'OVERDUE'],
      ['Upcoming unit', 'UPCOMING'],
      ['Never serviced', 'NO_DATE'],
    ]);

    // total counts every item, not the page (PR 707 review).
    const paged = await svc.queue('biz_a', { includeNoDate: true, limit: 2 }, 'owner_a', asOf);
    expect(paged.items).toHaveLength(2);
    expect(paged.total).toBe(3);
    expect(paged.truncated).toBe(false);

    const narrow = await svc.queue('biz_a', { windowDays: 2 }, 'owner_a', asOf);
    expect(narrow.items.map((i) => i.subjectLabel)).toEqual(['Overdue unit']);
  });
});

// ── AC11 ────────────────────────────────────────────────────────────────────

describe('ATLAS-E2 non-PHI boundary (AC11)', () => {
  it('refuses clinical text in every label of a NON_PHI_PRACTICE workspace and writes nothing', async () => {
    const world = makeWorld();
    const svc = makeService(world);
    await svc.seedFromPack('biz_np', AUDIOLOGY);
    const recall = world.rules.rows.find((r) => r.key === 'device_checkup_6m')!;
    const counts = () => [world.rules.rows.length, world.equipment.rows.length, world.enrollments.rows.length];
    const before = counts();

    await expect(
      svc.createRule('biz_np', { kind: 'RECALL', label: 'Recheck 45 dB HL loss', intervalUnit: 'MONTH', intervalCount: 6, leadNoticeDays: 14 }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(svc.updateRule('biz_np', recall.id, { label: 'Audiogram follow-up' })).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(
      svc.createEquipment('biz_np', { contactId: 'c_np', label: 'Left aid', siteLabel: 'ICD-10: H90.3 clinic room' }, 'owner_np'),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(
      svc.createEnrollment('biz_np', { ruleId: recall.id, contactId: 'c_np', subjectLabel: 'MRN: 0099812 client' }, 'owner_np'),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(counts()).toEqual(before);
    expect(world.rules.rows.find((r) => r.id === recall.id)!.label).toBe(recall.label);

    // Operational data passes: a device label, model and serial (Q8 = A).
    const aid = await svc.createEquipment('biz_np', { contactId: 'c_np', label: 'Left hearing aid', modelNumber: 'RIC-312', serialNumber: 'SN-HA-1001' }, 'owner_np');
    expect(aid.serialNumber).toBe('SN-HA-1001');
  });

  it('has no free-text notes, reason or clinical column on any E2 model', () => {
    const schema = readFileSync(join(__dirname, '..', '..', '..', '..', '..', 'packages', 'db', 'prisma', 'schema.prisma'), 'utf8');
    const models = ['CadenceRule', 'ServiceEquipment', 'CadenceEnrollment', 'CadenceCompletion'];
    const fields: string[] = [];
    for (const model of models) {
      const at = schema.search(new RegExp(`^model\\s+${model}\\s*\\{`, 'm'));
      expect(at, `${model} not found in schema.prisma`).toBeGreaterThan(-1);
      const block = schema.slice(at, schema.indexOf('\n}', at));
      for (const line of block.split('\n').slice(1)) {
        const m = /^\s+([a-zA-Z]\w*)\s+\S/.exec(line);
        if (m && !line.trim().startsWith('//')) fields.push(`${model}.${m[1]}`);
      }
    }
    // Anti-vacuity (gate-vacuity.spec.ts): the reader saw the models' fields.
    expect(fields.length).toBeGreaterThan(40);
    const freeText = fields.filter((f) =>
      /note|comment|description|diagnos|clinical|reading|prescri|dosage|mrn|reason/i.test(f.split('.')[1]) &&
      // pausedReason is a closed code (CLIENT_REQUEST | INACTIVE | MOVED | OTHER), validated by the DTO.
      f !== 'CadenceEnrollment.pausedReason',
    );
    expect(freeText).toEqual([]);
  });
});

// ── Rule keys (PR 707 CodeQL: no polynomial regex on caller text) ───────────

describe('ATLAS-E2 slugifyRuleKey', () => {
  it('joins word runs with single underscores, trims them, caps at 48 characters', () => {
    expect(slugifyRuleKey('  6-Month Device Cleaning & Fit Check!! ')).toBe('6_month_device_cleaning_fit_check');
    expect(slugifyRuleKey('___')).toBe('rule');
    expect(slugifyRuleKey('')).toBe('rule');
    expect(slugifyRuleKey('a'.repeat(100)).length).toBe(48);
    expect(slugifyRuleKey('ab '.repeat(40)).endsWith('_')).toBe(false);
  });

  it('is linear on a long run of underscores', () => {
    const hostile = `${'_'.repeat(200_000)}x${'_'.repeat(200_000)}`;
    const started = Date.now();
    expect(slugifyRuleKey(hostile)).toBe('x');
    expect(slugifyRuleKey('_'.repeat(200_000) + '!')).toBe('rule');
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});
