import { Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { DiagnosticsService } from './diagnostics.service';
import { IntegrityWatchService } from './integrity-watch.service';
import { DiagnosticsController } from './diagnostics.controller';
import { SystemMapService } from './system-map.service';
import { SystemMapController } from './system-map.controller';
import { AiModule } from '../ai/ai.module';
import { BusinessEventModule } from '../business-events/business-event.module';

@Module({
  imports: [PrismaModule, AiModule, BusinessEventModule],
  controllers: [DiagnosticsController, SystemMapController],
  providers: [DiagnosticsService, SystemMapService, IntegrityWatchService],
  exports: [DiagnosticsService, SystemMapService, IntegrityWatchService],
})
export class DiagnosticsModule {}
