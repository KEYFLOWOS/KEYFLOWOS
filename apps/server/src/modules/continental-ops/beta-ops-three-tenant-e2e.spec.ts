import 'reflect-metadata';
import { describe, it, expect, beforeEach } from 'vitest';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { SerialWarrantyService } from './serial-warranty.service';
import { DispatchQrService } from './dispatch-qr.service';

const BIZ_CONTINENTAL = 'biz-continental-hvac';
const BIZ_MED_DOMAIN = 'biz-med-domain';
const BIZ_CHS = 'biz-caribbean-hearing-solutions';

const SHA256_PROOF_1 = 'a'.repeat(64);
const SHA256_PROOF_2 = 'b'.repeat(64);
const FIXED_NOW_MS = Date.parse('2026-11-30T12:00:00.000Z');

function createOpsThreeTenantHarness() {
  const businesses = new Map<string, { id: string; metaData: unknown }>([
    [BIZ_CONTINENTAL, { id: BIZ_CONTINENTAL, metaData: {} }],
    [BIZ_MED_DOMAIN, { id: BIZ_MED_DOMAIN, metaData: {} }],
    [BIZ_CHS, { id: BIZ_CHS, metaData: {} }],
  ]);

  const businessApi = {
    findFirst: async (args: { where: { id: string; deletedAt?: null } }) => {
      const row = businesses.get(args.where.id);
      if (!row) return null;
      return { id: row.id, metaData: structuredClone(row.metaData) };
    },
    findUnique: async (args: { where: { id: string } }) => {
      const row = businesses.get(args.where.id);
      if (!row) return null;
      return { id: row.id, metaData: structuredClone(row.metaData) };
    },
    update: async (args: { where: { id: string }; data: { metaData: unknown } }) => {
      const row = businesses.get(args.where.id);
      if (!row) throw new Error(`Missing business ${args.where.id}`);
      row.metaData = structuredClone(args.data.metaData);
      return { id: row.id, metaData: structuredClone(row.metaData) };
    },
  };

  const txClient = {
    business: businessApi,
    $queryRaw: async () => [{ id: 'locked' }],
  };

  const client = {
    ...txClient,
    $transaction: async <T>(fn: (tx: typeof txClient) => Promise<T>): Promise<T> =>
      fn(txClient),
  };

  return { prisma: { client } };
}

