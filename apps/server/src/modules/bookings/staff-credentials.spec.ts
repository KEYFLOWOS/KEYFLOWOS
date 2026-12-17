/**
 * ATLAS-E3 (LC-D57d E3, CAP-CREDENTIALS-RESOURCES-COMMISSIONS; packet Claude-RSCH-20261217-E3-r3
 * AC10, AC11, AC14, AC17 and the server-unit test plan): staff credential CRUD and service
 * credential requirements.
 *
 * Routes: reads need team:read, writes team:write (STAFF holds team none by default, so it can read
 * or change no credential; a service's requirements need team:write, not the bookings:write STAFF
 * holds), and every write is a team audit entry. Service: codes normalised, dates validated,
 * owner/admin verification recorded (OQ5 = A), Non-PHI guard on free text (AC11), requirement
 * codes checked against the business's own credentials. A Prisma stand-in; no database.
 */
import 'reflect-metadata';
import { describe, it, expect, vi } from 'vitest';
import { BadRequestException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { GUARDS_METADATA, INTERCEPTORS_METADATA } from '@nestjs/common/constants';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ModuleScopeGuard, MODULE_SCOPE_KEY } from '../../core/auth/module-scope.guard';
import { AUDIT_ACTION_KEY, TeamAuditInterceptor } from '../../core/interceptors/team-audit.interceptor';
import { defaultScopesForRole } from '../../core/authority/module-vocabulary';
import { StaffCredentialsController } from './staff-credentials.controller';
import { StaffCredentialsService } from './staff-credentials.service';
import { CreateStaffCredentialDto, SetServiceRequiredCredentialsDto } from './dto/staff-credential.dto';

const BIZ = 'biz_1';
const STAFF = 'staff_1';

describe('ATLAS-E3: staff credential routes are owner/admin team routes, audited', () => {
  const proto = StaffCredentialsController.prototype as unknown as Record<string, object>;
  const handlers = {
    list: { module: 'team', minLevel: 'read' },
    expiring: { module: 'team', minLevel: 'read' },
    create: { module: 'team', minLevel: 'write' },
    update: { module: 'team', minLevel: 'write' },
    remove: { module: 'team', minLevel: 'write' },
    setServiceRequirements: { module: 'team', minLevel: 'write' },
  } as const;

  it('reads the controller: every handler is listed (not vacuous)', () => {
    const own = Object.getOwnPropertyNames(StaffCredentialsController.prototype).filter((n) => n !== 'constructor');
    expect(own.length).toBeGreaterThan(0);
    expect(own.sort()).toEqual(Object.keys(handlers).sort());
  });

  it('AC10/AC17: each handler carries an enforced team scope (scope + ModuleScopeGuard)', () => {
    for (const [name, scope] of Object.entries(handlers)) {
      expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto[name]), name).toEqual(scope);
      const guards = (Reflect.getMetadata(GUARDS_METADATA, proto[name]) ?? []) as unknown[];
      expect(guards, name).toContain(ModuleScopeGuard);
    }
  });

  it('AC14: every write is audited by TeamAuditInterceptor; reads are not', () => {
    for (const [name, scope] of Object.entries(handlers)) {
      const audit = Reflect.getMetadata(AUDIT_ACTION_KEY, proto[name]) as { module: string; action: string } | undefined;
      const interceptors = (Reflect.getMetadata(INTERCEPTORS_METADATA, proto[name]) ?? []) as unknown[];
      if (scope.minLevel === 'write') {
        expect(audit?.module, name).toBe('team');
        expect(audit?.action, name).toMatch(/^(staff_credential_|service_credential_)/);
        expect(interceptors, name).toContain(TeamAuditInterceptor);
      } else {
        expect(audit, name).toBeUndefined();
      }
    }
  });

  it('AC10: by role default STAFF holds team none (no read), ADMIN write, OWNER admin', () => {
    expect(defaultScopesForRole('STAFF').team).toBe('none');
    expect(defaultScopesForRole('STAFF').bookings).toBe('write'); // why requirements are not a bookings:write route (OQ8 = A)
    expect(defaultScopesForRole('ADMIN').team).toBe('write');
    expect(defaultScopesForRole('OWNER').team).toBe('admin');
  });
});

