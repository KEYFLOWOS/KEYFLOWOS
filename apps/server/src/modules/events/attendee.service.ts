import { Injectable, Inject, NotFoundException, BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CreateAttendeeDto } from './dto/create-attendee.dto';
import { UpdateAttendeeDto } from './dto/update-attendee.dto';
import { CommerceService } from '../commerce/commerce.service';
import { CrmService } from '../crm/crm.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { planLimitDenialException } from '../subscriptions/plan-limit.guard';
import { memberModuleLevel, type ModuleLevelActor } from '../../core/auth/member-module-level';
import { rankOf } from '../../core/authority/module-vocabulary';

type PrismaTx = Parameters<Parameters<PrismaService['client']['$transaction']>[0]>[0];

@Injectable()
export class AttendeeService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CommerceService) private readonly commerce: CommerceService,
    @Inject(CrmService) private readonly crm: CrmService,
    @Inject(SubscriptionsService) private readonly subscriptions: SubscriptionsService,
  ) {}

  /**
   * V1-AR-ACCESS-2 (C-5): a paid ticket issues a SENT invoice, so registering
   * it needs what issuing an invoice needs on the invoice routes: the member's
   * revenue write (ModuleScopeGuard's rule, read by memberModuleLevel) and the
   * plan's invoice limit (PlanLimitGuard's refusal). Both are checked before
   * anything is written.
   */
  private async assertMayIssueTicketInvoice(businessId: string, actor: ModuleLevelActor) {
    const level = await memberModuleLevel(this.prisma, businessId, actor, 'revenue');
    if (rankOf(level) < rankOf('write')) {
      throw new ForbiddenException('Registering a paid ticket issues an invoice, which needs revenue write access');
    }
    const limit = await this.subscriptions.checkLimit(businessId, 'invoices');
    if (!limit.allowed) throw planLimitDenialException('invoices', limit);
  }

  private async assertEventOwnership(businessId: string, eventId: string) {
    const event = await this.prisma.client.event.findFirst({
      where: { id: eventId, businessId },
      select: { id: true, status: true, name: true },
    });
    if (!event) {
      throw new NotFoundException('Event not found');
    }
    return event;
  }

  private splitName(fullName?: string | null): { firstName?: string; lastName?: string } {
    if (!fullName?.trim()) return {};
    const parts = fullName.trim().split(/\s+/);
    const firstName = parts[0];
    const lastName = parts.slice(1).join(' ');
    return { firstName, lastName: lastName || undefined };
  }

  async listAttendees(businessId: string, eventId: string) {
    await this.assertEventOwnership(businessId, eventId);
    return this.prisma.client.eventAttendee.findMany({
      where: { eventId },
      orderBy: { createdAt: 'desc' },
      include: { ticketType: true },
    });
  }

  async createAttendee(businessId: string, eventId: string, dto: CreateAttendeeDto, actor?: ModuleLevelActor) {
    const event = await this.assertEventOwnership(businessId, eventId);
    if (event.status === 'CANCELLED') {
      throw new BadRequestException('Cannot register attendees for a cancelled event');
    }

    const ticketType = dto.ticketTypeId
      ? await this.validateTicketType(eventId, dto.ticketTypeId)
      : null;
    if (ticketType && Number(ticketType.price) > 0) {
      await this.assertMayIssueTicketInvoice(businessId, actor);
    }

    const attendee = await this.prisma.client.$transaction(async (tx) => {
      if (ticketType) {
        await this.claimTicketSlot(tx, ticketType.id);
      }

      return tx.eventAttendee.create({
        data: {
          eventId,
          businessId,
          ticketTypeId: ticketType?.id ?? null,
          email: dto.email,
          name: dto.name ?? null,
          phone: dto.phone ?? null,
          status: dto.status ?? 'REGISTERED',
          paymentId: null,
          checkedInAt: dto.checkedInAt ?? null,
        },
        include: { ticketType: true },
      });
    });

    // Paid tickets mint a SENT invoice and store its id on the attendee so the
    // unified payment gateway can collect later.
    const ticketPrice = ticketType ? Number(ticketType.price) : 0;
    if (ticketType && ticketPrice > 0) {
      try {
        const { firstName, lastName } = this.splitName(dto.name);
        const contact = await this.crm.findOrCreateContact(businessId, {
          email: dto.email,
          displayName: dto.name ?? null,
          firstName: firstName ?? null,
          lastName: lastName ?? null,
          phone: dto.phone ?? null,
          source: 'event',
          sourceDetail: eventId,
        });

        const invoice = await this.commerce.createInvoice({
          businessId,
          contactId: contact.id,
          currency: ticketType.currency,
          items: [
            {
              description: `${event.name} — ${ticketType.name}`,
              quantity: 1,
              unitPrice: ticketPrice,
            },
          ],
          notes: `Event ticket for "${event.name}"`,
        });

        await this.commerce.updateInvoiceStatus({
          invoiceId: invoice.id,
          status: 'SENT',
          businessId,
          actorId: actor?.id ?? null,
        });
        // D-374 (V1-AR-ACCESS-2, AR-04): the customer pays through the invoice's
        // payment-link token, so the ticket invoice is given its link as it is issued.
        await this.commerce.createPaymentLink(invoice.id, businessId);

        const updated = await this.prisma.client.eventAttendee.update({
          where: { id: attendee.id },
          data: { paymentId: invoice.id },
          include: { ticketType: true },
        });
        return updated;
      } catch (err: any) {
        // Roll back the slot claim + attendee record so the business doesn't
        // end up with a registered attendee and no way to collect payment.
        await this.deleteAttendee(businessId, eventId, attendee.id).catch(() => undefined);
        throw err;
      }
    }

    return attendee;
  }

  async updateAttendee(
    businessId: string,
    eventId: string,
    attendeeId: string,
    dto: UpdateAttendeeDto,
  ) {
    await this.assertEventOwnership(businessId, eventId);

    const existing = await this.prisma.client.eventAttendee.findFirst({
      where: { id: attendeeId, eventId },
      include: { ticketType: true },
    });
    if (!existing) {
      throw new NotFoundException('Attendee not found');
    }

    const newTicketTypeId = dto.ticketTypeId !== undefined ? dto.ticketTypeId : existing.ticketTypeId;
    const ticketChanged = newTicketTypeId !== existing.ticketTypeId;
    if (ticketChanged && newTicketTypeId) {
      const targetTicket = await this.validateTicketType(eventId, newTicketTypeId);
      // Wave 3C (paid-ticket bypass defense): switching an existing attendee onto a
      // paid ticket via PATCH would bypass invoice creation, revenue:write authority,
      // and plan invoice limits while leaving paymentId unset.
      if (Number(targetTicket.price) > 0) {
        throw new BadRequestException(
          'Cannot switch an attendee to a paid ticket type via update; cancel and register for the paid ticket so payment is collected.',
        );
      }
    }

    if (ticketChanged) {
      return this.prisma.client.$transaction(async (tx) => {
        if (existing.ticketTypeId) {
          if (typeof tx.eventTicketType.updateMany === 'function') {
            await tx.eventTicketType.updateMany({
              where: { id: existing.ticketTypeId, quantitySold: { gt: 0 } },
              data: { quantitySold: { decrement: 1 } },
            });
          } else {
            await tx.eventTicketType.update({
              where: { id: existing.ticketTypeId },
              data: { quantitySold: { decrement: 1 } },
            });
          }
        }
        if (newTicketTypeId) {
          await this.claimTicketSlot(tx, newTicketTypeId);
        }
        return tx.eventAttendee.update({
          where: { id: attendeeId },
          data: {
            ticketTypeId: newTicketTypeId,
            ...(dto.email !== undefined && { email: dto.email }),
            ...(dto.name !== undefined && { name: dto.name }),
            ...(dto.phone !== undefined && { phone: dto.phone }),
            ...(dto.status !== undefined && { status: dto.status }),
            ...(dto.checkedInAt !== undefined && { checkedInAt: dto.checkedInAt }),
          },
          include: { ticketType: true },
        });
      });
    }

    return this.prisma.client.eventAttendee.update({
      where: { id: attendeeId },
      data: {
        ...(dto.email !== undefined && { email: dto.email }),
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.phone !== undefined && { phone: dto.phone }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.checkedInAt !== undefined && { checkedInAt: dto.checkedInAt }),
      },
      include: { ticketType: true },
    });
  }

  async deleteAttendee(businessId: string, eventId: string, attendeeId: string) {
    const event = await this.assertEventOwnership(businessId, eventId);

    const existing = await this.prisma.client.eventAttendee.findFirst({
      where: { id: attendeeId, eventId },
      include: { checkIns: true, ticketType: true },
    });
    if (!existing) {
      throw new NotFoundException('Attendee not found');
    }

    await this.prisma.client.$transaction(async (tx) => {
      if (existing.checkIns.length > 0) {
        await tx.eventCheckIn.deleteMany({ where: { attendeeId } });
      }
      await tx.eventAttendee.delete({ where: { id: attendeeId } });
      if (existing.ticketTypeId) {
        if (typeof tx.eventTicketType.updateMany === 'function') {
          await tx.eventTicketType.updateMany({
            where: { id: existing.ticketTypeId, quantitySold: { gt: 0 } },
            data: { quantitySold: { decrement: 1 } },
          });
        } else {
          await tx.eventTicketType.update({
            where: { id: existing.ticketTypeId },
            data: { quantitySold: { decrement: 1 } },
          });
        }
      }
    });

    return { deleted: true };
  }

  private async validateTicketType(eventId: string, ticketTypeId: string) {
    const ticketType = await this.prisma.client.eventTicketType.findFirst({
      where: { id: ticketTypeId, eventId, isActive: true },
    });
    if (!ticketType) {
      throw new NotFoundException('Ticket type not found');
    }

    const now = new Date();
    if (ticketType.salesStartAt && now < ticketType.salesStartAt) {
      throw new BadRequestException('Ticket sales have not started yet');
    }
    if (ticketType.salesEndAt && now > ticketType.salesEndAt) {
      throw new BadRequestException('Ticket sales have ended');
    }
    if (ticketType.quantity !== null && ticketType.quantitySold >= ticketType.quantity) {
      throw new ConflictException('Ticket type is sold out');
    }

    return ticketType;
  }

  private async claimTicketSlot(tx: PrismaTx, ticketTypeId: string) {
    const ticketType = await tx.eventTicketType.findUnique({
      where: { id: ticketTypeId },
    });
    if (!ticketType) {
      throw new NotFoundException('Ticket type not found');
    }
    if (ticketType.quantity !== null && ticketType.quantitySold >= ticketType.quantity) {
      throw new ConflictException('Ticket type is sold out');
    }
    if (ticketType.quantity !== null && typeof tx.eventTicketType.updateMany === 'function') {
      // Atomic conditional increment closes READ COMMITTED oversell races.
      const claimed = await tx.eventTicketType.updateMany({
        where: { id: ticketTypeId, quantitySold: { lt: ticketType.quantity } },
        data: { quantitySold: { increment: 1 } },
      });
      if (claimed.count === 0) {
        throw new ConflictException('Ticket type is sold out');
      }
      return;
    }
    await tx.eventTicketType.update({
      where: { id: ticketTypeId },
      data: { quantitySold: { increment: 1 } },
    });
  }
}
