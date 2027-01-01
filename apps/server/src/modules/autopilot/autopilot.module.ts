import { Global, Module, forwardRef } from '@nestjs/common';
import { AUTOPILOT_PORT, DELEGATION_LOOP_PORT } from '../../core/ports/platform-ports';
import { AutopilotController } from './autopilot.controller';
import { AutopilotService } from './autopilot.service';
import { AutopilotAiService } from './autopilot-ai.service';
import { DelegationLoopService } from './delegation-loop.service';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { AiModule } from '../ai/ai.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CrmModule } from '../crm/crm.module';

@Global()
@Module({
  imports: [PrismaModule, forwardRef(() => AiModule), NotificationsModule, forwardRef(() => CrmModule)],
  controllers: [AutopilotController],
  providers: [
    AutopilotService,
    { provide: AUTOPILOT_PORT, useExisting: AutopilotService },
    AutopilotAiService,
    DelegationLoopService,
    { provide: DELEGATION_LOOP_PORT, useExisting: DelegationLoopService },
  ],
  exports: [
    AutopilotService,
    AUTOPILOT_PORT,
    AutopilotAiService,
    DelegationLoopService,
    DELEGATION_LOOP_PORT,
  ],
})
export class AutopilotModule {}