describe('ATLAS-E3: credential bodies are validated', () => {
  it('accepts a code, label and calendar dates; refuses a malformed code or date', async () => {
    const ok = await validate(plainToInstance(CreateStaffCredentialDto, { code: 'Audiology_Licence', label: 'Licence', expiresOn: '2027-06-30' }));
    expect(ok).toEqual([]);
    const badCode = await validate(plainToInstance(CreateStaffCredentialDto, { code: 'has space', label: 'x' }));
    expect(badCode.map((e) => e.property)).toContain('code');
    const badDate = await validate(plainToInstance(CreateStaffCredentialDto, { code: 'lic', label: 'x', expiresOn: '30/06/2027' }));
    expect(badDate.map((e) => e.property)).toContain('expiresOn');
    const tooMany = await validate(
      plainToInstance(SetServiceRequiredCredentialsDto, { requiredCredentialCodes: Array.from({ length: 21 }, (_, i) => `c${i}`) }),
    );
    expect(tooMany.map((e) => e.property)).toContain('requiredCredentialCodes');
  });
});

function harness(opts: { mode?: 'NON_PHI_PRACTICE' | 'STANDARD'; staffExists?: boolean; knownCodes?: string[] } = {}) {
  const created: Array<Record<string, unknown>> = [];
  const serviceUpdates: Array<Record<string, unknown>> = [];
  const row = (data: Record<string, unknown>) => ({
    id: 'cred_1',
    staffMemberId: STAFF,
    code: 'lic',
    label: 'Licence',
    issuedOn: null,
    expiresOn: null,
    verifiedAt: null,
    verifiedByUserId: null,
    revokedAt: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
    ...data,
  });
  const prisma = {
    client: {
      business: {
        findUnique: vi.fn(async () => ({
          timezone: 'America/Port_of_Spain',
          archetype: null,
          complianceData: { complianceMode: opts.mode ?? 'STANDARD' },
        })),
      },
      staffMember: {
        findFirst: vi.fn(async ({ where }: { where: { id: string; businessId: string } }) =>
          (opts.staffExists ?? true) && where.id === STAFF && where.businessId === BIZ ? { id: STAFF } : null,
        ),
      },
      staffCredential: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          created.push(data);
          return row(data);
        }),
        findFirst: vi.fn(async ({ where }: { where: { id: string; businessId: string } }) =>
          where.id === 'cred_1' && where.businessId === BIZ ? row({}) : null,
        ),
        update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => row(data)),
        findMany: vi.fn(async ({ where }: { where: { code?: { in: string[] } } }) =>
          (opts.knownCodes ?? []).filter((c) => !where.code || where.code.in.includes(c)).map((code) => ({ code })),
        ),
      },
      service: {
        findFirst: vi.fn(async ({ where }: { where: { id: string; businessId: string } }) =>
          where.id === 'svc_1' && where.businessId === BIZ ? { id: 'svc_1' } : null,
        ),
        update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          serviceUpdates.push(data);
          return { id: 'svc_1', ...data };
        }),
      },
    },
  };
  const catalog = {
    setServiceRequiredQualificationCodes: vi.fn(async (businessId: string, serviceId: string, codes: string[]) => {
      expect(businessId).toBe(BIZ);
      serviceUpdates.push({ requiredQualificationCodes: codes });
      return { id: serviceId, requiredQualificationCodes: codes };
    }),
  };
  const service = new StaffCredentialsService(prisma as never, catalog as never);
  return { service, prisma, created, serviceUpdates };
}

