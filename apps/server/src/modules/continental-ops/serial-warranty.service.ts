import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import type {
  AdvanceImportOrderStageInput,
  AftercareCheckupItem,
  AftercareDueQueueItem,
  AftercareDueQueueReport,
  CreateImportSlaOrderInput,
  FileWarrantyClaimInput,
  HearingAidEarSide,
  ImportSlaBoardReport,
  ImportSlaOrderRecord,
  RegisterSerializedWarrantyInput,
  SerialAssetCategory,
  SerializedWarrantyRecord,
} from './serial-warranty.types';
import {
  DAY_MS,
  DEFAULT_WARRANTY_MONTHS,
  MAX_CLAIMS_PER_WARRANTY,
  MAX_WARRANTIES,
  MAX_WARRANTY_MONTHS,
  MIN_WARRANTY_MONTHS,
  VALID_CATEGORIES,
  VALID_EAR_SIDES,
  addUtcMonthsClamped,
  assertWarrantyActorId,
  buildAftercareSchedule,
  compareAscii,
  isPlainRecord,
  mintUniqueCertificateNumber,
  normalizeIdentifierKey,
  optionalIdentifierString,
  parseIsoTimestamp,
  parseStore,
  requireCleanString,
  requireIdentifierString,
  resolveWarrantyNowMs,
} from './serial-warranty.domain';
import { ImportSlaDelegate } from './import-sla.delegate';

@Injectable()
export class SerialWarrantyService {
  private readonly importSlaDelegate: ImportSlaDelegate;

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {
    this.importSlaDelegate = new ImportSlaDelegate(this.prisma);
  }

  async createImportSlaOrder(
    businessId: string,
    actorId: string,
    input: CreateImportSlaOrderInput,
  ): Promise<ImportSlaOrderRecord> {
    return this.importSlaDelegate.createImportSlaOrder(businessId, actorId, input);
  }

  async advanceImportOrderStage(
    businessId: string,
    actorId: string,
    orderId: string,
    input: AdvanceImportOrderStageInput,
    nowMs?: number,
  ): Promise<ImportSlaOrderRecord> {
    return this.importSlaDelegate.advanceImportOrderStage(
      businessId,
      actorId,
      orderId,
      input,
      nowMs,
    );
  }

  async evaluateImportSlaBoard(
    businessId: string,
    nowMs?: number,
  ): Promise<ImportSlaBoardReport> {
    return this.importSlaDelegate.evaluateImportSlaBoard(businessId, nowMs);
  }

