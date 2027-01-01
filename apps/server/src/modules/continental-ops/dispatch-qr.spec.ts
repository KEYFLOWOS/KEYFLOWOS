import { describe, it, expect, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import type { PrismaService } from '../../core/prisma/prisma.service';
import { DispatchQrService } from './dispatch-qr.service';

interface FakeBusinessRow {
  id: string;
  metaData: Record<string, unknown> | null;
}

function createFakePrisma(initialMeta: Record<string, unknown> = {}) {
  const store = new Map<string, FakeBusinessRow>([
    ['biz-chs', { id: 'biz-chs', metaData: structuredClone(initialMeta) }],
    ['biz-other', { id: 'biz-other', metaData: {} }],
  ]);
  const lockCalls: string[] = [];

  const tx = {
    $queryRaw: vi.fn(async (...args: unknown[]) => {
      const id = args.find((a) => typeof a === 'string') as string | undefined;
      lockCalls.push(id ?? 'locked');
      return [{ id: id ?? 'biz-chs' }];
    }),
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
          data: { metaData: Record<string, unknown> };
        }) => {
          const existing = store.get(where.id);
          if (!existing) throw new Error('Business not found');
          existing.metaData = structuredClone(data.metaData);
          return { id: where.id, metaData: structuredClone(existing.metaData) };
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

  return { prisma, store, lockCalls };
}

describe('S2-E3 DispatchQrService — Multi-Location Dispatch, Proof-of-Completion Photos, Incomplete-Job Reschedule & Capacity-Capped QR Bookings', () => {
  it('enforces multi-location daily capacity caps, crew location eligibility, maxJobsPerDay, and slot overlap detection', async () => {
    const { prisma, store, lockCalls } = createFakePrisma({
      preservedSiblingKey: { keepMe: true },
    });
    const service = new DispatchQrService(prisma);

    const posClinic = await service.upsertLocation('biz-chs', {
      name: 'Port of Spain Clinic',
      address: '12 Tragarete Rd, Port of Spain',
      timezone: 'America/Port_of_Spain',
      dailyCapacityCap: 2,
      slotDurationMinutes: 60,
    });
    const sandoClinic = await service.upsertLocation('biz-chs', {
      name: 'San Fernando Clinic',
      address: '44 High St, San Fernando',
      timezone: 'America/Port_of_Spain',
      dailyCapacityCap: 3,
      slotDurationMinutes: 60,
    });

    const crewPos = await service.upsertCrewMember('biz-chs', {
      name: 'Dr. Maya Singh',
      role: 'AUDIOLOGIST',
      locationIds: [posClinic.id],
      maxJobsPerDay: 2,
    });

    // Reject assigning crew to a location they are not eligible for
    await expect(
      service.createDispatchJob('biz-chs', {
        locationId: sandoClinic.id,
        crewMemberId: crewPos.id,
        serviceDate: '2026-12-01',
        slotStart: '09:00',
        slotEnd: '10:00',
        customerName: 'Aria Joseph',
        serviceType: 'HEARING_SCREENING',
      }),
    ).rejects.toThrow(BadRequestException);

    // Book slot 1 (09:00 - 10:00)
    const job1 = await service.createDispatchJob('biz-chs', {
      locationId: posClinic.id,
      crewMemberId: crewPos.id,
      serviceDate: '2026-12-01',
      slotStart: '09:00',
      slotEnd: '10:00',
      customerName: 'Aria Joseph',
      serviceType: 'HEARING_SCREENING',
    });
    expect(job1.status).toBe('DISPATCHED');
    expect(job1.jobNumber).toMatch(/^DSP-2026-/);

    // Overlapping crew time slot (09:30 - 10:30) must fail with ConflictException
    await expect(
      service.createDispatchJob('biz-chs', {
        locationId: posClinic.id,
        crewMemberId: crewPos.id,
        serviceDate: '2026-12-01',
        slotStart: '09:30',
        slotEnd: '10:30',
        customerName: 'Devon Baptiste',
        serviceType: 'FITTING',
      }),
    ).rejects.toThrow(ConflictException);

    // Non-overlapping slot 2 (10:00 - 11:00) fills location dailyCapacityCap=2
    const job2 = await service.createDispatchJob('biz-chs', {
      locationId: posClinic.id,
      crewMemberId: crewPos.id,
      serviceDate: '2026-12-01',
      slotStart: '10:00',
      slotEnd: '11:00',
      customerName: 'Devon Baptiste',
      serviceType: 'FITTING',
    });
    expect(job2.id).not.toBe(job1.id);

    // 3rd booking on same date exceeds dailyCapacityCap=2 -> ConflictException
    await expect(
      service.createDispatchJob('biz-chs', {
        locationId: posClinic.id,
        serviceDate: '2026-12-01',
        slotStart: '11:00',
        slotEnd: '12:00',
        customerName: 'Kerry Maharaj',
        serviceType: 'FOLLOW_UP',
      }),
    ).rejects.toThrow(ConflictException);

    // Sibling metaData key preserved and row lock executed on every write
    expect(store.get('biz-chs')?.metaData?.preservedSiblingKey).toEqual({ keepMe: true });
    expect(lockCalls.length).toBeGreaterThanOrEqual(5);
  });

  it('enforces QR booking campaign daily capacity cap, expiry, and CRM attribution persistence', async () => {
    const { prisma } = createFakePrisma();
    const service = new DispatchQrService(prisma);

    const loc = await service.upsertLocation('biz-chs', {
      name: 'Chaguanas Hub',
      address: '10 Main Rd, Chaguanas',
      timezone: 'America/Port_of_Spain',
      dailyCapacityCap: 5,
      slotDurationMinutes: 45,
    });

    // dailyCapOverride cannot exceed location dailyCapacityCap
    await expect(
      service.createQrCampaign('biz-chs', {
        locationId: loc.id,
        code: 'TOO-HIGH-CAP',
        label: 'Invalid Override',
        serviceType: 'AC_SERVICE',
        dailyCapOverride: 10,
        crmAttribution: {
          sourceChannel: 'QR_VEHICLE',
          utmSource: 'van-wrap',
          utmCampaign: 'q4-hvac',
        },
      }),
    ).rejects.toThrow(BadRequestException);

    const campaign = await service.createQrCampaign('biz-chs', {
      locationId: loc.id,
      code: 'CHS-CLINIC-DESK-Q4',
      label: 'Clinic Desk Walk-in QR',
      serviceType: 'HEARING_CHECK',
      dailyCapOverride: 1,
      crmAttribution: {
        sourceChannel: 'QR_CLINIC_DESK',
        utmSource: 'clinic-standee',
        utmCampaign: 'hearing-awareness-2026',
        referralPartner: 'Med Domain Clinic',
      },
      expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    });

    const expiredCampaign = await service.createQrCampaign('biz-chs', {
      locationId: loc.id,
      code: 'OLD-EXPIRED-QR',
      label: 'Expired Flyer',
      serviceType: 'HEARING_CHECK',
      crmAttribution: {
        sourceChannel: 'QR_BROCHURE',
        utmSource: 'flyer',
        utmCampaign: 'old-2025',
      },
      expiresAt: '2025-01-01T00:00:00.000Z',
    });

    // Expired campaign rejected fail-closed
    await expect(
      service.submitQrBooking('biz-chs', {
        campaignCode: expiredCampaign.code,
        serviceDate: '2026-12-05',
        slotStart: '09:00',
        slotEnd: '09:45',
        customerName: 'Nadia Ali',
        contactId: 'contact-101',
      }),
    ).rejects.toThrow(ForbiddenException);

    // 1st QR booking succeeds with full CRM attribution
    const qrJob = await service.submitQrBooking('biz-chs', {
      campaignCode: campaign.code,
      serviceDate: '2026-12-05',
      slotStart: '09:00',
      slotEnd: '09:45',
      customerName: 'Nadia Ali',
      contactId: 'contact-101',
    });
    expect(qrJob.source).toBe('QR_BOOKING');
    expect(qrJob.qrCampaignId).toBe(campaign.id);
    expect(qrJob.contactId).toBe('contact-101');
    expect(qrJob.crmAttribution).toEqual({
      sourceChannel: 'QR_CLINIC_DESK',
      utmSource: 'clinic-standee',
      utmCampaign: 'hearing-awareness-2026',
      referralPartner: 'Med Domain Clinic',
    });

    // 2nd QR booking on same date hits campaign dailyCapOverride=1 -> ConflictException
    await expect(
      service.submitQrBooking('biz-chs', {
        campaignCode: campaign.code,
        serviceDate: '2026-12-05',
        slotStart: '10:00',
        slotEnd: '10:45',
        customerName: 'Ravi Persad',
        contactId: 'contact-102',
      }),
    ).rejects.toThrow(ConflictException);

    const board = await service.getDispatchBoard('biz-chs', '2026-12-05');
    expect(board.qrAttributionSummary.totalQrBookings).toBe(1);
    expect(board.qrAttributionSummary.bySourceChannel.QR_CLINIC_DESK).toBe(1);
    expect(board.locations[0]?.bookedCount).toBe(1);
    expect(board.locations[0]?.remainingCapacity).toBe(4);
  });

  it('requires SSRF-safe HTTPS proof-of-completion photos with valid SHA-256 hash before completing a dispatched job', async () => {
    const { prisma } = createFakePrisma();
    const service = new DispatchQrService(prisma);

    const loc = await service.upsertLocation('biz-chs', {
      name: 'Continental Warehouse Dispatch',
      address: '88 Industrial Estate, Arima',
      timezone: 'America/Port_of_Spain',
      dailyCapacityCap: 4,
      slotDurationMinutes: 120,
    });
    const tech = await service.upsertCrewMember('biz-chs', {
      name: 'Marcus Rampersad',
      role: 'INSTALLER',
      locationIds: [loc.id],
      maxJobsPerDay: 3,
    });

    const job = await service.createDispatchJob('biz-chs', {
      locationId: loc.id,
      crewMemberId: tech.id,
      serviceDate: '2026-12-10',
      slotStart: '08:00',
      slotEnd: '10:00',
      customerName: 'Trinidad Hotel Group',
      serviceType: 'HVAC_INSTALL',
    });

    // 0 photos rejected
    await expect(
      service.recordProofAndComplete('biz-chs', job.id, 'user-tech-1', {
        completionNotes: 'Installed 24000 BTU unit',
        proofPhotos: [],
      }),
    ).rejects.toThrow(BadRequestException);

    // SSRF / private IP / non-HTTPS photo URLs rejected
    await expect(
      service.recordProofAndComplete('biz-chs', job.id, 'user-tech-1', {
        completionNotes: 'Installed unit',
        proofPhotos: [
          {
            url: 'http://169.254.169.254/latest/meta-data',
            caption: 'Unit installed',
            sha256Hex: 'a'.repeat(64),
          },
        ],
      }),
    ).rejects.toThrow(BadRequestException);

    // Malformed sha256Hex rejected
    await expect(
      service.recordProofAndComplete('biz-chs', job.id, 'user-tech-1', {
        completionNotes: 'Installed unit',
        proofPhotos: [
          {
            url: 'https://cdn.keyflowos.com/proof/install-1.jpg',
            caption: 'Unit installed',
            sha256Hex: 'not-a-sha256',
          },
        ],
      }),
    ).rejects.toThrow(BadRequestException);

    // Valid HTTPS photo + 64-char sha256Hex completes job
    const completed = await service.recordProofAndComplete('biz-chs', job.id, 'user-tech-1', {
      completionNotes: 'Commissioned 24000 BTU inverter, tested 16C airflow.',
      proofPhotos: [
        {
          url: 'https://cdn.keyflowos.com/proof/install-1.jpg',
          caption: 'Indoor evaporator mounted & condensate line verified',
          sha256Hex: '0123456789abcdef'.repeat(4),
        },
      ],
    });
    expect(completed.status).toBe('COMPLETED');
    expect(completed.proofPhotos).toHaveLength(1);
    expect(completed.completedAt).toBeTruthy();

    // Double completion rejected
    await expect(
      service.recordProofAndComplete('biz-chs', job.id, 'user-tech-1', {
        completionNotes: 'Duplicate',
        proofPhotos: [
          {
            url: 'https://cdn.keyflowos.com/proof/install-2.jpg',
            caption: 'Extra',
            sha256Hex: 'fedcba9876543210'.repeat(4),
          },
        ],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('supports incomplete-job reschedule loop preserving CRM attribution, freeing original capacity, and capping reschedule depth', async () => {
    const { prisma } = createFakePrisma();
    const service = new DispatchQrService(prisma);

    const loc = await service.upsertLocation('biz-chs', {
      name: 'North Field Dispatch',
      address: '5 Eastern Main Rd',
      timezone: 'America/Port_of_Spain',
      dailyCapacityCap: 1,
      slotDurationMinutes: 60,
    });
    const tech = await service.upsertCrewMember('biz-chs', {
      name: 'Andre Lewis',
      role: 'TECHNICIAN',
      locationIds: [loc.id],
      maxJobsPerDay: 4,
    });
    const campaign = await service.createQrCampaign('biz-chs', {
      locationId: loc.id,
      code: 'VAN-NORTH-01',
      label: 'Service Van QR',
      serviceType: 'AC_REPAIR',
      crmAttribution: {
        sourceChannel: 'QR_VEHICLE',
        utmSource: 'service-van',
        utmCampaign: 'north-corridor',
      },
    });

    const original = await service.submitQrBooking('biz-chs', {
      campaignCode: campaign.code,
      serviceDate: '2026-12-12',
      slotStart: '09:00',
      slotEnd: '10:00',
      crewMemberId: tech.id,
      customerName: 'Sonia Khan',
      contactId: 'contact-555',
    });

    // Step 1: mark incomplete without immediate reschedule -> appears in incompleteQueue
    const marked = await service.markIncompleteAndReschedule('biz-chs', original.id, {
      incompleteReason: 'Customer power outage on site — awaiting T&TEC restoration',
    });
    expect(marked.originalJob.status).toBe('INCOMPLETE_NEEDS_RESCHEDULE');
    expect(marked.rescheduledJob).toBeNull();

    const boardBefore = await service.getDispatchBoard('biz-chs', '2026-12-12');
    expect(boardBefore.incompleteQueue).toHaveLength(1);
    expect(boardBefore.incompleteQueue[0]?.id).toBe(original.id);

    // Step 2: reschedule to next day -> frees 2026-12-12 capacity & links successor preserving QR attribution
    const rescheduled = await service.markIncompleteAndReschedule('biz-chs', original.id, {
      incompleteReason: 'Rescheduled after T&TEC power restored',
      rescheduleSlot: {
        newServiceDate: '2026-12-13',
        newSlotStart: '11:00',
        newSlotEnd: '12:00',
        newCrewMemberId: tech.id,
      },
    });
    expect(rescheduled.originalJob.status).toBe('RESCHEDULED');
    expect(rescheduled.rescheduledJob).not.toBeNull();
    expect(rescheduled.originalJob.rescheduledToJobId).toBe(rescheduled.rescheduledJob?.id);
    expect(rescheduled.rescheduledJob?.rescheduledFromJobId).toBe(original.id);
    expect(rescheduled.rescheduledJob?.rescheduleCount).toBe(1);
    expect(rescheduled.rescheduledJob?.qrCampaignId).toBe(campaign.id);
    expect(rescheduled.rescheduledJob?.crmAttribution?.utmCampaign).toBe('north-corridor');

    // Original date (2026-12-12, dailyCapacityCap=1) is now free for a new booking
    const replacement = await service.createDispatchJob('biz-chs', {
      locationId: loc.id,
      crewMemberId: tech.id,
      serviceDate: '2026-12-12',
      slotStart: '09:00',
      slotEnd: '10:00',
      customerName: 'New Walk-In',
      serviceType: 'AC_REPAIR',
    });
    expect(replacement.id).toBeTruthy();

    // Rescheduling past MAX_RESCHEDULE_ATTEMPTS (5) fails closed
    let currentId = rescheduled.rescheduledJob!.id;
    for (let attempt = 2; attempt <= 5; attempt++) {
      const next = await service.markIncompleteAndReschedule('biz-chs', currentId, {
        incompleteReason: `Attempt ${attempt}`,
        rescheduleSlot: {
          newServiceDate: `2026-12-${12 + attempt}`,
          newSlotStart: '11:00',
          newSlotEnd: '12:00',
          newCrewMemberId: tech.id,
        },
      });
      currentId = next.rescheduledJob!.id;
    }

    await expect(
      service.markIncompleteAndReschedule('biz-chs', currentId, {
        incompleteReason: 'Attempt 6 should exceed cap',
        rescheduleSlot: {
          newServiceDate: '2026-12-20',
          newSlotStart: '11:00',
          newSlotEnd: '12:00',
          newCrewMemberId: tech.id,
        },
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
