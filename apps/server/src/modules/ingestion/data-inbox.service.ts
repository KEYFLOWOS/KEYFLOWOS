import { Injectable, Inject, NotFoundException, BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  buildIosShortcutRecipe,
  buildMobileShareExternalId,
  MOBILE_SHARE_MAX_TEXT_LENGTH,
  normalizeClientCaptureId,
  parseBankTransferSlip,
  parseVCard,
  validateMobileShareBatch,
  type IosShortcutRecipe,
  type MobileShareFileInput,
  type ValidatedMobileShareFile,
  buildAllTenantEmailDropAddresses,
  EMAIL_DROP_DEFAULT_DOMAIN,
  type TenantEmailDropAddress,
} from '@keyflow/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { IngestionOrchestrator } from './ingestion-orchestrator.service';
import { ListIngestionItemsQuery } from './dto/ingestion-item.dto';

export interface IngestionItemListResult {
  items: Array<Record<string, unknown>>;
  nextCursor: string | null;
  hasMore: boolean;
}

export interface MobileShareRequestInput {
  title?: string;
  text?: string;
  url?: string;
  clientCaptureId?: string;
  idempotencyKey?: string;
  sourceApp?: string;
  actorUserId?: string;
  actorEmail?: string;
  actorName?: string;
  files?: Array<{
    originalname: string;
    mimetype?: string;
    buffer: Buffer;
  }>;
}

export interface MobileShareIntakeResult {
  item: Record<string, unknown>;
  deduplicated: boolean;
  externalId: string;
  batchSha256Hex: string;
  filesAccepted: readonly ValidatedMobileShareFile[];
  parsedSlip: ReturnType<typeof parseBankTransferSlip> | null;
  parsedVCardCount: number;
}

export interface TenantEmailDropConfigResult {
  configured: boolean;
  domain: string;
  addresses: readonly TenantEmailDropAddress[];
  forwardingGuide: readonly string[];
}

