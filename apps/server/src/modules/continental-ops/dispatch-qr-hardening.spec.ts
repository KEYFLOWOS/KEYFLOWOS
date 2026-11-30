import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard } from '../../core/auth/module-scope.guard';
import type { PrismaService } from '../../core/prisma/prisma.service';
import { DispatchQrService } from './dispatch-qr.service';
import { DispatchQrController } from './dispatch-qr.controller';

function createFakePrisma(initialMeta: unknown = {}, businessId = 'biz-chs') {
  const store = new Map<string, { id: string; metaData: unknown }>([
    [businessId, { id: businessId, metaData: structuredClone(initialMeta) }],
  ]);

  const tx = {
    $queryRaw: vi.fn(async () => [{ id: businessId }]),
    business: {
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) => {
        const row = store.get(where.id);
        return row ? { metaData: structuredClone(row.metaData) } : null;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const row = store.get(where.id);
        return row ? { metaData: structuredClone(row.metaData) } : null;
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { metaData: unknown };
        }) => {
          const row = store.get(where.id);
          if (!row) throw new Error('Not found');
          row.metaData = structuredClone(data.metaData);
          return { id: where.id, metaData: structuredClone(row.metaData) };
        },
      ),
    },
  };

  const prisma = {
    client: {
      $transaction: vi.fn(async <T>(fn: (t: typeof tx) => Promise<T>): Promise<T> => fn(tx)),
      business: tx.business,
    },
  } as unknown as PrismaService;

  return { prisma, store };
}

