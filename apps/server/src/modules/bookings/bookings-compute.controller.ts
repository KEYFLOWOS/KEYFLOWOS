import { Body, Controller, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { ComputeSidecarService } from '../../core/deterministic/compute-sidecar.service';
import {
  OptimizeRosterDto,
  OptimizeVrptwDto,
  SimulateQueueDto,
} from './dto/bookings-compute.dto';

/**
 * Live tenant-authenticated NestJS routes wired directly to the stateless
 * OR-Tools CP-SAT/VRPTW & SimPy discrete-event queue Compute Engine sidecar.
 */
@Controller('bookings')
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
export class BookingsComputeController {
  constructor(
    @Inject(ComputeSidecarService) private readonly computeSidecar: ComputeSidecarService,
  ) {}

  @Post('businesses/:businessId/optimize/roster')
  @RequireModuleScope('bookings', 'write')
  optimizeRoster(
    @Param('businessId') businessId: string,
    @Body() body: OptimizeRosterDto,
  ) {
    return this.computeSidecar.optimizeRoster(businessId, body);
  }

  @Post('businesses/:businessId/optimize/vrptw')
  @RequireModuleScope('bookings', 'write')
  optimizeVrptw(
    @Param('businessId') businessId: string,
    @Body() body: OptimizeVrptwDto,
  ) {
    return this.computeSidecar.optimizeVrptw(businessId, body);
  }

  @Post('businesses/:businessId/simulate/queue')
  @RequireModuleScope('bookings', 'read')
  simulateQueue(
    @Param('businessId') businessId: string,
    @Body() body: SimulateQueueDto,
  ) {
    return this.computeSidecar.simulateQueue(businessId, body);
  }
}
