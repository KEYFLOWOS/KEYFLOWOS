import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { GdprPurgeService } from './gdpr-purge.service';

export type GdprPurgeResult = Awaited<ReturnType<GdprPurgeService['purgeBusiness']>>;

/**
 * RR-ERASE-BUSINESS-TWO-STEP (REC-TWO-KEY, owner ruling D-336 / OQ-30 Option B):
 * Whole-business GDPR Article 17 erasure requires two deliberate SUPER_ADMIN acts
 * separated by a 24-hour cooling-off period, with typed slug confirmation and
 * durable audit records stored in AuthAuditLog (no Business FK, so the records
 * survive the erasure of every business row).
 */
export const GDPR_ERASE_EVENTS = {
  requested: 'gdpr_erase_requested',
  confirmed: 'gdpr_erase_confirmed',
  cancelled: 'gdpr_erase_cancelled',
} as const;

export const GDPR_ERASE_COOLING_OFF_MS = 24 * 60 * 60 * 1000;
export const GDPR_ERASE_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;

export interface ErasureActor {
  userId: string;
  email?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}

export interface ErasureRequestResponse {
  status: 'pending_confirmation';
  requestId: string;
  businessId: string;
  businessSlug: string;
  requestedAt: string;
  eligibleAt: string;
  expiresAt: string;
  coolingOffHours: number;
}

export interface ErasureConfirmResponse {
  status: 'erased';
  requestId: string;
  businessId: string;
  confirmedAt: string;
  purge: GdprPurgeResult;
}

export interface ErasureCancelResponse {
  status: 'cancelled';
  requestId: string;
  businessId: string;
  cancelledAt: string;
}

export type ErasureWindowVerdict =
  | { ok: true }
  | { ok: false; code: 'cooling_off' | 'expired'; message: string };

/**
 * Pure window check for confirming a pending GDPR erasure request.
 * Separated so unit/integration negative controls can prove the cooling-off
 * enforcement directly.
 */
export function evaluateErasureConfirmWindow(input: {
  eligibleAtMs: number;
  expiresAtMs: number;
  nowMs: number;
  enforceCoolingOff?: boolean;
}): ErasureWindowVerdict {
  const enforceCoolingOff = input.enforceCoolingOff ?? true;
  if (enforceCoolingOff && input.nowMs < input.eligibleAtMs) {
    return {
      ok: false,
      code: 'cooling_off',
      message: `GDPR erasure request is within the cooling-off period until ${new Date(input.eligibleAtMs).toISOString()}`,
    };
  }
  if (input.nowMs > input.expiresAtMs) {
    return {
      ok: false,
      code: 'expired',
      message: `GDPR erasure request expired at ${new Date(input.expiresAtMs).toISOString()}`,
    };
  }
  return { ok: true };
}

