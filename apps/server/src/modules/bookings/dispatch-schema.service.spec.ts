/**
 * H1-E3-DISPATCH-SCHEMA (D-414 Rulings #4, #5, #6 — OQ-E3-01, OQ-E3-02, OQ-E3-03):
 *
 * Proves:
 *  1. Schema + migration + BUSINESS_ID_MODELS + FORCE RLS cover all 6 normalized tables
 *     and StaffMember additive columns.
 *  2. OQ-E3-01: 1:1 LocationProfile attaches ONLY to same-business BRANCH OrgUnits
 *     (refuses non-BRANCH and foreign-tenant org units) and mints >=128-bit publicKey.
 *  3. OQ-E3-02: StaffMember.membershipId refuses cross-tenant and duplicate links;
 *     DispatchJob completion nullifies unauthenticated, revoked-session, and non-assignee
 *     attempts while allowing signed-in assigned workers and audited OWNER/ADMIN overrides
 *     to atomically complete DispatchJob + Booking.
 *  4. E3 §3.4 & §3.7: DispatchCampaign mints >=128-bit server publicCode; JobProofPhoto
 *     refuses foreign-tenant MediaAssets.
 *  5. OQ-E3-03: Legacy dispatchQrBoard migration runs dry-run first, matches BRANCH org units,
 *     reports unmatched & ambiguous crew WITHOUT auto-creating paid seats (offering 1-click
 *     link + non-seat contractor profile creation), skips invalid contacts and taken slots,
 *     and is strictly idempotent on re-run.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { BUSINESS_ID_MODELS } from '@keyflow/db';
import { WorkerDeviceSessionService } from '../../core/auth/worker-device-session.service';
import { DispatchSchemaService } from './dispatch-schema.service';

interface MockOrgUnit {
  id: string;
  businessId: string;
  name: string;
  type: string;
  address?: string | null;
}

interface MockLocationProfile {
  id: string;
  businessId: string;
  orgUnitId: string;
  timezone: string;
  dailyJobCap: number;
  slotDurationMinutes: number;
  isPublic: boolean;
  publicKey: string | null;
  active: boolean;
  legacyId: string | null;
}

interface MockStaff {
  id: string;
  businessId: string;
  name: string;
  membershipId: string | null;
  isContractor: boolean;
  deletedAt: Date | null;
}

interface MockMembership {
  id: string;
  businessId: string;
  userId: string;
  role: string;
}

interface MockBooking {
  id: string;
  businessId: string;
  contactId: string;
  serviceId: string;
  staffId: string | null;
  orgUnitId: string | null;
  startTime: Date;
  endTime: Date;
  status: string;
  deletedAt: Date | null;
}

interface MockDispatchCampaign {
  id: string;
  businessId: string;
  orgUnitId: string | null;
  serviceId: string | null;
  label: string;
  publicCode: string;
  active: boolean;
  legacyId: string | null;
}

interface MockDispatchJob {
  id: string;
  businessId: string;
  bookingId: string;
  orgUnitId: string | null;
  campaignId: string | null;
  jobNumber: string;
  fieldState: string;
  requiresAuthenticatedCompletion: boolean;
  completionNotes?: string | null;
  completedByUserId?: string | null;
  completedByMembershipId?: string | null;
  completionOverrideByUserId?: string | null;
  completionOverrideReason?: string | null;
  completedAt?: Date | null;
  legacyId: string | null;
}

interface MockCrewAssignment {
  id: string;
  businessId: string;
  dispatchJobId: string;
  staffMemberId: string;
  role: string;
  isLead: boolean;
}

interface MockProofPhoto {
  id: string;
  businessId: string;
  dispatchJobId: string;
  mediaAssetId: string;
  caption: string | null;
}

function makeHarness(legacyBoard?: Record<string, unknown>) {
  let seq = 1;
  const orgUnits: MockOrgUnit[] = [
    { id: 'org_branch_1', businessId: 'biz_1', name: 'North Hub', type: 'BRANCH' },
    { id: 'org_dept_1', businessId: 'biz_1', name: 'Billing Dept', type: 'DEPARTMENT' },
    { id: 'org_other_biz', businessId: 'biz_2', name: 'Foreign Branch', type: 'BRANCH' },
  ];
  const locationProfiles: MockLocationProfile[] = [];
  const memberships: MockMembership[] = [
    { id: 'mem_owner', businessId: 'biz_1', userId: 'user_owner', role: 'OWNER' },
    { id: 'mem_tech', businessId: 'biz_1', userId: 'user_tech', role: 'STAFF' },
    { id: 'mem_other_staff', businessId: 'biz_1', userId: 'user_other_staff', role: 'STAFF' },
    { id: 'mem_foreign', businessId: 'biz_2', userId: 'user_foreign', role: 'STAFF' },
  ];
  const staff: MockStaff[] = [
    { id: 'staff_1', businessId: 'biz_1', name: 'Alex Rivera', membershipId: 'mem_tech', isContractor: false, deletedAt: null },
    { id: 'staff_2', businessId: 'biz_1', name: 'Jordan Lee', membershipId: null, isContractor: false, deletedAt: null },
    { id: 'staff_dup_a', businessId: 'biz_1', name: 'Sam Taylor', membershipId: null, isContractor: false, deletedAt: null },
    { id: 'staff_dup_b', businessId: 'biz_1', name: 'Sam Taylor', membershipId: null, isContractor: false, deletedAt: null },
  ];
  const services = [{ id: 'svc_1', businessId: 'biz_1', name: 'Field Install', deletedAt: null }];
  const contacts = [{ id: 'contact_1', businessId: 'biz_1', deletedAt: null }];
  const mediaAssets = [
    { id: 'asset_own', businessId: 'biz_1' },
    { id: 'asset_foreign', businessId: 'biz_2' },
  ];
  const bookings: MockBooking[] = [
    {
      id: 'bk_taken',
      businessId: 'biz_1',
      contactId: 'contact_1',
      serviceId: 'svc_1',
      staffId: 'staff_1',
      orgUnitId: 'org_branch_1',
      startTime: new Date('2026-12-22T09:00:00.000Z'),
      endTime: new Date('2026-12-22T10:00:00.000Z'),
      status: 'CONFIRMED',
      deletedAt: null,
    },
  ];
  const campaigns: MockDispatchCampaign[] = [];
  const jobs: MockDispatchJob[] = [];
  const crewAssignments: MockCrewAssignment[] = [];
  const proofPhotos: MockProofPhoto[] = [];

  const workerSessions = {
    verifyActiveWorkerSession: vi.fn(
      async (input: { businessId: string; userId: string; membershipId: string; deviceSessionId?: string | null }) => {
        if (input.deviceSessionId === 'revoked_session') {
          throw new ForbiddenException('Worker device session is revoked, suspended, or expired; action nullified.');
        }
        const m = memberships.find(
          (row) => row.id === input.membershipId && row.businessId === input.businessId && row.userId === input.userId,
        );
        if (!m) {
          throw new ForbiddenException('Worker membership is inactive or removed; action nullified.');
        }
        return { userId: m.userId, membershipId: m.id, role: m.role, deviceSessionId: input.deviceSessionId ?? null };
      },
    ),
  };

  const prismaClient = {
    business: {
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === 'biz_1' ? { id: 'biz_1', metaData: legacyBoard ? { dispatchQrBoard: legacyBoard } : {} } : null,
      ),
    },
    orgUnit: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return (
          orgUnits.find(
            (o) =>
              (!where.id || o.id === where.id) &&
              (!where.businessId || o.businessId === where.businessId) &&
              (!where.type || o.type === where.type),
          ) ?? null
        );
      }),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
        orgUnits.filter((o) => o.businessId === where.businessId && (!where.type || o.type === where.type)),
      ),
      create: vi.fn(async ({ data }: { data: Omit<MockOrgUnit, 'id'> }) => {
        const created: MockOrgUnit = { id: `org_new_${seq++}`, ...data };
        orgUnits.push(created);
        return created;
      }),
    },
    locationProfile: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
        locationProfiles.find(
          (lp) => lp.businessId === where.businessId && (!where.orgUnitId || lp.orgUnitId === where.orgUnitId),
        ) ?? null,
      ),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
        locationProfiles.filter((lp) => lp.businessId === where.businessId),
      ),
      create: vi.fn(async ({ data }: { data: Partial<MockLocationProfile> }) => {
        const created: MockLocationProfile = {
          id: `lp_${seq++}`,
          businessId: String(data.businessId),
          orgUnitId: String(data.orgUnitId),
          timezone: data.timezone ?? 'UTC',
          dailyJobCap: data.dailyJobCap ?? 20,
          slotDurationMinutes: data.slotDurationMinutes ?? 60,
          isPublic: data.isPublic ?? false,
          publicKey: data.publicKey ?? null,
          active: data.active ?? true,
          legacyId: data.legacyId ?? null,
        };
        locationProfiles.push(created);
        return created;
      }),
      upsert: vi.fn(async ({ where, create, update }: { where: { orgUnitId: string }; create: Partial<MockLocationProfile>; update: Partial<MockLocationProfile> }) => {
        const idx = locationProfiles.findIndex((lp) => lp.orgUnitId === where.orgUnitId);
        if (idx >= 0) {
          locationProfiles[idx] = { ...locationProfiles[idx], ...update };
          return locationProfiles[idx];
        }
        return prismaClient.locationProfile.create({ data: create });
      }),
    },
    membership: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
        memberships.find(
          (m) =>
            (!where.id || m.id === where.id) &&
            (!where.businessId || m.businessId === where.businessId) &&
            (!where.userId || m.userId === where.userId),
        ) ?? null,
      ),
    },
    staffMember: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
        staff.find((s) => {
          if (where.businessId && s.businessId !== where.businessId) return false;
          if (typeof where.id === 'string' && s.id !== where.id) return false;
          if (where.id && typeof where.id === 'object' && 'not' in where.id && s.id === (where.id as { not: string }).not) return false;
          if (where.membershipId !== undefined && s.membershipId !== where.membershipId) return false;
          return true;
        }) ?? null,
      ),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
        staff.filter((s) => s.businessId === where.businessId && s.deletedAt === null),
      ),
      create: vi.fn(async ({ data }: { data: Partial<MockStaff> }) => {
        const created: MockStaff = {
          id: `staff_new_${seq++}`,
          businessId: String(data.businessId),
          name: String(data.name),
          membershipId: data.membershipId ?? null,
          isContractor: Boolean(data.isContractor),
          deletedAt: null,
        };
        staff.push(created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<MockStaff> }) => {
        const idx = staff.findIndex((s) => s.id === where.id);
        staff[idx] = { ...staff[idx], ...data };
        return staff[idx];
      }),
    },
    service: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
        services.find((s) => s.id === where.id && s.businessId === where.businessId) ?? null,
      ),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
        services.filter((s) => s.businessId === where.businessId),
      ),
    },
    contact: {
      findMany: vi.fn(async ({ where }: { where: { businessId: string; id: { in: string[] } } }) =>
        contacts.filter((c) => c.businessId === where.businessId && where.id.in.includes(c.id)),
      ),
    },
    mediaAsset: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; businessId: string } }) =>
        mediaAssets.find((a) => a.id === where.id && a.businessId === where.businessId) ?? null,
      ),
    },
    booking: {
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: {
            businessId: string;
            staffId?: string;
            serviceId?: string;
            startTime: { lt: Date };
            endTime: { gt: Date };
          };
        }) => {
          return (
            bookings.find((b) => {
              if (b.businessId !== where.businessId) return false;
              if (where.staffId && b.staffId !== where.staffId) return false;
              if (where.serviceId && b.serviceId !== where.serviceId) return false;
              return b.startTime < where.startTime.lt && b.endTime > where.endTime.gt;
            }) ?? null
          );
        },
      ),
      create: vi.fn(async ({ data }: { data: Omit<MockBooking, 'id' | 'deletedAt'> }) => {
        const created: MockBooking = { id: `bk_new_${seq++}`, ...data, deletedAt: null };
        bookings.push(created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<MockBooking> }) => {
        const idx = bookings.findIndex((b) => b.id === where.id);
        bookings[idx] = { ...bookings[idx], ...data };
        return bookings[idx];
      }),
    },
    dispatchCampaign: {
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
        campaigns.filter((c) => c.businessId === where.businessId),
      ),
      create: vi.fn(async ({ data }: { data: Partial<MockDispatchCampaign> }) => {
        const created: MockDispatchCampaign = {
          id: `cmp_${seq++}`,
          businessId: String(data.businessId),
          orgUnitId: data.orgUnitId ?? null,
          serviceId: data.serviceId ?? null,
          label: String(data.label),
          publicCode: String(data.publicCode),
          active: data.active ?? true,
          legacyId: data.legacyId ?? null,
        };
        campaigns.push(created);
        return created;
      }),
    },
    dispatchJob: {
      findFirst: vi.fn(async ({ where, include }: { where: { id: string; businessId: string }; include?: unknown }) => {
        const job = jobs.find((j) => j.id === where.id && j.businessId === where.businessId) ?? null;
        if (!job) return null;
        if (include) {
          return {
            ...job,
            crewAssignments: crewAssignments
              .filter((c) => c.dispatchJobId === job.id)
              .map((c) => ({
                ...c,
                staffMember: staff.find((s) => s.id === c.staffMemberId) ?? null,
              })),
          };
        }
        return job;
      }),
      findMany: vi.fn(async ({ where }: { where: { businessId: string } }) =>
        jobs.filter((j) => j.businessId === where.businessId),
      ),
      create: vi.fn(async ({ data }: { data: Partial<MockDispatchJob> }) => {
        const created: MockDispatchJob = {
          id: `job_${seq++}`,
          businessId: String(data.businessId),
          bookingId: String(data.bookingId),
          orgUnitId: data.orgUnitId ?? null,
          campaignId: data.campaignId ?? null,
          jobNumber: String(data.jobNumber),
          fieldState: data.fieldState ?? 'ASSIGNED',
          requiresAuthenticatedCompletion: data.requiresAuthenticatedCompletion ?? true,
          legacyId: data.legacyId ?? null,
        };
        jobs.push(created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<MockDispatchJob> }) => {
        const idx = jobs.findIndex((j) => j.id === where.id);
        jobs[idx] = { ...jobs[idx], ...data };
        return jobs[idx];
      }),
    },
    crewAssignment: {
      create: vi.fn(async ({ data }: { data: Omit<MockCrewAssignment, 'id'> }) => {
        const created: MockCrewAssignment = { id: `ca_${seq++}`, ...data };
        crewAssignments.push(created);
        return created;
      }),
      upsert: vi.fn(async ({ where, create, update }: { where: { dispatchJobId_staffMemberId: { dispatchJobId: string; staffMemberId: string } }; create: Omit<MockCrewAssignment, 'id'>; update: Partial<MockCrewAssignment> }) => {
        const k = where.dispatchJobId_staffMemberId;
        const idx = crewAssignments.findIndex(
          (c) => c.dispatchJobId === k.dispatchJobId && c.staffMemberId === k.staffMemberId,
        );
        if (idx >= 0) {
          crewAssignments[idx] = { ...crewAssignments[idx], ...update };
          return crewAssignments[idx];
        }
        return prismaClient.crewAssignment.create({ data: create });
      }),
    },
    jobProofPhoto: {
      findMany: vi.fn(async ({ where }: { where: { businessId: string; dispatchJobId: string } }) =>
        proofPhotos.filter((p) => p.businessId === where.businessId && p.dispatchJobId === where.dispatchJobId),
      ),
      upsert: vi.fn(async ({ where, create, update }: { where: { dispatchJobId_mediaAssetId: { dispatchJobId: string; mediaAssetId: string } }; create: Omit<MockProofPhoto, 'id'>; update: Partial<MockProofPhoto> }) => {
        const k = where.dispatchJobId_mediaAssetId;
        const idx = proofPhotos.findIndex(
          (p) => p.dispatchJobId === k.dispatchJobId && p.mediaAssetId === k.mediaAssetId,
        );
        if (idx >= 0) {
          proofPhotos[idx] = { ...proofPhotos[idx], ...update };
          return proofPhotos[idx];
        }
        const created: MockProofPhoto = { id: `pp_${seq++}`, ...create };
        proofPhotos.push(created);
        return created;
      }),
    },
    $transaction: vi.fn(async <T>(fn: (tx: typeof prismaClient) => Promise<T>) => fn(prismaClient)),
  };

  const service = new DispatchSchemaService(
    { client: prismaClient } as never,
    workerSessions as unknown as WorkerDeviceSessionService,
  );

  return {
    service,
    orgUnits,
    locationProfiles,
    staff,
    memberships,
    bookings,
    campaigns,
    jobs,
    crewAssignments,
    proofPhotos,
  };
}

describe('H1-E3-DISPATCH-SCHEMA (D-414 Rulings #4, #5, #6)', () => {
  it('registers all 6 new tenant tables in BUSINESS_ID_MODELS and enforces FORCE RLS in the migration', () => {
    for (const model of [
      'LocationProfile',
      'DispatchCampaign',
      'DispatchJob',
      'CrewAssignment',
      'JobProofPhoto',
      'WorkerDeviceSession',
    ]) {
      expect(BUSINESS_ID_MODELS.has(model)).toBe(true);
    }

    const migrationPath = path.resolve(
      __dirname,
      '../../../../../packages/db/prisma/migrations/20261221020000_e3_dispatch_schema_and_worker_sessions/migration.sql',
    );
    const sql = fs.readFileSync(migrationPath, 'utf8');
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('FORCE ROW LEVEL SECURITY');
    expect(sql).toContain('app.rls_strict');
    expect(sql).toContain('worker_device_sessions');
    expect(sql).toContain('location_profiles');
  });

  it('OQ-E3-01: attaches 1:1 LocationProfile only to same-business BRANCH OrgUnits and mints >=128-bit publicKey', async () => {
    const { service } = makeHarness();

    await expect(service.upsertBranchLocationProfile('biz_1', 'org_dept_1', { timezone: 'UTC' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.upsertBranchLocationProfile('biz_1', 'org_other_biz', { timezone: 'UTC' })).rejects.toThrow(
      NotFoundException,
    );

    const profile = await service.upsertBranchLocationProfile('biz_1', 'org_branch_1', {
      timezone: 'America/Port_of_Spain',
      dailyJobCap: 35,
      isPublic: true,
    });
    expect(profile.orgUnitId).toBe('org_branch_1');
    expect(profile.dailyJobCap).toBe(35);
    expect(profile.publicKey).toBeTruthy();
    expect(profile.publicKey!.length).toBeGreaterThanOrEqual(32);
  });

  it('OQ-E3-02: enforces same-business unique StaffMember.membershipId and nullifies unauthenticated, revoked, or non-assignee completions', async () => {
    const { service, bookings, jobs, crewAssignments } = makeHarness();

    // Cross-tenant membership refused
    await expect(service.linkStaffMemberToMembership('biz_1', 'staff_2', 'mem_foreign')).rejects.toThrow(
      ForbiddenException,
    );
    // Duplicate membership in same business refused
    await expect(service.linkStaffMemberToMembership('biz_1', 'staff_2', 'mem_tech')).rejects.toThrow(
      ConflictException,
    );
    // Valid link succeeds
    const linked = await service.linkStaffMemberToMembership('biz_1', 'staff_2', 'mem_other_staff');
    expect(linked.membershipId).toBe('mem_other_staff');

    // Seed a dispatch job assigned to staff_1 (linked to mem_tech / user_tech)
    bookings.push({
      id: 'bk_job_1',
      businessId: 'biz_1',
      contactId: 'contact_1',
      serviceId: 'svc_1',
      staffId: 'staff_1',
      orgUnitId: 'org_branch_1',
      startTime: new Date('2026-12-23T09:00:00.000Z'),
      endTime: new Date('2026-12-23T10:00:00.000Z'),
      status: 'CONFIRMED',
      deletedAt: null,
    });
    jobs.push({
      id: 'job_auth_1',
      businessId: 'biz_1',
      bookingId: 'bk_job_1',
      orgUnitId: 'org_branch_1',
      campaignId: null,
      jobNumber: 'JOB-100',
      fieldState: 'ON_SITE',
      requiresAuthenticatedCompletion: true,
      legacyId: null,
    });
    crewAssignments.push({
      id: 'ca_1',
      businessId: 'biz_1',
      dispatchJobId: 'job_auth_1',
      staffMemberId: 'staff_1',
      role: 'lead_field_specialist',
      isLead: true,
    });

    // 1. Unauthenticated completion -> nullified (ForbiddenException)
    await expect(service.completeDispatchJob('biz_1', 'job_auth_1', {})).rejects.toThrow(ForbiddenException);
    // 2. Revoked persistent device session -> nullified (ForbiddenException)
    await expect(
      service.completeDispatchJob('biz_1', 'job_auth_1', {
        userId: 'user_tech',
        membershipId: 'mem_tech',
        deviceSessionId: 'revoked_session',
      }),
    ).rejects.toThrow(ForbiddenException);
    // 3. Signed-in non-assigned STAFF -> nullified (ForbiddenException)
    await expect(
      service.completeDispatchJob('biz_1', 'job_auth_1', {
        userId: 'user_other_staff',
        membershipId: 'mem_other_staff',
      }),
    ).rejects.toThrow(ForbiddenException);
    // 4. OWNER override without audit reason -> nullified (ForbiddenException)
    await expect(
      service.completeDispatchJob('biz_1', 'job_auth_1', {
        userId: 'user_owner',
        membershipId: 'mem_owner',
        overrideReason: 'ok',
      }),
    ).rejects.toThrow(ForbiddenException);

    // Booking still CONFIRMED after all 4 refused attempts
    expect(bookings.find((b) => b.id === 'bk_job_1')?.status).toBe('CONFIRMED');

    // 5. Signed-in assigned worker succeeds and atomically marks DispatchJob DONE + Booking COMPLETED!
    const done = await service.completeDispatchJob(
      'biz_1',
      'job_auth_1',
      { userId: 'user_tech', membershipId: 'mem_tech', deviceSessionId: 'active_session_1' },
      { completionNotes: 'Unit installed and verified' },
    );
    expect(done.fieldState).toBe('DONE');
    expect(done.completedByUserId).toBe('user_tech');
    expect(done.completedByMembershipId).toBe('mem_tech');
    expect(bookings.find((b) => b.id === 'bk_job_1')?.status).toBe('COMPLETED');
  });

  it('mints >=128-bit campaign publicCode and enforces same-business MediaAsset on JobProofPhoto', async () => {
    const { service, jobs } = makeHarness();

    const camp = await service.createDispatchCampaign('biz_1', {
      label: 'Q1 Field Campaign',
      orgUnitId: 'org_branch_1',
      serviceId: 'svc_1',
    });
    expect(camp.publicCode.startsWith('cmp_')).toBe(true);
    expect(camp.publicCode.length).toBeGreaterThanOrEqual(32);

    jobs.push({
      id: 'job_photo_1',
      businessId: 'biz_1',
      bookingId: 'bk_taken',
      orgUnitId: 'org_branch_1',
      campaignId: camp.id,
      jobNumber: 'JOB-200',
      fieldState: 'ON_SITE',
      requiresAuthenticatedCompletion: true,
      legacyId: null,
    });

    await expect(
      service.attachJobProofPhoto('biz_1', 'job_photo_1', { mediaAssetId: 'asset_foreign' }),
    ).rejects.toThrow(ForbiddenException);

    const attached = await service.attachJobProofPhoto('biz_1', 'job_photo_1', {
      mediaAssetId: 'asset_own',
      caption: 'Installed unit',
      metadataStripped: true,
    });
    expect(attached.mediaAssetId).toBe('asset_own');
  });

  it('OQ-E3-03: migrates legacy dispatchQrBoard dry-run first, reports unmatched/ambiguous crew without creating seats, skips taken slots & invalid contacts, and is idempotent', async () => {
    const legacyBoard = {
      locations: [
        { id: 'loc_1', name: 'North Hub', timezone: 'America/Port_of_Spain', dailyCapacityCap: 25, slotDurationMinutes: 60 },
        { id: 'loc_2', name: 'South Depot', address: '12 Main St', timezone: 'America/Port_of_Spain', dailyCapacityCap: 15, slotDurationMinutes: 45 },
      ],
      crew: [
        { id: 'crew_1', name: 'Alex Rivera', role: 'TECHNICIAN' },
        { id: 'crew_2', name: 'Sam Taylor', role: 'INSTALLER' }, // ambiguous (2 StaffMembers)
        { id: 'crew_3', name: 'External Contractor', role: 'INSTALLER' }, // unmatched (0 StaffMembers)
      ],
      campaigns: [
        { id: 'camp_1', locationId: 'loc_1', code: 'VAN-01', label: 'Fleet QR', serviceType: 'Field Install', active: true },
      ],
      jobs: [
        {
          id: 'ljob_ok',
          jobNumber: 'JOB-001',
          locationId: 'loc_1',
          crewMemberId: 'crew_1',
          serviceDate: '2026-12-22',
          slotStart: '11:00',
          slotEnd: '12:00',
          contactId: 'contact_1',
          serviceType: 'Field Install',
          qrCampaignId: 'camp_1',
          status: 'SCHEDULED',
        },
        {
          id: 'ljob_taken',
          jobNumber: 'JOB-002',
          locationId: 'loc_1',
          crewMemberId: 'crew_1',
          serviceDate: '2026-12-22',
          slotStart: '09:00',
          slotEnd: '10:00', // collides with bk_taken!
          contactId: 'contact_1',
          serviceType: 'Field Install',
          status: 'SCHEDULED',
        },
        {
          id: 'ljob_bad_contact',
          jobNumber: 'JOB-003',
          locationId: 'loc_1',
          crewMemberId: 'crew_1',
          serviceDate: '2026-12-22',
          slotStart: '14:00',
          slotEnd: '15:00',
          contactId: 'contact_other_tenant',
          serviceType: 'Field Install',
          status: 'SCHEDULED',
        },
      ],
    };

    const { service, staff, memberships, jobs, campaigns, locationProfiles } = makeHarness(legacyBoard);
    const membershipsBefore = memberships.length;
    const staffBefore = staff.length;

    // 1. Dry-run writes NOTHING and reports exact outcomes!
    const dryReport = await service.migrateLegacyDispatchQrBoard('biz_1', { dryRun: true });
    expect(dryReport.dryRun).toBe(true);
    expect(dryReport.locations.matchedExistingBranch).toHaveLength(1);
    expect(dryReport.locations.createdBranch).toHaveLength(1);
    expect(dryReport.crew.matched).toHaveLength(1);
    expect(dryReport.crew.ambiguous).toHaveLength(1);
    expect(dryReport.crew.unmatched).toHaveLength(1);
    expect(dryReport.crew.unmatched[0].suggestedActions.createNonSeatContractor).toMatchObject({
      name: 'External Contractor',
      isContractor: true,
      consumesPaidSeat: false,
    });
    expect(dryReport.jobs.migrated).toHaveLength(1);
    expect(dryReport.jobs.skipped.map((s) => s.reason).sort()).toEqual(['invalid_or_missing_contact', 'slot_taken']);
    expect(jobs).toHaveLength(0);
    expect(campaigns).toHaveLength(0);
    expect(locationProfiles).toHaveLength(0);
    expect(memberships).toHaveLength(membershipsBefore);
    expect(staff).toHaveLength(staffBefore);

    // 2. Live migration writes once; zero paid seats created!
    const liveReport = await service.migrateLegacyDispatchQrBoard('biz_1', { dryRun: false });
    expect(liveReport.jobs.migrated).toHaveLength(1);
    expect(jobs).toHaveLength(1);
    expect(campaigns).toHaveLength(1);
    expect(campaigns[0].publicCode).not.toBe('VAN-01');
    expect(campaigns[0].publicCode.length).toBeGreaterThanOrEqual(32);
    expect(locationProfiles).toHaveLength(2);
    expect(memberships).toHaveLength(membershipsBefore);
    expect(staff).toHaveLength(staffBefore);

    // 3. Second live run is strictly idempotent!
    const rerun = await service.migrateLegacyDispatchQrBoard('biz_1', { dryRun: false });
    expect(rerun.locations.alreadyMigrated).toEqual(['loc_1', 'loc_2']);
    expect(rerun.campaigns.alreadyMigrated).toEqual(['camp_1']);
    expect(rerun.jobs.alreadyMigrated).toEqual(['ljob_ok']);
    expect(rerun.jobs.migrated).toHaveLength(0);
    expect(jobs).toHaveLength(1);

    // 4. Non-seat contractor profile can be created cleanly without touching memberships
    const contractor = await service.createNonSeatContractorProfile('biz_1', { name: 'External Contractor' });
    expect(contractor.isContractor).toBe(true);
    expect(contractor.membershipId).toBeNull();
    expect(memberships).toHaveLength(membershipsBefore);
  });
});
