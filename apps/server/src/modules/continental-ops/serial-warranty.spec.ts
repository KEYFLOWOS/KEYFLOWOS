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
import {
  MODULE_SCOPE_KEY,
  ModuleScopeGuard,
} from '../../core/auth/module-scope.guard';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { SerialWarrantyService } from './serial-warranty.service';
import { SerialWarrantyController } from './serial-warranty.controller';

function makeMockPrisma(initialMeta: unknown = {}) {
  const state = {
    metaData: initialMeta,
    lockedIds: [] as string[],
  };

  const tx = {
    $queryRaw: vi.fn(async (...args: unknown[]) => {
      const id = args.find((a) => typeof a === 'string') as string | undefined;
      state.lockedIds.push(id ?? 'biz-1');
      return [{ id: id ?? 'biz-1', metaData: state.metaData }];
    }),
    business: {
      findFirst: vi.fn(async () => ({ id: 'biz-1', metaData: state.metaData })),
      findUnique: vi.fn(async () => ({ id: 'biz-1', metaData: state.metaData })),
      update: vi.fn(async (args: { data: { metaData: unknown } }) => {
        state.metaData = args.data.metaData;
        return { id: 'biz-1', metaData: state.metaData };
      }),
    },
  };

  const client = {
    business: {
      findUnique: vi.fn(async () => ({ id: 'biz-1', metaData: state.metaData })),
    },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };

  return { prisma: { client } as never, state };
}