function asMeta(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

@Injectable()
export class GdprErasureRequestService {
  private readonly logger = new Logger(GdprErasureRequestService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(GdprPurgeService) private readonly gdprPurge: GdprPurgeService,
  ) {}

  private async findBusinessRaw(
    businessId: string,
  ): Promise<{ id: string; name: string; slug: string | null } | null> {
    const rows = await this.prisma.client.$queryRawUnsafe<
      Array<{ id: string; name: string; slug: string | null }>
    >(`SELECT id, name, slug FROM businesses WHERE id = $1`, businessId);
    return rows[0] ?? null;
  }

  async requestErasure(
    businessId: string,
    actor: ErasureActor,
    confirmSlug: string | undefined,
    reason?: string,
    options?: { now?: Date; coolingOffMs?: number; expiryMs?: number },
  ): Promise<ErasureRequestResponse> {
    if (!businessId) {
      throw new BadRequestException('Business ID is required');
    }
    const business = await this.findBusinessRaw(businessId);
    if (!business) {
      throw new NotFoundException(`Business ${businessId} not found`);
    }

    const expectedSlug = (business.slug ?? '').trim();
    const providedSlug = typeof confirmSlug === 'string' ? confirmSlug.trim() : '';
    if (!expectedSlug || providedSlug !== expectedSlug) {
      throw new BadRequestException(
        'Confirmation slug is required and must match the business slug exactly',
      );
    }

    const now = options?.now ?? new Date();
    const coolingOffMs = options?.coolingOffMs ?? GDPR_ERASE_COOLING_OFF_MS;
    const expiryMs = options?.expiryMs ?? GDPR_ERASE_EXPIRY_MS;
    const requestId = randomUUID();
    const requestedAt = now.toISOString();
    const eligibleAt = new Date(now.getTime() + coolingOffMs).toISOString();
    const expiresAt = new Date(now.getTime() + expiryMs).toISOString();

    await this.prisma.client.authAuditLog.create({
      data: {
        event: GDPR_ERASE_EVENTS.requested,
        outcome: 'success',
        userId: actor.userId,
        email: actor.email ?? null,
        ip: actor.ip ?? null,
        userAgent: actor.userAgent ?? null,
        reason: reason?.trim() || 'GDPR Article 17 business erasure requested',
        createdAt: now,
        metadata: {
          requestId,
          businessId: business.id,
          businessSlug: expectedSlug,
          businessName: business.name,
          requestedAt,
          eligibleAt,
          expiresAt,
          coolingOffMs,
          expiryMs,
        },
      },
    });

    this.logger.warn(
      `[GdprErasureRequest] Requested erasure requestId=${requestId} businessId=${business.id} by userId=${actor.userId} eligibleAt=${eligibleAt}`,
    );

    return {
      status: 'pending_confirmation',
      requestId,
      businessId: business.id,
      businessSlug: expectedSlug,
      requestedAt,
      eligibleAt,
      expiresAt,
      coolingOffHours: Math.round(coolingOffMs / (60 * 60 * 1000)),
    };
  }

  async confirmErasure(
    businessId: string,
    requestId: string,
    actor: ErasureActor,
    confirmSlug: string | undefined,
    options?: { now?: Date; enforceCoolingOff?: boolean },
  ): Promise<ErasureConfirmResponse> {
    if (!businessId || !requestId) {
      throw new BadRequestException('Business ID and request ID are required');
    }

    const { requestRow, cancelledRow, confirmedRow } = await this.loadRequestLifecycle(
      businessId,
      requestId,
    );
    if (!requestRow) {
      throw new NotFoundException(`GDPR erasure request ${requestId} not found for business ${businessId}`);
    }
    if (cancelledRow) {
      throw new ConflictException(`GDPR erasure request ${requestId} has been cancelled`);
    }
    if (confirmedRow) {
      throw new ConflictException(`GDPR erasure request ${requestId} has already been confirmed`);
    }

    const meta = asMeta(requestRow.metadata);
    const business = await this.findBusinessRaw(businessId);
    if (!business) {
      throw new NotFoundException(`Business ${businessId} not found`);
    }

    const expectedSlug = (business.slug ?? '').trim();
    const providedSlug = typeof confirmSlug === 'string' ? confirmSlug.trim() : '';
    if (!expectedSlug || providedSlug !== expectedSlug) {
      throw new BadRequestException(
        'Confirmation slug is required and must match the business slug exactly',
      );
    }

    const now = options?.now ?? new Date();
    const coolingOffMs =
      typeof meta.coolingOffMs === 'number' && Number.isFinite(meta.coolingOffMs)
        ? meta.coolingOffMs
        : GDPR_ERASE_COOLING_OFF_MS;
    const expiryMs =
      typeof meta.expiryMs === 'number' && Number.isFinite(meta.expiryMs)
        ? meta.expiryMs
        : GDPR_ERASE_EXPIRY_MS;

    const requestedAtMs = requestRow.createdAt.getTime();
    const eligibleAtMs = requestedAtMs + coolingOffMs;
    const expiresAtMs = requestedAtMs + expiryMs;

    const windowVerdict = evaluateErasureConfirmWindow({
      eligibleAtMs,
      expiresAtMs,
      nowMs: now.getTime(),
      enforceCoolingOff: options?.enforceCoolingOff ?? true,
    });
    if (!windowVerdict.ok) {
      throw new ConflictException(windowVerdict.message);
    }

    const purge = await this.gdprPurge.purgeBusiness(businessId);
    const confirmedAt = now.toISOString();

    await this.prisma.client.authAuditLog.create({
      data: {
        event: GDPR_ERASE_EVENTS.confirmed,
        outcome: 'success',
        userId: actor.userId,
        email: actor.email ?? null,
        ip: actor.ip ?? null,
        userAgent: actor.userAgent ?? null,
        reason: 'GDPR Article 17 business erasure confirmed and executed',
        createdAt: now,
        metadata: {
          requestId,
          businessId,
          businessSlug: expectedSlug,
          businessName: business.name,
          requestedByUserId: requestRow.userId,
          requestedAt: requestRow.createdAt.toISOString(),
          confirmedAt,
          rowsBefore: purge.rowsBefore,
          tablesScanned: purge.tablesScanned,
        },
      },
    });

    this.logger.warn(
      `[GdprErasureRequest] Confirmed and erased requestId=${requestId} businessId=${businessId} by userId=${actor.userId}`,
    );

    return {
      status: 'erased',
      requestId,
      businessId,
      confirmedAt,
      purge,
    };
  }

  async cancelErasure(
    businessId: string,
    requestId: string,
    actor: ErasureActor,
    reason?: string,
    options?: { now?: Date },
  ): Promise<ErasureCancelResponse> {
    if (!businessId || !requestId) {
      throw new BadRequestException('Business ID and request ID are required');
    }

    const { requestRow, cancelledRow, confirmedRow } = await this.loadRequestLifecycle(
      businessId,
      requestId,
    );
    if (!requestRow) {
      throw new NotFoundException(`GDPR erasure request ${requestId} not found for business ${businessId}`);
    }
    if (confirmedRow) {
      throw new ConflictException(`GDPR erasure request ${requestId} has already been confirmed`);
    }
    if (cancelledRow) {
      throw new ConflictException(`GDPR erasure request ${requestId} has already been cancelled`);
    }

    const now = options?.now ?? new Date();
    const cancelledAt = now.toISOString();

    await this.prisma.client.authAuditLog.create({
      data: {
        event: GDPR_ERASE_EVENTS.cancelled,
        outcome: 'success',
        userId: actor.userId,
        email: actor.email ?? null,
        ip: actor.ip ?? null,
        userAgent: actor.userAgent ?? null,
        reason: reason?.trim() || 'GDPR Article 17 business erasure request cancelled',
        createdAt: now,
        metadata: {
          requestId,
          businessId,
          cancelledAt,
        },
      },
    });

    return {
      status: 'cancelled',
      requestId,
      businessId,
      cancelledAt,
    };
  }

  private async loadRequestLifecycle(businessId: string, requestId: string) {
    const rows = await this.prisma.client.authAuditLog.findMany({
      where: {
        event: {
          in: [
            GDPR_ERASE_EVENTS.requested,
            GDPR_ERASE_EVENTS.confirmed,
            GDPR_ERASE_EVENTS.cancelled,
          ],
        },
        metadata: { path: ['requestId'], equals: requestId },
      },
      orderBy: { createdAt: 'asc' },
    });

    const matching = rows.filter((row) => asMeta(row.metadata).businessId === businessId);
    const requestRow = matching.find((r) => r.event === GDPR_ERASE_EVENTS.requested) ?? null;
    const confirmedRow = matching.find((r) => r.event === GDPR_ERASE_EVENTS.confirmed) ?? null;
    const cancelledRow = matching.find((r) => r.event === GDPR_ERASE_EVENTS.cancelled) ?? null;
    return { requestRow, confirmedRow, cancelledRow };
  }
}
