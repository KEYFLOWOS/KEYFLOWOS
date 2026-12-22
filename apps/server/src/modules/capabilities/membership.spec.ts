/**
 * ATLAS-E4 (LC-D57d E4 part B, packet Claude-RSCH-20261217-E4-r2): the association membership
 * register (plans, members, committees, seats). A Prisma stand-in; no database.
 *
 *   AC-8   standing is computed on the business's calendar date (America/Port_of_Spain).
 *   AC-10  a voting seat for a GRACE / LAPSED member, or on a plan without voting, is refused 409.
 *   AC-13  clinical text in a NON_PHI_PRACTICE workspace is refused 422 and nothing is written;
 *          the same text is stored in a STANDARD workspace.
 *   AC-15  dues amounts only with revenue:read; enforced crm / revenue scopes; every write audited.
 */
import 'reflect-metadata';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { GUARDS_METADATA, INTERCEPTORS_METADATA } from '@nestjs/common/constants';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ModuleScopeGuard, MODULE_SCOPE_KEY } from '../../core/auth/module-scope.guard';
import { AUDIT_ACTION_KEY, TeamAuditInterceptor } from '../../core/interceptors/team-audit.interceptor';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { MembershipService, decodeMemberListCursor, encodeMemberListCursor, standingWhere } from './membership.service';
import { MembershipController } from './membership.controller';
import { CreateAssociationMemberDto, CreateMembershipPlanDto } from './dto/membership.dto';

const BIZ = 'biz_1';
const CLINICAL = 'ICD-10: C50.9';

type Mode = 'STANDARD' | 'NON_PHI_PRACTICE';

interface PlanFixture {
  id: string;
  tierCode: string;
  name: string;
  duesAmountMinor: bigint;
  currency: string;
  period: string;
  graceDays: number;
  votingEligible: boolean;
  creditsRequiredHundredths: number | null;
  cycleMonths: number | null;
  categoryMinimums: unknown;
  active: boolean;
}

function plan(extra: Partial<PlanFixture> = {}): PlanFixture {
  return {
    id: 'plan_1',
    tierCode: 'FELLOW',
    name: 'Fellow',
    duesAmountMinor: BigInt(50_000),
    currency: 'TTD',
    period: 'ANNUAL',
    graceDays: 30,
    votingEligible: true,
    creditsRequiredHundredths: null,
    cycleMonths: null,
    categoryMinimums: null,
    active: true,
    ...extra,
  };
}

function memberRow(paidThrough: string | null, opts: { votingEligible?: boolean; suspended?: boolean } = {}) {
  return {
    id: 'mem_1',
    contactId: 'ct_1',
    planId: 'plan_1',
    memberNumber: 'M-001',
    joinedOn: new Date('2020-01-01T00:00:00.000Z'),
    paidThrough: paidThrough ? new Date(`${paidThrough}T00:00:00.000Z`) : null,
    suspendedAt: opts.suspended ? new Date('2026-06-01T00:00:00.000Z') : null,
    suspensionReason: opts.suspended ? 'Dues dispute' : null,
    cycleStartOn: null,
    plan: { id: 'plan_1', tierCode: 'FELLOW', name: 'Fellow', graceDays: 30, votingEligible: opts.votingEligible ?? true },
    contact: { displayName: 'Dr Member', firstName: null, lastName: null, companyName: null },
  };
}