describe('S2-E1E2 SerialWarrantyService & SerialWarrantyController', () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const BASE_NOW = Date.parse('2026-11-01T12:00:00.000Z');

  it('tracks chained Quote -> Downpayment -> 30d Import SLA -> Goods Receipt -> Invoice -> Signed D/N and enforces monotonic transitions', async () => {
    const { prisma, state } = makeMockPrisma({});
    const service = new SerialWarrantyService(prisma);

    const order = await service.createImportSlaOrder('biz-1', 'user-1', {
      importOrderRef: 'IMP-2026-001',
      quoteId: 'qt_100',
      downpaymentReceiptId: 'rcpt_200',
      supplierName: 'Carrier Caribbean Distributors',
      orderedAtIso: new Date(BASE_NOW).toISOString(),
      slaTargetDays: 30,
      items: [{ sku: 'HVAC-CHILLER-5T', quantity: 2, description: '5-Ton Inverter Split' }],
    });

    expect(order.stage).toBe('ORDERED');
    expect(state.lockedIds.length).toBeGreaterThan(0);

    // Duplicate importOrderRef (case-insensitive) -> ConflictException
    await expect(
      service.createImportSlaOrder('biz-1', 'user-1', {
        importOrderRef: 'imp-2026-001',
        quoteId: 'qt_101',
        downpaymentReceiptId: 'rcpt_201',
        supplierName: 'Other',
        orderedAtIso: new Date(BASE_NOW).toISOString(),
        items: [{ sku: 'SKU-1', quantity: 1, description: 'Unit' }],
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    // Cannot skip straight from ORDERED -> GOODS_RECEIVED without IN_TRANSIT/CUSTOMS_CLEARED or missing goodsReceiptId
    await expect(
      service.advanceImportOrderStage('biz-1', 'user-1', order.id, {
        nextStage: 'DELIVERED_SIGNED',
        deliveryNoteId: 'dn_1',
        customerSignedConfirmed: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Evaluate SLA at Day 10 (ON_TRACK), Day 25 (AT_RISK), Day 32 (BREACHED)
    const day10 = await service.evaluateImportSlaBoard('biz-1', BASE_NOW + 10 * DAY_MS);
    expect(day10.orders[0].slaStatus).toBe('ON_TRACK');

    const day25 = await service.evaluateImportSlaBoard('biz-1', BASE_NOW + 25 * DAY_MS);
    expect(day25.orders[0].slaStatus).toBe('AT_RISK');

    const day32 = await service.evaluateImportSlaBoard('biz-1', BASE_NOW + 32 * DAY_MS);
    expect(day32.orders[0].slaStatus).toBe('BREACHED');
    expect(day32.summary.breachedCount).toBe(1);

    // Advance cleanly through all stages with required doc refs
    await service.advanceImportOrderStage('biz-1', 'user-1', order.id, {
      nextStage: 'IN_TRANSIT',
    });
    await service.advanceImportOrderStage('biz-1', 'user-1', order.id, {
      nextStage: 'CUSTOMS_CLEARED',
    });
    // GOODS_RECEIVED without goodsReceiptId -> refused
    await expect(
      service.advanceImportOrderStage('biz-1', 'user-1', order.id, {
        nextStage: 'GOODS_RECEIVED',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await service.advanceImportOrderStage(
      'biz-1',
      'user-1',
      order.id,
      {
        nextStage: 'GOODS_RECEIVED',
        goodsReceiptId: 'gr_300',
      },
      BASE_NOW + 18 * DAY_MS,
    );

    const clearedBoard = await service.evaluateImportSlaBoard(
      'biz-1',
      BASE_NOW + 40 * DAY_MS,
    );
    expect(clearedBoard.orders[0].slaStatus).toBe('CLEARED');
    expect(clearedBoard.orders[0].metSla).toBe(true);

    await service.advanceImportOrderStage('biz-1', 'user-1', order.id, {
      nextStage: 'INVOICED',
      invoiceId: 'inv_400',
    });
    const delivered = await service.advanceImportOrderStage('biz-1', 'user-1', order.id, {
      nextStage: 'DELIVERED_SIGNED',
      deliveryNoteId: 'dn_500',
      customerSignedConfirmed: true,
    });
    expect(delivered.stage).toBe('DELIVERED_SIGNED');

    // Final stage is immutable -> ConflictException
    await expect(
      service.advanceImportOrderStage('biz-1', 'user-1', order.id, {
        nextStage: 'DELIVERED_SIGNED',
        deliveryNoteId: 'dn_500',
        customerSignedConfirmed: true,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('issues collated 2-year serialized warranty certificates & aftercare clocks for HVAC and Hearing Aids, rejecting duplicate serials & unsigned handovers', async () => {
    const { prisma } = makeMockPrisma({});
    const service = new SerialWarrantyService(prisma);

    // Unsigned delivery -> refused
    await expect(
      service.registerSerializedWarranty('biz-1', 'user-1', {
        serialNumber: 'SN-HVAC-9001',
        assetCategory: 'HVAC_UNIT',
        modelName: 'Carrier 5T Inverter',
        customerName: 'Hilton Trinidad',
        deliveryNoteId: 'dn_500',
        customerSignedConfirmed: false,
        commissionDateIso: '2026-11-15T10:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Hearing aid without earSide -> refused
    await expect(
      service.registerSerializedWarranty('biz-1', 'user-1', {
        serialNumber: 'SN-CHS-4411',
        assetCategory: 'HEARING_AID',
        modelName: 'Phonak Audeo Lumity L90',
        customerName: 'Patient A',
        deliveryNoteId: 'dn_chs_1',
        customerSignedConfirmed: true,
        commissionDateIso: '2026-11-15T10:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Valid CHS Hearing Aid -> 24-month warranty + 30d/6m/12m/18m/24m aftercare schedule (5 checkups)
    const chsWarranty = await service.registerSerializedWarranty('biz-1', 'user-1', {
      serialNumber: 'SN-CHS-4411',
      assetCategory: 'HEARING_AID',
      earSide: 'BILATERAL',
      modelName: 'Phonak Audeo Lumity L90',
      customerName: 'Patient A',
      quoteId: 'qt_chs_1',
      invoiceId: 'inv_chs_1',
      deliveryNoteId: 'dn_chs_1',
      customerSignedConfirmed: true,
      commissionDateIso: '2026-11-15T10:00:00.000Z',
      warrantyMonths: 24,
    });
    expect(chsWarranty.certificateNumber).toMatch(/^WTY-2026-[A-F0-9]{8}$/);
    expect(chsWarranty.status).toBe('ACTIVE');
    expect(chsWarranty.warrantyExpiresAt.startsWith('2028-11-15')).toBe(true);
    expect(chsWarranty.aftercareSchedule.length).toBe(5);
    expect(chsWarranty.aftercareSchedule[0].label).toContain('30-day');

    // Duplicate serial (case-insensitive) -> ConflictException
    await expect(
      service.registerSerializedWarranty('biz-1', 'user-1', {
        serialNumber: 'sn-chs-4411',
        assetCategory: 'HEARING_AID',
        earSide: 'LEFT',
        modelName: 'Phonak Audeo Lumity L90',
        customerName: 'Other',
        deliveryNoteId: 'dn_chs_2',
        customerSignedConfirmed: true,
        commissionDateIso: '2026-11-15T10:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    // Valid Continental HVAC unit -> 4 semi-annual checkups (6m/12m/18m/24m)
    const hvacWarranty = await service.registerSerializedWarranty('biz-1', 'user-1', {
      serialNumber: 'SN-HVAC-9001',
      assetCategory: 'HVAC_UNIT',
      modelName: 'Carrier 5T Inverter',
      customerName: 'Hilton Trinidad',
      deliveryNoteId: 'dn_500',
      customerSignedConfirmed: true,
      commissionDateIso: '2026-11-15T10:00:00.000Z',
    });
    expect(hvacWarranty.aftercareSchedule.length).toBe(4);
  });

  it('enforces warranty claim expiry/void gates and builds a deterministic overdue/due-soon aftercare queue', async () => {
    const { prisma } = makeMockPrisma({});
    const service = new SerialWarrantyService(prisma);

    const w = await service.registerSerializedWarranty('biz-1', 'user-1', {
      serialNumber: 'SN-CHS-7788',
      assetCategory: 'HEARING_AID',
      earSide: 'RIGHT',
      modelName: 'Oticon Intent 1',
      customerName: 'Client B',
      deliveryNoteId: 'dn_99',
      customerSignedConfirmed: true,
      commissionDateIso: '2026-11-01T12:00:00.000Z',
      warrantyMonths: 24,
    });

    // Claim after warranty expiry -> refused fail-closed!
    await expect(
      service.fileWarrantyClaim(
        'biz-1',
        'user-1',
        w.id,
        { issueDescription: 'Receiver static noise' },
        Date.parse('2028-11-05T12:00:00.000Z'),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Claim within warranty window -> succeeds
    const claimed = await service.fileWarrantyClaim(
      'biz-1',
      'user-1',
      w.id,
      { issueDescription: 'Receiver static noise' },
      Date.parse('2027-06-01T12:00:00.000Z'),
    );
    expect(claimed.status).toBe('CLAIM_OPEN');
    expect(claimed.claims.length).toBe(1);

    // Aftercare queue at Day +35: 30-day checkup is OVERDUE
    const queue = await service.getAftercareDueQueue(
      'biz-1',
      30,
      Date.parse('2026-12-06T12:00:00.000Z'),
    );
    expect(queue.items.length).toBe(1);
    expect(queue.items[0].urgency).toBe('OVERDUE');

    // Complete that checkup -> re-completing throws ConflictException; queue clears!
    await service.completeAftercareCheckup(
      'biz-1',
      'user-1',
      w.id,
      queue.items[0].checkupId,
      'Cleaned receiver and verified gain curve',
    );
    await expect(
      service.completeAftercareCheckup(
        'biz-1',
        'user-1',
        w.id,
        queue.items[0].checkupId,
        'Duplicate completion',
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    // Void warranty -> further claims throw ConflictException and aftercare queue excludes voided unit
    await service.voidWarranty('biz-1', 'user-admin', w.id, 'Unauthorized third-party tampering');
    await expect(
      service.fileWarrantyClaim(
        'biz-1',
        'user-1',
        w.id,
        { issueDescription: 'Another claim' },
        Date.parse('2027-07-01T12:00:00.000Z'),
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    const queueAfterVoid = await service.getAftercareDueQueue(
      'biz-1',
      365,
      Date.parse('2027-05-01T12:00:00.000Z'),
    );
    expect(queueAfterVoid.items).toEqual([]);
  });

  it('fails closed on corrupted Business.metaData and guards all SerialWarrantyController routes', async () => {
    const { prisma } = makeMockPrisma({
      serialWarrantyStore: { version: 99, importOrders: [], warranties: [] },
    });
    const service = new SerialWarrantyService(prisma);

    await expect(service.evaluateImportSlaBoard('biz-1', BASE_NOW)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );

    const guards = Reflect.getMetadata(GUARDS_METADATA, SerialWarrantyController);
    expect(guards).toEqual([
      AuthGuard,
      BusinessGuard,
      ModuleScopeGuard,
      RateLimitGuard,
    ]);

    const proto = SerialWarrantyController.prototype as unknown as Record<
      string,
      unknown
    >;
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.getSlaBoard as object)).toEqual({
      module: 'storefront',
      minLevel: 'read',
    });
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.listWarranties as object)).toEqual({
      module: 'storefront',
      minLevel: 'read',
    });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.getAftercareDueQueue as object),
    ).toEqual({
      module: 'storefront',
      minLevel: 'read',
    });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.createImportSlaOrder as object),
    ).toEqual({
      module: 'storefront',
      minLevel: 'write',
    });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.advanceImportOrderStage as object),
    ).toEqual({
      module: 'storefront',
      minLevel: 'write',
    });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.registerWarranty as object),
    ).toEqual({
      module: 'storefront',
      minLevel: 'write',
    });
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.fileClaim as object)).toEqual({
      module: 'storefront',
      minLevel: 'write',
    });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.completeCheckup as object),
    ).toEqual({
      module: 'storefront',
      minLevel: 'write',
    });
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.voidWarranty as object)).toEqual({
      module: 'storefront',
      minLevel: 'admin',
    });

    const controller = new SerialWarrantyController({} as SerialWarrantyService);
    await expect(
      controller.createImportSlaOrder('biz-1', {}, undefined as never),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    // Repeated Express query param (?horizonDays=10&horizonDays=20 -> string[]) must return 400 not 500
    await expect(
      controller.getAftercareDueQueue('biz-1', ['10', '20']),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('enforces chain-of-custody on linked import orders, calendar clamping, identifier hygiene, chronology, pre-commission/cap claim gates, and deep parseStore corruption checks', async () => {
    const { prisma } = makeMockPrisma({});
    const service = new SerialWarrantyService(prisma);

    // Create & advance import order to DELIVERED_SIGNED (with late receipt -> metSla: false, negative remainingDays)
    const ord = await service.createImportSlaOrder('biz-1', 'user-1', {
      importOrderRef: 'IMP-CHAIN-1',
      quoteId: 'qt_c1',
      downpaymentReceiptId: 'rcpt_c1',
      supplierName: 'Trane Supply',
      orderedAtIso: '2026-01-01T12:00:00.000Z',
      slaTargetDays: 30,
      items: [{ sku: 'TR-10T', quantity: 1, description: '10-Ton Chiller' }],
    });
    await service.advanceImportOrderStage('biz-1', 'user-1', ord.id, {
      nextStage: 'IN_TRANSIT',
    });
    await service.advanceImportOrderStage('biz-1', 'user-1', ord.id, {
      nextStage: 'CUSTOMS_CLEARED',
    });
    // GOODS_RECEIVED timestamp before orderedAt -> rejected
    await expect(
      service.advanceImportOrderStage(
        'biz-1',
        'user-1',
        ord.id,
        { nextStage: 'GOODS_RECEIVED', goodsReceiptId: 'gr_c1' },
        Date.parse('2025-12-31T00:00:00.000Z'),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Receive on Day 35 (late!) -> metSla: false, remainingDays < 0
    await service.advanceImportOrderStage(
      'biz-1',
      'user-1',
      ord.id,
      { nextStage: 'GOODS_RECEIVED', goodsReceiptId: 'gr_c1' },
      Date.parse('2026-02-05T12:00:00.000Z'),
    );
    const lateBoard = await service.evaluateImportSlaBoard(
      'biz-1',
      Date.parse('2026-02-10T12:00:00.000Z'),
    );
    expect(lateBoard.orders[0].slaStatus).toBe('CLEARED');
    expect(lateBoard.orders[0].metSla).toBe(false);
    expect(lateBoard.orders[0].remainingDays).toBeLessThan(0);

    // Linking warranty before DELIVERED_SIGNED -> rejected
    await expect(
      service.registerSerializedWarranty('biz-1', 'user-1', {
        serialNumber: 'SN-CHAIN-1',
        assetCategory: 'HVAC_UNIT',
        modelName: 'Trane 10T',
        customerName: 'Plaza Mall',
        importOrderId: ord.id,
        deliveryNoteId: 'dn_c1',
        customerSignedConfirmed: true,
        commissionDateIso: '2026-01-31T12:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await service.advanceImportOrderStage('biz-1', 'user-1', ord.id, {
      nextStage: 'INVOICED',
      invoiceId: 'inv_c1',
    });
    await service.advanceImportOrderStage('biz-1', 'user-1', ord.id, {
      nextStage: 'DELIVERED_SIGNED',
      deliveryNoteId: 'dn_c1',
      customerSignedConfirmed: true,
    });

    // Mismatched deliveryNoteId or quoteId on linked import order -> rejected
    await expect(
      service.registerSerializedWarranty('biz-1', 'user-1', {
        serialNumber: 'SN-CHAIN-1',
        assetCategory: 'HVAC_UNIT',
        modelName: 'Trane 10T',
        customerName: 'Plaza Mall',
        importOrderId: ord.id,
        deliveryNoteId: 'dn_WRONG',
        customerSignedConfirmed: true,
        commissionDateIso: '2026-01-31T12:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Serial with embedded whitespace/newline -> rejected
    await expect(
      service.registerSerializedWarranty('biz-1', 'user-1', {
        serialNumber: 'SN-CHAIN\n1',
        assetCategory: 'HVAC_UNIT',
        modelName: 'Trane 10T',
        customerName: 'Plaza Mall',
        deliveryNoteId: 'dn_c1',
        customerSignedConfirmed: true,
        commissionDateIso: '2026-01-31T12:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Valid linked warranty on Jan 31 with warrantyMonths=1 -> clamped to Feb 28 (NOT March 3!) & inherits quote/gr/inv + accepts earSide: null
    const linkedWarranty = await service.registerSerializedWarranty('biz-1', 'user-1', {
      serialNumber: 'SN-CHAIN-1',
      assetCategory: 'HVAC_UNIT',
      earSide: null as unknown as undefined,
      modelName: 'Trane 10T',
      customerName: 'Plaza Mall',
      importOrderId: ord.id,
      deliveryNoteId: 'dn_c1',
      customerSignedConfirmed: true,
      commissionDateIso: '2026-01-31T12:00:00.000Z',
      warrantyMonths: 1,
    });
    expect(linkedWarranty.quoteId).toBe('qt_c1');
    expect(linkedWarranty.goodsReceiptId).toBe('gr_c1');
    expect(linkedWarranty.invoiceId).toBe('inv_c1');
    expect(linkedWarranty.warrantyExpiresAt.startsWith('2026-02-28')).toBe(true);

    // Pre-commission claim -> rejected
    await expect(
      service.fileWarrantyClaim(
        'biz-1',
        'user-1',
        linkedWarranty.id,
        { issueDescription: 'Pre-commission claim' },
        Date.parse('2026-01-15T12:00:00.000Z'),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // 1-month Feb HEARING_AID clamps 30d checkup to warrantyExpiresAt (never after expiry!)
    const febAid = await service.registerSerializedWarranty('biz-1', 'user-1', {
      serialNumber: 'SN-FEB-AID',
      assetCategory: 'HEARING_AID',
      earSide: 'LEFT',
      modelName: 'Phonak Demo',
      customerName: 'Trial Patient',
      deliveryNoteId: 'dn_feb',
      customerSignedConfirmed: true,
      commissionDateIso: '2026-02-01T12:00:00.000Z',
      warrantyMonths: 1,
    });
    expect(Date.parse(febAid.aftercareSchedule[0].dueAt)).toBeLessThanOrEqual(
      Date.parse(febAid.warrantyExpiresAt),
    );

    // Deep parseStore corruption check on nested aftercareSchedule entry
    const { prisma: badSchedulePrisma } = makeMockPrisma({
      serialWarrantyStore: {
        version: 1,
        importOrders: [],
        warranties: [
          {
            id: 'wty_bad',
            certificateNumber: 'WTY-2026-ABCDEF12',
            serialNumber: 'SN-BAD',
            assetCategory: 'HVAC_UNIT',
            status: 'ACTIVE',
            commissionDate: '2026-01-01T00:00:00.000Z',
            warrantyExpiresAt: '2028-01-01T00:00:00.000Z',
            claims: [],
            aftercareSchedule: [null],
          },
        ],
      },
    });
    const badSvc = new SerialWarrantyService(badSchedulePrisma);
    await expect(badSvc.getAftercareDueQueue('biz-1', 30, BASE_NOW)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
