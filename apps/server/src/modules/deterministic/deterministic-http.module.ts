import { Module } from '@nestjs/common';
import { DeterministicController } from './deterministic.controller';

/**
 * HTTP module mounting `DeterministicController` inside `modules/deterministic/`
 * so `core/deterministic/DeterministicModule` remains a pure core layer with
 * zero imports from `apps/server/src/modules/`.
 */
@Module({
  controllers: [DeterministicController],
})
export class DeterministicHttpModule {}
