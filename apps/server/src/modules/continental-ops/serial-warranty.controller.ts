import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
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
import { SerialWarrantyService } from './serial-warranty.service';
import type {
  AdvanceImportOrderStageInput,
  CreateImportSlaOrderInput,
  FileWarrantyClaimInput,
  RegisterSerializedWarrantyInput,
} from './serial-warranty.types';

type PrincipalRequest = ExpressRequest & { user?: { id?: string } };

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
  return body as Record<string, unknown>;
}

/**
 * ── S2-E1E2 Serial Warranty & Import SLA Controller ────────────────────
 * Guarded REST surface for chained Quote -> Downpayment -> 30d Import SLA
 * tracking, serialized warranty certificate issuance, claims, voiding, and
 * aftercare checkup queues.
 * ───────────────────────────────────────────────────────────────────────
 */
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, RateLimitGuard)
@Controller('continental-ops/businesses/:businessId/serial-warranty')
export class SerialWarrantyController {
  constructor(
    @Inject(SerialWarrantyService)
    private readonly service: SerialWarrantyService,
  ) {}

  @Get('import-sla')
  @RequireModuleScope('storefront', 'read')
  @RateLimit(60, 60_000)
  async getSlaBoard(@Param('businessId') businessId: string) {
    const data = await this.service.evaluateImportSlaBoard(businessId);
    return { success: true, data };
  }

  @Post('import-sla')
  @RequireModuleScope('storefront', 'write')
  @RateLimit(30, 60_000)
  async createImportSlaOrder(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Import SLA order');
    const data = await this.service.createImportSlaOrder(
      businessId,
      actorId,
      payload as unknown as CreateImportSlaOrderInput,
    );
    return { success: true, data };
  }

  @Post('import-sla/:orderId/advance')
  @RequireModuleScope('storefront', 'write')
  @RateLimit(30, 60_000)
  async advanceImportOrderStage(
    @Param('businessId') businessId: string,
    @Param('orderId') orderId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Import SLA stage transition');
    const data = await this.service.advanceImportOrderStage(
      businessId,
      actorId,
      orderId,
      payload as unknown as AdvanceImportOrderStageInput,
    );
    return { success: true, data };
  }

  @Get('warranties')
  @RequireModuleScope('storefront', 'read')
  @RateLimit(60, 60_000)
  async listWarranties(@Param('businessId') businessId: string) {
    const data = await this.service.listWarranties(businessId);
    return { success: true, data };
  }

  @Post('warranties')
  @RequireModuleScope('storefront', 'write')
  @RateLimit(30, 60_000)
  async registerWarranty(
    @Param('businessId') businessId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Warranty registration');
    const data = await this.service.registerSerializedWarranty(
      businessId,
      actorId,
      payload as unknown as RegisterSerializedWarrantyInput,
    );
    return { success: true, data };
  }

  @Post('warranties/:warrantyId/claims')
  @RequireModuleScope('storefront', 'write')
  @RateLimit(30, 60_000)
  async fileClaim(
    @Param('businessId') businessId: string,
    @Param('warrantyId') warrantyId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Warranty claim');
    const data = await this.service.fileWarrantyClaim(
      businessId,
      actorId,
      warrantyId,
      payload as unknown as FileWarrantyClaimInput,
    );
    return { success: true, data };
  }

  @Post('warranties/:warrantyId/checkups/:checkupId/complete')
  @RequireModuleScope('storefront', 'write')
  @RateLimit(30, 60_000)
  async completeCheckup(
    @Param('businessId') businessId: string,
    @Param('warrantyId') warrantyId: string,
    @Param('checkupId') checkupId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Aftercare checkup completion');
    const notes = typeof payload.notes === 'string' ? payload.notes : '';
    const data = await this.service.completeAftercareCheckup(
      businessId,
      actorId,
      warrantyId,
      checkupId,
      notes,
    );
    return { success: true, data };
  }

  @Post('warranties/:warrantyId/void')
  @RequireModuleScope('storefront', 'admin')
  @RateLimit(20, 60_000)
  async voidWarranty(
    @Param('businessId') businessId: string,
    @Param('warrantyId') warrantyId: string,
    @Body() body: unknown,
    @Request() req: PrincipalRequest,
  ) {
    const actorId = actorOf(req);
    const payload = assertPlainBody(body, 'Warranty void');
    const reason = typeof payload.reason === 'string' ? payload.reason : '';
    const data = await this.service.voidWarranty(
      businessId,
      actorId,
      warrantyId,
      reason,
    );
    return { success: true, data };
  }

  @Get('aftercare-due')
  @RequireModuleScope('storefront', 'read')
  @RateLimit(60, 60_000)
  async getAftercareDueQueue(
    @Param('businessId') businessId: string,
    @Query('horizonDays') horizonDaysRaw?: unknown,
  ) {
    let horizonDays = 30;
    if (horizonDaysRaw !== undefined) {
      if (typeof horizonDaysRaw !== 'string' || !/^\d+$/.test(horizonDaysRaw.trim())) {
        throw new BadRequestException('horizonDays must be an integer');
      }
      horizonDays = Number.parseInt(horizonDaysRaw.trim(), 10);
    }
    const data = await this.service.getAftercareDueQueue(businessId, horizonDays);
    return { success: true, data };
  }
}