describe('S4-BETA-OPS-3TENANT-E2E-PROOF (3 Beta Businesses x Real SerialWarranty E1/E2 + DispatchQr E3 Engines)', () => {
  let harness: ReturnType<typeof createOpsThreeTenantHarness>;
  let serialWarranty: SerialWarrantyService;
  let dispatchQr: DispatchQrService;

  beforeEach(() => {
    harness = createOpsThreeTenantHarness();
    serialWarranty = new SerialWarrantyService(harness.prisma as never);
    dispatchQr = new DispatchQrService(harness.prisma as never);
  });

  it('proves chained 30d Import SLA, 2-year serialized warranty/aftercare, multi-location dispatch, reschedule loop, QR daily capacity cap, SSRF guard, and zero cross-tenant bleed across all 3 beta businesses', async () => {
    // -------------------------------------------------------------------------
    // 1. CONTINENTAL HVAC IMPORTS LTD. — Chained Import -> Serialized Warranty -> Multi-Depot Dispatch + Reschedule Loop
    // -------------------------------------------------------------------------
    const contOrder = await serialWarranty.createImportSlaOrder(
      BIZ_CONTINENTAL,
      'cont-ops-1',
      {
        importOrderRef: 'IMP-CHVAC-2026-01',
        quoteId: 'qt-cont-1001',
        downpaymentReceiptId: 'pay-dp-1001',
        supplierName: 'Carrier Regional Exports',
        orderedAtIso: '2026-11-05T10:00:00.000Z',
        slaTargetDays: 30,
        items: [
          { sku: 'HVAC-INV-24K', quantity: 1, description: '24000 BTU Inverter Split System' },
        ],
      },
    );
    await serialWarranty.advanceImportOrderStage(
      BIZ_CONTINENTAL,
      'cont-ops-1',
      contOrder.id,
      { nextStage: 'IN_TRANSIT' },
      FIXED_NOW_MS,
    );
    await serialWarranty.advanceImportOrderStage(
      BIZ_CONTINENTAL,
      'cont-ops-1',
      contOrder.id,
      { nextStage: 'CUSTOMS_CLEARED' },
      FIXED_NOW_MS,
    );
    await serialWarranty.advanceImportOrderStage(
      BIZ_CONTINENTAL,
      'cont-ops-1',
      contOrder.id,
      { nextStage: 'GOODS_RECEIVED', goodsReceiptId: 'grn-cont-1001' },
      FIXED_NOW_MS,
    );
    await serialWarranty.advanceImportOrderStage(
      BIZ_CONTINENTAL,
      'cont-ops-1',
      contOrder.id,
      { nextStage: 'INVOICED', invoiceId: 'inv-cont-1001' },
      FIXED_NOW_MS,
    );
    const contDelivered = await serialWarranty.advanceImportOrderStage(
      BIZ_CONTINENTAL,
      'cont-ops-1',
      contOrder.id,
      {
        nextStage: 'DELIVERED_SIGNED',
        deliveryNoteId: 'dn-cont-1001',
        customerSignedConfirmed: true,
      },
      FIXED_NOW_MS,
    );
    expect(contDelivered.stage).toBe('DELIVERED_SIGNED');

    const contSlaBoard = await serialWarranty.evaluateImportSlaBoard(
      BIZ_CONTINENTAL,
      FIXED_NOW_MS,
    );
    expect(contSlaBoard.summary.clearedCount).toBe(1);
    expect(contSlaBoard.orders[0].slaStatus).toBe('CLEARED');
    expect(contSlaBoard.orders[0].metSla).toBe(true);

    // Register 2-year serialized HVAC warranty tied to chain-of-custody import order
    const contWarranty = await serialWarranty.registerSerializedWarranty(
      BIZ_CONTINENTAL,
      'cont-ops-1',
      {
        serialNumber: 'SN-CHVAC-2026-001',
        assetCategory: 'HVAC_UNIT',
        modelName: 'Carrier Inverter 24K',
        customerName: 'TriniBuild Contractors',
        importOrderId: contOrder.id,
        quoteId: 'qt-cont-1001',
        goodsReceiptId: 'grn-cont-1001',
        invoiceId: 'inv-cont-1001',
        deliveryNoteId: 'dn-cont-1001',
        customerSignedConfirmed: true,
        commissionDateIso: '2026-11-30T10:00:00.000Z',
        warrantyMonths: 24,
      },
    );
    expect(contWarranty.status).toBe('ACTIVE');

    const claimed = await serialWarranty.fileWarrantyClaim(
      BIZ_CONTINENTAL,
      'cont-ops-1',
      contWarranty.id,
      { issueDescription: 'Condenser fan vibration noted during commissioning' },
      FIXED_NOW_MS,
    );
    expect(claimed.status).toBe('CLAIM_OPEN');
    expect(claimed.claims).toHaveLength(1);

    // Multi-location HVAC crew dispatch + incomplete-job reschedule loop + proof photo completion
    const posDepot = await dispatchQr.upsertLocation(BIZ_CONTINENTAL, {
      name: 'Port of Spain Depot',
      address: '14 Wrightson Rd, Port of Spain',
      timezone: 'America/Port_of_Spain',
      dailyCapacityCap: 6,
      slotDurationMinutes: 90,
    });
    const installer = await dispatchQr.upsertCrewMember(BIZ_CONTINENTAL, {
      name: 'Marcus Ramdial',
      role: 'INSTALLER',
      locationIds: [posDepot.id],
      maxJobsPerDay: 4,
    });
    const installJob = await dispatchQr.createDispatchJob(BIZ_CONTINENTAL, {
      locationId: posDepot.id,
      crewMemberId: installer.id,
      serviceDate: '2026-12-01',
      slotStart: '09:00',
      slotEnd: '10:30',
      customerName: 'TriniBuild Contractors',
      serviceType: 'HVAC_INSTALL',
    });
    const rescheduled = await dispatchQr.markIncompleteAndReschedule(
      BIZ_CONTINENTAL,
      installJob.id,
      {
        incompleteReason: 'Roof condenser mounting bracket backordered until next day',
        rescheduleSlot: {
          newServiceDate: '2026-12-02',
          newSlotStart: '09:00',
          newSlotEnd: '10:30',
          newCrewMemberId: installer.id,
        },
      },
    );
    expect(rescheduled.originalJob.status).toBe('RESCHEDULED');
    expect(rescheduled.rescheduledJob).not.toBeNull();

    const completedInstall = await dispatchQr.recordProofAndComplete(
      BIZ_CONTINENTAL,
      rescheduled.rescheduledJob!.id,
      'cont-tech-1',
      {
        completionNotes: 'Inverter split installed, pressure tested, and signed off.',
        proofPhotos: [
          {
            url: 'https://cdn.keyflowos.tt/proof/hvac-install-01.jpg',
            caption: 'Installed condenser unit with pressure gauge reading',
            sha256Hex: SHA256_PROOF_1,
          },
        ],
      },
    );
    expect(completedInstall.status).toBe('COMPLETED');
    expect(completedInstall.proofPhotos).toHaveLength(1);

    // -------------------------------------------------------------------------
    // 2. CARIBBEAN HEARING SOLUTIONS (CHS) — <30d Hearing Aid Import, 2-Year Warranty + Aftercare & QR Daily Cap
    // -------------------------------------------------------------------------
    const chsOrder = await serialWarranty.createImportSlaOrder(
      BIZ_CHS,
      'chs-lead',
      {
        importOrderRef: 'IMP-CHS-2026-07',
        quoteId: 'qt-chs-501',
        downpaymentReceiptId: 'pay-chs-501',
        supplierName: 'Oticon Caribbean Supply',
        orderedAtIso: '2026-11-10T09:00:00.000Z',
        slaTargetDays: 30,
        items: [
          { sku: 'HA-BTE-PAIR', quantity: 1, description: 'Bilateral Rechargeable BTE Hearing Aids' },
        ],
      },
    );
    // Chain-of-custody negative control: skipping ORDERED -> GOODS_RECEIVED is rejected
    await expect(
      serialWarranty.advanceImportOrderStage(
        BIZ_CHS,
        'chs-lead',
        chsOrder.id,
        { nextStage: 'GOODS_RECEIVED', goodsReceiptId: 'grn-chs-501' },
        FIXED_NOW_MS,
      ),
    ).rejects.toThrow(BadRequestException);

    await serialWarranty.advanceImportOrderStage(
      BIZ_CHS,
      'chs-lead',
      chsOrder.id,
      { nextStage: 'IN_TRANSIT' },
      FIXED_NOW_MS,
    );
    await serialWarranty.advanceImportOrderStage(
      BIZ_CHS,
      'chs-lead',
      chsOrder.id,
      { nextStage: 'CUSTOMS_CLEARED' },
      FIXED_NOW_MS,
    );
    await serialWarranty.advanceImportOrderStage(
      BIZ_CHS,
      'chs-lead',
      chsOrder.id,
      { nextStage: 'GOODS_RECEIVED', goodsReceiptId: 'grn-chs-501' },
      FIXED_NOW_MS,
    );
    await serialWarranty.advanceImportOrderStage(
      BIZ_CHS,
      'chs-lead',
      chsOrder.id,
      { nextStage: 'INVOICED', invoiceId: 'inv-chs-501' },
      FIXED_NOW_MS,
    );
    await serialWarranty.advanceImportOrderStage(
      BIZ_CHS,
      'chs-lead',
      chsOrder.id,
      {
        nextStage: 'DELIVERED_SIGNED',
        deliveryNoteId: 'dn-chs-501',
        customerSignedConfirmed: true,
      },
      FIXED_NOW_MS,
    );

    const chsWarranty = await serialWarranty.registerSerializedWarranty(
      BIZ_CHS,
      'chs-lead',
      {
        serialNumber: 'SN-CHS-HA-8821',
        assetCategory: 'HEARING_AID',
        earSide: 'BILATERAL',
        modelName: 'Oticon Intent BTE',
        customerName: 'Elder Client',
        importOrderId: chsOrder.id,
        goodsReceiptId: 'grn-chs-501',
        deliveryNoteId: 'dn-chs-501',
        customerSignedConfirmed: true,
        commissionDateIso: '2026-11-30T10:00:00.000Z',
        warrantyMonths: 24,
      },
    );
    expect(chsWarranty.earSide).toBe('BILATERAL');
    expect(chsWarranty.aftercareSchedule.length).toBeGreaterThanOrEqual(1);

    const aftercareQueue = await serialWarranty.getAftercareDueQueue(
      BIZ_CHS,
      45,
      FIXED_NOW_MS,
    );
    expect(aftercareQueue.summary.totalDue).toBeGreaterThanOrEqual(1);

    // CHS Partner-Clinic QR Booking Campaign with strict dailyCapOverride = 1
    const partnerClinic = await dispatchQr.upsertLocation(BIZ_CHS, {
      name: 'St. Clair Partner ENT Clinic',
      address: '22 St. Clair Ave, Port of Spain',
      timezone: 'America/Port_of_Spain',
      dailyCapacityCap: 4,
      slotDurationMinutes: 45,
    });
    const audiologist = await dispatchQr.upsertCrewMember(BIZ_CHS, {
      name: 'Dr. Kavita Singh',
      role: 'AUDIOLOGIST',
      locationIds: [partnerClinic.id],
      maxJobsPerDay: 4,
    });
    const campaign = await dispatchQr.createQrCampaign(BIZ_CHS, {
      locationId: partnerClinic.id,
      code: 'CHS-ENT-CLINIC-01',
      label: 'St. Clair ENT Desk QR',
      serviceType: 'HEARING_SCREENING',
      dailyCapOverride: 1,
      crmAttribution: {
        sourceChannel: 'QR_CLINIC_DESK',
        utmSource: 'ent_partner',
        utmCampaign: 'st_clair_q4',
        referralPartner: 'St. Clair ENT',
      },
    });
    const qrBooking1 = await dispatchQr.submitQrBooking(BIZ_CHS, {
      campaignCode: campaign.code,
      serviceDate: '2026-12-03',
      slotStart: '10:00',
      slotEnd: '10:45',
      customerName: 'Patient One',
      crewMemberId: audiologist.id,
    });
    expect(qrBooking1.source).toBe('QR_BOOKING');
    expect(qrBooking1.crmAttribution?.sourceChannel).toBe('QR_CLINIC_DESK');

    // Second QR booking on the same day MUST be blocked by dailyCapOverride = 1
    await expect(
      dispatchQr.submitQrBooking(BIZ_CHS, {
        campaignCode: campaign.code,
        serviceDate: '2026-12-03',
        slotStart: '11:00',
        slotEnd: '11:45',
        customerName: 'Patient Two',
        crewMemberId: audiologist.id,
      }),
    ).rejects.toThrow(ConflictException);

    // -------------------------------------------------------------------------
    // 3. MED DOMAIN — HomeCare Clinician Dispatch + SSRF Proof-Photo Guard
    // -------------------------------------------------------------------------
    const medHub = await dispatchQr.upsertLocation(BIZ_MED_DOMAIN, {
      name: 'Med Domain HomeCare North Hub',
      address: '8 Maraval Rd, Port of Spain',
      timezone: 'America/Port_of_Spain',
      dailyCapacityCap: 8,
      slotDurationMinutes: 60,
    });
    const clinician = await dispatchQr.upsertCrewMember(BIZ_MED_DOMAIN, {
      name: 'Nurse Alicia Gomez',
      role: 'CLINICIAN',
      locationIds: [medHub.id],
      maxJobsPerDay: 5,
    });
    const homecareVisit = await dispatchQr.createDispatchJob(BIZ_MED_DOMAIN, {
      locationId: medHub.id,
      crewMemberId: clinician.id,
      serviceDate: '2026-12-03',
      slotStart: '08:30',
      slotEnd: '09:30',
      customerName: 'HomeCare Visit #1',
      serviceType: 'HOMECARE_POST_OP',
    });

    // SSRF negative control: cloud metadata IP MUST be rejected on proof photos
    await expect(
      dispatchQr.recordProofAndComplete(
        BIZ_MED_DOMAIN,
        homecareVisit.id,
        'med-clinician-1',
        {
          completionNotes: 'SSRF attempt',
          proofPhotos: [
            {
              url: 'http://169.254.169.254/latest/meta-data/',
              caption: 'Hostile URL',
              sha256Hex: SHA256_PROOF_2,
            },
          ],
        },
      ),
    ).rejects.toThrow(BadRequestException);

    const completedVisit = await dispatchQr.recordProofAndComplete(
      BIZ_MED_DOMAIN,
      homecareVisit.id,
      'med-clinician-1',
      {
        completionNotes: 'Post-op vitals recorded and wound dressing verified.',
        proofPhotos: [
          {
            url: 'https://cdn.keyflowos.tt/proof/homecare-visit-01.jpg',
            caption: 'Signed HomeCare visit confirmation slip',
            sha256Hex: SHA256_PROOF_2,
          },
        ],
      },
    );
    expect(completedVisit.status).toBe('COMPLETED');

    // -------------------------------------------------------------------------
    // 4. ADVERSARIAL CROSS-TENANT ZERO-BLEED NEGATIVE CONTROLS
    // -------------------------------------------------------------------------
    const medWarranties = await serialWarranty.listWarranties(BIZ_MED_DOMAIN);
    expect(medWarranties).toEqual([]);

    const contWarranties = await serialWarranty.listWarranties(BIZ_CONTINENTAL);
    expect(contWarranties.map((w) => w.serialNumber)).toEqual(['SN-CHVAC-2026-001']);

    const chsWarranties = await serialWarranty.listWarranties(BIZ_CHS);
    expect(chsWarranties.map((w) => w.serialNumber)).toEqual(['SN-CHS-HA-8821']);

    const medBoard = await dispatchQr.getDispatchBoard(BIZ_MED_DOMAIN, '2026-12-03');
    expect(medBoard.jobs).toHaveLength(1);
    expect(medBoard.qrAttributionSummary.totalQrBookings).toBe(0);

    const chsBoard = await dispatchQr.getDispatchBoard(BIZ_CHS, '2026-12-03');
    expect(chsBoard.jobs).toHaveLength(1);
    expect(chsBoard.qrAttributionSummary.totalQrBookings).toBe(1);

    const contBoardDec3 = await dispatchQr.getDispatchBoard(BIZ_CONTINENTAL, '2026-12-03');
    expect(contBoardDec3.jobs).toEqual([]);
  });
});