function fakePrisma(mode: Mode, member = memberRow('2026-12-17'), planRow = plan()) {
  const writes = {
    planCreate: vi.fn(async (args: { data: Record<string, unknown> }) => ({ ...planRow, ...args.data })),
    memberCreate: vi.fn(async () => member),
    memberUpdate: vi.fn(async (args: { data: Record<string, unknown> }) => ({ ...member, ...args.data })),
    committeeCreate: vi.fn(async (args: { data: Record<string, unknown> }) => ({ id: 'com_1', active: true, ...args.data })),
    seatCreate: vi.fn(async (args: { data: Record<string, unknown> }) => ({ id: 'seat_1', ...args.data })),
  };
  const client = {
    business: {
      findUnique: vi.fn(async () => ({ archetype: null, complianceData: { complianceMode: mode } })),
      findFirst: vi.fn(async () => ({ timezone: 'America/Port_of_Spain', currency: 'TTD' })),
    },
    membershipPlan: {
      findFirst: vi.fn(async () => planRow),
      findMany: vi.fn(async () => [planRow]),
      create: writes.planCreate,
      update: vi.fn(async () => planRow),
    },
    associationMember: {
      findFirst: vi.fn(async () => member),
      findMany: vi.fn(async (_args?: Record<string, unknown>) => [member]),
      deleteMany: vi.fn(async () => ({ count: 1 })),
      create: writes.memberCreate,
      update: writes.memberUpdate,
    },
    contact: { findFirst: vi.fn(async () => ({ id: 'ct_1' })) },
    committee: {
      findFirst: vi.fn(async () => ({ id: 'com_1', active: true })),
      findMany: vi.fn(async () => []),
      create: writes.committeeCreate,
      update: vi.fn(async () => ({ id: 'com_1' })),
    },
    committeeSeat: {
      findFirst: vi.fn(async (): Promise<{ id: string } | null> => null),
      deleteMany: vi.fn(async () => ({ count: 2 })),
      findMany: vi.fn(async () => []),
      create: writes.seatCreate,
      update: vi.fn(async () => ({})),
    },
    membership: {
      findUnique: vi.fn(async (): Promise<{ role: string; permissionScopes: unknown } | null> => ({
        role: 'STAFF',
        permissionScopes: { crm: 'read' },
      })),
    },
  };
  const withTx = Object.assign(client, {
    $transaction: async <T>(fn: (tx: typeof client) => Promise<T>) => fn(client),
  });
  return { prisma: { client: withTx }, client: withTx, writes };
}

function service(mode: Mode, member = memberRow('2026-12-17'), planRow = plan()) {
  const fake = fakePrisma(mode, member, planRow);
  return { svc: new MembershipService(fake.prisma as never, new NonPhiBoundaryService()), ...fake };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('ATLAS-E4 membership standing on the business calendar (AC-8)', () => {
  const at = async (iso: string) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(iso));
    return service('STANDARD').svc.getMember(BIZ, 'mem_1');
  };

  it('paid through 2026-12-17 is ACTIVE and voting at 23:59 local on the 17th', async () => {
    const m = await at('2026-12-18T03:59:00Z');
    expect(m.asOf).toBe('2026-12-17');
    expect(m.standing).toBe('ACTIVE');
    expect(m.votingEligible).toBe(true);
  });

  it('GRACE from local 2026-12-18 through 2027-01-16, LAPSED on 2027-01-17', async () => {
    expect((await at('2026-12-18T04:00:00Z')).standing).toBe('GRACE_PERIOD');
    expect((await at('2027-01-17T03:59:00Z')).standing).toBe('GRACE_PERIOD');
    expect((await at('2027-01-17T04:00:00Z')).standing).toBe('LAPSED');
  });

  it('a suspended member is SUSPENDED and cannot vote, whatever the date', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T12:00:00Z'));
    const m = await service('STANDARD', memberRow('2027-12-31', { suspended: true })).svc.getMember(BIZ, 'mem_1');
    expect(m.standing).toBe('SUSPENDED');
    expect(m.votingEligible).toBe(false);
  });
});

