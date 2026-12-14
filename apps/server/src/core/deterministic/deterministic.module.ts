import { Global, Module } from '@nestjs/common';
import { DeterministicRuntimeService } from './phase-b-runtime.service';
import { ComputeSidecarClient } from './compute-sidecar.client';
import { DeterministicController } from '../../modules/deterministic/deterministic.controller';

@Global()
@Module({
  controllers: [DeterministicController],
  providers: [DeterministicRuntimeService, ComputeSidecarClient],
  exports: [DeterministicRuntimeService, ComputeSidecarClient],
})
export class DeterministicModule {}
