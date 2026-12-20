import { Global, Module } from '@nestjs/common';
import { CLIENT_MOMENTUM_PORT } from '../../core/ports/domain-ports';
import { MomentumController } from './momentum.controller';
import { ClientMomentumService } from './client-momentum.service';
import { MomentumAiService } from './momentum-ai.service';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { AiModule } from '../ai/ai.module';
import { AutopilotModule } from '../autopilot/autopilot.module';

@Global()
@Module({
  imports: [PrismaModule, AiModule, AutopilotModule],
  controllers: [MomentumController],
  providers: [ClientMomentumService, { provide: CLIENT_MOMENTUM_PORT, useExisting: ClientMomentumService }, MomentumAiService],
  exports: [ClientMomentumService, CLIENT_MOMENTUM_PORT, MomentumAiService],
})
export class MomentumModule {}
