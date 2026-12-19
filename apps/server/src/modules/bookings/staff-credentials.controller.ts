import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { AuditAction, TeamAuditInterceptor } from '../../core/interceptors/team-audit.interceptor';
import { StaffCredentialsService, DEFAULT_EXPIRING_DAYS } from './staff-credentials.service';
import {
  CreateStaffCredentialDto,
  SetServiceRequiredCredentialsDto,
  UpdateStaffCredentialDto,
} from './dto/staff-credential.dto';

type ActorRequest = { user?: { id?: string } };

/**
 * ATLAS-E3 (LC-D57d E3, CAP-CREDENTIALS-RESOURCES-COMMISSIONS): staff credentials and service
 * credential requirements, under the bookings routes where staff and services already live.
 *
 * Access (packet spec.rolesAndAccess; owner answers OQ5 = A, OQ8 = A): reads need team:read and
 * writes team:write, so OWNER and ADMIN by default and never STAFF (STAFF has team none, AC10);
 * a service's required credential codes need team:write too, not bookings:write, which STAFF
 * holds by default and could otherwise use to switch the gate off (AC17). Every write is a team
 * audit entry (AC14).
 */
@Controller('bookings')
export class StaffCredentialsController {
  constructor(@Inject(StaffCredentialsService) private readonly credentials: StaffCredentialsService) {}

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('team', 'read')
  @Get('businesses/:businessId/staff/:staffId/credentials')
  list(@Param('businessId') businessId: string, @Param('staffId') staffId: string) {
    return this.credentials.list(businessId, staffId);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('team', 'write')
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('team', 'staff_credential_created', 'staff_credential')
  @Post('businesses/:businessId/staff/:staffId/credentials')
  create(
    @Param('businessId') businessId: string,
    @Param('staffId') staffId: string,
    @Body() body: CreateStaffCredentialDto,
    @Req() req: ActorRequest,
  ) {
    return this.credentials.create(businessId, staffId, body, req?.user?.id);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('team', 'write')
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('team', 'staff_credential_updated', 'staff_credential')
  @Patch('businesses/:businessId/staff/:staffId/credentials/:credentialId')
  update(
    @Param('businessId') businessId: string,
    @Param('staffId') staffId: string,
    @Param('credentialId') credentialId: string,
    @Body() body: UpdateStaffCredentialDto,
    @Req() req: ActorRequest,
  ) {
    return this.credentials.update(businessId, staffId, credentialId, body, req?.user?.id);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('team', 'write')
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('team', 'staff_credential_deleted', 'staff_credential')
  @Delete('businesses/:businessId/staff/:staffId/credentials/:credentialId')
  remove(
    @Param('businessId') businessId: string,
    @Param('staffId') staffId: string,
    @Param('credentialId') credentialId: string,
  ) {
    return this.credentials.remove(businessId, staffId, credentialId);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('team', 'read')
  @Get('businesses/:businessId/credentials/expiring')
  expiring(@Param('businessId') businessId: string, @Query('days') days?: string) {
    let parsed = DEFAULT_EXPIRING_DAYS;
    if (days !== undefined && days !== '') {
      if (!/^\d{1,3}$/.test(days)) throw new BadRequestException('days must be a whole number');
      parsed = Number(days);
    }
    return this.credentials.listExpiring(businessId, parsed);
  }

  @UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
  @RequireModuleScope('team', 'write')
  @UseInterceptors(TeamAuditInterceptor)
  @AuditAction('team', 'service_credential_requirements_set', 'service')
  @Put('businesses/:businessId/services/:serviceId/required-credentials')
  setServiceRequirements(
    @Param('businessId') businessId: string,
    @Param('serviceId') serviceId: string,
    @Body() body: SetServiceRequiredCredentialsDto,
  ) {
    return this.credentials.setServiceRequirements(businessId, serviceId, body);
  }
}
