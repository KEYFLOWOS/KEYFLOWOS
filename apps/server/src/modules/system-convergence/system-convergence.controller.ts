import { Controller, Get, Header, Inject, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { AdminGuard } from '../../core/auth/admin.guard';
import { SystemConvergenceService } from './system-convergence.service';

/**
 * CC-04 (D-291 / RD-DOSSIER-010):
 * Strictly read-only Super-Admin + KEY runtime self-cognizance endpoint exposing
 * live Constitutional Continuous Convergence Engine (CCCE) epoch, delta, streams, and conflicts.
 * Protected by AuthGuard + AdminGuard (requires SUPER_ADMIN + local HMAC admin sign-in).
 */
@Controller('api/system/convergence')
@UseGuards(AuthGuard, AdminGuard)
export class SystemConvergenceController {
  constructor(
    @Inject(SystemConvergenceService)
    private readonly convergence: SystemConvergenceService,
  ) {}

  @Get('epoch')
  @Header('Cache-Control', 'no-store')
  getEpoch() {
    return this.convergence.getEpoch();
  }

  @Get('delta')
  @Header('Cache-Control', 'no-store')
  getDelta(@Query('sinceEpoch') sinceEpoch?: string) {
    return this.convergence.getDelta(sinceEpoch);
  }

  @Get('streams')
  @Header('Cache-Control', 'no-store')
  getStreams() {
    return this.convergence.getStreams();
  }

  @Get('conflicts')
  @Header('Cache-Control', 'no-store')
  getConflicts() {
    return this.convergence.getConflicts();
  }
}
