import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Inject,
  NotFoundException,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  BookingFollowupActionDto,
  RemindContactActionDto,
  SendReceiptActionDto,
} from './dto/actions.dto';

interface AuthenticatedActionRequest {
  businessId?: string;
  user?: { businessId?: string };
}

@Controller('actions')
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
export class ActionsController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private resolveTenantId(bodyBusinessId: string | undefined, req?: AuthenticatedActionRequest): string {
    const reqBusinessId = req?.businessId ?? req?.user?.businessId;
    if (reqBusinessId && bodyBusinessId && reqBusinessId !== bodyBusinessId) {
      throw new ForbiddenException('Cross-tenant businessId mismatch');
    }
    const effective = reqBusinessId ?? bodyBusinessId;
    if (!effective || !effective.trim()) {
      throw new BadRequestException('businessId required');
    }
    return effective;
  }

  @Post('send-receipt')
  @RequireModuleScope('revenue', 'write')
  async sendReceipt(
    @Body() body: SendReceiptActionDto,
    @Req() req?: AuthenticatedActionRequest,
  ) {
    if (!body?.invoiceId) {
      throw new NotFoundException('invoiceId required');
    }
    const tenantId = this.resolveTenantId(body.businessId, req);
    const invoice = await this.prisma.client.invoice.findFirst({
      where: { id: body.invoiceId, businessId: tenantId },
      include: { contact: true, items: true },
    });
    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }
    if (invoice.businessId && invoice.businessId !== tenantId) {
      throw new ForbiddenException('Invoice does not belong to this business');
    }
    const contactEmail = body.contactEmail ?? invoice.contact?.email;
    return {
      status: 'PREVIEW_ONLY' as const,
      executed: false,
      message: `Receipt prepared for invoice ${invoice.invoiceNumber ?? invoice.id}`,
      contactEmail: contactEmail ?? null,
      total: Number(invoice.total),
      currency: invoice.currency,
    };
  }

  @Post('remind-contact')
  @RequireModuleScope('crm', 'write')
  async remindContact(
    @Body() body: RemindContactActionDto,
    @Req() req?: AuthenticatedActionRequest,
  ) {
    if (!body?.contactId) {
      throw new NotFoundException('contactId required');
    }
    const tenantId = this.resolveTenantId(body.businessId, req);
    const contact = await this.prisma.client.contact.findFirst({
      where: { id: body.contactId, businessId: tenantId },
    });
    if (!contact) {
      throw new NotFoundException('Contact not found');
    }
    if (contact.businessId && contact.businessId !== tenantId) {
      throw new ForbiddenException('Contact does not belong to this business');
    }
    return {
      status: 'PREVIEW_ONLY' as const,
      executed: false,
      message: `Reminder preview prepared for ${contact.email ?? contact.id}`,
      preview: body.message ?? 'Please complete your payment/booking.',
    };
  }

  @Post('booking-followup')
  @RequireModuleScope('crm', 'write')
  async bookingFollowup(
    @Body() body: BookingFollowupActionDto,
    @Req() req?: AuthenticatedActionRequest,
  ) {
    if (!body?.bookingId) {
      throw new NotFoundException('bookingId required');
    }
    const tenantId = this.resolveTenantId(body.businessId, req);
    const booking = await this.prisma.client.booking.findFirst({
      where: { id: body.bookingId, businessId: tenantId },
      include: { contact: true, service: true },
    });
    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.businessId && booking.businessId !== tenantId) {
      throw new ForbiddenException('Booking does not belong to this business');
    }
    return {
      status: 'PREVIEW_ONLY' as const,
      executed: false,
      message: `Follow-up prepared for booking ${booking.id}`,
      statusDetail: booking.status,
      startTime: booking.startTime,
      endTime: booking.endTime,
      contactEmail: booking.contact?.email ?? null,
      service: booking.service?.name ?? null,
    };
  }
}
