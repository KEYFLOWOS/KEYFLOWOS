import { Global, Module } from '@nestjs/common';
import { DeterministicRuntimeService } from './phase-b-runtime.service';
import { ComputeSidecarClient } from './compute-sidecar.client';
import { DeterministicController } from '../../modules/deterministic/deterministic.controller';

@Global()
@Module({
  controllers: [DeterministicController],
  providers: [
    {
      provide: DeterministicRuntimeService,
      useFactory: () => new DeterministicRuntimeService(),
    },
    {
      provide: ComputeSidecarClient,
      useFactory: () => new ComputeSidecarClient(),
    },
  ],
  exports: [DeterministicRuntimeService, ComputeSidecarClient],
})
export class DeterministicModule {}
