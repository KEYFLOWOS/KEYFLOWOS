import { Global, Module } from '@nestjs/common';
import { APPROVAL_REQUEST_PORT } from '../../core/ports/platform-ports';
import { ApprovalRequestService } from './approval-request.service';
import { ApprovalController } from './approval.controller';
import { KeyCortexModule } from '../key-cortex/key-cortex.module';
import { GovernanceModule } from '../governance/governance.module';

@Global()
@Module({
  imports: [KeyCortexModule, GovernanceModule],
  providers: [
    ApprovalRequestService,
    { provide: APPROVAL_REQUEST_PORT, useExisting: ApprovalRequestService },
  ],
  controllers: [ApprovalController],
  exports: [ApprovalRequestService, APPROVAL_REQUEST_PORT],
})
export class ApprovalModule {}