describe('ATLAS-E3: StaffCredentialsService', () => {
  it('create normalises the code, stores dates as calendar days and records the verifier (OQ5 = A)', async () => {
    const h = harness();
    const view = await h.service.create(BIZ, STAFF, { code: '  Audiology_Licence ', label: ' State licence ', expiresOn: '2027-06-30', issuedOn: '2025-07-01' }, 'owner_1');
    expect(h.created[0]).toMatchObject({
      businessId: BIZ,
      staffMemberId: STAFF,
      code: 'audiology_licence',
      label: 'State licence',
      issuedOn: new Date('2025-07-01T00:00:00.000Z'),
      expiresOn: new Date('2027-06-30T00:00:00.000Z'),
      verifiedByUserId: 'owner_1',
    });
    expect(h.created[0].verifiedAt).toBeInstanceOf(Date);
    expect(view.verified).toBe(true);
    expect(view.expiresOn).toBe('2027-06-30');
  });

  it('create with verified false stores an unverified record, which the gate does not count', async () => {
    const h = harness();
    const view = await h.service.create(BIZ, STAFF, { code: 'lic', label: 'Licence', verified: false }, 'owner_1');
    expect(h.created[0]).toMatchObject({ verifiedAt: null, verifiedByUserId: null });
    expect(view.status).toBe('UNVERIFIED');
  });

  it('refuses a date that does not exist, an expiry before issue, and a staff member of another business, writing nothing', async () => {
    const h = harness();
    await expect(h.service.create(BIZ, STAFF, { code: 'lic', label: 'x', expiresOn: '2027-02-30' }, 'u')).rejects.toThrow(BadRequestException);
    await expect(
      h.service.create(BIZ, STAFF, { code: 'lic', label: 'x', issuedOn: '2027-01-02', expiresOn: '2027-01-01' }, 'u'),
    ).rejects.toThrow(BadRequestException);
    await expect(h.service.create('biz_other', STAFF, { code: 'lic', label: 'x' }, 'u')).rejects.toThrow(NotFoundException);
    expect(h.prisma.client.staffCredential.create).not.toHaveBeenCalled();
  });

  it('AC11: a clinical label is refused 422 in a NON_PHI_PRACTICE workspace and allowed in STANDARD', async () => {
    const clinical = { code: 'lic', label: 'ICD-10: H90.3 audiogram 50 dB HL' };
    const nonPhi = harness({ mode: 'NON_PHI_PRACTICE' });
    const err = await nonPhi.service.create(BIZ, STAFF, clinical, 'u').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UnprocessableEntityException);
    expect(((err as UnprocessableEntityException).getResponse() as { code: string }).code).toBe('NON_PHI_BOUNDARY_VIOLATION');
    expect(nonPhi.prisma.client.staffCredential.create).not.toHaveBeenCalled();

    const standard = harness({ mode: 'STANDARD' });
    await expect(standard.service.create(BIZ, STAFF, clinical, 'u')).resolves.toMatchObject({ code: 'lic' });
  });

  it('update can re-verify, revoke and change dates; delete is a soft delete', async () => {
    const h = harness();
    await h.service.update(BIZ, STAFF, 'cred_1', { verified: true, revoked: true, expiresOn: '2028-01-31' }, 'admin_1');
    expect(h.prisma.client.staffCredential.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'cred_1', businessId: BIZ },
        data: expect.objectContaining({ verifiedByUserId: 'admin_1', expiresOn: new Date('2028-01-31T00:00:00.000Z'), revokedAt: expect.any(Date) }),
      }),
    );
    await expect(h.service.update(BIZ, STAFF, 'cred_other', { label: 'x' }, 'u')).rejects.toThrow(NotFoundException);
    const removed = await h.service.remove(BIZ, STAFF, 'cred_1');
    expect(removed).toEqual({ id: 'cred_1', deleted: true });
    expect(h.prisma.client.staffCredential.update).toHaveBeenLastCalledWith({
      where: { id: 'cred_1', businessId: BIZ },
      data: { deletedAt: expect.any(Date) },
    });
  });

  it('AC17: service requirements must name codes this business already holds; nothing is saved otherwise', async () => {
    const h = harness({ knownCodes: ['lic'] });
    const err = await h.service.setServiceRequirements(BIZ, 'svc_1', { requiredCredentialCodes: ['LIC', 'typo_code'] }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect(((err as BadRequestException).getResponse() as { unknownCodes: string[] }).unknownCodes).toEqual(['typo_code']);
    expect(h.serviceUpdates).toEqual([]);

    const saved = await h.service.setServiceRequirements(BIZ, 'svc_1', { requiredCredentialCodes: [' LIC ', 'lic'] });
    expect(saved).toEqual({ id: 'svc_1', requiredCredentialCodes: ['lic'] });

    // An empty list removes the gate without a credential lookup.
    h.prisma.client.staffCredential.findMany.mockClear();
    await h.service.setServiceRequirements(BIZ, 'svc_1', { requiredCredentialCodes: [] });
    expect(h.serviceUpdates.at(-1)).toEqual({ requiredQualificationCodes: [] });
    expect(h.prisma.client.staffCredential.findMany).not.toHaveBeenCalled();

    await expect(h.service.setServiceRequirements('biz_other', 'svc_1', { requiredCredentialCodes: [] })).rejects.toThrow(NotFoundException);
  });

  it('listExpiring refuses an out-of-range window', async () => {
    const h = harness();
    await expect(h.service.listExpiring(BIZ, 366)).rejects.toThrow(BadRequestException);
    await expect(h.service.listExpiring(BIZ, -1)).rejects.toThrow(BadRequestException);
  });
});
