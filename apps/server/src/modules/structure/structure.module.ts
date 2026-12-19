import { Global, Module } from '@nestjs/common';
import { STAFF_CHAT_BRIDGE_PORT } from '../../core/ports/commerce-structure-ports';
import { StructureService } from './structure.service';
import { StructureController } from './structure.controller';
import { StaffChatBridgeService } from './staff-chat-bridge.service';
import { JobRolePolicyService } from './job-role-policy.service';

@Global()
@Module({
  controllers: [StructureController],
  providers: [
    StructureService,
    StaffChatBridgeService,
    { provide: STAFF_CHAT_BRIDGE_PORT, useExisting: StaffChatBridgeService },
    JobRolePolicyService,
  ],
  exports: [StructureService, StaffChatBridgeService, STAFF_CHAT_BRIDGE_PORT, JobRolePolicyService],
})
export class StructureModule {}
