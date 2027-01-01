import { Global, Module } from '@nestjs/common';
import { BLUEPRINT_INTEGRITY_PORT } from '../../core/ports/platform-ports';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { TemporalFlowModule } from '../temporal-flow/temporal-flow.module';
import { KeyGenomeModule } from '../business-genome/key-genome/key-genome.module';
import { BlueprintController } from './blueprint.controller';
import { BlueprintReaderInterceptor } from './blueprint-reader.interceptor';
import { BlueprintService } from './blueprint.service';

@Global()
@Module({
  imports: [PrismaModule, TemporalFlowModule, KeyGenomeModule],
  controllers: [BlueprintController],
  providers: [
    BlueprintService,
    { provide: BLUEPRINT_INTEGRITY_PORT, useExisting: BlueprintService },
    BlueprintReaderInterceptor,
  ],
  exports: [BlueprintService, BLUEPRINT_INTEGRITY_PORT],
})
export class BlueprintModule {}
