import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Request,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request as ExpressRequest } from 'express';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import {
  ModuleScopeGuard,
  RequireModuleScope,
} from '../../core/auth/module-scope.guard';
import { RateLimit } from '../../core/decorators/rate-limit.decorator';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { BoardPackRegistersService } from './board-pack-registers.service';
import type {
  GenerateBoardPackInput,
  RecordHrDisciplineInput,
  RecordHsseIpcAuditInput,
  RecordIncidentCapaInput,
  UpdateIncidentCapaStatusInput,
  UpsertCredentialingInput,
  UpsertReleaseRecordInput,
} from './board-pack-registers.types';

type PrincipalRequest = ExpressRequest & { user?: { id?: string } };

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function actorOf(req: PrincipalRequest | undefined): string {
  const id = req?.user?.id;
  if (typeof id !== 'string' || id.trim().length === 0) {
    throw new UnauthorizedException('An authenticated user is required');
  }
  return id.trim();
}

function assertPlainBody(body: unknown, label: string): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException(`${label} payload must be a JSON object`);
  }
  const proto = Object.getPrototypeOf(body);
  if (proto !== Object.prototype && proto !== null) {
    throw new BadRequestException(`${label} payload must be a plain JSON object`);
  }
  const rec = body as Record<string, unknown>;
  for (const key of Object.keys(rec)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new BadRequestException(`${label} payload contains a forbidden key`);
    }
  }
  return rec;
}

@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, RateLimitGuard)
@Controller('governance/businesses/:businessId/board-pack')
export class BoardPackRegistersController {
  constructor(
    @Inject(BoardPackRegistersService)
    private readonly service: BoardPackRegistersService,
  ) {}

  @Get('packs')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  async listBoardPacks(@Param('businessId') businessId: string) {
    const data = await this.service.listBoardPacks(businessId);
    return { success: true, data };
  }

  @Post('packs')
  @RequireModuleScope('operations', 'write')
  @RateLimit(20, 60_000)
  async generateBoardPack(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Monthly board pack');
    const data = await this.service.generateMonthlyBoardPack(
      businessId,
      actorId,
      payload as unknown as GenerateBoardPackInput,
    );
    return { success: true, data };
  }

  @Post('incidents')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  async recordIncident(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Incident/CAPA');
    const data = await this.service.recordIncidentCapa(
      businessId,
      actorId,
      payload as unknown as RecordIncidentCapaInput,
    );
    return { success: true, data };
  }

  @Post('incidents/:incidentId/status')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  async updateIncidentStatus(
    @Param('businessId') businessId: string,
    @Param('incidentId') incidentId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Incident status update');
    const data = await this.service.updateIncidentCapaStatus(
      businessId,
      actorId,
      incidentId,
      payload as unknown as UpdateIncidentCapaStatusInput,
    );
    return { success: true, data };
  }

  @Put('credentials')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  async upsertCredential(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Credentialing record');
    const data = await this.service.upsertCredentialingRecord(
      businessId,
      actorId,
      payload as unknown as UpsertCredentialingInput,
    );
    return { success: true, data };
  }

  @Get('credentials/alerts')
  @RequireModuleScope('operations', 'read')
  @RateLimit(60, 60_000)
  async getCredentialingAlerts(
    @Param('businessId') businessId: string,
    @Query('horizonDays') horizonDaysRaw?: unknown,
  ) {
    let horizonDays = 30;
    if (horizonDaysRaw !== undefined) {
      if (typeof horizonDaysRaw !== 'string' || !/^\d+$/.test(horizonDaysRaw.trim())) {
        throw new BadRequestException('horizonDays must be a positive integer');
      }
      horizonDays = Number.parseInt(horizonDaysRaw.trim(), 10);
    }
    const data = await this.service.evaluateCredentialingExpiryWatcher(
      businessId,
      horizonDays,
    );
    return { success: true, data };
  }

  @Post('hsse-audits')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  async recordHsseAudit(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'HSSE/IPC audit');
    const data = await this.service.recordHsseIpcAudit(
      businessId,
      actorId,
      payload as unknown as RecordHsseIpcAuditInput,
    );
    return { success: true, data };
  }

  @Post('hr-discipline')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  async recordHrDiscipline(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'HR discipline');
    const data = await this.service.recordHrDiscipline(
      businessId,
      actorId,
      payload as unknown as RecordHrDisciplineInput,
    );
    return { success: true, data };
  }

  @Put('releases')
  @RequireModuleScope('operations', 'write')
  @RateLimit(30, 60_000)
  async upsertRelease(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, '15-field release record');
    const data = await this.service.upsertReleaseRecord(
      businessId,
      actorId,
      payload as unknown as UpsertReleaseRecordInput,
    );
    return { success: true, data };
  }
}