describe('ATLAS-E4 voting seats (AC-10)', () => {
  const seat = { memberId: 'mem_1', role: 'MEMBER' as const, votingSeat: true, fromOn: '2026-12-01' };

  it('refuses a voting seat for a member in grace (409) and writes nothing', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T12:00:00Z'));
    const { svc, writes } = service('STANDARD', memberRow('2026-12-17'));
    await expect(svc.addSeat(BIZ, 'com_1', seat)).rejects.toBeInstanceOf(ConflictException);
    expect(writes.seatCreate).not.toHaveBeenCalled();
  });

  it('refuses a voting seat for a lapsed member (409)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-06-01T12:00:00Z'));
    const { svc, writes } = service('STANDARD', memberRow('2026-12-17'));
    await expect(svc.addSeat(BIZ, 'com_1', seat)).rejects.toBeInstanceOf(ConflictException);
    expect(writes.seatCreate).not.toHaveBeenCalled();
  });

  it('refuses a voting seat on a plan without voting, even for an ACTIVE member (409)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
    const { svc, writes } = service('STANDARD', memberRow('2027-12-31', { votingEligible: false }));
    await expect(svc.addSeat(BIZ, 'com_1', seat)).rejects.toBeInstanceOf(ConflictException);
    expect(writes.seatCreate).not.toHaveBeenCalled();
  });

  it('allows a voting seat for an ACTIVE member on a voting plan, and any non-voting seat', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
    const ok = service('STANDARD', memberRow('2027-12-31'));
    const created = await ok.svc.addSeat(BIZ, 'com_1', seat);
    expect(created.fromOn).toBe('2026-12-01');
    expect(ok.writes.seatCreate).toHaveBeenCalledTimes(1);
    const lapsed = service('STANDARD', memberRow(null));
    await lapsed.svc.addSeat(BIZ, 'com_1', { ...seat, votingSeat: false });
    expect(lapsed.writes.seatCreate).toHaveBeenCalledTimes(1);
  });

  it('refuses a seat ending before it starts and a date that does not exist (400)', async () => {
    const { svc } = service('STANDARD', memberRow('2027-12-31'));
    await expect(svc.addSeat(BIZ, 'com_1', { ...seat, votingSeat: false, toOn: '2026-11-01' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(svc.addSeat(BIZ, 'com_1', { ...seat, votingSeat: false, fromOn: '2026-02-30' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('ATLAS-E4 Non-PHI guard on membership text (AC-13)', () => {
  it('refuses clinical text in a committee description, suspension reason and plan name; nothing is written', async () => {
    const { svc, writes } = service('NON_PHI_PRACTICE');
    await expect(svc.createCommittee(BIZ, { name: 'Ethics', description: CLINICAL })).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    await expect(svc.suspendMember(BIZ, 'mem_1', CLINICAL)).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(
      svc.createPlan(BIZ, { tierCode: 'FELLOW', name: CLINICAL, duesAmountMinor: 100, period: 'ANNUAL' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(writes.committeeCreate).not.toHaveBeenCalled();
    expect(writes.memberUpdate).not.toHaveBeenCalled();
    expect(writes.planCreate).not.toHaveBeenCalled();
  });

  it('stores the same text in a STANDARD workspace', async () => {
    const { svc, writes } = service('STANDARD');
    await svc.createCommittee(BIZ, { name: 'Ethics', description: CLINICAL });
    expect(writes.committeeCreate).toHaveBeenCalledTimes(1);
  });

  it('allows ordinary text in a NON_PHI_PRACTICE workspace', async () => {
    const { svc, writes } = service('NON_PHI_PRACTICE');
    await svc.createCommittee(BIZ, { name: 'Ethics', description: 'Reviews member conduct' });
    expect(writes.committeeCreate).toHaveBeenCalledTimes(1);
  });
});

describe('ATLAS-E4 plans and members', () => {
  it('writes dues as BigInt minor units in the business currency, with the tenant last', async () => {
    const { svc, writes } = service('STANDARD');
    const out = await svc.createPlan(BIZ, { tierCode: 'FELLOW', name: 'Fellow', duesAmountMinor: 50_000, period: 'ANNUAL' });
    const data = writes.planCreate.mock.calls[0][0].data;
    expect(data.duesAmountMinor).toBe(BigInt(50_000));
    expect(data.currency).toBe('TTD');
    expect(data.businessId).toBe(BIZ);
    expect(out).toMatchObject({ duesAmountMinor: 50_000, currency: 'TTD' });
  });

  it('AC-15: plans list omits dues amounts without revenue:read', async () => {
    const { svc } = service('STANDARD');
    const hidden = await svc.listPlans(BIZ, false);
    expect(hidden.plans.length).toBe(1);
    expect(hidden.plans[0]).not.toHaveProperty('duesAmountMinor');
    expect(hidden.plans[0]).not.toHaveProperty('currency');
    const shown = await svc.listPlans(BIZ, true);
    expect(shown.plans[0]).toMatchObject({ duesAmountMinor: 50_000, currency: 'TTD' });
  });

  it('AC-15: the controller asks revenue:read before answering amounts', async () => {
    const fake = fakePrisma('STANDARD');
    const ctrl = new MembershipController(new MembershipService(fake.prisma as never, new NonPhiBoundaryService()), fake.prisma as never);
    const crmOnly = await ctrl.listPlans(BIZ, { user: { id: 'u1', role: 'USER' } });
    expect(crmOnly.plans[0]).not.toHaveProperty('duesAmountMinor');
    fake.client.membership.findUnique.mockResolvedValueOnce({ role: 'STAFF', permissionScopes: { crm: 'read', revenue: 'read' } });
    const withRevenue = await ctrl.listPlans(BIZ, { user: { id: 'u1', role: 'USER' } });
    expect(withRevenue.plans[0]).toHaveProperty('duesAmountMinor', 50_000);
  });

  it('refuses a member on an inactive plan (409) and a non-existent date (400)', async () => {
    const inactive = service('STANDARD', memberRow('2027-01-01'), plan({ active: false }));
    await expect(
      inactive.svc.createMember(BIZ, { contactId: 'ct_1', planId: 'plan_1', joinedOn: '2026-01-01' }),
    ).rejects.toBeInstanceOf(ConflictException);
    const active = service('STANDARD');
    await expect(
      active.svc.createMember(BIZ, { contactId: 'ct_1', planId: 'plan_1', joinedOn: '2026-02-30' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(active.writes.memberCreate).not.toHaveBeenCalled();
  });

  it('refuses fractional dues and malformed dates in the DTOs', () => {
    const planErrs = validateSync(
      plainToInstance(CreateMembershipPlanDto, { tierCode: 'FELLOW', name: 'F', duesAmountMinor: 12.5, period: 'ANNUAL' }),
    ).map((e) => e.property);
    expect(planErrs).toContain('duesAmountMinor');
    const periodErrs = validateSync(
      plainToInstance(CreateMembershipPlanDto, { tierCode: 'FELLOW', name: 'F', duesAmountMinor: 1, period: 'SEMIANNUAL' }),
    ).map((e) => e.property);
    expect(periodErrs).toContain('period');
    const memberErrs = validateSync(
      plainToInstance(CreateAssociationMemberDto, { contactId: 'c', planId: 'p', joinedOn: '17/12/2026' }),
    ).map((e) => e.property);
    expect(memberErrs).toContain('joinedOn');
  });
});

describe('ATLAS-E4 membership routes: enforced scopes and audit (AC-15)', () => {
  const proto = MembershipController.prototype as unknown as Record<string, object>;
  const handlers: Record<string, { module: string; minLevel: string }> = {
    listPlans: { module: 'crm', minLevel: 'read' },
    createPlan: { module: 'revenue', minLevel: 'write' },
    updatePlan: { module: 'revenue', minLevel: 'write' },
    listMembers: { module: 'crm', minLevel: 'read' },
    getMember: { module: 'crm', minLevel: 'read' },
    createMember: { module: 'crm', minLevel: 'write' },
    updateMember: { module: 'crm', minLevel: 'write' },
    suspendMember: { module: 'crm', minLevel: 'write' },
    reinstateMember: { module: 'crm', minLevel: 'write' },
    listCommittees: { module: 'crm', minLevel: 'read' },
    createCommittee: { module: 'crm', minLevel: 'write' },
    updateCommittee: { module: 'crm', minLevel: 'write' },
    listSeats: { module: 'crm', minLevel: 'read' },
    addSeat: { module: 'crm', minLevel: 'write' },
    updateSeat: { module: 'crm', minLevel: 'write' },
    removeMember: { module: 'crm', minLevel: 'write' },
  };

  it('reads the controller: every handler is listed (not vacuous)', () => {
    const own = Object.getOwnPropertyNames(MembershipController.prototype).filter((n) => n !== 'constructor');
    expect(own.length).toBeGreaterThan(0);
    expect(own.sort()).toEqual(Object.keys(handlers).sort());
  });

  it('runs ModuleScopeGuard for the whole controller and declares each handler scope', () => {
    const guards = (Reflect.getMetadata(GUARDS_METADATA, MembershipController) ?? []) as unknown[];
    expect(guards).toContain(ModuleScopeGuard);
    for (const [name, scope] of Object.entries(handlers)) {
      expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto[name]), name).toEqual(scope);
    }
  });

  it('audits every write with TeamAuditInterceptor; reads are not audited', () => {
    for (const [name, scope] of Object.entries(handlers)) {
      const audit = Reflect.getMetadata(AUDIT_ACTION_KEY, proto[name]) as { module: string } | undefined;
      const interceptors = (Reflect.getMetadata(INTERCEPTORS_METADATA, proto[name]) ?? []) as unknown[];
      if (scope.minLevel === 'write') {
        expect(audit?.module, name).toBe(scope.module);
        expect(interceptors, name).toContain(TeamAuditInterceptor);
      } else {
        expect(audit, name).toBeUndefined();
      }
    }
  });
});

describe('ATLAS-E4 PR 709 review fixes', () => {
  function controllerWith(scopes: Record<string, string>) {
    const fake = fakePrisma('STANDARD', memberRow('2027-01-01'));
    fake.client.membership.findUnique.mockResolvedValue({ role: 'STAFF', permissionScopes: scopes });
    const ctrl = new MembershipController(
      new MembershipService(fake.prisma as never, new NonPhiBoundaryService()),
      fake.prisma as never,
    );
    return { ctrl, fake };
  }
  const actor = { user: { id: 'u1', role: 'USER' } };

  it('AC-15: paid-through and plan changes need revenue:write on top of crm:write (403, nothing written)', async () => {
    const crmOnly = controllerWith({ crm: 'write' });
    await expect(crmOnly.ctrl.updateMember(BIZ, 'mem_1', { paidThrough: '2027-12-31' }, actor)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(crmOnly.ctrl.updateMember(BIZ, 'mem_1', { planId: 'plan_2' }, actor)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      crmOnly.ctrl.createMember(BIZ, { contactId: 'ct_1', planId: 'plan_1', joinedOn: '2026-01-01', paidThrough: '2027-01-01' }, actor),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(crmOnly.fake.writes.memberUpdate).not.toHaveBeenCalled();
    expect(crmOnly.fake.writes.memberCreate).not.toHaveBeenCalled();
    // A member number change is crm data: crm:write is enough.
    await crmOnly.ctrl.updateMember(BIZ, 'mem_1', { memberNumber: 'M-002' }, actor);
    expect(crmOnly.fake.writes.memberUpdate).toHaveBeenCalledTimes(1);

    const both = controllerWith({ crm: 'write', revenue: 'write' });
    await both.ctrl.updateMember(BIZ, 'mem_1', { paidThrough: '2027-12-31' }, actor);
    expect(both.fake.writes.memberUpdate).toHaveBeenCalledTimes(1);
  });

  it('refuses a plan currency money.ts does not define minor units for (400)', async () => {
    const { svc, writes } = service('STANDARD');
    await expect(
      svc.createPlan(BIZ, { tierCode: 'FELLOW', name: 'Fellow', duesAmountMinor: 100, period: 'ANNUAL', currency: 'JPY' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(writes.planCreate).not.toHaveBeenCalled();
    await svc.createPlan(BIZ, { tierCode: 'FELLOW', name: 'Fellow', duesAmountMinor: 100, period: 'ANNUAL', currency: 'USD' });
    expect(writes.planCreate).toHaveBeenCalledTimes(1);
  });

  it('AC-13: category minimum keys go through the Non-PHI guard', async () => {
    const { svc, writes } = service('NON_PHI_PRACTICE');
    await expect(
      svc.createPlan(BIZ, {
        tierCode: 'FELLOW',
        name: 'Fellow',
        duesAmountMinor: 100,
        period: 'ANNUAL',
        categoryMinimums: { diagnosis: 100 },
      }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(writes.planCreate).not.toHaveBeenCalled();
  });

  it('member list pages in the query, leaves out soft-deleted contacts and filters standing there', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-18T12:00:00Z'));
    const { svc, client } = service('STANDARD');
    const two = [memberRow('2027-01-01'), { ...memberRow('2027-01-01'), id: 'mem_2' }];
    client.associationMember.findMany.mockResolvedValueOnce(two);
    const page = await svc.listMembers(BIZ, { limit: 1 });
    expect(page.members).toHaveLength(1);
    expect(page.nextCursor).toBe(encodeMemberListCursor({ joinedOn: new Date('2020-01-01T00:00:00.000Z'), id: 'mem_1' }));
    expect(page.nextCursor).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    const args = client.associationMember.findMany.mock.calls[0][0] as Record<string, unknown>;
    expect(args.take).toBe(2);
    expect(args.where).toMatchObject({ businessId: BIZ, deletedAt: null, contact: { deletedAt: null } });
    expect(args.orderBy).toEqual([{ joinedOn: 'asc' }, { id: 'asc' }]);

    await svc.listMembers(BIZ, { standing: 'ACTIVE', cursor: page.nextCursor ?? undefined });
    const second = client.associationMember.findMany.mock.calls[1][0] as Record<string, unknown>;
    // FU-L-006: keyset in `where`, never Prisma cursor+skip (a removed boundary row cannot end the list).
    expect(second).toMatchObject({ take: 101 });
    expect(second).not.toHaveProperty('cursor');
    expect(second).not.toHaveProperty('skip');
    const joined = new Date('2020-01-01T00:00:00.000Z');
    expect(second.where).toEqual({
      AND: [
        expect.objectContaining({ suspendedAt: null, paidThrough: { gte: new Date('2026-12-18T00:00:00.000Z') } }),
        { OR: [{ joinedOn: { gt: joined } }, { joinedOn: joined, id: { gt: 'mem_1' } }] },
      ],
    });
    await expect(svc.listMembers(BIZ, { cursor: 'mem_1' })).rejects.toBeInstanceOf(BadRequestException);
    expect(decodeMemberListCursor(encodeMemberListCursor({ joinedOn: joined, id: 'mem_9' }))).toEqual({
      joinedOn: joined,
      id: 'mem_9',
    });
  });

  it('standingWhere bounds agree with the engine (grace 30 days before today, per plan)', () => {
    const plans = [{ id: 'p30', graceDays: 30 }];
    expect(standingWhere('GRACE_PERIOD', '2027-01-17', plans)).toEqual({
      suspendedAt: null,
      OR: [{ planId: 'p30', paidThrough: { gte: new Date('2026-12-18T00:00:00.000Z'), lt: new Date('2027-01-17T00:00:00.000Z') } }],
    });
    expect(standingWhere('LAPSED', '2027-01-17', plans)).toEqual({
      suspendedAt: null,
      OR: [{ paidThrough: null }, { planId: 'p30', paidThrough: { lt: new Date('2026-12-18T00:00:00.000Z') } }],
    });
    expect(standingWhere('SUSPENDED', '2027-01-17', plans)).toEqual({ suspendedAt: { not: null } });
  });

  it('refuses a second seat for the same member on the same committee over the same dates (409)', async () => {
    const { svc, client, writes } = service('STANDARD', memberRow('2027-12-31'));
    client.committeeSeat.findFirst.mockResolvedValueOnce({ id: 'seat_0' });
    await expect(
      svc.addSeat(BIZ, 'com_1', { memberId: 'mem_1', role: 'MEMBER', votingSeat: false, fromOn: '2026-12-01' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(writes.seatCreate).not.toHaveBeenCalled();
  });

  it('removes a member and its seats, tenant-bound', async () => {
    const { svc, client } = service('STANDARD');
    const out = await svc.removeMember(BIZ, 'mem_1');
    expect(out).toEqual({ id: 'mem_1', removed: true, seatsRemoved: 2 });
    expect(client.committeeSeat.deleteMany).toHaveBeenCalledWith({ where: { businessId: BIZ, memberId: 'mem_1' } });
    expect(client.associationMember.deleteMany).toHaveBeenCalledWith({ where: { businessId: BIZ, id: 'mem_1' } });
  });
});