  async listWarranties(
    businessId: string,
  ): Promise<SerializedWarrantyRecord[]> {
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business "${businessId}" not found`);
    }
    const store = parseStore(business.metaData);
    return [...store.warranties].sort((a, b) =>
      compareAscii(a.certificateNumber, b.certificateNumber),
    );
  }

  async registerSerializedWarranty(
    businessId: string,
    actorId: string,
    input: RegisterSerializedWarrantyInput,
  ): Promise<SerializedWarrantyRecord> {
    const cleanActor = assertWarrantyActorId(actorId);
    if (!isPlainRecord(input)) {
      throw new BadRequestException('Warranty registration payload must be an object');
    }

    const serialNumber = requireIdentifierString(
      input.serialNumber,
      'serialNumber',
      2,
      80,
    );
    if (
      typeof input.assetCategory !== 'string' ||
      !VALID_CATEGORIES.has(input.assetCategory)
    ) {
      throw new BadRequestException('assetCategory is invalid');
    }
    const assetCategory = input.assetCategory;

    let earSide: HearingAidEarSide | null = null;
    if (assetCategory === 'HEARING_AID') {
      if (
        typeof input.earSide !== 'string' ||
        !VALID_EAR_SIDES.has(input.earSide)
      ) {
        throw new BadRequestException(
          'HEARING_AID warranty registration requires earSide (LEFT, RIGHT, or BILATERAL)',
        );
      }
      earSide = input.earSide;
    } else if (input.earSide !== undefined && input.earSide !== null) {
      throw new BadRequestException('earSide is only valid for HEARING_AID assets');
    }

    const modelName = requireCleanString(input.modelName, 'modelName', 2, 160);
    const customerName = requireCleanString(
      input.customerName,
      'customerName',
      2,
      160,
    );
    const deliveryNoteId = requireIdentifierString(
      input.deliveryNoteId,
      'deliveryNoteId',
      1,
      120,
    );
    if (input.customerSignedConfirmed !== true) {
      throw new BadRequestException(
        'Cannot issue warranty certificate without customerSignedConfirmed=true on the Delivery Note',
      );
    }

    const commissionDate = parseIsoTimestamp(
      input.commissionDateIso,
      'commissionDateIso',
    );
    const warrantyMonths =
      input.warrantyMonths === undefined
        ? DEFAULT_WARRANTY_MONTHS
        : input.warrantyMonths;
    if (
      typeof warrantyMonths !== 'number' ||
      !Number.isInteger(warrantyMonths) ||
      warrantyMonths < MIN_WARRANTY_MONTHS ||
      warrantyMonths > MAX_WARRANTY_MONTHS
    ) {
      throw new BadRequestException(
        `warrantyMonths must be an integer between ${MIN_WARRANTY_MONTHS} and ${MAX_WARRANTY_MONTHS}`,
      );
    }

    const customerId = optionalIdentifierString(input.customerId, 'customerId', 120);
    const importOrderId = optionalIdentifierString(
      input.importOrderId,
      'importOrderId',
      120,
    );
    const inputQuoteId = optionalIdentifierString(input.quoteId, 'quoteId', 120);
    const inputGoodsReceiptId = optionalIdentifierString(
      input.goodsReceiptId,
      'goodsReceiptId',
      120,
    );
    const inputInvoiceId = optionalIdentifierString(input.invoiceId, 'invoiceId', 120);

    const warrantyExpiresAt = addUtcMonthsClamped(commissionDate, warrantyMonths);
    const aftercareSchedule = buildAftercareSchedule(
      assetCategory,
      commissionDate,
      warrantyMonths,
      warrantyExpiresAt,
    );

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const store = parseStore(business.metaData);
      if (store.warranties.length >= MAX_WARRANTIES) {
        throw new BadRequestException(
          `Maximum stored serialized warranties (${MAX_WARRANTIES}) reached`,
        );
      }

      const normalizedSerial = normalizeIdentifierKey(serialNumber);
      if (
        store.warranties.some(
          (w) => normalizeIdentifierKey(w.serialNumber) === normalizedSerial,
        )
      ) {
        throw new ConflictException(
          `Serial number "${serialNumber}" is already registered`,
        );
      }

      let resolvedQuoteId = inputQuoteId;
      let resolvedGoodsReceiptId = inputGoodsReceiptId;
      let resolvedInvoiceId = inputInvoiceId;

      if (importOrderId) {
        const linked = store.importOrders.find((o) => o.id === importOrderId);
        if (!linked) {
          throw new NotFoundException(
            `Linked import order "${importOrderId}" not found`,
          );
        }
        if (linked.stage !== 'DELIVERED_SIGNED') {
          throw new BadRequestException(
            `Linked import order "${importOrderId}" must reach DELIVERED_SIGNED before warranty issuance (current stage: ${linked.stage})`,
          );
        }
        // Strict chain-of-custody verification against the linked import order
        if (linked.deliveryNoteId !== deliveryNoteId) {
          throw new BadRequestException(
            `deliveryNoteId "${deliveryNoteId}" does not match linked import order deliveryNoteId "${linked.deliveryNoteId}"`,
          );
        }
        if (inputQuoteId !== null && inputQuoteId !== linked.quoteId) {
          throw new BadRequestException(
            `quoteId "${inputQuoteId}" conflicts with linked import order quoteId "${linked.quoteId}"`,
          );
        }
        if (
          inputGoodsReceiptId !== null &&
          inputGoodsReceiptId !== linked.goodsReceiptId
        ) {
          throw new BadRequestException(
            `goodsReceiptId "${inputGoodsReceiptId}" conflicts with linked import order goodsReceiptId`,
          );
        }
        if (inputInvoiceId !== null && inputInvoiceId !== linked.invoiceId) {
          throw new BadRequestException(
            `invoiceId "${inputInvoiceId}" conflicts with linked import order invoiceId`,
          );
        }
        resolvedQuoteId = linked.quoteId;
        resolvedGoodsReceiptId = linked.goodsReceiptId;
        resolvedInvoiceId = linked.invoiceId;
      }

      const existingCertNumbers = new Set(
        store.warranties.map((w) => w.certificateNumber),
      );
      const certificateNumber = mintUniqueCertificateNumber(
        businessId,
        serialNumber,
        commissionDate,
        existingCertNumbers,
      );

      const nowIso = new Date().toISOString();
      const record: SerializedWarrantyRecord = {
        id: `wty_${randomUUID()}`,
        businessId,
        certificateNumber,
        serialNumber,
        assetCategory,
        earSide,
        modelName,
        customerName,
        customerId,
        importOrderId,
        quoteId: resolvedQuoteId,
        goodsReceiptId: resolvedGoodsReceiptId,
        invoiceId: resolvedInvoiceId,
        deliveryNoteId,
        customerSignedConfirmed: true,
        commissionDate: commissionDate.toISOString(),
        warrantyMonths,
        warrantyExpiresAt: warrantyExpiresAt.toISOString(),
        status: 'ACTIVE',
        voidReason: null,
        voidedAt: null,
        voidedBy: null,
        claims: [],
        aftercareSchedule,
        createdAt: nowIso,
        createdBy: cleanActor,
        updatedAt: nowIso,
      };

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            serialWarrantyStore: {
              ...store,
              warranties: [...store.warranties, record],
            },
          } as never,
        },
      });

      return record;
    });
  }

  async fileWarrantyClaim(
    businessId: string,
    actorId: string,
    warrantyId: string,
    input: FileWarrantyClaimInput,
    nowMs?: number,
  ): Promise<SerializedWarrantyRecord> {
    const cleanActor = assertWarrantyActorId(actorId);
    const resolvedNow = resolveWarrantyNowMs(nowMs);
    if (!isPlainRecord(input)) {
      throw new BadRequestException('Warranty claim payload must be an object');
    }
    const issueDescription = requireCleanString(
      input.issueDescription,
      'issueDescription',
      5,
      2000,
    );

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const store = parseStore(business.metaData);
      const idx = store.warranties.findIndex((w) => w.id === warrantyId);
      if (idx === -1) {
        throw new NotFoundException(`Warranty "${warrantyId}" not found`);
      }
      const current = store.warranties[idx];
      if (current.status === 'VOIDED') {
        throw new ConflictException(
          'Cannot file warranty claim against a VOIDED warranty',
        );
      }
      if (current.claims.length >= MAX_CLAIMS_PER_WARRANTY) {
        throw new BadRequestException(
          `Maximum claims per warranty (${MAX_CLAIMS_PER_WARRANTY}) reached`,
        );
      }

      const commissionedMs = Date.parse(current.commissionDate);
      if (resolvedNow < commissionedMs) {
        throw new BadRequestException(
          'Cannot file a warranty claim prior to the unit commissionDate',
        );
      }

      const expiresMs = Date.parse(current.warrantyExpiresAt);
      if (resolvedNow > expiresMs) {
        throw new BadRequestException(
          `Warranty ${current.certificateNumber} expired on ${current.warrantyExpiresAt}`,
        );
      }

      const nowIso = new Date(resolvedNow).toISOString();
      const updated: SerializedWarrantyRecord = {
        ...current,
        status: 'CLAIM_OPEN',
        claims: [
          ...current.claims,
          {
            claimId: `clm_${randomUUID()}`,
            issueDescription,
            filedAt: nowIso,
            filedBy: cleanActor,
          },
        ],
        updatedAt: nowIso,
      };

      const nextWarranties = [...store.warranties];
      nextWarranties[idx] = updated;
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            serialWarrantyStore: {
              ...store,
              warranties: nextWarranties,
            },
          } as never,
        },
      });

      return updated;
    });
  }

  async completeAftercareCheckup(
    businessId: string,
    actorId: string,
    warrantyId: string,
    checkupId: string,
    notes: string,
  ): Promise<SerializedWarrantyRecord> {
    const cleanActor = assertWarrantyActorId(actorId);
    const cleanNotes = requireCleanString(notes, 'notes', 2, 1000);

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const store = parseStore(business.metaData);
      const wIdx = store.warranties.findIndex((w) => w.id === warrantyId);
      if (wIdx === -1) {
        throw new NotFoundException(`Warranty "${warrantyId}" not found`);
      }
      const current = store.warranties[wIdx];
      if (current.status === 'VOIDED') {
        throw new ConflictException(
          'Cannot complete aftercare checkup on a VOIDED warranty',
        );
      }

      const cIdx = current.aftercareSchedule.findIndex(
        (c) => c.checkupId === checkupId,
      );
      if (cIdx === -1) {
        throw new NotFoundException(
          `Aftercare checkup "${checkupId}" not found on warranty "${warrantyId}"`,
        );
      }
      if (current.aftercareSchedule[cIdx].status === 'COMPLETED') {
        throw new ConflictException(
          `Aftercare checkup "${checkupId}" is already COMPLETED`,
        );
      }

      const nowIso = new Date().toISOString();
      const nextSchedule = [...current.aftercareSchedule];
      nextSchedule[cIdx] = {
        ...nextSchedule[cIdx],
        status: 'COMPLETED',
        completedAt: nowIso,
        completedBy: cleanActor,
        notes: cleanNotes,
      };

      const updated: SerializedWarrantyRecord = {
        ...current,
        aftercareSchedule: nextSchedule,
        updatedAt: nowIso,
      };

      const nextWarranties = [...store.warranties];
      nextWarranties[wIdx] = updated;
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            serialWarrantyStore: {
              ...store,
              warranties: nextWarranties,
            },
          } as never,
        },
      });

      return updated;
    });
  }

  async voidWarranty(
    businessId: string,
    actorId: string,
    warrantyId: string,
    reason: string,
  ): Promise<SerializedWarrantyRecord> {
    const cleanActor = assertWarrantyActorId(actorId);
    const cleanReason = requireCleanString(reason, 'reason', 5, 500);

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const store = parseStore(business.metaData);
      const idx = store.warranties.findIndex((w) => w.id === warrantyId);
      if (idx === -1) {
        throw new NotFoundException(`Warranty "${warrantyId}" not found`);
      }
      const current = store.warranties[idx];
      if (current.status === 'VOIDED') {
        throw new ConflictException(`Warranty "${warrantyId}" is already VOIDED`);
      }

      const nowIso = new Date().toISOString();
      const updated: SerializedWarrantyRecord = {
        ...current,
        status: 'VOIDED',
        voidReason: cleanReason,
        voidedAt: nowIso,
        voidedBy: cleanActor,
        updatedAt: nowIso,
      };

      const nextWarranties = [...store.warranties];
      nextWarranties[idx] = updated;
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            serialWarrantyStore: {
              ...store,
              warranties: nextWarranties,
            },
          } as never,
        },
      });

      return updated;
    });
  }

  async getAftercareDueQueue(
    businessId: string,
    horizonDays = 30,
    nowMs?: number,
  ): Promise<AftercareDueQueueReport> {
    const resolvedNow = resolveWarrantyNowMs(nowMs);
    if (
      typeof horizonDays !== 'number' ||
      !Number.isInteger(horizonDays) ||
      horizonDays < 0 ||
      horizonDays > 365
    ) {
      throw new BadRequestException(
        'horizonDays must be an integer between 0 and 365',
      );
    }

    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business "${businessId}" not found`);
    }
    const store = parseStore(business.metaData);
    const horizonEndMs = resolvedNow + horizonDays * DAY_MS;

    const items: Array<{ dueMs: number; item: AftercareDueQueueItem }> = [];
    for (const w of store.warranties) {
      if (w.status === 'VOIDED') continue;
      for (const chk of w.aftercareSchedule) {
        if (chk.status !== 'SCHEDULED') continue;
        const dueMs = Date.parse(chk.dueAt);
        if (dueMs > horizonEndMs) continue;
        const deltaDays = Math.floor((dueMs - resolvedNow) / DAY_MS);
        items.push({
          dueMs,
          item: {
            warrantyId: w.id,
            certificateNumber: w.certificateNumber,
            serialNumber: w.serialNumber,
            assetCategory: w.assetCategory,
            customerName: w.customerName,
            checkupId: chk.checkupId,
            label: chk.label,
            dueAt: chk.dueAt,
            daysDelta: deltaDays,
            urgency: dueMs < resolvedNow ? 'OVERDUE' : 'DUE_SOON',
          },
        });
      }
    }

    items.sort((a, b) => {
      if (a.item.urgency !== b.item.urgency) {
        return a.item.urgency === 'OVERDUE' ? -1 : 1;
      }
      if (a.dueMs !== b.dueMs) return a.dueMs - b.dueMs;
      const wCmp = compareAscii(a.item.warrantyId, b.item.warrantyId);
      if (wCmp !== 0) return wCmp;
      return compareAscii(a.item.checkupId, b.item.checkupId);
    });

    const sortedItems = items.map((x) => x.item);
    const overdueCount = sortedItems.filter((i) => i.urgency === 'OVERDUE').length;
    const dueSoonCount = sortedItems.length - overdueCount;

    return {
      businessId,
      evaluatedAt: new Date(resolvedNow).toISOString(),
      horizonDays,
      summary: {
        overdueCount,
        dueSoonCount,
        totalDue: sortedItems.length,
      },
      items: sortedItems,
    };
  }
}
