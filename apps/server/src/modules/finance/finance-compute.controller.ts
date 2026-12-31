import { Body, Controller, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { ComputeSidecarService } from '../../core/deterministic/compute-sidecar.service';
import { PlanEventCashflowDto } from './dto/finance-compute.dto';

/**
 * Live tenant-authenticated Finance route wired directly to the deterministic
 * CPM + VAT + cashflow safety-reserve Compute Engine planner (INV-EVENT-01 / 02).
 */
@Controller('finance')
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
export class FinanceComputeController {
  constructor(
    @Inject(ComputeSidecarService) private readonly computeSidecar: ComputeSidecarService,
  ) {}

  @Post('businesses/:businessId/plan/event-cashflow')
  @RequireModuleScope('revenue', 'read')
  planEventCashflow(
    @Param('businessId') businessId: string,
    @Body() body: PlanEventCashflowDto,
  ) {
    return this.computeSidecar.planEventCashflow(businessId, body);
  }
}
