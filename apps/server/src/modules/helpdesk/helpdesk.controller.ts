import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard } from '../../core/auth/module-scope.guard';
import { PlanLimitGuard, RequirePlanLimit } from '../subscriptions/plan-limit.guard';
import { HelpdeskService } from './helpdesk.service';
import { HiddenModuleWrites } from '../../core/auth/hidden-module-writes.decorator';
import { CreateHelpdeskTicketDto, UpdateHelpdeskTicketDto } from './dto/helpdesk-ticket.dto';

@HiddenModuleWrites('helpdesk', 'operations')
@Controller('helpdesk')
@UseGuards(AuthGuard, BusinessGuard)
export class HelpdeskController {
  constructor(@Inject(HelpdeskService) private readonly helpdesk: HelpdeskService) {}

  @Get('businesses/:businessId/tickets')
  listTickets(
    @Param('businessId') businessId: string,
    @Query('orgUnitId') orgUnitId?: string,
  ) {
    return this.helpdesk.listTickets(businessId, orgUnitId);
  }

  @Get('businesses/:businessId/tickets/:ticketId')
  getTicket(
    @Param('businessId') businessId: string,
    @Param('ticketId') ticketId: string,
  ) {
    return this.helpdesk.getTicket(businessId, ticketId);
  }

  @UseGuards(ModuleScopeGuard, PlanLimitGuard)
  @RequirePlanLimit('priority_support')
  @Post('businesses/:businessId/tickets')
  createTicket(
    @Param('businessId') businessId: string,
    @Body() body: CreateHelpdeskTicketDto,
  ) {
    return this.helpdesk.createTicket(businessId, body);
  }

  @Patch('businesses/:businessId/tickets/:ticketId')
  updateTicket(
    @Param('businessId') businessId: string,
    @Param('ticketId') ticketId: string,
    @Body() body: UpdateHelpdeskTicketDto,
  ) {
    return this.helpdesk.updateTicket(businessId, ticketId, body);
  }

  @Delete('businesses/:businessId/tickets/:ticketId')
  deleteTicket(
    @Param('businessId') businessId: string,
    @Param('ticketId') ticketId: string,
  ) {
    return this.helpdesk.deleteTicket(businessId, ticketId);
  }
}
