import { Module } from '@nestjs/common';
import { CallLogService } from './call-log.service';
import { CallTaskController } from './call-task.controller';
import { CallScriptService } from './call-script.service';

@Module({
  imports: [],
  providers: [CallLogService, CallScriptService],
  controllers: [CallTaskController],
  exports: [CallLogService, CallScriptService],
})
export class CallTaskModule {}
