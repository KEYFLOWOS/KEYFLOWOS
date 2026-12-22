import { Module } from '@nestjs/common';
import { ApprovalRequestService } from './approval-request.service';
import { ApprovalController } from './approval.controller';
import { KeyCortexModule } from '../key-cortex/key-cortex.module';
import { GovernanceModule } from '../governance/governance.module';

@Module({
  imports: [KeyCortexModule, GovernanceModule],
  providers: [ApprovalRequestService],
  controllers: [ApprovalController],
  exports: [ApprovalRequestService],
})
export class ApprovalModule {}
