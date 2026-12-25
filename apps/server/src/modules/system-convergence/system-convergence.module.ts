import { Module } from '@nestjs/common';
import { SystemConvergenceController } from './system-convergence.controller';
import { SystemConvergenceService } from './system-convergence.service';

/**
 * Leaf NestJS module for CC-04 Constitutional Continuous Convergence runtime telemetry.
 * Zero cross-module imports, zero circular module cycles.
 */
@Module({
  controllers: [SystemConvergenceController],
  providers: [SystemConvergenceService],
  exports: [SystemConvergenceService],
})
export class SystemConvergenceModule {}