describe('S2-E3 DispatchQrService R1 Security & Correctness Hardening', () => {
  it('fails closed on corrupted store, cross-tenant job.businessId, and prototype pollution keys', async () => {
    const { prisma: badVer } = createFakePrisma({ dispatchQrBoard: { version: 99 } });
    const svcBad = new DispatchQrService(badVer);
    await expect(svcBad.getDispatchBoard('biz-chs', '2026-12-01')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );

    const { prisma: crossTenant } = createFakePrisma({
      dispatchQrBoard: {
        version: 1,
        locations: [],
        crew: [],
        campaigns: [],
        nextJobSequence: 2,
        jobs: [
          {
            id: 'job_1',
            jobNumber: 'DSP-2026-000001',
            businessId: 'biz-OTHER',
            locationId: 'loc_1',
            crewMemberId: null,
            serviceDate: '2026-12-01',
            slotStart: '09:00',
            slotEnd: '10:00',
            customerName: 'Leak',
            contactId: null,
            serviceType: 'AC',
            source: 'INTERNAL',
            qrCampaignId: null,
            crmAttribution: null,
            status: 'SCHEDULED',
            proofPhotos: [],
            completionNotes: null,
            incompleteReason: null,
            rescheduledToJobId: null,
            rescheduledFromJobId: null,
            rescheduleCount: 0,
            createdAt: '2026-11-30T00:00:00.000Z',
            updatedAt: '2026-11-30T00:00:00.000Z',
            completedAt: null,
          },
        ],
      },
    });
    const svcCross = new DispatchQrService(crossTenant);
    await expect(svcCross.getDispatchBoard('biz-chs', '2026-12-01')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );

    const controller = new DispatchQrController(svcBad);
    const guards = Reflect.getMetadata(GUARDS_METADATA, DispatchQrController);
    expect(guards).toEqual([AuthGuard, BusinessGuard, ModuleScopeGuard]);

    const polluted = JSON.parse('{"__proto__":{"polluted":true},"name":"X"}');
    expect(() => controller.upsertLocation('biz-chs', polluted)).toThrow(BadRequestException);
    expect(() =>
      controller.recordProofAndComplete('biz-chs', 'job_1', undefined as never, {}),
    ).toThrow(UnauthorizedException);
  });

  it('rejects *.localhost SSRF, control/BiDi chars, string "false" active coercion, and enforces QR campaign cap on reschedule + explicit crew unassign', async () => {
    const { prisma } = createFakePrisma();
    const service = new DispatchQrService(prisma);

    // Reject string "false" boolean coercion
    await expect(
      service.upsertLocation('biz-chs', {
        name: 'Bad Active',
        address: '1 Rd',
        timezone: 'America/Port_of_Spain',
        dailyCapacityCap: 5,
        slotDurationMinutes: 60,
        active: 'false' as unknown as boolean,
      }),
    ).rejects.toThrow(BadRequestException);

    // Reject invisible BiDi char in name
    await expect(
      service.upsertLocation('biz-chs', {
        name: 'Clinic\u202EName',
        address: '1 Rd',
        timezone: 'America/Port_of_Spain',
        dailyCapacityCap: 5,
        slotDurationMinutes: 60,
      }),
    ).rejects.toThrow(BadRequestException);

    const locA = await service.upsertLocation('biz-chs', {
      name: 'Loc A',
      address: '1 Main St',
      timezone: 'America/Port_of_Spain',
      dailyCapacityCap: 5,
      slotDurationMinutes: 60,
    });
    const locB = await service.upsertLocation('biz-chs', {
      name: 'Loc B',
      address: '2 Main St',
      timezone: 'America/Port_of_Spain',
      dailyCapacityCap: 5,
      slotDurationMinutes: 60,
    });
    const crew = await service.upsertCrewMember('biz-chs', {
      name: 'Shared Crew',
      role: 'TECHNICIAN',
      locationIds: [locA.id, locB.id],
      maxJobsPerDay: 1,
    });

    // Book crew at locB -> board filtered to locA MUST still show crew atCapacity=true (assignedCount=1)
    const jobB = await service.createDispatchJob('biz-chs', {
      locationId: locB.id,
      crewMemberId: crew.id,
      serviceDate: '2026-12-15',
      slotStart: '09:00',
      slotEnd: '10:00',
      customerName: 'Client B',
      serviceType: 'AC',
    });
    const boardA = await service.getDispatchBoard('biz-chs', '2026-12-15', locA.id);
    expect(boardA.crewWorkload[0]?.assignedCount).toBe(1);
    expect(boardA.crewWorkload[0]?.atCapacity).toBe(true);

    // Reject *.localhost SSRF on proof photo
    await expect(
      service.recordProofAndComplete('biz-chs', jobB.id, 'tech-1', {
        completionNotes: 'Done',
        proofPhotos: [
          {
            url: 'https://admin.localhost/photo.jpg',
            caption: 'SSRF attempt',
            sha256Hex: 'a'.repeat(64),
          },
        ],
      }),
    ).rejects.toThrow(BadRequestException);

    // QR campaign cap enforced on rescheduled QR job + explicit crew unassign (newCrewMemberId: null)
    const camp = await service.createQrCampaign('biz-chs', {
      locationId: locA.id,
      code: 'QR-RESCHED-CAP',
      label: 'Cap Test',
      serviceType: 'SCREENING',
      dailyCapOverride: 1,
      crmAttribution: {
        sourceChannel: 'QR_POSTER',
        utmSource: 'poster',
        utmCampaign: 'cap-test',
      },
    });
    const qrDay1 = await service.submitQrBooking('biz-chs', {
      campaignCode: camp.code,
      serviceDate: '2026-12-20',
      slotStart: '09:00',
      slotEnd: '10:00',
      crewMemberId: crew.id,
      customerName: 'P1',
    });
    await service.submitQrBooking('biz-chs', {
      campaignCode: camp.code,
      serviceDate: '2026-12-21',
      slotStart: '09:00',
      slotEnd: '10:00',
      customerName: 'P2',
    });

    // Rescheduling qrDay1 onto 2026-12-21 must hit campaign dailyCapOverride=1 -> ConflictException!
    await expect(
      service.markIncompleteAndReschedule('biz-chs', qrDay1.id, {
        incompleteReason: 'Move to full campaign day',
        rescheduleSlot: {
          newServiceDate: '2026-12-21',
          newSlotStart: '11:00',
          newSlotEnd: '12:00',
        },
      }),
    ).rejects.toThrow(ConflictException);

    // Reschedule with explicit newCrewMemberId: null -> clears crew -> status SCHEDULED
    const unassigned = await service.markIncompleteAndReschedule('biz-chs', qrDay1.id, {
      incompleteReason: 'Crew sick',
      rescheduleSlot: {
        newServiceDate: '2026-12-22',
        newSlotStart: '11:00',
        newSlotEnd: '12:00',
        newCrewMemberId: null,
      },
    });
    expect(unassigned.rescheduledJob?.crewMemberId).toBeNull();
    expect(unassigned.rescheduledJob?.status).toBe('SCHEDULED');

    // Downgrade locA dailyCapacityCap to 1 after booking -> assignCrew on existing booked job still succeeds!
    const existingUnassigned = await service.createDispatchJob('biz-chs', {
      locationId: locA.id,
      serviceDate: '2026-12-23',
      slotStart: '09:00',
      slotEnd: '10:00',
      customerName: 'Booked Before Downgrade',
      serviceType: 'AC',
    });
    await service.createDispatchJob('biz-chs', {
      locationId: locA.id,
      serviceDate: '2026-12-23',
      slotStart: '10:00',
      slotEnd: '11:00',
      customerName: 'Second Booking',
      serviceType: 'AC',
    });
    await service.upsertLocation('biz-chs', {
      id: locA.id,
      name: 'Loc A',
      address: '1 Main St',
      timezone: 'America/Port_of_Spain',
      dailyCapacityCap: 1,
      slotDurationMinutes: 60,
    });
    const assigned = await service.assignCrew('biz-chs', existingUnassigned.id, crew.id);
    expect(assigned.crewMemberId).toBe(crew.id);
    expect(assigned.status).toBe('DISPATCHED');
  });
});