@Injectable()
export class DataInboxService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(IngestionOrchestrator) private readonly orchestrator: IngestionOrchestrator,
  ) {}

  async listItems(businessId: string, query: ListIngestionItemsQuery): Promise<IngestionItemListResult> {
    const {
      status,
      sourceType,
      intentType,
      search,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      cursor,
      limit = 25,
    } = query;

    const take = Math.min(Math.max(Number(limit) || 25, 1), 100);
    const orderBy: Prisma.IngestionItemOrderByWithRelationInput[] = [
      {
        [sortBy === 'confidence' ? 'confidence' : sortBy === 'updatedAt' ? 'updatedAt' : 'createdAt']:
          sortOrder,
      },
      { id: sortOrder },
    ];

    const where: Prisma.IngestionItemWhereInput = { businessId };
    if (status) where.status = status;
    if (sourceType) where.sourceType = sourceType;
    if (intentType) where.intentType = { contains: intentType, mode: 'insensitive' };

    if (search && search.trim()) {
      const term = search.trim();
      where.OR = [
        { subject: { contains: term, mode: 'insensitive' } },
        { body: { contains: term, mode: 'insensitive' } },
        { summary: { contains: term, mode: 'insensitive' } },
        { fromName: { contains: term, mode: 'insensitive' } },
        { fromEmail: { contains: term, mode: 'insensitive' } },
        { fromPhone: { contains: term, mode: 'insensitive' } },
        { intentType: { contains: term, mode: 'insensitive' } },
      ];
    }

    const items = await this.prisma.client.ingestionItem.findMany({
      where,
      orderBy,
      take: take + 1,
      cursor: cursor ? { id: cursor } : undefined,
      skip: cursor ? 1 : 0,
    });

    const hasMore = items.length > take;
    const sliced = hasMore ? items.slice(0, take) : items;
    const nextCursor = hasMore ? sliced[sliced.length - 1]?.id ?? null : null;

    return {
      items: sliced.map((item) => this.serializeItem(item)),
      nextCursor,
      hasMore,
    };
  }

  async getItem(businessId: string, itemId: string) {
    const item = await this.prisma.client.ingestionItem.findFirst({
      where: { id: itemId, businessId },
    });
    if (!item) throw new NotFoundException('Ingestion item not found');
    return this.serializeItem(item);
  }

  async approveItem(businessId: string, itemId: string, userId: string) {
    await this.guardOwnership(businessId, itemId);
    return this.orchestrator.execute(itemId, userId || 'user', businessId);
  }

  async rejectItem(businessId: string, itemId: string, reason?: string) {
    await this.guardOwnership(businessId, itemId);
    return this.orchestrator.reject(itemId, 'user', reason, businessId);
  }

  async correctItem(
    businessId: string,
    itemId: string,
    correctedActions: unknown[],
    note?: string,
  ) {
    await this.guardOwnership(businessId, itemId);
    if (!Array.isArray(correctedActions) || correctedActions.length === 0) {
      throw new BadRequestException('correctedActions must be a non-empty array');
    }
    return this.orchestrator.correct(itemId, correctedActions as Record<string, unknown>[], note, businessId);
  }

  /**
   * UH-04 (Component C5) — Authenticated mobile share & iOS Shortcut intake.
   *
   * Enforces fail-closed magic-byte sniffing, MIME consistency, size/count bounds,
   * deterministic slip/vCard parsing, and exact idempotency across offline retries.
   */
  async ingestMobileShare(
    businessId: string,
    input: MobileShareRequestInput,
  ): Promise<MobileShareIntakeResult> {
    const title = (input.title ?? '').trim().slice(0, 1000);
    const text = (input.text ?? '').trim().slice(0, MOBILE_SHARE_MAX_TEXT_LENGTH);
    const url = (input.url ?? '').trim().slice(0, 4096);
    const sourceApp = (input.sourceApp ?? 'pwa_share_target').trim().slice(0, 64) || 'pwa_share_target';
    const captureId = normalizeClientCaptureId(input.idempotencyKey ?? input.clientCaptureId);

    const fileInputs: MobileShareFileInput[] = (input.files ?? []).map((f) => ({
      name: f.originalname || 'shared-file',
      mimeType: f.mimetype,
      bytes: new Uint8Array(f.buffer.buffer, f.buffer.byteOffset, f.buffer.byteLength),
    }));

    const batch = validateMobileShareBatch({
      title,
      text,
      url,
      sourceApp,
      clientCaptureId: captureId,
      files: fileInputs,
    });

    if (!batch.ok) {
      throw new BadRequestException({
        code: batch.reasonCode ?? 'UNSUPPORTED_FORMAT',
        message: batch.message ?? 'Mobile share payload rejected by security policy',
        rejected: batch.rejected,
      });
    }

    const externalId = buildMobileShareExternalId({
      clientCaptureId: captureId,
      batchSha256Hex: batch.batchSha256Hex,
    });

    const combinedText = [title, text, url].filter(Boolean).join('\n');
    const parsedSlip = combinedText ? parseBankTransferSlip(combinedText) : null;

    let parsedVCardCount = 0;
    const rawFiles = input.files ?? [];
    for (let i = 0; i < batch.files.length; i += 1) {
      if (batch.files[i].category === 'vcard' && rawFiles[i]) {
        const vcfText = rawFiles[i].buffer.toString('utf8');
        parsedVCardCount += parseVCard(vcfText).length;
      }
    }

    const existing = await this.prisma.client.ingestionItem.findUnique({
      where: {
        businessId_sourceType_externalId: {
          businessId,
          sourceType: 'manual',
          externalId,
        },
      },
    });

    if (existing) {
      return {
        item: this.serializeItem(existing as Record<string, unknown>),
        deduplicated: true,
        externalId,
        batchSha256Hex: batch.batchSha256Hex,
        filesAccepted: batch.files,
        parsedSlip,
        parsedVCardCount,
      };
    }

    const received = await this.orchestrator.receive(
      {
        sourceType: 'manual',
        sourceConnectorType: 'mobile_share',
        externalId,
        receivedAt: new Date(),
        from: {
          id: input.actorUserId ?? 'mobile_owner',
          name: input.actorName ?? 'Workspace Member',
          email: input.actorEmail,
        },
        subject:
          title ||
          (batch.files.length > 0
            ? `Mobile share: ${batch.files[0].sanitizedFilename}${batch.files.length > 1 ? ` (+${batch.files.length - 1})` : ''}`
            : 'Mobile share capture'),
        body: combinedText || undefined,
        attachments: batch.files.map((file) => ({
          externalId: file.sha256Hex,
          name: file.sanitizedFilename,
          mimeType: file.detectedMime,
          sizeBytes: file.sizeBytes,
        })),
        rawPayload: {
          sourceApp,
          clientCaptureId: captureId,
          batchSha256Hex: batch.batchSha256Hex,
          url: url || null,
          parsedSlip,
          parsedVCardCount,
          files: batch.files.map((f) => ({
            name: f.sanitizedFilename,
            claimedMime: f.claimedMime,
            detectedMime: f.detectedMime,
            category: f.category,
            sizeBytes: f.sizeBytes,
            sha256Hex: f.sha256Hex,
          })),
        },
      },
      businessId,
    );

    return {
      item: this.serializeItem(received as Record<string, unknown>),
      deduplicated: false,
      externalId,
      batchSha256Hex: batch.batchSha256Hex,
      filesAccepted: batch.files,
      parsedSlip,
      parsedVCardCount,
    };
  }

  getIosShortcutRecipe(businessId: string, apiBaseUrl: string): IosShortcutRecipe {
    return buildIosShortcutRecipe({ apiBaseUrl, businessId });
  }

  /**
   * UH-05 — Returns cryptographically signed HMAC tenant drop addresses for
   * general inbox, receipts, and bank statements. Fails closed (`configured: false`,
   * empty addresses) when `EMAIL_DROP_HMAC_SECRET` / `INBOUND_WEBHOOK_SECRET` is unset.
   */
  getEmailDropAddresses(businessId: string): TenantEmailDropConfigResult {
    const secret = (process.env.EMAIL_DROP_HMAC_SECRET || process.env.INBOUND_WEBHOOK_SECRET || '').trim();
    const domain = (process.env.EMAIL_DROP_DOMAIN || EMAIL_DROP_DEFAULT_DOMAIN).trim().toLowerCase();
    const forwardingGuide = [
      'In Gmail or Outlook, create a filter matching bank alerts (e.g. Republic Bank, First Citizens, Scotiabank, RBC, Stripe, Wise) and auto-forward to your Statements drop address.',
      'Forward supplier PDFs and purchase receipts to your Receipts drop address for magic-byte verified Data Inbox staging.',
      'Every drop address is cryptographically bound to this workspace with a 96-bit HMAC signature; emails that fail DKIM/SPF checks are automatically quarantined for manual review.',
    ];

    if (!secret) {
      return {
        configured: false,
        domain,
        addresses: [],
        forwardingGuide,
      };
    }

    return {
      configured: true,
      domain,
      addresses: buildAllTenantEmailDropAddresses({ businessId, secret, domain }),
      forwardingGuide,
    };
  }

  private async guardOwnership(businessId: string, itemId: string) {
    const item = await this.prisma.client.ingestionItem.findFirst({
      where: { id: itemId, businessId },
      select: { id: true },
    });
    if (!item) throw new NotFoundException('Ingestion item not found');
  }

  private serializeItem(item: Record<string, unknown>) {
    return {
      ...item,
      attachments: item.attachments ?? [],
      extractedData: item.extractedData ?? {},
      proposedActions: item.proposedActions ?? [],
      userFeedback: item.userFeedback ?? null,
      executedResults: item.executedResults ?? null,
    };
  }
}
