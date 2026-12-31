import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  Req,
  UseGuards,
  Inject,
  Optional,
  ParseIntPipe,
  DefaultValuePipe,
  BadRequestException,
} from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { AdminGuard } from '../../core/auth/admin.guard';
import { GdprPurgeService } from './gdpr-purge.service';
import { GdprErasureRequestService } from './gdpr-erasure-request.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  CancelBusinessGdprDeleteDto,
  ConfirmBusinessGdprDeleteDto,
  RequestBusinessGdprDeleteDto,
} from './dto/admin-business.dto';

type AdminReq = {
  user?: { id?: string; email?: string | null };
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
};

@Controller('api/admin/businesses')
@UseGuards(AuthGuard, AdminGuard)
export class AdminBusinessController {
  private readonly erasureRequests: GdprErasureRequestService;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(GdprPurgeService) private readonly gdprPurge: GdprPurgeService,
    @Optional() @Inject(GdprErasureRequestService) erasureRequests?: GdprErasureRequestService,
  ) {
    this.erasureRequests = erasureRequests ?? new GdprErasureRequestService(prisma, gdprPurge);
  }

  @Get()
  async listBusinesses(
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
    @Query('offset', new DefaultValuePipe(0), ParseIntPipe) offset: number,
    @Query('search') search?: string,
  ) {
    const where: Record<string, unknown> = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { owner: { email: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.client.business.findMany({
        where,
        select: {
          id: true,
          name: true,
          slug: true,
          currency: true,
          timezone: true,
          ownerId: true,
          _count: { select: { members: true, contacts: true, invoices: true } },
        },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        take: limit,
        skip: offset,
      }),
      this.prisma.client.business.count({ where }),
    ]);

    const ownerIds = [...new Set(items.map((b) => b.ownerId))];
    const owners = ownerIds.length > 0
      ? await this.prisma.client.user.findMany({
          where: { id: { in: ownerIds } },
          select: { id: true, email: true, name: true },
        })
      : [];
    const ownerMap = new Map(owners.map((o) => [o.id, o]));

    return {
      items: items.map((b) => ({
        id: b.id,
        name: b.name,
        slug: b.slug,
        currency: b.currency,
        timezone: b.timezone,
        owner: ownerMap.get(b.ownerId) ?? { id: b.ownerId, email: '—', name: null },
        memberCount: b._count.members,
        contactCount: b._count.contacts,
        invoiceCount: b._count.invoices,
      })),
      total,
    };
  }

  private actorFrom(req: AdminReq | undefined) {
    const ua = req?.headers?.['user-agent'];
    return {
      userId: req?.user?.id ?? 'unknown',
      email: req?.user?.email ?? null,
      ip: req?.ip ?? null,
      userAgent: Array.isArray(ua) ? ua[0] : (ua ?? null),
    };
  }

  /**
   * GDPR Article 17 erasure — Step 1: Request (RR-ERASE-BUSINESS-TWO-STEP, D-336 / OQ-30 Option B).
   *
   * Records a durable erasure request in AuthAuditLog (no Business FK) and erases NOTHING.
   * Requires the business's exact slug in `body.confirmSlug`. A second SUPER_ADMIN call to
   * `POST :businessId/gdpr-delete/:requestId/confirm` after the 24-hour cooling-off period
   * executes GdprPurgeService.purgeBusiness.
   */
  @Post(':businessId/gdpr-delete')
  async gdprDelete(
    @Param('businessId') businessId: string,
    @Body() body?: RequestBusinessGdprDeleteDto,
    @Req() req?: AdminReq,
  ) {
    if (!businessId) throw new BadRequestException('Business ID is required');
    return this.erasureRequests.requestErasure(
      businessId,
      this.actorFrom(req),
      body?.confirmSlug,
      body?.reason,
    );
  }

  /**
   * GDPR Article 17 erasure — Step 2: Confirm & Execute after 24h cooling-off period.
   */
  @Post(':businessId/gdpr-delete/:requestId/confirm')
  async gdprDeleteConfirm(
    @Param('businessId') businessId: string,
    @Param('requestId') requestId: string,
    @Body() body?: ConfirmBusinessGdprDeleteDto,
    @Req() req?: AdminReq,
  ) {
    if (!businessId || !requestId) {
      throw new BadRequestException('Business ID and request ID are required');
    }
    return this.erasureRequests.confirmErasure(
      businessId,
      requestId,
      this.actorFrom(req),
      body?.confirmSlug,
    );
  }

  /**
   * GDPR Article 17 erasure — Cancel a pending erasure request.
   */
  @Post(':businessId/gdpr-delete/:requestId/cancel')
  async gdprDeleteCancel(
    @Param('businessId') businessId: string,
    @Param('requestId') requestId: string,
    @Body() body?: CancelBusinessGdprDeleteDto,
    @Req() req?: AdminReq,
  ) {
    if (!businessId || !requestId) {
      throw new BadRequestException('Business ID and request ID are required');
    }
    return this.erasureRequests.cancelErasure(
      businessId,
      requestId,
      this.actorFrom(req),
      body?.reason,
    );
  }
}
